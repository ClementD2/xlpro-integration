"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("Assistant lifecycle bounds connection, cleanup and interruption without a live model", () => {
  const root = path.resolve(__dirname, "..");
  const result = spawnSync(path.join(root, ".engine-build", "venv", "Scripts", "python.exe"), [
    "-B", "-c", String.raw`
import asyncio
import tempfile
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch
import assistant_service as module

async def hang(*args, **kwargs):
    await asyncio.Event().wait()

class Lifecycle(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(prefix="xlpro-assistant-lifecycle-")
        self.addCleanup(self.folder.cleanup)
        home = Path(self.folder.name)
        self.assistant = module.Assistant(home, home, Mock(), runtime=home / "synthetic.exe")
        self.addCleanup(self.assistant.pool.shutdown, wait=True)
        self.assistant.busy = True
        self.assistant.messages = [{"role": "user", "text": "synthetic"},
                                   {"role": "assistant", "text": ""}]
        self.session = SimpleNamespace(
            session_id="synthetic", on=Mock(),
            send_and_wait=AsyncMock(return_value=SimpleNamespace(data=SimpleNamespace(content="answer"))),
            abort=AsyncMock(), disconnect=AsyncMock())
        self.client = SimpleNamespace(
            start=AsyncMock(), get_auth_status=AsyncMock(return_value=SimpleNamespace(isAuthenticated=True)),
            create_session=AsyncMock(return_value=self.session), stop=AsyncMock(),
            force_stop=AsyncMock(), delete_session=AsyncMock())
        self.factory = patch("copilot.CopilotClient", return_value=self.client)
        self.factory.start()
        self.addCleanup(self.factory.stop)
        for name in ("SDK_STEP_TIMEOUT", "SDK_CLEANUP_TIMEOUT", "READ_RESPONSE_TIMEOUT"):
            patcher = patch.object(module, name, 0.03)
            patcher.start()
            self.addCleanup(patcher.stop)

    def run_request(self):
        self.assistant._run(False, None, None)
        self.assertFalse(self.assistant.busy)
        self.assertIsNone(self.assistant._live_task)
        self.assertIsNone(self.assistant._live_loop)

    def test_start_timeout_stops_client_and_surfaces_phase(self):
        self.client.start.side_effect = hang
        self.run_request()
        self.assertIn("connexion", self.assistant.error)
        self.client.stop.assert_awaited_once()
        self.client.create_session.assert_not_awaited()

    def test_auth_timeout_stops_client(self):
        self.client.get_auth_status.side_effect = hang
        self.run_request()
        self.assertIn("authentification", self.assistant.error)
        self.client.stop.assert_awaited_once()

    def test_session_creation_timeout_stops_client(self):
        self.client.create_session.side_effect = hang
        self.run_request()
        self.assertIn("session", self.assistant.error)
        self.client.stop.assert_awaited_once()

    def test_response_timeout_cleans_every_resource(self):
        self.session.send_and_wait.side_effect = hang
        self.run_request()
        self.assertIn("réponse", self.assistant.error)
        self.session.abort.assert_awaited_once()
        self.session.disconnect.assert_awaited_once()
        self.client.delete_session.assert_awaited_once_with("synthetic")
        self.client.stop.assert_awaited_once()

    def test_abort_timeout_does_not_skip_other_cleanup(self):
        self.session.abort.side_effect = hang
        self.run_request()
        self.assertIn("nettoyage", self.assistant.error)
        self.assertIn("interruption SDK", self.assistant.error)
        self.session.disconnect.assert_awaited_once()
        self.client.delete_session.assert_awaited_once()
        self.client.stop.assert_awaited_once()

    def test_stop_timeout_uses_only_owned_sdk_force_stop_and_reports_it(self):
        self.client.stop.side_effect = hang
        self.run_request()
        self.client.force_stop.assert_awaited_once()
        self.assertIn("arrêt du moteur", self.assistant.error)

    def test_primary_error_is_not_hidden_by_cleanup_failure(self):
        self.session.send_and_wait.side_effect = ValueError("synthetic response failure")
        self.session.disconnect.side_effect = RuntimeError("synthetic detach failure")
        self.run_request()
        self.assertIn("synthetic response failure", self.assistant.error)
        self.assertIn("synthetic detach failure", self.assistant.error)
        self.client.delete_session.assert_awaited_once()
        self.client.stop.assert_awaited_once()

    def test_success_preserves_answer_and_clears_phase(self):
        self.run_request()
        self.assertIsNone(self.assistant.error)
        self.assertEqual(self.assistant.messages[-1]["text"], "answer")
        self.assertIsNone(self.assistant.snapshot()["phase"])
        self.assertIsNone(self.assistant.snapshot()["phaseStartedAt"])

    def test_interrupt_cancels_even_before_session_exists(self):
        entered = threading.Event()
        async def connecting():
            entered.set()
            await hang()
        self.client.start.side_effect = connecting
        with patch.object(module, "SDK_STEP_TIMEOUT", 2):
            worker = threading.Thread(target=self.assistant._run, args=(False, None, None))
            worker.start()
            self.assertTrue(entered.wait(2))
            self.assertEqual(self.assistant.snapshot()["phase"], "connexion au moteur")
            self.assistant.interrupt()
            worker.join(2)
            self.assertFalse(worker.is_alive())
        self.assertFalse(self.assistant.busy)
        self.assertIn("interrompue", self.assistant.error)
        self.client.stop.assert_awaited_once()
        self.client.create_session.assert_not_awaited()

    def test_no_authentication_never_sends_prompt(self):
        self.client.get_auth_status.return_value = SimpleNamespace(isAuthenticated=False)
        self.run_request()
        self.assertIn("Connexion Copilot requise", self.assistant.error)
        self.session.send_and_wait.assert_not_awaited()
        self.client.stop.assert_awaited_once()

    def test_synchronous_evidence_tool_does_not_block_response_timeout(self):
        entered = threading.Event()
        released = threading.Event()
        def blocking(arguments):
            entered.set()
            self.assistant._tool_cancel.wait(1)
            released.set()
            return "stopped"
        self.assistant._evidence_tools = lambda *args: [
            ("synthetic_search", "synthetic", {}, blocking, [])]
        async def respond(*args, **kwargs):
            tool = self.client.create_session.call_args.kwargs["tools"][0]
            return await tool.handler(SimpleNamespace(arguments={}))
        self.session.send_and_wait.side_effect = respond
        started = time.monotonic()
        self.run_request()
        self.assertTrue(entered.is_set())
        self.assertTrue(released.is_set())
        self.assertLess(time.monotonic() - started, 0.8)
        self.assertIn("réponse", self.assistant.error)
        self.assertTrue(self.assistant._tool_cancel.is_set())
        self.client.stop.assert_awaited_once()

    def test_interrupt_releases_synchronous_evidence_tool(self):
        entered = threading.Event()
        def blocking(arguments):
            entered.set()
            self.assistant._tool_cancel.wait(2)
            return "stopped"
        self.assistant._evidence_tools = lambda *args: [
            ("synthetic_search", "synthetic", {}, blocking, [])]
        async def respond(*args, **kwargs):
            tool = self.client.create_session.call_args.kwargs["tools"][0]
            return await tool.handler(SimpleNamespace(arguments={}))
        self.session.send_and_wait.side_effect = respond
        with patch.object(module, "READ_RESPONSE_TIMEOUT", 3):
            worker = threading.Thread(target=self.assistant._run, args=(False, None, None))
            worker.start()
            self.assertTrue(entered.wait(2))
            self.assistant.interrupt()
            worker.join(1)
            self.assertFalse(worker.is_alive())
        self.assertFalse(self.assistant.busy)
        self.assertIn("interrompue", self.assistant.error)
        self.assertTrue(self.assistant._tool_cancel.is_set())

unittest.main(verbosity=1)
`,
  ], {
    cwd: root,
    env: { ...process.env, PYTHONPATH: path.join(root, "desktop", "engine"), PYTHONUTF8: "1" },
    encoding: "utf8", timeout: 30000, windowsHide: true,
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
