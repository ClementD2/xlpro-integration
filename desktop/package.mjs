import { packager } from "@electron/packager";
import { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options, FuseState } from "@electron/fuses";
import { createHash } from "node:crypto";
import { readFile, writeFile, stat, readdir, copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
if (args.length > 1 || args.some(arg => arg !== "--hardened")) throw new Error("Only --hardened is supported.");
const hardened = args.includes("--hardened");
const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const engine = path.join(root, ".engine-build", "dist", "XLProAssistantEngine");
if (!(await stat(path.join(engine, "XLProAssistantEngine.exe"))).isFile()) throw new Error("Build the bundled engine before packaging.");
const allowed = new Set([
  "/package.json", "/desktop", "/desktop/main.cjs", "/desktop/preload.cjs", "/desktop/store.cjs",
  "/desktop/backup.cjs",
  "/desktop/dashboard-import.cjs",
  "/desktop/dashboard-merge.cjs",
  "/desktop/atelier-client.cjs", "/desktop/local-evidence.cjs",
  "/desktop/owned-engine.cjs",
  "/preview", "/preview/index.html", "/preview/app.js", "/preview/assistant.js", "/preview/theme.css",
  "/preview/assets", "/preview/assets/integration-logo.svg", "/preview/assets/integration-symbol.svg",
  "/preview/assets/integration-icon.png",
  "/preview/domain", "/preview/domain/meeting-workflow.js", "/preview/domain/evaluation-state.js",
  "/preview/domain/tracking-workflow.js", "/preview/domain/annual-workflow.js", "/preview/domain/calendar-workflow.js",
  "/preview/domain/workspace-operations.js"
]);
const directories = await packager({
  dir: root,
  out: path.join(root, "dist", ...(hardened ? ["hardened"] : []), manifest.version),
  name: "XLPro Integration Evaluation",
  executableName: "XLPro Integration",
  icon: path.join(root, "desktop", "assets", "integration.ico"),
  platform: "win32", arch: "x64",
  electronVersion: manifest.devDependencies.electron,
  appVersion: manifest.version,
  asar: true,
  extraResource: [engine],
  overwrite: true,
  tmpdir: false,
  prune: false,
  afterCopy: [async ({ buildPath }) => {
    const filename = path.join(buildPath, "package.json");
    const metadata = JSON.parse(await readFile(filename, "utf8"));
    metadata.xlproRuntimePolicy = hardened ? "hardened" : "evaluation";
    await writeFile(filename, `${JSON.stringify(metadata, null, 2)}\n`);
  }],
  ignore: candidate => candidate !== "" && !allowed.has(candidate.replaceAll("\\", "/"))
});
const executable = path.join(directories[0], "XLPro Integration.exe");
await flipFuses(executable, {
  version: FuseVersion.V1,
  [FuseV1Options.RunAsNode]: false,
  [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
  [FuseV1Options.EnableNodeCliInspectArguments]: !hardened,
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
  [FuseV1Options.OnlyLoadAppFromAsar]: true,
  [FuseV1Options.GrantFileProtocolExtraPrivileges]: false
});
const fuses = await getCurrentFuseWire(executable);
for (const [option, expected] of [[FuseV1Options.RunAsNode, false], [FuseV1Options.EnableNodeOptionsEnvironmentVariable, false],
  [FuseV1Options.EnableNodeCliInspectArguments, !hardened],
  [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, true], [FuseV1Options.OnlyLoadAppFromAsar, true],
  [FuseV1Options.GrantFileProtocolExtraPrivileges, false]]) {
  if (fuses[option] !== (expected ? FuseState.ENABLE : FuseState.DISABLE)) throw new Error("The runtime fuse configuration was not applied.");
}
await copyFile(path.join(root, "desktop", "install.ps1"), path.join(directories[0], "Install.ps1"));
const files = [];
async function inventory(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const filename = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw new Error("Linked package content is not distributable.");
    if (entry.isDirectory()) await inventory(filename);
    else if (entry.isFile() && entry.name !== "distribution.json") {
      files.push({ path: path.relative(directories[0], filename),
        sha256: createHash("sha256").update(await readFile(filename)).digest("hex") });
    } else throw new Error("Unsupported package content.");
  }
}
await inventory(directories[0]);
await writeFile(path.join(directories[0], "distribution.json"), `${JSON.stringify({
  format: "xlpro-integration-distribution", version: manifest.version, purpose: "evaluation", files
}, null, 2)}\n`);
const bytes = await readFile(executable);
const artifact = {
  version: manifest.version,
  electron: manifest.devDependencies.electron,
  platform: "win32-x64",
  executable: path.relative(root, executable),
  executableSha256: createHash("sha256").update(bytes).digest("hex"),
  applicationArchiveSha256: createHash("sha256").update(await readFile(path.join(directories[0], "resources", "app.asar"))).digest("hex"),
  executableBytes: (await stat(executable)).size,
  signed: false,
  runtimePolicy: hardened ? "hardened" : "evaluation",
  nodeCliInspection: !hardened,
  rendererDevTools: !hardened,
  fuses,
  purpose: hardened ?
    "Inspect-disabled candidate; unsigned and not production-approved. Keep the whole application directory together." :
    "Isolated evaluation; not a production replacement. Keep the whole application directory together."
};
await writeFile(path.join(root, "dist", hardened ? "hardened-artifact.json" : "artifact.json"), `${JSON.stringify(artifact, null, 2)}\n`);
console.log(JSON.stringify(artifact, null, 2));
