"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { createHash } = require("node:crypto");
const { getCurrentFuseWire, FuseV1Options, FuseState } = require("@electron/fuses");
const asar = require("@electron/asar");
const { openStore } = require("./store.cjs");

const root = path.resolve(__dirname, "..");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

async function unusedPort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function isListening(port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    socket.setTimeout(1000);
    socket.once("connect", () => { socket.destroy(); resolve(true); });
    socket.once("error", error => {
      socket.destroy();
      if (error.code === "ECONNREFUSED") resolve(false);
      else reject(error);
    });
    socket.once("timeout", () => { socket.destroy(); reject(new Error("Debug-port probe timed out.")); });
  });
}

/** Qualify the exact inspect-disabled executable without injecting a debugger or opening the default profile. */
(async () => {
  const args = process.argv.slice(2);
  assert.ok(args.length === 0 || (args.length === 2 && args[0] === "--installed-executable"),
    "Only an explicit installed-test executable is supported.");
  const artifact = JSON.parse(fs.readFileSync(path.join(root, "dist", "hardened-artifact.json"), "utf8"));
  const executable = args.length ? args[1] : path.join(root, artifact.executable);
  if (args.length) {
    const relative = path.relative(os.tmpdir(), executable);
    assert.ok(path.isAbsolute(executable) && !path.isAbsolute(relative) && !relative.startsWith("..") &&
      relative.split(path.sep)[0].startsWith("xlpro-evaluation-test-installed-runtime-"),
    "Installed qualification is restricted to its owned temporary runtime.");
  }
  const archive = path.join(path.dirname(executable), "resources", "app.asar");
  assert.equal(artifact.runtimePolicy, "hardened");
  assert.equal(digest(fs.readFileSync(executable)), artifact.executableSha256);
  assert.equal(digest(fs.readFileSync(archive)), artifact.applicationArchiveSha256);
  const metadata = JSON.parse(asar.extractFile(archive, "package.json"));
  assert.equal(metadata.xlproRuntimePolicy, "hardened");
  assert.equal(metadata.version, artifact.version);
  const fuses = await getCurrentFuseWire(executable);
  for (const option of [FuseV1Options.RunAsNode, FuseV1Options.EnableNodeOptionsEnvironmentVariable,
    FuseV1Options.EnableNodeCliInspectArguments, FuseV1Options.GrantFileProtocolExtraPrivileges]) {
    assert.equal(fuses[option], FuseState.DISABLE);
  }
  for (const option of [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, FuseV1Options.OnlyLoadAppFromAsar]) {
    assert.equal(fuses[option], FuseState.ENABLE);
  }
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-hardened-"));
  const freshProfile = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-hardened-fresh-"));
  const filename = path.join(profile, "evaluation.sqlite");
  let store = openStore(filename, { examples: false });
  const initial = store.load();
  initial.snapshot.drafts = [["demo-envelope", "Synthetic retained draft for inspect-disabled restart."]];
  const seeded = store.save(initial.snapshot, initial.revision);
  store.close();
  let child;
  let exited;
  let stderr = "";
  const status = command => {
    const result = spawnSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
      `$ErrorActionPreference='Stop'; $p=Get-Process -Id ${child.pid}; ${command}`],
    { encoding: "utf8", windowsHide: true, timeout: 10000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const directory = attempt < 2 ? profile : freshProfile;
      const inspector = await unusedPort();
      const debugging = await unusedPort();
      const env = { ...process.env, XLPRO_EVALUATION_TEST_PROFILE: directory,
        XLPRO_EVALUATION_TEST_EXAMPLES: "1",
        NODE_OPTIONS: "--inspect=127.0.0.1:1" };
      delete env.ELECTRON_RUN_AS_NODE;
      child = spawn(executable, [`--inspect=127.0.0.1:${inspector}`, `--remote-debugging-port=${debugging}`],
        { env, windowsHide: false, stdio: ["ignore", "ignore", "pipe"] });
      exited = once(child, "exit");
      child.stderr.on("data", bytes => { stderr = (stderr + bytes.toString("utf8")).slice(-12000); });
      const deadline = Date.now() + 30000;
      while (true) {
        assert.equal(child.exitCode, null, stderr);
        if (status("$p.Refresh(); [Console]::Write($p.MainWindowHandle.ToInt64())") !== "0") break;
        assert.ok(Date.now() < deadline, "The inspect-disabled application did not show a window.");
        await delay(300);
      }
      await delay(1200);
      assert.equal(await isListening(inspector), false, "Node inspector must not listen.");
      assert.equal(await isListening(debugging), false, "Chromium remote debugging must not listen.");
      assert.equal(fs.existsSync(path.join(directory, "DevToolsActivePort")), false);
      assert.equal(status("[Console]::Write($p.CloseMainWindow())"), "True");
      const timeout = setTimeout(() => child.kill(), 15000);
      let exit;
      try { exit = await exited; }
      finally { clearTimeout(timeout); }
      assert.equal(exit[0], 0, stderr);
      child = null;
      store = openStore(path.join(directory, "evaluation.sqlite"));
      try {
        const actual = store.load();
        if (attempt < 2) {
          assert.deepEqual(actual.snapshot, seeded.snapshot);
          assert.equal(actual.revision, seeded.revision);
        } else {
          assert.equal(actual.snapshot.workspace.seq, 0);
          assert.deepEqual(actual.snapshot.workspace.projects, []);
          assert.deepEqual(actual.snapshot.meeting.outcomes, []);
        }
      } finally { store.close(); }
    }
    const report = { version: artifact.version, executableSha256: artifact.executableSha256,
      applicationArchiveSha256: artifact.applicationArchiveSha256,
      runtimePolicy: "hardened", nodeInspectorRefused: true, chromiumRemoteDebuggingRefused: true,
      nodeOptionsIgnored: true, nativeWindowStarted: true, gracefulCloseAndRestart: true,
      syntheticProfilePreserved: true, debuggerInjection: false, defaultProfileOpened: false,
      freshProfileWithoutExamples: true, testExampleOptInIgnored: true, installedRuntime: args.length > 0,
      signed: false, productionApproved: false };
    fs.writeFileSync(path.join(root, "desktop-test-results", args.length ? "hardened-installed.json" : "hardened.json"),
      `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (child) {
      child.kill();
      await exited;
    }
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(freshProfile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
