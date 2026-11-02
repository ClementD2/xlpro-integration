"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { OwnedEngine } = require("./owned-engine.cjs");
const { createAtelierClient } = require("./atelier-client.cjs");

(async () => {
  const root = path.resolve(__dirname, "..");
  const assets = process.argv[2] ? path.resolve(process.argv[2]) :
    path.join(root, ".engine-build", "dist", "XLProAssistantEngine");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-frozen-engine-"));
  const executable = path.join(assets, "XLProAssistantEngine.exe");
  const engine = new OwnedEngine({ executable, assets, home });
  const client = createAtelierClient();
  try {
    const sdk = spawnSync(executable, ["--verify-sdk"], { encoding: "utf8", timeout: 60000,
      windowsHide: true, env: { ...process.env, PYTHONUTF8: "1",
        XLPRO_INTEGRATION_ENGINE_HOME: home, XLPRO_INTEGRATION_ENGINE_ASSETS: assets } });
    assert.ifError(sdk.error);
    assert.equal(sdk.status, 0, sdk.stderr);
    const runtime = JSON.parse(sdk.stdout);
    assert.equal(runtime.sdk, "1.0.28");
    assert.match(runtime.cli, /1\.0\.105/);
    assert.match(runtime.transportVersion, /1\.0\.105/);
    assert.equal(typeof runtime.protocol, "number");
    assert.equal(runtime.cloudRequest, false);
    const authentication = await engine.authenticationStatus();
    assert.deepEqual(Object.keys(authentication), ["authenticated"]);
    assert.equal(typeof authentication.authenticated, "boolean");
    const connection = await client.connect(await engine.start());
    assert.equal(connection.state.assistant.available, true);
    assert.equal(connection.state.assistant.busy, false);
    assert.deepEqual(connection.state.assistant.messages, []);
    assert.equal(connection.state.environment.workshopConfigured, false);
    assert.equal(connection.state.repositories, null);
    assert.equal(connection.state.repositoryBusy, false);
    assert.equal(fs.existsSync(path.join(home, "dashboard-session.json")), false);
    const connectionId = connection.connectionId;
    const refreshed = await client.refresh(connectionId);
    assert.equal(refreshed.assistant.available, true);
    await assert.rejects(client.execute({ operation: "scan", connectionId }), /Configure/);
    await assert.rejects(client.execute({ operation: "send", connectionId, text: "Synthetic refusal; never sent.",
      consent: true, allowSources: true, allowData: false, allowStudy: false, agentMode: false,
      includeDiagnostic: false }), /Configure/);
    assert.equal(await engine.stop(), true);
    await assert.rejects(client.refresh(connectionId));
    const second = await client.connect(await engine.start());
    assert.equal(second.state.assistant.available, true);
    assert.deepEqual(second.state.assistant.messages, []);
    assert.equal(await engine.stop(), true);
    console.log(JSON.stringify({ actualFrozenEngine: true, sdkImport: runtime.sdk, unmodifiedCli: runtime.cli,
      privateProfile: true, noWorkshopRead: true, unconfiguredSourceSendRefused: true,
      officialAuthenticationStatusBooleanOnly: true, modelSessionCreated: false,
      gracefulStopAndRestart: true, cloudRequest: false }));
  } finally {
    await engine.stop();
    fs.rmSync(home, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
