"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("the agent policy and debugger preserve both approved study launch modes", () => {
  const root = path.resolve(__dirname, "..");
  const result = spawnSync(path.join(root, ".engine-build", "venv", "Scripts", "python.exe"), [
    "-B", "-c", String.raw`
import ast
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

from agent_debugger import AgentDebugger
import assistant_service
from assistant_service import AGENT_SYSTEM_MESSAGE


class LaunchContract(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="xlpro-evaluation-test-debugger-")
        self.addCleanup(self.directory.cleanup)
        home = Path(self.directory.name)
        self.safe = Mock()
        self.control = Mock()
        self.control.request.return_value = True
        self.debugger = AgentDebugger(home, home, self.safe)
        self.debugger._open = Mock()
        self.debugger._call = Mock(return_value={"started": True})
        self.debugger._copy_study = Mock()

    def test_policy_explicitly_allows_empty_launch_and_protects_originals(self):
        self.assertIn("useStudy=false launches without a study", AGENT_SYSTEM_MESSAGE)
        self.assertIn("must not require an attachment or a managed copy", AGENT_SYSTEM_MESSAGE)
        self.assertIn("useStudy=true requires an attached study authorized for this send", AGENT_SYSTEM_MESSAGE)
        self.assertIn("copy, never the original", AGENT_SYSTEM_MESSAGE)
        self.assertNotIn("executable, on an authorized managed study copy", AGENT_SYSTEM_MESSAGE)
        module = ast.parse(Path(assistant_service.__file__).read_text(encoding="utf-8"))
        tools = [
            node for node in ast.walk(module)
            if isinstance(node, ast.Call) and getattr(node.func, "id", None) == "Tool"
            and any(key.arg == "name" and isinstance(key.value, ast.Constant)
                    and key.value.value == "debugger_control" for key in node.keywords)
        ]
        self.assertEqual(len(tools), 1)
        description = ast.literal_eval(
            next(key.value for key in tools[0].keywords if key.arg == "description"))
        self.assertIn("launch with useStudy=false", description)
        self.assertIn("no attachment or managed copy is required", description)
        self.assertIn("useStudy=true", description)
        self.assertIn("never the original", description)

    def test_approved_empty_launch_never_prepares_a_study(self):
        result = self.debugger.execute(
            {"action": "launch", "useStudy": False, "stopAtEntry": True}, self.control)
        self.assertEqual(json.loads(result), {"started": True})
        self.safe.assert_called_once_with()
        self.debugger._open.assert_called_once_with()
        self.debugger._copy_study.assert_not_called()
        self.debugger._call.assert_called_once_with(
            {"action": "launch", "study": False, "stopAtEntry": True})
        kind, title, preview = self.control.request.call_args.args
        self.assertEqual(kind, "debugger")
        self.assertIn("sans étude", title)
        self.assertEqual(json.loads(preview)["study"], False)

    def test_empty_launch_ignores_an_attachment_and_does_not_copy_it(self):
        self.debugger.execute(
            {"action": "launch", "useStudy": False}, self.control, study=object())
        self.debugger._copy_study.assert_not_called()
        self.debugger._call.assert_called_once_with(
            {"action": "launch", "study": False, "stopAtEntry": False})

    def test_default_launch_remains_without_a_study(self):
        self.debugger.execute({"action": "launch"}, self.control)
        self.debugger._copy_study.assert_not_called()
        self.debugger._call.assert_called_once_with(
            {"action": "launch", "study": False, "stopAtEntry": False})

    def test_study_launch_still_requires_authorized_evidence(self):
        with self.assertRaisesRegex(ValueError, "Joins"):
            self.debugger.execute({"action": "launch", "useStudy": True}, self.control)
        self.control.request.assert_not_called()
        self.safe.assert_not_called()
        self.debugger._open.assert_not_called()
        self.debugger._copy_study.assert_not_called()
        self.debugger._call.assert_not_called()

    def test_authorized_study_launch_still_prepares_only_its_copy(self):
        study = Mock(name="authorized study")
        study.name = "synthetic.xl4"
        self.debugger.execute({"action": "launch", "useStudy": True}, self.control, study=study)
        self.debugger._copy_study.assert_called_once_with(study)
        self.debugger._call.assert_called_once_with(
            {"action": "launch", "study": True, "stopAtEntry": False})

    def test_refused_empty_launch_performs_no_execution(self):
        self.control.request.return_value = False
        with self.assertRaisesRegex(ValueError, "refusée"):
            self.debugger.execute({"action": "launch", "useStudy": False}, self.control)
        self.safe.assert_not_called()
        self.debugger._open.assert_not_called()
        self.debugger._copy_study.assert_not_called()
        self.debugger._call.assert_not_called()

    def test_empty_launch_still_obeys_workshop_safety(self):
        self.safe.side_effect = ValueError("Synthetic workshop safety refusal")
        with self.assertRaisesRegex(ValueError, "safety refusal"):
            self.debugger.execute({"action": "launch", "useStudy": False}, self.control)
        self.control.request.assert_called_once()
        self.debugger._open.assert_not_called()
        self.debugger._copy_study.assert_not_called()
        self.debugger._call.assert_not_called()


unittest.main()
`
  ], {
    cwd: root, encoding: "utf8", windowsHide: true, timeout: 30000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1",
      PYTHONPATH: path.join(root, "desktop", "engine") }
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stderr, /Ran 8 tests/);
});
