"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("native VS Code opening dispatches a GUI request without waiting for its lifetime", () => {
  const root = path.resolve(__dirname, "..");
  const result = spawnSync(path.join(root, ".engine-build", "venv", "Scripts", "python.exe"), [
    "-B", "-c", String.raw`
import os
import tempfile
import threading
import unittest
from collections import deque
from pathlib import Path
from unittest.mock import Mock, patch

import engine_settings

with tempfile.TemporaryDirectory(prefix="xlpro-evaluation-test-native-workspace-") as directory:
    os.environ["XLPRO_INTEGRATION_ENGINE_HOME"] = directory
    os.environ["XLPRO_INTEGRATION_ENGINE_ASSETS"] = directory
    import dashboard_server

    class WorkspaceOpening(unittest.TestCase):
        def setUp(self):
            self.home = Path(directory)
            self.workshop = self.home / "Build" / "LocalDev"
            self.workshop.mkdir(parents=True, exist_ok=True)
            self.workspace = self.workshop / "XLPro4-local.code-workspace"
            self.workspace.write_text('{"folders":[]}', encoding="utf-8")
            self.worker = dashboard_server.Dashboard.__new__(dashboard_server.Dashboard)
            self.worker.lock = threading.Lock()
            self.worker.output = deque()
            self.worker.job = {"action": "debug", "running": True}
            self.worker.refresh_repositories = Mock()
            self.launcher = Mock()
            self.launcher.poll.return_value = None

        def run_open(self):
            with patch.multiple(dashboard_server, HOME=self.home, ROOT=self.home, WORKSHOP=self.workshop):
                with patch.object(dashboard_server, "launch_vscode", return_value=self.launcher) as launch:
                    self.worker._run("debug")
            return launch

        def test_dispatch_preserves_manual_workspace_without_waiting(self):
            launch = self.run_open()
            launch.assert_called_once_with([str(self.workspace)], cwd=self.home)
            self.launcher.wait.assert_not_called()
            self.assertFalse(self.worker.job["running"])
            self.assertIsNone(self.worker.job["exitCode"])
            self.assertEqual(self.worker.job["outcome"], "requested")
            self.assertIn("Vérifie sa fenêtre", self.worker.job["message"])
            self.assertIn("XLPro4 n'est pas lancé", self.worker.job["message"])
            self.worker.refresh_repositories.assert_called_once_with()

        def test_missing_workspace_is_an_explicit_failure(self):
            self.workspace.unlink()
            launch = self.run_open()
            launch.assert_not_called()
            self.assertEqual(self.worker.job["exitCode"], -1)
            self.assertIn("absent", self.worker.job["message"])
            self.assertNotIn("outcome", self.worker.job)

        def test_immediate_gui_failure_is_not_an_accepted_opening(self):
            self.launcher.poll.return_value = 7
            self.run_open()
            self.assertEqual(self.worker.job["exitCode"], -1)
            self.assertIn("code 7", self.worker.job["message"])
            self.assertNotIn("outcome", self.worker.job)

        def test_launch_contract_uses_code_exe_and_detached_control_streams(self):
            code = self.home / "Programs" / "Microsoft VS Code" / "Code.exe"
            code.parent.mkdir(parents=True, exist_ok=True)
            code.write_bytes(b"synthetic executable; never executed")
            with patch.dict(os.environ, {"LOCALAPPDATA": str(self.home), "ELECTRON_RUN_AS_NODE": "1"}):
                with patch.object(engine_settings.subprocess, "Popen") as popen:
                    engine_settings.launch_vscode([str(self.workspace)], cwd=self.home)
            args, kwargs = popen.call_args
            self.assertEqual(args[0], [str(code), str(self.workspace)])
            for stream in ("stdin", "stdout", "stderr"):
                self.assertEqual(kwargs[stream], engine_settings.subprocess.DEVNULL)
            self.assertNotIn("ELECTRON_RUN_AS_NODE", kwargs["env"])
            self.assertNotIn("shell", kwargs)
            popen.return_value.wait.assert_not_called()

        def test_missing_code_executable_is_not_a_success_shaped_dispatch(self):
            with patch.dict(os.environ, {"LOCALAPPDATA": str(self.home / "missing-code")}):
                with patch.object(engine_settings.subprocess, "Popen") as popen:
                    with self.assertRaisesRegex(ValueError, "VS Code est absent"):
                        engine_settings.launch_vscode([str(self.workspace)], cwd=self.home)
            popen.assert_not_called()

    unittest.main(verbosity=2)
`
  ], {
    cwd: root, encoding: "utf8", windowsHide: true, timeout: 30000,
    env: { ...process.env, PYTHONPATH: path.join(root, "desktop", "engine"), PYTHONDONTWRITEBYTECODE: "1" }
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
