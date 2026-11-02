"use strict";

const { app, BrowserWindow, dialog, ipcMain, protocol, session, clipboard } = require("electron");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const { randomUUID, createHash } = require("node:crypto");
const { openStore, StoreError } = require("./store.cjs");
const { createBackup, readBackup, readSelectedFile, writeBackup, BackupError } = require("./backup.cjs");
const { inspectDashboardFile } = require("./dashboard-import.cjs");
const { planDashboardMerge } = require("./dashboard-merge.cjs");
const { createAtelierClient, AtelierError } = require("./atelier-client.cjs");
const { selectedBytes, readEvidence, compareEvidence, readImage } = require("./local-evidence.cjs");
const { OwnedEngine } = require("./owned-engine.cjs");
const atelier = createAtelierClient();
let atelierBusy = false;
let engineClosing = false;
const hardened = app.isPackaged && require("../package.json").xlproRuntimePolicy === "hardened";
if (hardened) {
  for (const name of ["inspect", "inspect-brk", "inspect-port", "remote-debugging-port",
    "remote-debugging-pipe", "remote-allow-origins"]) app.commandLine.removeSwitch(name);
}

const origin = "xlpro://suite";
const startUrl = `${origin}/index.html`;
const assetRoot = path.join(__dirname, "..", "preview");
const assets = new Set([
  "/index.html", "/app.js", "/assistant.js", "/theme.css", "/domain/meeting-workflow.js",
  "/domain/evaluation-state.js",     "/domain/tracking-workflow.js", "/domain/annual-workflow.js", "/domain/calendar-workflow.js",
  "/domain/workspace-operations.js",
  "/assets/integration-logo.svg", "/assets/integration-symbol.svg", "/assets/integration-icon.png"
]);
protocol.registerSchemesAsPrivileged([{
  scheme: "xlpro", privileges: { standard: true, secure: true, supportFetchAPI: true }
}]);

const testProfile = process.env.XLPRO_EVALUATION_TEST_PROFILE;
if (testProfile) {
  const relative = path.relative(os.tmpdir(), testProfile);
  if (!path.isAbsolute(testProfile) || relative.startsWith("..") || path.isAbsolute(relative) ||
      !path.basename(testProfile).startsWith("xlpro-evaluation-test-")) {
    throw new Error("The test profile must be an explicitly named child of the system temporary directory.");
  }
}
const profile = testProfile || path.join(app.getPath("appData"), "XLProIntegrationEvaluation");
const examplesEnabled = Boolean(!hardened && testProfile && process.env.XLPRO_EVALUATION_TEST_EXAMPLES === "1");
app.setPath("userData", profile);
const engineAssets = app.isPackaged ? path.join(process.resourcesPath, "XLProAssistantEngine") :
  path.join(__dirname, "..", ".engine-build", "dist", "XLProAssistantEngine");
const engine = new OwnedEngine({ executable: path.join(engineAssets, "XLProAssistantEngine.exe"),
  assets: engineAssets, home: path.join(profile, "Engine") });
let window;
let store;
let startupError;
let closeAllowed = false;
let closeDispatchPending = false;
let backupBusy = false;
let pendingDashboardMerge;

const trusted = event => Boolean(window && event.sender === window.webContents &&
  event.senderFrame === window.webContents.mainFrame &&
  event.senderFrame.url.split("#")[0] === startUrl);
