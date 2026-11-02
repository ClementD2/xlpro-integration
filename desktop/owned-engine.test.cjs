"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { once, EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const childProcess = require("node:child_process");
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

function loginFixture(t, timeout = 5000) {
  const home = temporary(), children = [];
  fs.mkdirSync(path.join(home, "copilot"));
  fs.writeFileSync(path.join(home, "copilot", "copilot.exe"), "synthetic; never executed");
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  t.mock.method(childProcess, "spawn", (executable, args, options) => {
    const child = new EventEmitter();
    child.stdout = new PassThrough(); child.stderr = new PassThrough();
    child.pid = 1;
    child.kill = () => { child.killed = true; queueMicrotask(() => child.emit("close", null)); };
    children.push({ child, executable, args, options });
    return child;
  });
  return { engine: new OwnedEngine({ executable: process.execPath, assets: home, home, timeout }), children };
}

test("quick login completion requires official status; duplicate login and stopping remain refused during its check", async t => {
  const { engine, children } = loginFixture(t);
  const pending = engine.login();
  assert.equal(children.length, 1);
  assert.match(children[0].executable, /powershell\.exe$/i);
  assert.equal(children[0].options.env.XLPRO_INTEGRATION_LOGIN_CLI, path.join(engine.assets, "copilot", "copilot.exe"));
  await assert.rejects(engine.login(), { code: "ENGINE_LOGIN_BUSY" });
  assert.equal(await engine.stop(), false);
  children[0].child.emit("exit", 0);
  assert.equal(children.length, 2);
  assert.equal(children[1].executable, process.execPath);
  assert.deepEqual(children[1].args, ["--auth-status"]);
  assert.equal(children[1].options.cwd, engine.home);
  assert.equal(children[1].options.env.XLPRO_INTEGRATION_ENGINE_HOME, engine.home);
  await assert.rejects(engine.login(), { code: "ENGINE_LOGIN_BUSY" });
  assert.equal(await engine.stop(), false);
  children[1].child.emit("exit", 0);
  assert.notEqual(engine.loginChild, null, "exit alone does not establish a complete response");
  children[1].child.stdout.end('{"authenticated":true}\n');
  children[1].child.emit("close", 0);
  assert.deepEqual(await pending, { authenticated: true });
  assert.equal(engine.loginChild, null);
  assert.equal(await engine.stop(), true);
});

for (const code of [23, null]) test(`login exit ${code} is a failure and never starts a status query`, async t => {
  const { engine, children } = loginFixture(t);
  const pending = engine.login();
  const rejected = assert.rejects(pending, { code: "ENGINE_LOGIN_FAILED" });
  children[0].child.emit("exit", code);
  await rejected;
  assert.equal(children.length, 1);
  assert.equal(engine.loginChild, null);
});

test("a login spawn error cannot turn a later exit event into success or a second probe", async t => {
  const { engine, children } = loginFixture(t);
  const pending = engine.login();
  const rejected = assert.rejects(pending, { code: "ENGINE_LOGIN_FAILED" });
  children[0].child.emit("error", new Error("synthetic spawn error"));
  children[0].child.emit("exit", 0);
  await rejected;
  assert.equal(children.length, 1);
  assert.equal(engine.loginChild, null);
});

for (const [label, output, exit, expected] of [
  ["unauthenticated", '{"authenticated":false}', 0, "ENGINE_LOGIN_REQUIRED"],
  ["invalid JSON", "not-json", 0, "ENGINE_AUTH_CHECK_FAILED"],
  ["missing status", "{}", 0, "ENGINE_AUTH_CHECK_FAILED"],
  ["non-boolean status", '{"authenticated":"true"}', 0, "ENGINE_AUTH_CHECK_FAILED"],
  ["unexpected identity fields", '{"authenticated":true,"account":"synthetic"}', 0, "ENGINE_AUTH_CHECK_FAILED"],
  ["failed helper", '{"authenticated":true}', 7, "ENGINE_AUTH_CHECK_FAILED"],
  ["signalled helper", '{"authenticated":true}', null, "ENGINE_AUTH_CHECK_FAILED"],
  ["oversized response", "x".repeat(4097), 0, "ENGINE_AUTH_CHECK_FAILED"]
]) test(`a ${label} response never becomes a successful login`, async t => {
  const { engine, children } = loginFixture(t);
  const pending = engine.login();
  const rejected = assert.rejects(pending, { code: expected });
  children[0].child.emit("exit", 0);
  children[1].child.stdout.end(output);
  children[1].child.emit("close", exit);
  await rejected;
  assert.equal(engine.loginChild, null);
});

test("a status spawn error is explicit and releases the login lock", async t => {
  const { engine, children } = loginFixture(t);
  const pending = engine.login();
  const rejected = assert.rejects(pending, { code: "ENGINE_AUTH_CHECK_FAILED" });
  children[0].child.emit("exit", 0);
  children[1].child.emit("error", new Error("synthetic helper error"));
  await rejected;
  assert.equal(engine.loginChild, null);
});

test("a hung status helper is bounded and only that owned helper is stopped", async t => {
  const { engine, children } = loginFixture(t, 20);
  const pending = engine.login();
  const rejected = assert.rejects(pending, { code: "ENGINE_AUTH_CHECK_FAILED" });
  children[0].child.emit("exit", 0);
  await rejected;
  assert.equal(children[1].child.killed, true);
  assert.equal(children[0].child.killed, undefined);
  assert.equal(engine.loginChild, null);
});
