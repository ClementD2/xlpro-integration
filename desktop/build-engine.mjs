import { spawnSync } from "node:child_process";
import { readFile, mkdir, cp, readdir, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const python = path.join(root, ".engine-build", "venv", "Scripts", "python.exe");
const output = path.join(root, ".engine-build", "dist");
const engine = path.join(output, "XLProAssistantEngine");
const result = spawnSync(python, ["-m", "PyInstaller", "--noconfirm", "--clean", "--onedir", "--console",
  "--name", "XLProAssistantEngine", "--distpath", output,
  "--workpath", path.join(root, ".engine-build", "work"),
  "--specpath", path.join(root, ".engine-build"),
  "--collect-all", "copilot", "--copy-metadata", "github-copilot-sdk",
  path.join(root, "desktop", "engine", "dashboard_server.py")],
{ cwd: root, stdio: "inherit", windowsHide: true });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(`Engine freezer exited with ${result.status}.`);
const cli = path.join(root, "node_modules", "@github", "copilot-win32-x64");
const manifest = JSON.parse(await readFile(path.join(cli, "package.json"), "utf8"));
if (manifest.version !== "1.0.105") throw new Error("The unmodified Copilot runtime version changed.");
await cp(cli, path.join(engine, "copilot"), { recursive: true, dereference: false });
await cp(path.join(root, "desktop", "engine", "AgentDebugger"), path.join(engine, "AgentDebugger"), { recursive: true });
const notices = path.join(engine, "ThirdPartyNotices");
await mkdir(notices, { recursive: true });
await cp(path.join(root, "desktop", "engine", "licenses", "github-copilot-sdk-LICENSE.txt"),
  path.join(notices, "github-copilot-sdk-LICENSE.txt"));
const licenses = spawnSync(python, ["-c", [
  "import importlib.metadata as m,json,sys,pathlib",
  "print(json.dumps({'python':str(pathlib.Path(sys.base_prefix)/'LICENSE.txt'),",
  "'packages':[{'name':d.metadata['Name'],'version':d.version,",
  "'files':[str(d.locate_file(f)) for f in (d.files or []) if any(t in str(f).lower() for t in ('license','copying','notice')) and '.dist-info' in str(f)]}",
  "for d in m.distributions()]}))"
].join("\n")], { encoding: "utf8", windowsHide: true });
if (licenses.status !== 0) throw new Error("Dependency license inventory failed.");
const inventory = JSON.parse(licenses.stdout);
await cp(inventory.python, path.join(notices, "Python-LICENSE.txt"));
for (const item of inventory.packages) {
  for (const filename of item.files) {
    const destination = path.join(notices, item.name, path.basename(filename));
    await mkdir(path.dirname(destination), { recursive: true });
    await cp(filename, destination);
  }
}
await writeFile(path.join(notices, "dependencies.json"), JSON.stringify(inventory.packages.map(({ name, version }) => ({ name, version })), null, 2));
const files = [];
async function collect(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Linked engine distribution refused.");
    if (entry.isDirectory()) await collect(filename);
    else if (entry.isFile()) files.push({ path: path.relative(engine, filename),
      bytes: (await stat(filename)).size, sha256: createHash("sha256").update(await readFile(filename)).digest("hex") });
    else throw new Error("Unsupported engine distribution file.");
  }
}
await collect(engine);
await writeFile(path.join(output, "engine-artifact.json"), JSON.stringify({ sdk: "1.0.28", cli: "1.0.105", files }, null, 2));
console.log(`Engine packaged with ${files.length} inventoried files.`);
