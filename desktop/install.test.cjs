"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { spawnSync } = require("node:child_process");

test("per-user staged installation rejects untrusted, changed, linked and escaping packages while retaining prior versions and separate data",
  { skip: process.platform !== "win32" }, () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-installer-"));
    const source = path.join(directory, "package"), target = path.join(directory, "XLProIntegration");
    const profile = path.join(directory, "separate-profile.sqlite");
    fs.mkdirSync(source);
    fs.writeFileSync(profile, "Synthetic user data must not be modified");
    fs.writeFileSync(path.join(source, "XLPro Integration.exe"), "Synthetic inert file, never executed");
    fs.writeFileSync(path.join(source, "runtime.txt"), "Runtime version one");
    fs.writeFileSync(path.join(source, "GMT+1"), "Synthetic timezone asset");
    const manifest = version => ({
      format: "xlpro-integration-distribution", purpose: "evaluation", version,
      files: ["XLPro Integration.exe", "runtime.txt", "GMT+1"].map(filename => ({ path: filename,
        sha256: createHash("sha256").update(fs.readFileSync(path.join(source, filename))).digest("hex") }))
    });
    const write = data => fs.writeFileSync(path.join(source, "distribution.json"), JSON.stringify(data));
    const invoke = (args = [], installRoot = target) => {
      const result = spawnSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File",
        path.join(__dirname, "install.ps1"), "-PackageDirectory", source, "-InstallRoot", installRoot,
        "-NoShortcut", ...args], { encoding: "utf8", timeout: 15000 });
      assert.ifError(result.error);
      return result;
    };
    try {
      write(manifest("0.14.0"));
      let result = invoke();
      assert.notEqual(result.status, 0, "Unsigned installation requires a distinct explicit choice.");
      assert.ok(!fs.existsSync(target));
      result = invoke(["-AllowUnsignedEvaluation"]);
      assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
      const old = path.join(target, "Versions", "0.14.0", "runtime.txt");
      assert.equal(fs.readFileSync(old, "utf8"), "Runtime version one");
      assert.equal(fs.readFileSync(path.join(target, "Versions", "0.14.0", "GMT+1"), "utf8"), "Synthetic timezone asset");
      assert.notEqual(invoke(["-AllowUnsignedEvaluation"]).status, 0, "An existing version is never overwritten.");
      fs.writeFileSync(path.join(source, "runtime.txt"), "Runtime version two");
      write(manifest("0.15.0"));
      result = invoke(["-AllowUnsignedEvaluation"]);
      assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
      assert.equal(fs.readFileSync(path.join(target, "Versions", "0.15.0", "runtime.txt"), "utf8"), "Runtime version two");
      assert.equal(fs.readFileSync(old, "utf8"), "Runtime version one");
      assert.equal(fs.readFileSync(profile, "utf8"), "Synthetic user data must not be modified");
      const next = manifest("0.16.0");
      write(next); fs.appendFileSync(path.join(source, "runtime.txt"), " tampered");
      assert.notEqual(invoke(["-AllowUnsignedEvaluation"]).status, 0);
      assert.ok(!fs.existsSync(path.join(target, "Versions", "0.16.0")));
      next.files[0].path = ".. \\outside.txt"; write(next);
      assert.notEqual(invoke(["-AllowUnsignedEvaluation"]).status, 0);
      write(manifest("0.16.0"));
      const unrelated = path.join(directory, "unrelated");
      fs.mkdirSync(unrelated);
      fs.renameSync(path.join(target, "Versions"), path.join(directory, "preserved-versions"));
      fs.symlinkSync(unrelated, path.join(target, "Versions"), "junction");
      assert.notEqual(invoke(["-AllowUnsignedEvaluation"]).status, 0);
      assert.deepEqual(fs.readdirSync(unrelated), []);
      assert.equal(fs.readFileSync(profile, "utf8"), "Synthetic user data must not be modified");
    } finally { fs.rmSync(directory, { recursive: true, force: true }); }
  });
