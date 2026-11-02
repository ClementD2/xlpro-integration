"use strict";

const fs = require("node:fs");
const path = require("node:path");
const childProcess = require("node:child_process");
const { AtelierError } = require("./atelier-client.cjs");

function plainPath(filename) {
  if (typeof filename !== "string" || !path.isAbsolute(filename)) throw new AtelierError("INVALID_ENGINE_PATH");
  for (let current = filename; ; current = path.dirname(current)) {
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) throw new AtelierError("LINKED_ENGINE_PATH");
    if (path.dirname(current) === current) break;
  }
  return filename;
}

class OwnedEngine {
  constructor({ executable, assets, home, arguments: args = ["--embedded"], timeout = 30000 }) {
    this.executable = executable;
    this.assets = assets;
    this.home = home;
    this.arguments = args;
    this.timeout = timeout;
    this.child = null;
    this.descriptor = null;
    this.starting = null;
    this.stopping = null;
    this.loginChild = null;
  }

  start() {
    if (this.starting) return this.starting;
    if (this.child && this.descriptor) return Promise.resolve(Buffer.from(JSON.stringify(this.descriptor)));
    if (this.child) return Promise.reject(new AtelierError("ENGINE_NOT_READY"));
    this.starting = this.launch().finally(() => { this.starting = null; });
    return this.starting;
  }

