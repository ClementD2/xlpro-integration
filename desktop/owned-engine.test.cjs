"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once } = require("node:events");
const { OwnedEngine } = require("./owned-engine.cjs");

const temporary = () => fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-engine-unit-"));
test("the owned child is reused, reports busy without being killed and exits only on its own pipe", async () => {
  const home = temporary();
  const source = `console.log(JSON.stringify({event:"ready",descriptor:{url:"http://127.0.0.1:12345/#${"x".repeat(43)}"}}));
let busy=true;process.stdin.setEncoding("utf8");process.stdin.on("data",line=>{
if(busy){busy=false;console.log(JSON.stringify({event:"busy"}));}else process.exit(0);
});`;
  const engine = new OwnedEngine({ executable: process.execPath, assets: home, home, arguments: ["-e", source], timeout: 5000 });
  try {
    const first = await engine.start(), pid = engine.child.pid;
    assert.deepEqual(await engine.start(), first);
    assert.equal(engine.child.pid, pid);
    assert.equal(await engine.stop(), false);
    assert.equal(engine.child.pid, pid);
    assert.equal(await engine.stop(), true);
    assert.equal(engine.child, null);
    assert.equal(engine.descriptor, null);
  } finally {
    if (engine.child) { const exited = once(engine.child, "exit"); engine.child.kill(); await exited; }
    fs.rmSync(home, { recursive: true, force: true });
  }
});
test("configuration requires an explicitly selected workshop and is stored only in private engine state", async () => {
  const folder = temporary(), home = path.join(folder, "state");
  const engine = new OwnedEngine({ executable: process.execPath, assets: folder, home });
  try {
    assert.throws(() => engine.configure(folder), { code: "INVALID_WORKSHOP" });
    const workshop = path.join(folder, "worktree", "Build", "LocalDev");
    fs.mkdirSync(path.join(workshop, "Data"), { recursive: true });
    fs.mkdirSync(path.join(folder, "worktree", "Sources"));
    for (const name of ["Develop.ps1", "LocalSafety.ps1", "BuildDriver.cmd"]) fs.writeFileSync(path.join(workshop, name), "synthetic");
    engine.configure(workshop);
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, "workshop.json"))), { workshop });
    fs.unlinkSync(path.join(workshop, "Develop.ps1"));
    assert.throws(() => engine.configure(workshop), { code: "INVALID_WORKSHOP" });
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(home, "workshop.json"))), { workshop });
  } finally { fs.rmSync(folder, { recursive: true, force: true }); }
});
test("a missing runtime produces an explicit error, never a healthy connection", async () => {
  const home = temporary();
  const engine = new OwnedEngine({ executable: path.join(home, "missing.exe"), assets: home, home });
  try {
    await assert.rejects(engine.start(), { code: "ENGINE_NOT_INSTALLED" });
    assert.equal(engine.child, null);
    assert.equal(engine.descriptor, null);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
