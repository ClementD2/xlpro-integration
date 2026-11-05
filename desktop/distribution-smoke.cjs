"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { _electron: electron } = require("playwright-core");

/** Install the exact evaluation package into an owned temporary destination and qualify its restart without touching a real installation. */
(async () => {
  const root = path.resolve(__dirname, "..");
  const args = process.argv.slice(2);
  assert.ok(args.length === 0 || (args.length === 1 && args[0] === "--hardened"), "Only --hardened is supported.");
  const hardened = args.length === 1;
  const artifact = JSON.parse(fs.readFileSync(path.join(root, "dist", hardened ? "hardened-artifact.json" : "artifact.json"), "utf8"));
  const source = path.dirname(path.join(root, artifact.executable));
  const manifest = JSON.parse(fs.readFileSync(path.join(source, "distribution.json"), "utf8"));
  const destination = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-installed-runtime-"));
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-installed-profile-"));
  const installRoot = path.join(destination, "XLProIntegration");
  let application;
  const start = async () => {
    const env = { ...process.env, XLPRO_EVALUATION_TEST_PROFILE: profile, XLPRO_EVALUATION_TEST_EXAMPLES: "1" };
    delete env.ELECTRON_RUN_AS_NODE;
    application = await electron.launch({
      executablePath: path.join(installRoot, "Versions", manifest.version, "XLPro Integration.exe"), env, timeout: 30000
    });
    const page = await application.firstWindow();
    await page.waitForFunction(() => document.querySelector("#save-status")?.textContent.startsWith("Enregistré sur cet appareil"));
    return page;
  };
  const close = async () => {
    const exited = application.waitForEvent("close", { timeout: 15000 });
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
    await exited; application = null;
  };
  try {
    const installed = spawnSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-File",
      path.join(source, "Install.ps1"), "-PackageDirectory", source, "-InstallRoot", installRoot,
      "-AllowUnsignedEvaluation", "-NoShortcut"], { encoding: "utf8", timeout: 600000 });
    assert.ifError(installed.error);
    assert.equal(installed.status, 0, `${installed.stdout}\n${installed.stderr}`);
    for (const entry of manifest.files) {
      const actual = fs.readFileSync(path.join(installRoot, "Versions", manifest.version, entry.path));
      assert.equal(createHash("sha256").update(actual).digest("hex"), entry.sha256);
    }
    const installedEngine = spawnSync(process.execPath, [path.join(__dirname, "engine-smoke.cjs"),
      path.join(installRoot, "Versions", manifest.version, "resources", "XLProAssistantEngine")],
    { encoding: "utf8", timeout: 120000, windowsHide: true });
    assert.ifError(installedEngine.error);
    assert.equal(installedEngine.status, 0, `${installedEngine.stdout}\n${installedEngine.stderr}`);
    if (hardened) {
      const qualified = spawnSync(process.execPath, [path.join(__dirname, "hardened-smoke.cjs"), "--installed-executable",
        path.join(installRoot, "Versions", manifest.version, "XLPro Integration.exe")],
      { encoding: "utf8", timeout: 180000, windowsHide: true });
      assert.ifError(qualified.error);
      assert.equal(qualified.status, 0, `${qualified.stdout}\n${qualified.stderr}`);
    } else {
      let page = await start();
      await page.locator("#assistant-link").click();
      await page.locator("#atelier-start").click();
      await page.locator("#atelier-connected").waitFor({ state: "visible", timeout: 60000 });
      const text = "Installed runtime - synthetic draft retained after restart.";
      if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
      await page.locator("#report").fill(text);
      await page.waitForFunction(() => document.querySelector("#save-status").textContent.startsWith("Enregistré sur cet appareil"));
      await close();
      page = await start();
      if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
      await page.locator("#report").waitFor();
      assert.equal(await page.locator("#report").inputValue(), text);
      await close();
    }
    const report = { version: manifest.version, verifiedFiles: manifest.files.length,
      installedRuntimeStarted: true, separateProfileRestartRetained: true,
      actualInstalledEngineSdkAndCli: true,
      runtimePolicy: artifact.runtimePolicy, executableSha256: artifact.executableSha256,
      applicationArchiveSha256: artifact.applicationArchiveSha256,
      debuggerInjection: !hardened, defaultProfileOpened: false,
      shortcutCreated: false, signedInstallationQualified: false,
      destination: "Owned temporary installation and profile, removed after qualification." };
    fs.writeFileSync(path.join(root, "desktop-test-results", "distribution.json"), `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (application) {
      const exited = application.waitForEvent("close", { timeout: 15000 });
      await application.evaluate(({ app }) => app.exit(0));
      await exited;
    }
    fs.rmSync(destination, { recursive: true, force: true });
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
