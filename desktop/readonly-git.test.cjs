"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

test("Read-only Git owns real Windows descendants and bounds timeout, cancellation and output", () => {
  const root = path.resolve(__dirname, "..");
  const result = spawnSync(path.join(root, ".engine-build", "venv", "Scripts", "python.exe"), [
    "-B", "-c", String.raw`
import ctypes
import hashlib
import json
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch
from readonly_git import _ProcessJob, _run_owned, run_git

class OwnedGit(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(prefix="xlpro-owned-git-")
        self.addCleanup(self.folder.cleanup)
        self.home = Path(self.folder.name)
        self.pid_file = self.home / "child.pid"
        child = "import time; print('child output', flush=True); time.sleep(120)"
        self.launcher = [
            sys.executable, "-c",
            "import subprocess,sys,time,pathlib; "
            f"p=subprocess.Popen([sys.executable,'-c',{child!r}]); "
            f"pathlib.Path({str(self.pid_file)!r}).write_text(str(p.pid)); ",
        ]

    def assert_child_stopped(self):
        pid = int(self.pid_file.read_text())
        api = ctypes.WinDLL("kernel32", use_last_error=True)
        api.OpenProcess.argtypes = [ctypes.c_ulong, ctypes.c_int, ctypes.c_ulong]
        api.OpenProcess.restype = ctypes.c_void_p
        api.WaitForSingleObject.argtypes = [ctypes.c_void_p, ctypes.c_ulong]
        api.CloseHandle.argtypes = [ctypes.c_void_p]
        handle = api.OpenProcess(0x100000, False, pid)
        if handle:
            try:
                self.assertEqual(api.WaitForSingleObject(handle, 2000), 0)
            finally:
                api.CloseHandle(handle)

    def test_launcher_exit_kills_inherited_output_child(self):
        started = time.monotonic()
        result = _run_owned(self.launcher, timeout=5)
        self.assertEqual(result.returncode, 0)
        self.assertLess(time.monotonic() - started, 3)
        self.assert_child_stopped()

    def test_timeout_kills_entire_process_tree(self):
        self.launcher[-1] += "time.sleep(120)"
        started = time.monotonic()
        with self.assertRaises(subprocess.TimeoutExpired):
            _run_owned(self.launcher, timeout=1)
        self.assertLess(time.monotonic() - started, 3)
        self.assert_child_stopped()

    def test_cancellation_kills_entire_process_tree(self):
        self.launcher[-1] += "time.sleep(120)"
        cancelled = threading.Event()
        timer = threading.Timer(1, cancelled.set)
        timer.start()
        try:
            with self.assertRaisesRegex(ValueError, "interrompue"):
                _run_owned(self.launcher, timeout=5, cancelled=cancelled)
        finally:
            timer.cancel()
            timer.join()
        self.assert_child_stopped()

    def test_already_cancelled_search_never_starts_a_process(self):
        cancelled = threading.Event()
        cancelled.set()
        with patch("readonly_git.subprocess.Popen") as create:
            with self.assertRaisesRegex(ValueError, "interrompue"):
                _run_owned(self.launcher, cancelled=cancelled)
            create.assert_not_called()

    def test_output_is_bounded(self):
        with self.assertRaisesRegex(ValueError, "2 Mio"):
            _run_owned([sys.executable, "-c", "print('x'*(3*1024*1024))"], timeout=5)

    def test_exit_code_stdout_stderr_are_preserved(self):
        result = _run_owned([sys.executable, "-c",
            "import sys; print('out'); print('error',file=sys.stderr); sys.exit(7)"])
        self.assertEqual((result.returncode, result.stdout.strip(), result.stderr.strip()),
                         (7, "out", "error"))

    def test_job_assignment_failure_never_runs_the_process(self):
        marker = self.home / "must-not-exist"
        with patch.object(_ProcessJob, "start", side_effect=OSError("synthetic assignment failure")):
            with self.assertRaisesRegex(OSError, "assignment"):
                _run_owned([sys.executable, "-c", f"open({str(marker)!r},'w').close()"])
        self.assertFalse(marker.exists())

    def test_literal_tracked_search_preserves_files_and_index(self):
        run_git(self.home, "init", "-q")
        (self.home / "Sources").mkdir()
        (self.home / "Data").mkdir()
        (self.home / "Sources" / "tracked.cpp").write_text("LeXaN literal.*")
        (self.home / "Data" / "catalog.xml").write_text("LeXaN")
        run_git(self.home, "add", "Sources", "Data")
        (self.home / "Sources" / "untracked.cpp").write_text("LeXaN")
        files = [self.home / ".git" / "index", self.home / "Sources" / "tracked.cpp"]
        before = [hashlib.sha256(file.read_bytes()).hexdigest() for file in files]
        result = run_git(self.home, "grep", "-l", "-i", "-F", "--", "lexan", "--", "Sources")
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout.strip(), "Sources/tracked.cpp")
        result = run_git(self.home, "grep", "-l", "-i", "-F", "--", "literal.*", "--", "Sources")
        self.assertEqual(result.stdout.strip(), "Sources/tracked.cpp")
        result = run_git(self.home, "grep", "-l", "-i", "-F", "--", "absent", "--", "Sources")
        self.assertEqual(result.returncode, 1)
        self.assertEqual(before, [hashlib.sha256(file.read_bytes()).hexdigest() for file in files])

unittest.main(verbosity=1)
`,
  ], {
    cwd: root,
    env: { ...process.env, PYTHONPATH: path.join(root, "desktop", "engine"), PYTHONUTF8: "1" },
    encoding: "utf8", timeout: 60000, windowsHide: true,
  });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