const within = (filename, directory) => {
  const relative = path.relative(directory, filename);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
};
const checkBackupPath = filename => {
  const resolved = fs.existsSync(filename) ? fs.realpathSync(filename) :
    path.join(fs.realpathSync(path.dirname(filename)), path.basename(filename));
  if ([profile, path.dirname(process.execPath), app.getAppPath()].some(directory => within(resolved, directory))) {
    throw new BackupError("INVALID_BACKUP_PATH");
  }
};
const failure = error => {
  console.error("[XLPro evaluation]", error.code || "STORAGE_ERROR");
  const known = new Set(["INVALID_STATE", "INVALID_REVISION", "REVISION_CONFLICT", "CORRUPT_STATE",
    "NO_CHECKPOINT", "UNSUPPORTED_SCHEMA", "INVALID_BACKUP", "UNSUPPORTED_BACKUP_VERSION",
    "BACKUP_INTEGRITY_ERROR", "BACKUP_TOO_LARGE", "BACKUP_FILE_CHANGED", "BACKUP_READ_ERROR",
    "BACKUP_WRITE_ERROR", "INVALID_BACKUP_PATH", "BACKUP_BUSY", "UNTRUSTED_CALLER",
    "INVALID_DASHBOARD_EXPORT", "UNSUPPORTED_DASHBOARD_VERSION", "DASHBOARD_TOO_LARGE",
    "DASHBOARD_TOO_COMPLEX", "DASHBOARD_READ_ERROR", "DASHBOARD_FILE_CHANGED",
    "INVALID_MERGE_PLAN", "UNSUPPORTED_MERGE_CONTENT", "STALE_MERGE_PLAN", "UNRESOLVED_MERGE"]);
  return { ok: false, code: known.has(error.code) ? error.code : "STORAGE_ERROR" };
};
const dashboardMerge = async (event, input) => {
  if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
  if (backupBusy) return { ok: false, code: "BACKUP_BUSY" };
  backupBusy = true;
  try {
    if (startupError) throw startupError;
    const keys = input?.action === "prepare" ? ["action", "expectedRevision"] :
      input?.action === "update" ? ["action", "expectedRevision", "token", "decisions"] :
        input?.action === "commit" ? ["action", "expectedRevision", "token", "acknowledged"] :
          input?.action === "cancel" ? ["action", "expectedRevision", "token"] : [];
    if (!input || typeof input !== "object" || Array.isArray(input) || !keys.length ||
        Object.keys(input).length !== keys.length || keys.some(key => !Object.hasOwn(input, key)) ||
        !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1) {
      throw new StoreError("INVALID_MERGE_PLAN");
    }
    const current = store.load();
    if (current.revision !== input.expectedRevision) throw new StoreError("REVISION_CONFLICT");
    if (input.action === "prepare") {
      pendingDashboardMerge = null;
      const choice = await dialog.showOpenDialog(window, {
        title: "Préparer une fusion depuis l’ancien Dashboard", properties: ["openFile"],
        filters: [{ name: "Export JSON du Dashboard", extensions: ["json"] }]
      });
      if (choice.canceled) return { ok: false, code: "CANCELLED" };
      const filename = choice.filePaths?.length === 1 ? choice.filePaths[0] : null;
      if (typeof filename !== "string" || !path.isAbsolute(filename) || path.extname(filename).toLowerCase() !== ".json") {
        throw new BackupError("INVALID_BACKUP_PATH");
      }
      if (!trusted(event)) throw new BackupError("UNTRUSTED_CALLER");
      checkBackupPath(filename);
      const bytes = await readSelectedFile(filename);
      const importedAt = new Date().toISOString();
      const plan = planDashboardMerge(bytes, current.snapshot, undefined, importedAt, examplesEnabled);
      if (!trusted(event)) throw new BackupError("UNTRUSTED_CALLER");
      if (store.load().revision !== current.revision) throw new StoreError("REVISION_CONFLICT");
      pendingDashboardMerge = { filename, bytes, importedAt, plan, revision: current.revision, token: randomUUID() };
    } else {
      if (!pendingDashboardMerge || input.token !== pendingDashboardMerge.token ||
          current.revision !== pendingDashboardMerge.revision) throw new StoreError("STALE_MERGE_PLAN");
      if (input.action === "cancel") {
        pendingDashboardMerge = null;
        return { ok: true, cancelled: true };
      }
      if (input.action === "update") {
        const plan = planDashboardMerge(pendingDashboardMerge.bytes, current.snapshot, input.decisions, pendingDashboardMerge.importedAt, examplesEnabled);
        pendingDashboardMerge = { ...pendingDashboardMerge, plan, token: randomUUID() };
      } else {
        const pending = pendingDashboardMerge;
        if (input.acknowledged !== true || !pending.plan.preview.ready || !pending.plan.preview.changed) {
          throw new StoreError("UNRESOLVED_MERGE");
        }
        const unchanged = async () => {
          if (!trusted(event)) throw new BackupError("UNTRUSTED_CALLER");
          if (store.load().revision !== pending.revision) throw new StoreError("REVISION_CONFLICT");
          checkBackupPath(pending.filename);
          const bytes = await readSelectedFile(pending.filename);
          if (createHash("sha256").update(bytes).digest("hex") !== pending.plan.preview.digest) {
            throw new StoreError("DASHBOARD_FILE_CHANGED");
          }
        };
        await unchanged();
        const choice = await dialog.showSaveDialog(window, {
          title: "Sauvegarde obligatoire avant fusion",
          defaultPath: `XLPro-avant-fusion-${new Date().toISOString().replaceAll(":", "-")}.json`,
          properties: ["showOverwriteConfirmation"],
          filters: [{ name: "Sauvegarde XLPro Integration", extensions: ["json"] }]
        });
        if (choice.canceled) return { ok: false, code: "CANCELLED" };
        const filename = choice.filePath;
        if (typeof filename !== "string" || !path.isAbsolute(filename) || path.extname(filename).toLowerCase() !== ".json") {
          throw new BackupError("INVALID_BACKUP_PATH");
        }
        checkBackupPath(filename);
        const target = fs.existsSync(filename) ? fs.realpathSync(filename) :
          path.join(fs.realpathSync(path.dirname(filename)), path.basename(filename));
        if (target.toLowerCase() === fs.realpathSync(pending.filename).toLowerCase()) {
          throw new BackupError("INVALID_BACKUP_PATH");
        }
        await unchanged();
        await writeBackup(filename, createBackup(current.snapshot, app.getVersion(), new Date().toISOString()));
        await unchanged();
        const answer = await dialog.showMessageBox(window, {
          type: "warning", buttons: ["Annuler", "Confirmer la fusion"], defaultId: 0, cancelId: 0,
          title: "Ajouter sans remplacer le suivi actuel",
          message: `Ajouter ${pending.plan.preview.counts.projects} dossier(s), ${pending.plan.preview.counts.meetings} réunion(s) archivée(s), ${pending.plan.preview.counts.families} famille(s) et ${pending.plan.preview.counts.goals} objectif(s) ?`,
          detail: `Les dossiers existants restent inchangés. Les références retenues sont celles de l’aperçu ; la référence d’origine reste conservée. Environnement et contour non renseignés. Les exclusions restent hors du transfert.\nSauvegarde préalable : ${path.basename(filename)}.\nAucun ancien outil ni fichier source ne sera modifié.`
        });
        if (answer.response !== 1) return { ok: false, code: "CANCELLED" };
        await unchanged();
        // Consume before committing: an uncertain IPC result cannot replay the same plan.
        pendingDashboardMerge = null;
        const merged = structuredClone(pending.plan.snapshot);
        const previousIds = new Set(current.snapshot.workspace.projects.map(project => project.id));
        const importedAt = new Date().toISOString();
        for (const project of merged.workspace.projects) {
          if (!previousIds.has(project.id)) project.dashboardSource.importedAt = importedAt;
        }
        const previousMeetings = new Set(current.snapshot.workspace.meetings.map(meeting => meeting.id));
        for (const meeting of merged.workspace.meetings) {
          if (!previousMeetings.has(meeting.id)) meeting.dashboardSource.importedAt = importedAt;
        }
        return { ok: true, ...store.save(merged, pending.revision), backupFileName: path.basename(filename),
          merged: pending.plan.preview.counts };
      }
    }
    return { ok: true, token: pendingDashboardMerge.token, revision: pendingDashboardMerge.revision,
      fileName: path.basename(pendingDashboardMerge.filename), preview: pendingDashboardMerge.plan.preview };
  } catch (error) {
    if (["REVISION_CONFLICT", "DASHBOARD_FILE_CHANGED"].includes(error.code)) pendingDashboardMerge = null;
    return failure(error);
  } finally { backupBusy = false; }
};
const inspectLegacyDashboard = async (event, input) => {
  if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
  if (backupBusy) return { ok: false, code: "BACKUP_BUSY" };
  backupBusy = true;
  try {
    if (startupError) throw startupError;
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).join(",") !== "expectedRevision" ||
        !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 1) throw new StoreError("INVALID_REVISION");
    const current = store.load();
    if (current.revision !== input.expectedRevision) throw new StoreError("REVISION_CONFLICT");
    const choice = await dialog.showOpenDialog(window, {
      title: "Analyser un export de l’ancien Dashboard · lecture seule", properties: ["openFile"],
      filters: [{ name: "Export JSON du Dashboard", extensions: ["json"] }]
    });
    if (choice.canceled) return { ok: false, code: "CANCELLED" };
    const filename = choice.filePaths?.length === 1 ? choice.filePaths[0] : null;
    if (typeof filename !== "string" || !path.isAbsolute(filename) || path.extname(filename).toLowerCase() !== ".json") {
      throw new BackupError("INVALID_BACKUP_PATH");
    }
    if (!trusted(event)) throw new BackupError("UNTRUSTED_CALLER");
    checkBackupPath(filename);
    const report = await inspectDashboardFile(filename, current.snapshot, examplesEnabled);
    if (!trusted(event)) throw new BackupError("UNTRUSTED_CALLER");
    if (store.load().revision !== current.revision) throw new StoreError("REVISION_CONFLICT");
    return { ok: true, report, revision: current.revision, fileName: path.basename(filename) };
  } catch (error) { return failure(error); }
  finally { backupBusy = false; }
};
const operationalAssistant = async (event, input) => {
  if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
  if (atelierBusy || engineClosing) return { ok: false, code: "ATELIER_BUSY" };
  atelierBusy = true;
  const confirm = async (message, detail) => {
    const answer = await dialog.showMessageBox(window, {
      type: "warning", buttons: ["Annuler", "Confirmer"], defaultId: 0, cancelId: 0,
      title: "XLPro ASSISTANT INTEGRATION", message, detail
    });
    if (!trusted(event)) throw new AtelierError("UNTRUSTED_CALLER");
    return answer.response === 1;
  };
  const pick = async (title, extensions) => {
    const result = await dialog.showOpenDialog(window, { title, properties: ["openFile"],
      filters: [{ name: "Fichier sélectionné explicitement", extensions }] });
    if (!trusted(event)) throw new AtelierError("UNTRUSTED_CALLER");
    if (result.canceled) throw new AtelierError("CANCELLED");
    if (result.filePaths?.length !== 1 || !path.isAbsolute(result.filePaths[0])) throw new AtelierError("INVALID_EVIDENCE_FILE");
    checkBackupPath(result.filePaths[0]);
    return result.filePaths[0];
  };
  try {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        typeof input.operation !== "string" || JSON.stringify(input).length > 2900000) throw new AtelierError("INVALID_ATELIER_REQUEST");
    if (["startEngine", "configureEngine", "loginEngine"].includes(input.operation)) {
      if (Object.keys(input).length !== 1) throw new AtelierError("INVALID_ATELIER_REQUEST");
      if (input.operation === "loginEngine") {
        if (!await confirm("Ouvrir la connexion officielle GitHub Copilot ?",
          "Une console du CLI embarqué demandera la connexion à ton compte si nécessaire. Elle peut se fermer immédiatement si une authentification est déjà disponible. L’application vérifiera ensuite le statut officiel, sans demande au modèle ni envoi de dossier, étude ou catalogue. Ne communique aucun code de connexion dans le suivi ou le chat.")) return { ok: false, code: "CANCELLED" };
        const authentication = await engine.login();
        return { ok: true, authenticated: authentication.authenticated };
      }
      if (input.operation === "configureEngine") {
        const choice = await dialog.showOpenDialog(window, {
          title: "Choisir l’atelier Build\\LocalDev existant · aucune lecture des anciens historiques",
          properties: ["openDirectory"]
        });
        if (!trusted(event)) throw new AtelierError("UNTRUSTED_CALLER");
        if (choice.canceled) return { ok: false, code: "CANCELLED" };
        if (choice.filePaths?.length !== 1) throw new AtelierError("INVALID_WORKSHOP");
        if (!await confirm("Utiliser cet atelier pour Sources, Data et la compilation ?",
          "Le moteur intégré lira son état Git. Les commandes et la lecture de Sources ou Data par Copilot exigent toujours leurs accords distincts. L’historique de l’ancien Assistant n’est ni lu ni importé. Le nouvel historique reste privé au profil de cette application.")) return { ok: false, code: "CANCELLED" };
        if (!await engine.stop()) throw new AtelierError("ENGINE_BUSY");
        engine.configure(choice.filePaths[0]);
      }
      return { ok: true, ...await atelier.connect(await engine.start()) };
    }
    if (["connect", "read", "compare", "image"].includes(input.operation)) {
      if (Object.keys(input).length !== 1) throw new AtelierError("INVALID_ATELIER_REQUEST");
      if (input.operation === "connect") {
        const filename = await pick("Sélectionner dashboard-session.json de l’atelier local déjà lancé", ["json"]);
        const bytes = await selectedBytes(filename, 4096);
        if (!await confirm("Relier cet atelier local ?", "La connexion donnera accès à son état et à sa conversation existante. Les commandes et les envois à Copilot restent soumis à des accords distincts. Aucune découverte automatique ni copie de l’historique dans le suivi.")) return { ok: false, code: "CANCELLED" };
        return { ok: true, ...await atelier.connect(bytes) };
      }
      if (input.operation === "image") return { ok: true, image: await readImage(await pick("Choisir une image PNG ou JPEG · copie locale, aucun envoi", ["png", "jpg", "jpeg"])) };
      const left = await pick(input.operation === "read" ? "Lire un fichier texte · sans modification" : "Comparaison · choisir le fichier A", ["txt", "log", "md", "cpp", "h", "hpp", "qml", "js", "ts", "py", "sql", "xml", "xsd", "xslt", "xl4fx", "json", "lua", "csv", "cmake"]);
      if (input.operation === "read") return { ok: true, evidence: await readEvidence(left) };
      const right = await pick("Comparaison · choisir le fichier B", ["txt", "log", "md", "cpp", "h", "hpp", "qml", "js", "ts", "py", "sql", "xml", "xsd", "xslt", "xl4fx", "json", "lua", "csv", "cmake"]);
      return { ok: true, comparison: await compareEvidence(left, right) };
    }
    if (input.operation === "refresh" || input.operation === "disconnect" || input.operation === "attachStudy") {
      if (Object.keys(input).sort().join(",") !== "connectionId,operation") throw new AtelierError("INVALID_ATELIER_REQUEST");
      if (input.operation === "refresh") return { ok: true, state: await atelier.refresh(input.connectionId) };
      if (input.operation === "disconnect") { await atelier.disconnect(input.connectionId); return { ok: true }; }
      const filename = await pick("Joindre une copie d’étude à la mémoire de l’atelier · aucune exécution", ["xl4"]);
      const bytes = await selectedBytes(filename, 64 * 1024 * 1024);
      if (!await confirm("Joindre cette étude à l’atelier ?", `${path.basename(filename)} restera en mémoire dans le moteur local. Sa lecture par Copilot exige encore un accord explicite à l’envoi. Aucun lancement ni extraction par ce logiciel.`)) return { ok: false, code: "CANCELLED" };
      return { ok: true, ...await atelier.attachStudy(input.connectionId, path.basename(filename), bytes) };
    }
    let confirmed = false;
    if (input.operation === "decide" && input.approved === true) {
      const request = await atelier.approval(input);
      confirmed = await confirm(request.title, `${request.details}\n\nAutorisation unique. Les commandes utilisent les droits de ton compte Windows ; ce n’est pas un bac à sable.`);
    } else if (["job", "apply", "restore", "clear"].includes(input.operation)) {
      confirmed = await confirm("Confirmer cette opération de l’atelier ?", input.operation === "job" ?
        `Action : ${input.action}. Elle peut compiler, exécuter, modifier les dépôts ou supprimer les anciens fichiers intermédiaires selon l’action choisie. Les protections du moteur restent applicables.` :
        input.operation === "apply" ? `Appliquer uniquement la proposition ${input.id} examinée dans l’interface. Le moteur vérifie l’empreinte du fichier et crée une sauvegarde.` :
          input.operation === "restore" ? "Restaurer la dernière correction source si son empreinte est encore valide." :
            "Effacer la conversation de cet atelier, pas les dossiers du suivi. Cette opération n’est pas une sauvegarde.");
    }
    if (["job", "apply", "restore", "clear"].includes(input.operation) || (input.operation === "decide" && input.approved === true)) {
      if (!confirmed) return { ok: false, code: "CANCELLED" };
    }
    return { ok: true, ...await atelier.execute(input, confirmed) };
  } catch (error) {
    console.error("[XLPro assistant]", error.code || "ASSISTANT_ERROR");
    return { ok: false, code: error instanceof AtelierError ? error.code : "ASSISTANT_ERROR",
      ...(error instanceof AtelierError ? { message: error.message } : {}) };
  } finally { atelierBusy = false; }
};
const nativeBackup = async (event, input, importing) => {
  if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
  if (backupBusy) return { ok: false, code: "BACKUP_BUSY" };
  backupBusy = true;
  try {
    if (startupError) throw startupError;
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).join(",") !== "expectedRevision") throw new StoreError("INVALID_REVISION");
    const expected = input.expectedRevision;
    let revision;
    let contents;
    if (importing) {
      revision = store.recoveryRevision();
      if (expected === null) {
        try { store.load(); throw new StoreError("INVALID_REVISION"); }
        catch (error) {
          if (!(error instanceof StoreError) || error.code !== "CORRUPT_STATE") throw error;
        }
      } else if (!Number.isSafeInteger(expected) || expected < 0) throw new StoreError("INVALID_REVISION");
      else if (expected !== revision) throw new StoreError("REVISION_CONFLICT");
    } else {
      const current = store.load();
      if (!Number.isSafeInteger(expected) || expected < 1) throw new StoreError("INVALID_REVISION");
      if (current.revision !== expected) throw new StoreError("REVISION_CONFLICT");
      revision = current.revision;
      contents = createBackup(current.snapshot, app.getVersion(), new Date().toISOString());
    }
    const choice = importing ? await dialog.showOpenDialog(window, {
      title: "Restaurer une sauvegarde XLPro Integration", properties: ["openFile"],
      filters: [{ name: "Sauvegarde XLPro Integration", extensions: ["json"] }]
    }) : await dialog.showSaveDialog(window, {
      title: "Exporter le suivi local",
      defaultPath: `XLPro-Integration-${new Date().toISOString().replaceAll(":", "-")}.json`,
      properties: ["showOverwriteConfirmation"],
      filters: [{ name: "Sauvegarde XLPro Integration", extensions: ["json"] }]
    });
    if (choice.canceled) return { ok: false, code: "CANCELLED" };
    const filename = importing && choice.filePaths?.length === 1 ? choice.filePaths[0] : importing ? null : choice.filePath;
    if (typeof filename !== "string" || !path.isAbsolute(filename) || path.extname(filename).toLowerCase() !== ".json") {
      throw new BackupError("INVALID_BACKUP_PATH");
    }
    if (!trusted(event)) throw new BackupError("UNTRUSTED_CALLER");
    checkBackupPath(filename);
    if (!importing) {
      await writeBackup(filename, contents);
      return { ok: true, fileName: path.basename(filename) };
    }
    const backup = await readBackup(filename);
    const answer = await dialog.showMessageBox(window, {
      type: "warning", buttons: ["Annuler", "Remplacer le suivi local"], defaultId: 0, cancelId: 0,
      title: "Remplacer le suivi avec une sauvegarde externe",
      message: `Restaurer ${backup.snapshot.workspace.projects.length} dossier(s) et ${backup.snapshot.workspace.meetings.length} réunion(s) nommée(s) ?`,
      detail: `Sauvegarde du ${new Date(backup.exportedAt).toLocaleString("fr-FR")} · version ${backup.applicationVersion}.\nTous les dossiers, étapes, classements, journaux, réunions et rapports de ce profil seront remplacés. Le suivi actuel sera conservé comme point précédent uniquement s’il est valide. Aucun outil XLPro existant n’est concerné. Le fichier source ne sera pas modifié.`
    });
    if (answer.response !== 1) return { ok: false, code: "CANCELLED" };
    if (!trusted(event)) throw new BackupError("UNTRUSTED_CALLER");
    return { ok: true, ...store.restoreBackup(backup.snapshot, revision), fileName: path.basename(filename) };
  } catch (error) { return failure(error); }
  finally { backupBusy = false; }
};
const reply = (event, operation) => {
  if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
  try {
    if (startupError) throw startupError;
    return { ok: true, ...operation() };
  } catch (error) {
    return failure(error);
  }
};

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.whenReady().then(async () => {
    try {
      fs.mkdirSync(profile, { recursive: true });
      store = openStore(path.join(profile, "evaluation.sqlite"), { examples: examplesEnabled });
    } catch (error) {
      startupError = error;
      console.error("[XLPro evaluation] Profile could not be opened.", error.code || error.name);
    }
    protocol.handle("xlpro", request => {
      const url = new URL(request.url);
      if (url.protocol !== "xlpro:" || url.hostname !== "suite" || url.port || url.username || url.password ||
          !assets.has(url.pathname) || url.search || request.method !== "GET") {
        return new Response("Not found", { status: 404 });
      }
      const type = url.pathname.endsWith(".css") ? "text/css" : url.pathname.endsWith(".js") ? "text/javascript" :
        url.pathname.endsWith(".svg") ? "image/svg+xml" : url.pathname.endsWith(".png") ? "image/png" : "text/html";
      return new Response(fs.readFileSync(path.join(assetRoot, url.pathname.slice(1))), {
        headers: {
          "Content-Type": `${type}; charset=utf-8`,
          "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'",
          "X-Content-Type-Options": "nosniff"
        }
      });
    });
    const ownedSession = session.defaultSession;
    ownedSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    ownedSession.setPermissionCheckHandler(() => false);
    ownedSession.on("will-download", event => event.preventDefault());
    ownedSession.webRequest.onBeforeRequest((details, callback) => {
      callback({ cancel: !details.url.startsWith(`${origin}/`) });
    });
    window = new BrowserWindow({
      width: 1440, height: 1000, minWidth: 820, minHeight: 640,
      title: "XLPro Integration — Évaluation locale",
      backgroundColor: "#f5f6f7", autoHideMenuBar: true,
      icon: path.join(assetRoot, "assets", "integration-icon.png"),
      webPreferences: {
        preload: path.join(__dirname, "preload.cjs"), contextIsolation: true,
        nodeIntegration: false, sandbox: true, webSecurity: true,
        webviewTag: false, navigateOnDragDrop: false, spellcheck: false,
        devTools: !hardened
      }
    });
    window.removeMenu();
    window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    window.webContents.on("will-navigate", (event, url) => {
      if (url.split("#")[0] !== startUrl) event.preventDefault();
    });
    window.webContents.on("will-attach-webview", event => event.preventDefault());
    ipcMain.handle("evaluation:load", event => ({ ...reply(event, () => store.load()), examplesEnabled }));
    ipcMain.handle("evaluation:save", (event, input) => reply(event, () => {
      if (!input || Object.keys(input).sort().join(",") !== "expectedRevision,snapshot") {
        const error = new Error("Invalid save request");
        error.code = "INVALID_STATE";
        throw error;
      }
      return store.save(input.snapshot, input.expectedRevision);
    }));
    ipcMain.handle("evaluation:restore", async event => {
      if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
      if (backupBusy) return { ok: false, code: "BACKUP_BUSY" };
      backupBusy = true;
      try {
        const answer = await dialog.showMessageBox(window, {
          type: "warning", buttons: ["Annuler", "Restaurer le point précédent"],
          defaultId: 0, cancelId: 0, title: "Restaurer la sauvegarde locale",
          message: "Revenir au dernier point de sauvegarde précédent ?",
          detail: "Les dernières modifications de ce profil d’évaluation seront remplacées. Aucun outil XLPro existant n’est concerné."
        });
        if (answer.response !== 1) return { ok: false, code: "CANCELLED" };
        return reply(event, () => store.restore());
      } catch (error) { return failure(error); }
      finally { backupBusy = false; }
    });
    ipcMain.handle("evaluation:export-backup", (event, input) => nativeBackup(event, input, false));
    ipcMain.handle("evaluation:import-backup", (event, input) => nativeBackup(event, input, true));
    ipcMain.handle("evaluation:inspect-dashboard", (event, input) => inspectLegacyDashboard(event, input));
    ipcMain.handle("evaluation:dashboard-merge", (event, input) => dashboardMerge(event, input));
    ipcMain.handle("evaluation:assistant", (event, input) => operationalAssistant(event, input));
    ipcMain.handle("evaluation:copy-text", (event, input) => {
      if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
      if (!input || Object.keys(input).join(",") !== "text" || typeof input.text !== "string" ||
          input.text.length > 200000) return { ok: false, code: "INVALID_COPY_TEXT" };
      try { clipboard.writeText(input.text); return { ok: true }; }
      catch (error) {
        console.error("[XLPro clipboard]", error.code || "COPY_FAILED");
        return { ok: false, code: "COPY_FAILED" };
      }
    });
    ipcMain.handle("evaluation:calendar-file", async event => {
      if (!trusted(event)) return { ok: false, code: "UNTRUSTED_CALLER" };
      if (backupBusy) return { ok: false, code: "BACKUP_BUSY" };
      backupBusy = true;
      try {
        const selected = await dialog.showOpenDialog(window, { title: "Importer un fichier calendrier ICS · aperçu avant ajout",
          properties: ["openFile"], filters: [{ name: "Calendrier Outlook / iCalendar", extensions: ["ics"] }] });
        if (!trusted(event)) throw new AtelierError("UNTRUSTED_CALLER");
        if (selected.canceled) return { ok: false, code: "CANCELLED" };
        const filename = selected.filePaths?.length === 1 ? selected.filePaths[0] : null;
        if (typeof filename !== "string" || path.extname(filename).toLowerCase() !== ".ics") throw new AtelierError("INVALID_CALENDAR");
        checkBackupPath(filename);
        const bytes = await selectedBytes(filename, 1048576);
        let text;
        try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
        catch (error) {
          if (error instanceof TypeError) throw new AtelierError("CALENDAR_NOT_UTF8");
          throw error;
        }
        return { ok: true, fileName: path.basename(filename), text,
          sha256: createHash("sha256").update(bytes).digest("hex") };
      } catch (error) {
        console.error("[XLPro calendar]", error.code || "CALENDAR_READ_FAILED");
        return { ok: false, code: error instanceof AtelierError ? error.code : "CALENDAR_READ_FAILED" };
      } finally { backupBusy = false; }
    });
    const finishClose = async () => {
      if (engineClosing) return;
      engineClosing = true;
      try {
        if (!await engine.stop()) throw new AtelierError("ENGINE_BUSY");
        closeAllowed = true; window.close();
      } catch (error) {
        engineClosing = false;
        console.error("[XLPro engine]", error.code || "ENGINE_STOP_FAILED");
        await dialog.showMessageBox(window, { type: "warning", buttons: ["Rester"],
          message: "Le moteur intégré ne peut pas encore être fermé.",
          detail: "Attends la fin de la compilation ou de l’analyse. Interromps la demande Copilot depuis l’Assistant si nécessaire. Aucun processus XLPro4 ni travail accepté n’a été tué." });
      }
    };
    ipcMain.on("evaluation:close-ready", event => {
      if (!trusted(event)) return;
      finishClose();
    });
    window.on("close", event => {
      if (closeAllowed) return;
      event.preventDefault();
      if (backupBusy || atelierBusy) return;
      if (closeDispatchPending) return;
      closeDispatchPending = true;
      let timeout;
      Promise.race([
        window.webContents.executeJavaScript("window.dispatchEvent(new Event('xlpro-before-close'));"),
        new Promise((_resolve, reject) => {
          timeout = setTimeout(() => reject(new Error("Renderer close acknowledgement timed out")), 5000);
        })
      ])
        .catch(async () => {
          if (window.isDestroyed() || closeAllowed) return;
          const answer = await dialog.showMessageBox(window, {
            type: "warning", buttons: ["Rester", "Fermer sans sauvegarder"],
            defaultId: 0, cancelId: 0,
            message: "La fenêtre ne répond plus. Des modifications peuvent ne pas être sauvegardées."
          });
          if (answer.response === 1) await finishClose();
        }).finally(() => {
          clearTimeout(timeout);
          closeDispatchPending = false;
        });
    });
    await window.loadURL(startUrl);
  }).catch(error => {
    dialog.showErrorBox("XLPro Integration", "Le logiciel n’a pas pu démarrer. Les données existantes n’ont pas été remplacées.");
    console.error("[XLPro evaluation] Startup failed.", error.code || error.name);
    app.quit();
  });
}
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => store?.close());