  launch() {
    return new Promise((resolve, reject) => {
      try {
        plainPath(this.executable); plainPath(this.assets); plainPath(this.home);
        fs.mkdirSync(this.home, { recursive: true });
        if (!fs.statSync(this.executable).isFile()) throw new AtelierError("ENGINE_NOT_INSTALLED");
      } catch (error) {
        reject(error instanceof AtelierError ? error : new AtelierError("ENGINE_NOT_INSTALLED"));
        return;
      }
      const child = childProcess.spawn(this.executable, this.arguments, {
        cwd: this.home, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, PYTHONUTF8: "1",
          XLPRO_INTEGRATION_ENGINE_HOME: this.home, XLPRO_INTEGRATION_ENGINE_ASSETS: this.assets }
      });
      this.child = child;
      let buffer = "", ready = false, settled = false;
      const fail = code => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        reject(new AtelierError(code));
        if (!ready && child.pid) child.kill();
      };
      const timer = setTimeout(() => fail("ENGINE_START_TIMEOUT"), this.timeout);
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", chunk => {
        buffer += chunk;
        if (buffer.length > 16384) { if (!ready) fail("INVALID_ENGINE_RESPONSE"); buffer = ""; return; }
        let boundary;
        while ((boundary = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, boundary); buffer = buffer.slice(boundary + 1);
          let message;
          try { message = JSON.parse(line); } catch { if (!ready) fail("INVALID_ENGINE_RESPONSE"); continue; }
          if (message?.event === "busy") { this.stopResult?.(false); continue; }
          if (message?.event === "fatal") { fail(message.code === "ENGINE_ALREADY_RUNNING" ? message.code : "ENGINE_START_FAILED"); continue; }
          if (message?.event !== "ready" || ready || settled ||
              !message.descriptor || Object.keys(message.descriptor).join(",") !== "url" ||
              !/^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/#[A-Za-z0-9_-]{43}$/.test(message.descriptor.url)) {
            if (!ready) fail("INVALID_ENGINE_RESPONSE");
            continue;
          }
          ready = true; settled = true; clearTimeout(timer);
          this.descriptor = message.descriptor;
          resolve(Buffer.from(JSON.stringify(this.descriptor)));
        }
      });
      // Stderr is deliberately not copied to the renderer or an unbounded activity log.
      child.stderr.resume();
      child.stdin.on("error", () => { this.stopFailure?.(new AtelierError("ENGINE_STOP_FAILED")); });
      child.on("error", () => fail("ENGINE_START_FAILED"));
      child.on("exit", () => {
        clearTimeout(timer);
        if (this.child === child) { this.child = null; this.descriptor = null; }
        if (!settled) { settled = true; reject(new AtelierError("ENGINE_START_FAILED")); }
        this.stopResult?.(true);
      });
    });
  }

  async stop() {
    if (this.loginChild) return false;
    if (this.starting) await this.starting;
    if (!this.child) return true;
    if (this.stopping) return this.stopping;
    this.stopping = new Promise((resolve, reject) => {
      const timer = setTimeout(() => finish(null, new AtelierError("ENGINE_STOP_TIMEOUT")), this.timeout);
      const finish = (result, error) => {
        clearTimeout(timer);
        this.stopResult = null; this.stopFailure = null;
        if (error) reject(error); else resolve(result);
      };
      this.stopResult = result => finish(result);
      this.stopFailure = error => finish(null, error);
      this.child.stdin.write("stop\n");
    }).finally(() => { this.stopping = null; });
    return this.stopping;
  }

  login() {
    if (this.loginChild) return Promise.reject(new AtelierError("ENGINE_LOGIN_BUSY"));
    plainPath(this.assets); plainPath(this.home);
    const executable = plainPath(path.join(this.assets, "copilot", "copilot.exe"));
    if (!fs.existsSync(executable)) return Promise.reject(new AtelierError("ENGINE_NOT_INSTALLED"));
    fs.mkdirSync(this.home, { recursive: true });
    return new Promise((resolve, reject) => {
      const powershell = path.join(process.env.SystemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
      const child = childProcess.spawn(powershell, ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command",
        "$ErrorActionPreference='Stop'; $p=Start-Process -FilePath $env:XLPRO_INTEGRATION_LOGIN_CLI -ArgumentList @('login') -PassThru -Wait; exit $p.ExitCode"],
      { cwd: this.home, windowsHide: true, stdio: "ignore",
        env: { ...process.env, XLPRO_INTEGRATION_LOGIN_CLI: executable } });
      this.loginChild = child;
      let completed = false;
      child.once("error", () => {
        if (completed) return;
        completed = true; this.loginChild = null; reject(new AtelierError("ENGINE_LOGIN_FAILED"));
      });
      child.once("exit", code => {
        if (completed) return;
        completed = true;
        if (code !== 0) {
          this.loginChild = null; reject(new AtelierError("ENGINE_LOGIN_FAILED")); return;
        }
        this.authenticationStatus().then(result => {
          this.loginChild = null;
          if (result.authenticated) resolve(result);
          else reject(new AtelierError("ENGINE_LOGIN_REQUIRED"));
        }, error => { this.loginChild = null; reject(error); });
      });
    });
  }

  /** Query only the bundled SDK authentication status, without creating a model session. */
  async authenticationStatus() {
    plainPath(this.executable); plainPath(this.assets); plainPath(this.home);
    if (!fs.existsSync(this.executable)) return Promise.reject(new AtelierError("ENGINE_NOT_INSTALLED"));
    return new Promise((resolve, reject) => {
      const child = childProcess.spawn(this.executable, ["--auth-status"], {
        cwd: this.home, windowsHide: true, stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, PYTHONUTF8: "1",
          XLPRO_INTEGRATION_ENGINE_HOME: this.home, XLPRO_INTEGRATION_ENGINE_ASSETS: this.assets }
      });
      let output = "", settled = false;
      const finish = (error, result) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        if (error) {
          reject(new AtelierError("ENGINE_AUTH_CHECK_FAILED"));
          if (child.pid) child.kill();
        } else resolve(result);
      };
      const timer = setTimeout(() => finish(true), this.timeout * 2);
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", chunk => {
        output += chunk;
        if (output.length > 4096) finish(true);
      });
      child.stdout.on("error", () => finish(true));
      child.stderr.resume();
      child.once("error", () => finish(true));
      child.once("close", code => {
        if (settled) return;
        if (code !== 0) { finish(true); return; }
        let result;
        try { result = JSON.parse(output); } catch { finish(true); return; }
        if (!result || typeof result !== "object" || Object.keys(result).join(",") !== "authenticated" ||
            typeof result.authenticated !== "boolean") { finish(true); return; }
        finish(false, result);
      });
    });
  }

  configure(workshop) {
    if (this.child || this.starting) throw new AtelierError("ENGINE_BUSY");
    plainPath(workshop);
    if (path.basename(workshop) !== "LocalDev" || path.basename(path.dirname(workshop)) !== "Build") {
      throw new AtelierError("INVALID_WORKSHOP");
    }
    const root = path.dirname(path.dirname(workshop));
    for (const [filename, directory] of [[path.join(root, "Sources"), true], [path.join(workshop, "Data"), true],
      ...["Develop.ps1", "LocalSafety.ps1", "BuildDriver.cmd"].map(name => [path.join(workshop, name), false])]) {
      plainPath(filename);
      let metadata;
      try { metadata = fs.statSync(filename); } catch (error) {
        if (error.code !== "ENOENT") throw error;
        throw new AtelierError("INVALID_WORKSHOP");
      }
      if (directory ? !metadata.isDirectory() : !metadata.isFile()) throw new AtelierError("INVALID_WORKSHOP");
    }
    plainPath(this.home);
    fs.mkdirSync(this.home, { recursive: true });
    const target = plainPath(path.join(this.home, "workshop.json"));
    const pending = plainPath(path.join(this.home, "workshop.pending"));
    let created = false;
    try {
      fs.writeFileSync(pending, JSON.stringify({ workshop }), { encoding: "utf8", flag: "wx" });
      created = true; fs.renameSync(pending, target);
    } finally { if (created && fs.existsSync(pending)) fs.unlinkSync(pending); }
  }
}

module.exports = { OwnedEngine, plainPath };
