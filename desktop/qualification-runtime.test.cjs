"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("qualification copies and launch consent fail closed without touching real runtime data", () => {
  const root = path.resolve(__dirname, "..");
  const result = spawnSync(path.join(root, ".engine-build", "venv", "Scripts", "python.exe"), [
    "-B", "-c", String.raw`
import hashlib
import json
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

from agent_debugger import AgentDebugger
from qualification_runtime import prepare_runtime, verify_runtime


class QualificationContract(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix="xlpro-synthetic-qualification-")
        self.addCleanup(self.directory.cleanup)
        base = Path(self.directory.name)
        self.home, self.workshop = base / "engine", base / "workshop"
        self.home.mkdir()
        self.common = self.workshop / "bin" / "debug" / "Common"
        self.common.mkdir(parents=True)
        (self.common / "XLPro4.exe").write_bytes(b"synthetic executable, never run")
        (self.common / "XLPro4.pdb").write_bytes(b"synthetic symbols")
        self.data = self.workshop / "Data"
        (self.data / "Dev" / "common" / "caches").mkdir(parents=True)
        self.catalog = self.data / "Dev" / "catalog.txt"
        self.catalog.write_bytes(b"synthetic catalogue")
        (self.data / "Dev" / "common" / "caches" / "scripts_env.cache").write_bytes(b"synthetic cache")
        (self.workshop / "Profile").mkdir()
        self.private_profile = self.workshop / "Profile" / "private.txt"
        self.private_profile.write_bytes(b"must not be copied")
        self.study = SimpleNamespace(name="synthetic.xl4", data=b"synthetic study")
        self.study.sha256 = hashlib.sha256(self.study.data).hexdigest()
        self.disk = patch("qualification_runtime.shutil.disk_usage",
                          return_value=SimpleNamespace(free=200 * 1024 ** 3))
        self.disk.start()
        self.addCleanup(self.disk.stop)
        self.control = Mock()
        self.control.request.return_value = True
        self.safe = Mock()
        self.debugger = AgentDebugger(self.home, self.workshop, self.safe, workshop=self.workshop)
        self.debugger._open = Mock()
        self.debugger._call = Mock(side_effect=lambda payload:
            {"isolationProtocol": 1} if payload["action"] == "status" else {"started": True})

    def prepare(self):
        return prepare_runtime(self.home, self.workshop, self.study)

    def target(self, receipt):
        return self.home / "qualification" / receipt["isolationId"]

    def test_preparation_preserves_sources_caches_and_private_profile(self):
        receipt = self.prepare()
        target = self.target(receipt)
        self.assertFalse(receipt["launched"])
        self.assertTrue(receipt["singleUse"])
        self.assertEqual(receipt["dataFiles"], 2)
        self.assertEqual((target / "study.xl4").read_bytes(), self.study.data)
        self.assertEqual((target / "Data" / "Dev" / "catalog.txt").read_bytes(), self.catalog.read_bytes())
        self.assertEqual(list((target / "Profile").iterdir()), [target / "Profile" / "cache"])
        self.assertEqual(self.private_profile.read_bytes(), b"must not be copied")
        self.assertEqual(len(verify_runtime(self.home, self.workshop, receipt["isolationId"], self.study)), 64)

    def test_each_preparation_is_fresh_and_never_overwrites_a_previous_copy(self):
        first = self.prepare()
        (self.target(first) / "study.xl4").write_bytes(b"user working copy")
        second = self.prepare()
        self.assertNotEqual(first["isolationId"], second["isolationId"])
        self.assertEqual((self.target(first) / "study.xl4").read_bytes(), b"user working copy")

    def test_preparation_requires_authorized_study_and_valid_hash(self):
        with self.assertRaises(ValueError):
            prepare_runtime(self.home, self.workshop, None)
        self.study.sha256 = "0" * 64
        with self.assertRaises(ValueError):
            self.prepare()
        self.assertFalse((self.home / "qualification").exists())

    def test_insufficient_space_has_no_copy_side_effect(self):
        with patch("qualification_runtime.shutil.disk_usage", return_value=SimpleNamespace(free=1)):
            with self.assertRaisesRegex(ValueError, "Espace"):
                self.prepare()
        self.assertFalse((self.home / "qualification").exists())

    def test_limits_are_enforced_before_copying(self):
        with patch("qualification_runtime.MAX_BYTES", 1):
            with self.assertRaisesRegex(ValueError, "limite"):
                self.prepare()
        self.assertFalse((self.home / "qualification").exists())

    def test_source_links_are_refused(self):
        alias = self.data / "alias.txt"
        os.link(self.catalog, alias)
        with self.assertRaisesRegex(ValueError, "lié"):
            self.prepare()
        self.assertFalse((self.home / "qualification").exists())

    def test_failed_copy_is_preserved_but_never_ready(self):
        with patch("qualification_runtime.shutil.copyfileobj", side_effect=OSError("synthetic copy failure")):
            with self.assertRaisesRegex(OSError, "synthetic"):
                self.prepare()
        directories = list((self.home / "qualification").iterdir())
        self.assertEqual(len(directories), 1)
        self.assertFalse((directories[0] / "ready.json").exists())

    def test_data_added_removed_or_modified_is_refused(self):
        for mutation in ("added", "removed", "modified"):
            with self.subTest(mutation=mutation):
                receipt = self.prepare()
                copied = self.target(receipt) / "Data" / "Dev" / "catalog.txt"
                if mutation == "added":
                    copied.with_name("extra.txt").write_bytes(b"unexpected")
                elif mutation == "removed":
                    copied.unlink()
                else:
                    copied.write_bytes(b"changed")
                with self.assertRaisesRegex(ValueError, "données"):
                    verify_runtime(self.home, self.workshop, receipt["isolationId"], self.study)

    def test_profile_and_study_changes_are_refused(self):
        for location in ("Profile", "Profile/cache", "study.xl4"):
            with self.subTest(location=location):
                receipt = self.prepare()
                target = self.target(receipt)
                changed = target / location
                if changed.is_dir():
                    changed = changed / "unexpected.txt"
                changed.write_bytes(b"changed")
                with self.assertRaises(ValueError):
                    verify_runtime(self.home, self.workshop, receipt["isolationId"], self.study)

    def test_changed_binary_and_different_study_are_refused(self):
        receipt = self.prepare()
        self.study.sha256 = "0" * 64
        with self.assertRaises(ValueError):
            verify_runtime(self.home, self.workshop, receipt["isolationId"], self.study)
        self.study.sha256 = hashlib.sha256(self.study.data).hexdigest()
        (self.common / "XLPro4.exe").write_bytes(b"new binary")
        with self.assertRaisesRegex(ValueError, "Exécutable"):
            verify_runtime(self.home, self.workshop, receipt["isolationId"], self.study)

    def test_bad_ids_and_consumed_baselines_are_refused(self):
        for value in ("../outside", "A"*32, "", None):
            with self.assertRaises(ValueError):
                verify_runtime(self.home, self.workshop, value, self.study)
        receipt = self.prepare()
        (self.target(receipt) / "launch-consumed").touch()
        with self.assertRaisesRegex(ValueError, "utilisée"):
            verify_runtime(self.home, self.workshop, receipt["isolationId"], self.study)

    def test_prepare_tool_obtains_native_approval_and_never_opens_bridge(self):
        receipt = json.loads(self.debugger.execute({"action":"prepareIsolation"}, self.control, self.study))
        self.assertFalse(receipt["launched"])
        self.control.request.assert_called_once()
        self.safe.assert_called_once()
        self.debugger._open.assert_not_called()
        self.debugger._call.assert_not_called()

    def test_refused_preparation_makes_no_copy(self):
        self.control.request.return_value = False
        with self.assertRaisesRegex(ValueError, "refusée"):
            self.debugger.execute({"action":"prepareIsolation"}, self.control, self.study)
        self.assertFalse((self.home / "qualification").exists())
        self.safe.assert_not_called()

    def test_isolated_launch_is_a_second_approval_with_no_shared_study_copy(self):
        receipt = self.prepare()
        self.debugger._copy_study = Mock()
        result = self.debugger.execute({"action":"launch","useStudy":True,
            "isolationId":receipt["isolationId"]}, self.control, self.study)
        self.assertEqual(json.loads(result), {"started":True})
        self.debugger._copy_study.assert_not_called()
        self.control.request.assert_called_once()
        payload = self.debugger._call.call_args.args[0]
        self.assertEqual(payload["isolationId"], receipt["isolationId"])
        self.assertEqual(len(payload["manifestSha256"]), 64)

    def test_refused_launch_does_not_open_or_consume_environment(self):
        receipt = self.prepare()
        self.control.request.return_value = False
        with self.assertRaisesRegex(ValueError, "refusée"):
            self.debugger.execute({"action":"launch","useStudy":True,
                "isolationId":receipt["isolationId"]}, self.control, self.study)
        self.debugger._open.assert_not_called()
        self.assertFalse((self.target(receipt) / "launch-consumed").exists())

    def test_old_bridge_cannot_silently_launch_the_normal_workshop(self):
        receipt = self.prepare()
        self.debugger._call.return_value = {}
        self.debugger._call.side_effect = None
        with self.assertRaisesRegex(ValueError, "pas en charge"):
            self.debugger.execute({"action":"launch","useStudy":True,
                "isolationId":receipt["isolationId"]}, self.control, self.study)
        self.debugger._call.assert_called_once_with({"action":"status"})

    def test_manifest_changes_during_approval_do_not_replace_the_approved_digest(self):
        receipt = self.prepare()
        ready = self.target(receipt) / "ready.json"
        def change_manifest(*args):
            ready.write_bytes(ready.read_bytes() + b" ")
            return True
        self.control.request.side_effect = change_manifest
        with self.assertRaisesRegex(ValueError, "confirmation"):
            self.debugger.execute({"action":"launch","useStudy":True,
                "isolationId":receipt["isolationId"]}, self.control, self.study)
        self.debugger._open.assert_not_called()
        self.debugger._call.assert_not_called()

    def test_isolation_never_falls_back_to_empty_launch(self):
        receipt = self.prepare()
        with self.assertRaisesRegex(ValueError, "useStudy"):
            self.debugger.execute({"action":"launch","useStudy":False,
                "isolationId":receipt["isolationId"]}, self.control, self.study)
        self.control.request.assert_not_called()
        self.debugger._open.assert_not_called()


unittest.main()
`
  ], {
    cwd: root, encoding: "utf8", windowsHide: true, timeout: 60000,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1", PYTHONPATH: path.join(root, "desktop", "engine") }
  });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stderr, /Ran 18 tests/);
});
