"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");

function fixture(t, safetyError = null) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-synthetic-bridge-"));
  t.after(() => fs.rmSync(directory, { recursive: true }));
  const home = path.join(directory, "engine"), workshop = path.join(directory, "workshop");
  const common = path.join(workshop, "bin", "debug", "Common");
  fs.mkdirSync(common, { recursive: true });
  fs.writeFileSync(path.join(common, "XLPro4.exe"), "synthetic binary; never executed");
  fs.writeFileSync(path.join(common, "XLPro4.pdb"), "synthetic symbols");
  fs.writeFileSync(path.join(workshop, "LocalSafety.ps1"), "synthetic guard; never executed");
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
    "node:child_process": { execFile: (...args) => args.at(-1)(safetyError, "", "safety refused") }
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
  return { home, workshop, common, launches, call };
}

test("the guarded bridge launches the selected executable without forcing Data or profile roots", async t => {
  const f = fixture(t);
  const status = await f.call({ action: "status" });
  assert.equal(status.result.sessionActive, false);
  assert.equal("isolationProtocol" in status.result, false);

  const result = await f.call({ action: "launch", study: false });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(f.launches.length, 1);
  const launch = f.launches[0];
  assert.equal(launch.program, path.join(f.common, "XLPro4.exe"));
  assert.equal(launch.cwd, f.common);
  assert.equal(JSON.stringify(launch.args), JSON.stringify([
    "--no-recover", "--no-console", "--disable-analytics"
  ]));
  assert.equal(launch.environment.some(item =>
    ["XLPRO4_SETTINGS_DATAFOLDER", "XLPRO4_LOCAL_PROFILE_ROOT"].includes(item.name)), false);
  assert.equal(launch.environment.find(item => item.name === "QML_DISK_CACHE_PATH").value,
    path.join(f.workshop, "Profile", "cache"));
  assert.equal(launch.symbolOptions.cachePath, path.join(f.workshop, "Profile", "cache", "symbols"));
});

test("an authorized study launch uses only its managed copy", async t => {
  const f = fixture(t);
  const study = path.join(f.home, "debug-study", "study.xl4");
  fs.mkdirSync(path.dirname(study), { recursive: true });
  fs.writeFileSync(study, "synthetic study");

  const result = await f.call({ action: "launch", study: true });
  assert.equal(result.status, 200, JSON.stringify(result));
  assert.equal(f.launches[0].args.at(-1), study);
});

test("the bridge refuses launch when the workshop safety guard fails", async t => {
  const f = fixture(t, new Error("safety guard failed"));
  const result = await f.call({ action: "launch", study: false });
  assert.equal(result.status, 409);
  assert.match(result.error, /Workshop safety check refused launch/);
  assert.equal(f.launches.length, 0);
});
