"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");

function fixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-synthetic-bridge-"));
  t.after(() => fs.rmSync(directory, { recursive: true }));
  const home = path.join(directory, "engine"), workshop = path.join(directory, "workshop");
  const common = path.join(workshop, "bin", "debug", "Common");
  const id = "a".repeat(32), base = path.join(home, "qualification", id);
  fs.mkdirSync(common, { recursive: true });
  fs.mkdirSync(path.join(base, "Data", "Dev"), { recursive: true });
  fs.mkdirSync(path.join(base, "Profile", "cache"), { recursive: true });
  fs.writeFileSync(path.join(common, "XLPro4.exe"), "synthetic binary; never executed");
  fs.writeFileSync(path.join(common, "XLPro4.pdb"), "synthetic symbols");
  fs.writeFileSync(path.join(base, "Data", "Dev", "catalog.txt"), "synthetic catalogue");
  fs.writeFileSync(path.join(base, "study.xl4"), "synthetic study");
  fs.writeFileSync(path.join(workshop, "LocalSafety.ps1"), "synthetic guard; never executed");
  const identity = file => {
    const bytes = fs.readFileSync(file);
    return { bytes: bytes.length, sha256: crypto.createHash("sha256").update(bytes).digest("hex") };
  };
  const manifest = {
    format: "xlpro-qualification-v1", id, workshop,
    binary: identity(path.join(common, "XLPro4.exe")),
    symbols: identity(path.join(common, "XLPro4.pdb")),
    study: identity(path.join(base, "study.xl4")),
    files: [{ path: "Dev/catalog.txt", ...identity(path.join(base, "Data", "Dev", "catalog.txt")) }]
  };
  fs.writeFileSync(path.join(base, "ready.json"), JSON.stringify(manifest));
  const payload = {
    action: "launch", study: true, isolationId: id,
    manifestSha256: identity(path.join(base, "ready.json")).sha256
  };
  const handlers = {}, launches = [];
  const vscode = {
    workspace: {
      getConfiguration: () => ({ get: key => ({ engineHome: home, workshop, sourcesRoot: directory })[key] }),
      workspaceFolders: [{ uri: { fsPath: directory } }]
    },
    debug: {
      registerDebugAdapterTrackerFactory() {}, onDidStartDebugSession() {}, onDidTerminateDebugSession() {},
      startDebugging: async (folder, configuration) => { launches.push(configuration); return true; }
    }
  };
  const server = { address: () => ({ port: 43210 }), listen: (port, host, callback) => callback(), close() {} };
  const modules = {
    vscode, "node:fs": fs,
    "node:http": { createServer: callback => { handlers.request = callback; return server; } },
    "node:child_process": { execFile: (...args) => args.at(-1)(null, "", "") }
  };
  const sandbox = { exports: {}, require: name => modules[name] || require(name), process, Buffer, setTimeout, clearTimeout };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "engine", "AgentDebugger", "extension.js"), "utf8"), sandbox);
  sandbox.exports.activate({ subscriptions: [] });
  const descriptor = JSON.parse(fs.readFileSync(path.join(home, "agent-debugger-session.json")));
  const call = input => new Promise(resolve => {
    const request = new EventEmitter();
    Object.assign(request, {
      method: "POST", url: "/debug", setTimeout() {},
      headers: { host: "127.0.0.1:43210", authorization: `Bearer ${descriptor.token}` }
    });
    let status;
    handlers.request(request, { writeHead: code => { status = code; }, end: body => resolve({ status, ...JSON.parse(body) }) });
    request.emit("data", Buffer.from(JSON.stringify(input)));
    request.emit("end");
  });
  return { base, home, workshop, common, payload, launches, call };
}

test("the actual bridge launches only the verified qualification paths and consumes them once", async t => {
  const f = fixture(t);
  assert.equal((await f.call({ action: "status" })).result.isolationProtocol, 1);
  assert.equal((await f.call(f.payload)).status, 200);
  assert.equal(f.launches.length, 1);
  const launch = f.launches[0];
  assert.equal(launch.program, path.join(f.common, "XLPro4.exe"));
  assert.equal(launch.args.at(-1), path.join(f.base, "study.xl4"));
  for (const [name, relative] of [
    ["XLPRO4_SETTINGS_DATAFOLDER", "Data"], ["XLPRO4_LOCAL_PROFILE_ROOT", "Profile"],
    ["QML_DISK_CACHE_PATH", path.join("Profile", "cache")]
  ]) assert.equal(launch.environment.find(item => item.name === name).value, path.join(f.base, relative));
  assert.equal(launch.symbolOptions.cachePath, path.join(f.base, "Profile", "cache", "symbols"));
  assert.equal((await f.call(f.payload)).status, 409);
  assert.equal(f.launches.length, 1);
});

for (const mutation of ["manifest", "data", "extraData", "profile", "study", "binary", "pathTraversal", "hardLink", "dataJunction"]) {
  test(`the actual bridge refuses ${mutation} without launching`, async t => {
    const f = fixture(t);
    if (mutation === "manifest") fs.appendFileSync(path.join(f.base, "ready.json"), " ");
    else if (mutation === "data") fs.writeFileSync(path.join(f.base, "Data", "Dev", "catalog.txt"), "changed");
    else if (mutation === "extraData") fs.writeFileSync(path.join(f.base, "Data", "unexpected.txt"), "extra");
    else if (mutation === "profile") fs.writeFileSync(path.join(f.base, "Profile", "unexpected.txt"), "extra");
    else if (mutation === "study") fs.writeFileSync(path.join(f.base, "study.xl4"), "changed");
    else if (mutation === "binary") fs.writeFileSync(path.join(f.common, "XLPro4.exe"), "changed");
    else if (mutation === "pathTraversal") f.payload.isolationId = "..\\outside";
    else if (mutation === "hardLink") fs.linkSync(path.join(f.base, "Data", "Dev", "catalog.txt"), path.join(f.home, "linked.txt"));
    else fs.symlinkSync(f.common, path.join(f.base, "Data", "linked"), process.platform === "win32" ? "junction" : "dir");
    const result = await f.call(f.payload);
    assert.equal(result.status, 409, JSON.stringify(result));
    assert.equal(f.launches.length, 0);
    assert.equal(fs.existsSync(path.join(f.base, "launch-consumed")), false);
  });
}

test("the ordinary bridge launch preserves its existing workshop paths", async t => {
  const f = fixture(t);
  const result = await f.call({ action: "launch", study: false });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(f.launches[0].environment.find(item => item.name === "XLPRO4_SETTINGS_DATAFOLDER").value,
    path.join(f.workshop, "Data"));
  assert.equal(fs.existsSync(path.join(f.base, "launch-consumed")), false);
});
