"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");

function bridgeFixture(customRequest = async () => undefined) {
  const handlers = {};
  let descriptor;
  const session = { name: "XLPro4 workshop agent", type: "cppvsdbg", customRequest };
  const vscode = {
    workspace: { getConfiguration: () => ({ get: key => ({
      engineHome: "C:\\synthetic\\home", workshop: "C:\\synthetic\\Build\\LocalDev",
      sourcesRoot: "C:\\synthetic"
    })[key] }) },
    debug: {
      registerDebugAdapterTrackerFactory: (type, factory) => { handlers.factory = factory; },
      onDidStartDebugSession: callback => { handlers.start = callback; },
      onDidTerminateDebugSession: callback => { handlers.terminate = callback; }
    }
  };
  const server = {
    address: () => ({ port: 43210 }), listen: (port, host, callback) => callback(), close() {}
  };
  const modules = {
    vscode,
    "node:fs": { existsSync: () => false, writeFileSync: (file, value) => { descriptor = JSON.parse(value); } },
    "node:http": { createServer: callback => { handlers.request = callback; return server; } }
  };
  const sandbox = { exports: {}, require: name => modules[name] || require(name), process, Buffer, setTimeout, clearTimeout };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "engine", "AgentDebugger", "extension.js"), "utf8"), sandbox);
  sandbox.exports.activate({ subscriptions: [] });
  const tracker = handlers.factory.createDebugAdapterTracker(session);
  const requestAction = payload => new Promise(resolve => {
    const request = new EventEmitter();
    Object.assign(request, {
      method: "POST", url: "/debug", setTimeout() {},
      headers: { host: "127.0.0.1:43210", authorization: `Bearer ${descriptor.token}` }
    });
    let code;
    handlers.request(request, {
      writeHead: value => { code = value; },
      end: body => resolve({ code, body: JSON.parse(body) })
    });
    request.emit("data", Buffer.from(JSON.stringify(payload)));
    request.emit("end");
  });
  return {
    tracker, requestAction,
    snapshot: async () => {
      const response = await requestAction({ action: "status" });
      assert.equal(response.code, 200);
      return response.body.result;
    },
    start: () => handlers.start(session),
    stop: () => tracker.onDidSendMessage({ type: "event", event: "stopped", body: { threadId: 123, reason: "entry" } }),
    terminate: () => handlers.terminate(session),
    otherTermination: () => handlers.terminate({ name: "unrelated", type: "cppvsdbg" })
  };
}

for (const action of ["pause", "continue", "next", "stepIn", "stepOut"]) {
  test(`a bodyless DAP ${action} acknowledgement preserves observed status without serialization failure`, async () => {
    const fixture = bridgeFixture();
    fixture.start();
    const response = await fixture.requestAction({ action, arguments: {} });
    assert.equal(response.code, 200);
    assert.equal(response.body.result.acknowledged, true);
    assert.equal(response.body.result.action, action);
    assert.equal(response.body.result.status.stopped, false);
    assert.equal(response.body.result.status.reason, null);
  });
}

test("a missing debugger read result is an explicit error, not an empty success", async () => {
  const fixture = bridgeFixture();
  fixture.start();
  const response = await fixture.requestAction({ action: "threads", arguments: {} });
  assert.equal(response.code, 409);
  assert.match(response.body.error, /returned no result/);
});

for (const transition of ["continued", "exited", "adapterExit", "terminated"]) {
  test(`the real debugger bridge clears stop metadata after ${transition}`, async () => {
    const fixture = bridgeFixture();
    assert.equal((await fixture.snapshot()).reason, null);
    fixture.start();
    fixture.stop();
    const paused = await fixture.snapshot();
    assert.equal(paused.stopped, true);
    assert.equal(paused.threadId, 123);
    assert.equal(paused.reason, "entry");
    fixture.otherTermination();
    assert.equal((await fixture.snapshot()).reason, "entry");
    if (transition === "adapterExit") fixture.tracker.onExit(0);
    else if (transition === "terminated") fixture.terminate();
    else fixture.tracker.onDidSendMessage({ type: "event", event: transition, body: { exitCode: 0 } });
    const result = await fixture.snapshot();
    assert.equal(result.stopped, false);
    assert.equal(result.threadId, null);
    assert.equal(result.reason, null);
    assert.equal(result.running, transition === "continued");
    assert.equal(result.sessionActive, transition !== "terminated");
  });
}
