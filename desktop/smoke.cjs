"use strict";

const { _electron: electron } = require("playwright-core");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { runBackupChecks } = require("./backup-smoke.cjs");
const { runCompletionChecks } = require("./completion-smoke.cjs");
const { runDashboardImportChecks } = require("./dashboard-import-smoke.cjs");
const { runPreservationChecks } = require("./preservation-smoke.cjs");
const { runMeetingContextChecks } = require("./meeting-context-smoke.cjs");
const { runStatusChecks } = require("./status-smoke.cjs");
const { runItemHistoryChecks } = require("./item-history-smoke.cjs");
const { runDashboardMergeChecks } = require("./dashboard-merge-smoke.cjs");
const { runOperationalChecks } = require("./operational-smoke.cjs");
const { runIntegratedChecks } = require("./integrated-smoke.cjs");
const { runEmptyWorkspaceChecks } = require("./empty-workspace-smoke.cjs");

const root = path.resolve(__dirname, "..");
const executable = path.join(root, JSON.parse(fs.readFileSync(path.join(root, "dist", "artifact.json"), "utf8")).executable);
assert.ok(fs.existsSync(executable), "Build the Windows evaluation package first.");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-desktop-"));
const backupDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-backup-files-"));
const resultsDirectory = path.join(root, "desktop-test-results");
fs.mkdirSync(resultsDirectory, { recursive: true });
const checks = [];
const check = (name, value) => {
  assert.ok(value, name);
  checks.push(name);
  fs.writeFileSync(path.join(resultsDirectory, "progress.json"), JSON.stringify(checks, null, 2));
};
let application;
let currentPage;
let runtime;
const pageErrors = [];
const launch = async (directory = profile, examples = true) => {
  const env = { ...process.env, XLPRO_EVALUATION_TEST_PROFILE: directory, XLPRO_EVALUATION_TEST_EXAMPLES: examples ? "1" : "0" };
  delete env.ELECTRON_RUN_AS_NODE;
  application = await electron.launch({ executablePath: executable, env, timeout: 30000 });
  const page = await application.firstWindow();
  currentPage = page;
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.waitForLoadState("domcontentloaded");
  return page;
};
const saved = async page => {
  await page.waitForFunction(() => document.querySelector("#save-status")?.textContent.startsWith("Enregistré sur cet appareil"));
  assert.ok(await page.locator("#save-error").isHidden());
};
const onRoute = async (page, route) => {
  await page.waitForFunction(expected => location.hash === `#${expected}` &&
    document.body.dataset.workspace === expected, route);
};
const close = async (discard = false) => {
  const exit = application.waitForEvent("close", { timeout: 15000 });
  if (discard) await currentPage.evaluate(() => window.XLProDesktop.confirmClose());
  else await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await exit;
  application = null;
};
const restoreConfirm = async () => {
  // This replaces only the native confirmation response in the test process.
  await application.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
  });
};

(async () => {
  try {
    await runEmptyWorkspaceChecks({ launch, close, saved, onRoute, check, resultsDirectory });
    let page = await launch();
    await saved(page);
    runtime = await application.evaluate(({ app, BrowserWindow }) => ({
      packaged: app.isPackaged,
      versions: process.versions,
      preferences: {
        sandbox: BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences().sandbox,
        contextIsolation: BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences().contextIsolation,
        nodeIntegration: BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences().nodeIntegration
      }
    }));
    check("The real packaged Windows executable starts", runtime.packaged === true);
    check("Renderer is sandboxed and context-isolated without Node integration",
      runtime.preferences.sandbox && runtime.preferences.contextIsolation && !runtime.preferences.nodeIntegration);
    check("The UI has no Node or generic shell bridge", await page.evaluate(() =>
      typeof require === "undefined" && typeof process === "undefined" &&
      Object.keys(window.XLProDesktop).sort().join(",") === "assistant,confirmClose,copyText,dashboardMerge,exportBackup,importBackup,inspectDashboard,load,readCalendar,restore,save"));
    check("Invalid host payload fails explicitly", (await page.evaluate(() => window.XLProDesktop.save({ path: "untrusted" }, 1))).code === "INVALID_STATE");
    const external = await page.evaluate(async () => {
      try { await fetch("https://example.com"); return "allowed"; }
      catch { return "blocked"; }
    });
    check("The UI cannot fetch an external page", external === "blocked");
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-dashboard.png") });
    await page.locator("#assistant-link").click();
    await onRoute(page, "assistant");
    const report = "Évaluation persistante — <script>texte inerte</script>";
    if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
    await page.locator("#report").fill(report);
    await page.getByRole("button", { name: "Voir ce retour dans le Dashboard" }).click();
    await onRoute(page, "dossier");
    check("Report reaches the dossier as inert text", await page.locator(".return-notice p").textContent() === report &&
      await page.locator(".return-notice script").count() === 0);
    await page.locator("#tracking-nav").getByRole("link", { name: "Réunions" }).click();
    await onRoute(page, "meetings");
    const meetingAction = "Action conservée après fermeture de l’exécutable.";
    await page.getByRole("textbox", { name: "Texte de l’élément 1" }).fill(meetingAction);
    await page.getByRole("button", { name: "Prévisualiser la clôture" }).click();
    await onRoute(page, "meeting-review");
    await page.getByRole("button", { name: "Clôturer dans l’aperçu" }).click();
    await onRoute(page, "meetings");
    await saved(page);
    await page.getByRole("button", { name: "Voir dans PV-0001", exact: true }).click();
    await onRoute(page, "dossier");
    await page.locator(".step").last().waitFor({ state: "visible" });
    check("Meeting action is pending, not automatically executed", await page.locator(".step").count() === 5 &&
      await page.locator(".step-state").last().textContent() === "À faire");
    await page.locator("#assistant-link").click();
    await onRoute(page, "assistant");
    const closingDraft = `${report}\nBrouillon saisi juste avant la fermeture.`;
    if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
    await page.locator("#report").fill(closingDraft);
    await close();

    page = await launch();
    await saved(page);
    check("Restart restores the selected workspace and unsent report draft",
      page.url().endsWith("#assistant") && await page.locator("#report").inputValue() === closingDraft);
    await page.getByRole("link", { name: "Revenir au suivi", exact: true }).click();
    await onRoute(page, "dossier");
    check("Restart preserves the returned report separately from its draft",
      await page.locator(".return-notice p").textContent() === report);
    check("Restart rebuilds one source-linked action without duplicates",
      await page.locator(".step").count() === 5 &&
      await page.locator(".step-detail summary strong").last().textContent() === meetingAction);
    await page.locator("#tracking-nav").getByRole("link", { name: "Réunions" }).click();
    await onRoute(page, "meetings");
    check("Restart preserves the closed meeting",
      await page.getByText("Clôturée · aperçu", { exact: true }).isVisible() &&
      await page.locator("#close-meeting").count() === 0);
    await page.getByRole("button", { name: "Voir dans PV-0002", exact: true }).click();
    await onRoute(page, "dossier");
    await page.locator(".meeting-point").waitFor({ state: "visible" });
    check("Restart retains the linked decision and journal navigation",
      await page.locator(".meeting-point").count() === 1 &&
      await page.locator(".sheet-tabs [data-section='journal']").getAttribute("aria-pressed") === "true");
    await saved(page);
    const conflict = await page.evaluate(async () => {
      const current = await window.XLProDesktop.load();
      return window.XLProDesktop.save(current.snapshot, current.revision - 1);
    });
    check("A stale IPC save is rejected, not silently merged", conflict.code === "REVISION_CONFLICT");
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-linked-journal.png") });
    const dbPath = path.join(profile, "evaluation.sqlite");
    const externalWriter = new DatabaseSync(dbPath);
    externalWriter.exec("UPDATE current_state SET revision=revision+1");
    externalWriter.close();
    await page.locator("#assistant-link").click();
    await onRoute(page, "assistant");
    const unsavedDraft = "Cette version doit rester dans la fenêtre en cas de conflit.";
    if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
    await page.locator("#report").fill(unsavedDraft);
    await page.locator("#save-error").waitFor({ state: "visible" });
    check("Conflict UI preserves the unsaved draft and explains the failed overwrite",
      (await page.locator("#save-error").textContent()).includes("n’ont pas écrasé") &&
      await page.locator("#report").inputValue() === unsavedDraft);
    await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
    await page.locator("#close-without-saving").waitFor({ state: "visible" });
    check("Closing a blocked save requires an explicit discard decision",
      (await page.locator("#save-error").textContent()).includes("n’ont pas écrasé"));
    const discarded = application.waitForEvent("close", { timeout: 15000 });
    await page.locator("#close-without-saving").click();
    await discarded;
    application = null;

    const corrupt = new DatabaseSync(dbPath);
    const sqliteVersion = corrupt.prepare("SELECT sqlite_version() AS version").get().version;
    check("The test database uses rollback journaling rather than active WAL",
      corrupt.prepare("PRAGMA journal_mode").get().journal_mode === "delete");
    corrupt.prepare("UPDATE current_state SET payload='deliberately damaged by the isolated smoke test'").run();
    corrupt.close();
    page = await launch();
    await page.locator("#save-error").waitFor({ state: "visible" });
    check("Corruption is reported without replacing records with fixtures",
      (await page.locator("#save-error").textContent()).includes("endommagée") &&
      await page.locator("#sheet").textContent() === "");
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-recovery-error.png") });
    await restoreConfirm();
    await page.locator("#restore-save").click();
    await saved(page);
    const restored = await page.evaluate(() => window.XLProDesktop.load());
    check("Explicit checkpoint restore recovers the closed meeting",
      restored.ok && Boolean(restored.snapshot.meeting.closedAt) &&
      restored.snapshot.meeting.outcomes[0].text === meetingAction);
    await page.locator("#dashboard-link").click();
    await onRoute(page, "dashboard");
    await page.locator("#tracking-nav").getByRole("link", { name: "Réunions" }).click();
    await onRoute(page, "meetings");
    await page.getByRole("button", { name: "Voir dans PV-0002", exact: true }).click();
    await onRoute(page, "dossier");
    await page.locator(".meeting-point").waitFor({ state: "visible" });
    check("Restored meeting reconstitutes its linked journal exactly once",
      await page.locator(".meeting-point").count() === 1);
    await page.locator("#new-project").click();
    const form = page.locator("#project-form");
    const title = "Vérifier <img src=x onerror=alert(1)> et consigner le résultat";
    await form.getByLabel("Titre du dossier", { exact: true }).fill("   ");
    await form.getByRole("button", { name: "Créer le dossier", exact: true }).click();
    check("Whitespace-only project title shows an explicit form error",
      await page.locator("#editor-error").isVisible());
    await form.getByLabel("Titre du dossier", { exact: true }).fill(title);
    await form.getByLabel("Besoin et résultat attendu", { exact: true }).fill("Obtenir un cas reproductible sans accès à une base.");
    await form.locator("select[name='contour']").selectOption("Fra");
    await form.getByLabel("Famille (repère libre)", { exact: true }).fill("Contrôles <script>inertes</script>");
    await form.getByRole("button", { name: "Créer le dossier", exact: true }).click();
    await onRoute(page, "dossier");
    await page.locator("#add-step-form").waitFor({ state: "visible" });
    check("Custom dossier allocates PV-0004 and renders its title as inert text",
      await page.locator(".sheet-header .reference-badge").textContent() === "PV-0004" &&
      await page.locator(".sheet-header h1").textContent() === title &&
      await page.locator("#sheet img, #sheet script").count() === 0);
    check("New dossier begins without fabricated observations or steps",
      await page.locator(".step").count() === 0 &&
      (await page.locator(".tracking-empty").textContent()).includes("Aucune étape"));
    await page.getByRole("button", { name: "Modifier le dossier", exact: true }).click();
    await page.locator("#project-form").getByLabel("Titre du dossier", { exact: true }).fill(`${title} — modifié`);
    await page.locator("#project-form").getByRole("button", { name: "Enregistrer le dossier", exact: true }).click();
    await page.locator("#add-step-form").waitFor({ state: "visible" });
    check("Metadata edit keeps the project reference",
      await page.locator(".sheet-header .reference-badge").textContent() === "PV-0004" &&
      (await page.locator(".sheet-header h1").textContent()).endsWith("— modifié"));
    const addStep = async text => {
      await page.locator("#new-step-text").fill(text);
      await page.locator("#add-step-form").getByRole("button", { name: "Ajouter une étape", exact: true }).click();
    };
    const setState = async (index, state) => {
      const step = page.locator(".step").nth(index);
      await step.locator("summary").click();
      await step.locator("select[name='state']").selectOption(state);
      await step.getByRole("button", { name: `Enregistrer l’étape ${index + 1}`, exact: true }).click();
    };
    await addStep("Reproduire le cas");
    await addStep("Vérifier le résultat");
    await page.locator(".step").nth(1).locator("summary").click();
    await page.getByRole("button", { name: "Monter l’étape 2", exact: true }).click();
    check("Step ordering changes without losing its text or state",
      await page.locator(".step summary strong").first().textContent() === "Vérifier le résultat");
    // Reordering preserves the opened details; close before using the shared helper.
    await page.locator(".step").first().locator("summary").click();
    await setState(0, "blocked");
    check("Blocking a step surfaces a blocked project", await page.locator(".sheet-header .badge").textContent() === "Bloqué");
    await page.locator(".step").first().locator("summary").click();
    await setState(0, "ok");
    await setState(1, "ok");
    check("Completing the last step closes the project",
      await page.locator(".sheet-header .badge").textContent() === "Terminé");
    await page.locator(".step").nth(1).locator("summary").click();
    await setState(1, "wip");
    check("Reopening a completed step reopens the project",
      await page.locator(".sheet-header .badge").textContent() === "En cours");
    await page.locator(".step").nth(1).locator("summary").click();
    await setState(1, "ok");
    await saved(page);
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-custom-dossier.png"), fullPage: true });

    await page.locator("#tracking-nav").getByRole("link", { name: "Réunions" }).click();
    await onRoute(page, "meetings");
    await page.locator("#new-meeting").click();
    await page.locator("#new-meeting-form").getByLabel("Titre de la réunion", { exact: true }).fill("Point de vérification local");
    await page.locator("#new-meeting-form").getByRole("button", { name: "Créer la réunion", exact: true }).click();
    await page.locator("#add-outcome").click();
    await page.getByLabel("Type de l’élément 1", { exact: true }).selectOption("action");
    // The local save can still be queued, so discover the opaque identity in the rendered options.
    const projectId = await page.locator("#dossier-list [aria-current]").getAttribute("data-project");
    await page.getByLabel("Destination de l’élément 1", { exact: true }).selectOption(projectId);
    await page.getByRole("textbox", { name: "Texte de l’élément 1", exact: true }).fill("Action issue du point de vérification");
    await page.locator("#add-outcome").click();
    await page.getByLabel("Type de l’élément 2", { exact: true }).selectOption("decision");
    await page.getByLabel("Destination de l’élément 2", { exact: true }).selectOption(projectId);
    await page.getByRole("textbox", { name: "Texte de l’élément 2", exact: true }).fill("Conserver les conditions du test");
    await page.getByRole("button", { name: "Prévisualiser la clôture", exact: false }).click();
    await onRoute(page, "meeting-review");
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-custom-meeting.png"), fullPage: true });
    await page.locator("#close-meeting").click();
    await onRoute(page, "meetings");
    await page.getByRole("button", { name: "Voir dans PV-0004", exact: true }).first().click();
    await onRoute(page, "dossier");
    check("A named meeting adds one pending action and reopens its previously closed dossier",
      await page.locator(".step").count() === 3 &&
      await page.locator(".step-state").last().textContent() === "À faire" &&
      await page.locator(".sheet-header .badge").textContent() === "En cours");
    await setState(2, "ok");
    await page.locator(".step").last().getByRole("button", { name: "Source : Point de vérification local" }).click();
    await onRoute(page, "meetings");
    check("Action provenance opens its actual meeting, not the fixture",
      await page.locator("#meeting-picker option:checked").textContent() === "Point de vérification local · clôturée");
    await page.getByRole("button", { name: "Voir dans PV-0004", exact: true }).nth(1).click();
    await onRoute(page, "dossier");
    check("Meeting decisions appear once in the custom dossier journal",
      await page.locator(".meeting-point").count() === 1 &&
      await page.locator(".meeting-point p").textContent() === "Conserver les conditions du test");
    await page.locator("#assistant-link").click();
    await onRoute(page, "assistant");
    check("Custom Assistant workspace does not fabricate evidence",
      await page.locator(".evidence-entry").count() === 0);
    if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
    await page.locator("#report").fill("Synthèse manuelle du dossier créé dans le logiciel.");
    await page.locator("#return-report").click();
    await onRoute(page, "dossier");
    await close();
    page = await launch();
    await saved(page);
    check("Restart preserves custom identity, metadata and manual report",
      await page.locator(".sheet-header .reference-badge").textContent() === "PV-0004" &&
      (await page.locator(".sheet-header h1").textContent()).endsWith("— modifié") &&
      await page.locator(".return-notice p").textContent() === "Synthèse manuelle du dossier créé dans le logiciel.");
    await page.getByRole("button", { name: "Vue d’ensemble", exact: true }).click();
    check("Restart preserves step order, source action completion and dossier closure",
      await page.locator(".step").count() === 3 &&
      await page.locator(".step summary strong").first().textContent() === "Vérifier le résultat" &&
      await page.locator(".step-state").last().textContent() === "Fait" &&
      await page.locator(".sheet-header .badge").textContent() === "Terminé");
    const persisted = await page.evaluate(() => window.XLProDesktop.load());
    check("Saved current snapshot retains separate named meetings and completion dates",
      persisted.snapshot.schemaVersion === 12 && persisted.snapshot.workspace.meetings.length === 1 &&
      persisted.snapshot.workspace.projects[0].steps.every(step => Boolean(step.doneAt)));
    await page.locator(".sheet-tabs [data-section='journal']").click();
    await page.locator(".record-composer > summary").click();
    const journalText = "Constat <script>texte inerte</script> — prochaine vérification à conserver.";
    await page.locator("#point-text").fill("   ");
    await page.locator("#add-point-form button[type='submit']").click();
    check("Whitespace-only journal point fails explicitly and retains its form",
      await page.locator("#tracking-error").isVisible() && await page.locator(".manual-point").count() === 0);
    await page.locator("#point-text").fill(journalText);
    await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
    await page.locator("#tracking-error").waitFor({ state: "visible" });
    check("Unsubmitted journal point prevents silent loss on native close",
      await page.locator("#point-text").inputValue() === journalText &&
      (await page.locator("#tracking-error").textContent()).includes("Valide-les"));
    await page.locator("#add-point-form button[type='submit']").click();
    check("Manual journal entry is inert text, dated and distinct from the meeting decision",
      await page.locator(".manual-point p").textContent() === journalText &&
      await page.locator(".manual-point script").count() === 0 &&
      Boolean(await page.locator(".manual-point time").getAttribute("datetime")) &&
      await page.locator(".meeting-point").count() === 1);
    await page.locator(".sheet-tabs [data-section='items']").click();
    const issueTitle = "Anomalie <img src=x onerror=alert(1)> à examiner";
    await page.locator("#add-item-form [name='title']").fill(issueTitle);
    await page.locator("#add-item-form [name='ref']").fill("javascript:alert(1)");
    await page.locator("#add-item-form button[type='submit']").click();
    check("Anomaly title and external reference remain inert without remote navigation",
      await page.locator(".issue-entry h3").textContent() === issueTitle &&
      await page.locator(".issue-entry img, .issue-entry a").count() === 0 &&
      (await page.locator(".issue-reference").textContent()).includes("javascript:alert(1)"));
    await page.locator(".issue-editor > summary").click();
    await page.locator("[data-edit-item] [name='state']").selectOption("wip");
    await page.locator("[data-edit-item] button[type='submit']").click();
    const updatedIssueTitle = `${issueTitle} — précisée`;
    await page.locator("[data-edit-item] [name='title']").fill(updatedIssueTitle);
    await page.locator("[data-edit-item] [name='ref']").fill("ESSAI-84");
    await page.locator("[data-edit-item] [name='state']").selectOption("done");
    await page.locator("[data-edit-item] button[type='submit']").click();
    await page.locator("[data-edit-item] button[type='submit']").click();
    check("Resolution preserves three transitions without duplicating repeated saves",
      await page.locator(".issue-history li").count() === 3 &&
      await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "0" &&
      await page.locator(".sheet-header .badge").textContent() === "Terminé");
    await page.locator("[data-edit-item] [name='state']").selectOption("open");
    await page.locator("#assistant-link").click();
    check("Unsubmitted anomaly state edit blocks navigation until saved",
      page.url().endsWith("#dossier") && await page.locator("#tracking-error").isVisible());
    await page.locator("[data-edit-item] button[type='submit']").click();
    await close();
    page = await launch();
    await saved(page);
    check("Restart preserves anomaly identity, reference and reopened state",
      await page.locator(".issue-entry").count() === 1 &&
      await page.locator(".issue-entry h3").textContent() === updatedIssueTitle &&
      (await page.locator(".issue-reference").textContent()).includes("ESSAI-84") &&
      await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "1");
    await page.locator(".issue-editor > summary").click();
    check("Restart retains resolution/reopening history without resetting events",
      await page.locator(".issue-history li").count() === 4 &&
      await page.locator(".issue-history li").first().locator("span").textContent() === "À traiter");
    await page.locator(".sheet-tabs [data-section='journal']").click();
    check("Restart retains manual journal alongside its original meeting source",
      await page.locator(".manual-point p").textContent() === journalText &&
      await page.locator(".meeting-point").count() === 1);
    await page.locator(".manual-point").waitFor({ state: "visible" });
    const localState = await page.evaluate(() => window.XLProDesktop.load());
    check("Persisted journal and issue history use the strict current host contract",
      localState.snapshot.schemaVersion === 12 &&
      localState.snapshot.workspace.projects[0].points.length === 1 &&
      localState.snapshot.workspace.projects[0].items[0].history.length === 4);
    await page.locator("#dashboard-link").click();
    await onRoute(page, "dashboard");
    await page.locator(".daily-issues [data-open-project]").click();
    await onRoute(page, "dossier");
    check("Packaged daily shortcut exposes unresolved work even on a completed dossier",
      await page.locator(".sheet-tabs [data-section='items']").getAttribute("aria-pressed") === "true" &&
      await page.locator(".sheet-header .badge").textContent() === "Terminé");

    // Capture a benign synthetic dossier, separate from the hostile-text cases above.
    await page.locator("#new-project").click();
    await page.locator("#project-form [name='title']").fill("Vérifier les conditions de sélection");
    await page.locator("#project-form [name='description']").fill("Conserver le résultat attendu et les conditions du test avant de préparer une correction locale.");
    await page.locator("#project-form [name='contour']").selectOption("Dev");
    await page.locator("#project-form [name='family']").fill("Catalogue");
    const planningDay = await page.evaluate(() => {
      const now = new Date();
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    });
    await page.locator("#project-priority").selectOption("1");
    await page.locator("#project-form [name='start']").fill(planningDay);
    await page.locator("#project-form [name='due']").fill(planningDay);
    await page.locator("#project-form button[type='submit']").click();
    await page.locator("#search").fill("PV-0005");
    await page.locator(".sheet-tabs [data-section='journal']").click();
    await page.locator("#point-text").fill("Le cas attendu est défini. Les conditions de sélection restent à vérifier.");
    await page.locator("#add-point-form button[type='submit']").click();
    await page.locator(".record-composer > summary").click();
    await page.locator("#point-kind").selectOption("decision");
    await page.locator("#point-text").fill("Conserver la référence et les critères avant toute modification de données.");
    await page.locator("#add-point-form button[type='submit']").click();
    await saved(page);
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-journal.png"), fullPage: true });
    await page.locator(".sheet-tabs [data-section='items']").click();
    await page.locator("#add-item-form [name='title']").fill("Documenter l’écart du scénario de vérification");
    await page.locator("#add-item-form [name='ref']").fill("ESSAI-42");
    await page.locator("#add-item-form button[type='submit']").click();
    await page.locator(".issue-editor > summary").click();
    await page.locator("[data-edit-item] [name='state']").selectOption("wip");
    await page.locator("[data-edit-item] button[type='submit']").click();
    await saved(page);
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-anomalies.png"), fullPage: true });
    await page.locator("#tracking-nav a[href='#planning']").click();
    await onRoute(page, "planning");
    await saved(page);
    check("Actual packaged planning shows only the unfinished overdue dossier",
      await page.locator(".planning-row").count() === 1 &&
      await page.locator("[data-planning-group='overdue'] .reference-badge").textContent() === "PV-0005");
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-planning.png"), fullPage: true });
    await close();
    page = await launch();
    await saved(page);
    check("Restart preserves planning route, priority and exact date-only metadata",
      page.url().endsWith("#planning") &&
      await page.locator(".planning-row .priority-label").textContent() === "Priorité haute" &&
      await page.locator(".planning-dates time").last().getAttribute("datetime") === planningDay);
    await page.locator(".planning-project").click();
    await onRoute(page, "dossier");
    check("Packaged planning opens the correct dossier and its retained journal and issues",
      await page.locator(".sheet-header .reference-badge").textContent() === "PV-0005" &&
      await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "1");
    await page.locator("#edit-project").click();
    await page.locator("#project-priority").selectOption("3");
    await page.locator("#project-form [name='start']").fill("");
    await page.locator("#project-form [name='due']").fill("");
    await page.locator("#project-form button[type='submit']").click();
    await page.locator("#tracking-nav a[href='#planning']").click();
    await onRoute(page, "planning");
    await saved(page);
    await close();
    page = await launch();
    await saved(page);
    check("Cleared dates survive actual executable restart without fabricated replacements",
      await page.locator("[data-planning-group='undated'] .planning-row").count() === 1 &&
      await page.locator(".planning-dates time").count() === 0 &&
      await page.locator(".planning-row .priority-label").textContent() === "Priorité basse");
    const planningState = await page.evaluate(() => window.XLProDesktop.load());
    const plannedProject = planningState.snapshot.workspace.projects.find(project => project.num === 5);
    check("Host persists cleared schedule independently from journal, issues and lifecycle",
      plannedProject.start === "" && plannedProject.due === "" && plannedProject.priority === 3 &&
      plannedProject.points.length === 2 && plannedProject.items.length === 1 && plannedProject.status === "wip");
    await page.locator("#tracking-nav a[href='#annual']").click();
    await onRoute(page, "annual");
    const annualYear = Number(await page.locator("#annual-year").inputValue());
    await page.locator("#open-catalogues").click();
    const familyForm = page.locator("[data-classification-kind='family']:not([data-classification-id])");
    await familyForm.locator("[name='name']").fill("Développement XLPro");
    await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
    await page.locator("#tracking-error").waitFor({ state: "visible" });
    check("Actual native close protects an unsubmitted annual classification",
      await familyForm.locator("[name='name']").inputValue() === "Développement XLPro");
    await familyForm.locator("button[type='submit']").click();
    const familyId = await page.locator("[data-classification-kind='family'][data-classification-id]").getAttribute("data-classification-id");
    const goalForm = page.locator("[data-classification-kind='goal']:not([data-classification-id])");
    await goalForm.locator("[name='name']").fill("Fiabiliser les scénarios de vérification");
    await goalForm.locator("button[type='submit']").click();
    const goalId = await page.locator("[data-classification-kind='goal'][data-classification-id]").getAttribute("data-classification-id");
    await page.locator("#search").fill("PV-0005");
    await page.locator("#dossier-list [data-project]").click();
    await onRoute(page, "dossier");
    await page.locator("#edit-project").click();
    await page.locator("#project-form [name='familyId']").selectOption(familyId);
    await page.locator("#project-form [name='goalId']").selectOption(goalId);
    await page.locator("#project-form button[type='submit']").click();
    await page.locator("#new-step-text").fill("Définir les conditions et le résultat attendu");
    await page.locator("#add-step-form button[type='submit']").click();
    await page.locator(".step summary").click();
    await page.locator(".step [name='year']").fill(String(annualYear - 1));
    await page.locator(".step [name='state']").selectOption("ok");
    await page.locator(".step button[type='submit']").click();
    await page.locator("#new-step-text").fill("Vérifier la non-régression du scénario");
    await page.locator("#add-step-form button[type='submit']").click();
    await page.locator(".step").last().locator("summary").click();
    await page.locator(".step").last().locator("[name='year']").fill(String(annualYear - 1));
    await page.locator(".step").last().locator("[name='familyId']").selectOption("");
    await page.locator(".step").last().locator("[name='goalId']").selectOption("");
    await page.locator(".step").last().locator("[name='state']").selectOption("wip");
    await page.locator(".step").last().locator("button[type='submit']").click();
    await page.locator("#tracking-nav a[href='#annual']").click();
    await onRoute(page, "annual");
    await page.locator("#annual-year").selectOption(String(annualYear));
    await page.locator("#annual-query").fill("PV-0005");
    check("Actual packaged annual result uses completion year and inherited objective",
      await page.locator(".annual-task").count() === 1 &&
      (await page.locator("[data-annual-goal]").textContent()).includes("1 terminée(s)"));
    await page.locator("#search").fill("PV-0005");
    await saved(page);
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-annual.png"), fullPage: true });
    await page.locator("#annual-year").selectOption(String(annualYear - 1));
    await saved(page);
    await close();
    page = await launch();
    await saved(page);
    check("Restart preserves annual route, selected year and unfinished planned-year task",
      page.url().endsWith("#annual") &&
      await page.locator("#annual-year").inputValue() === String(annualYear - 1) &&
      await page.locator(".annual-task").count() === 1 &&
      (await page.locator(".annual-task h3").textContent()).includes("non-régression"));
    const annualState = await page.evaluate(() => window.XLProDesktop.load());
    const annualProject = annualState.snapshot.workspace.projects.find(project => project.num === 5);
    check("Restart retains classification identities and explicit opt-outs without altering journal/history",
      annualState.snapshot.schemaVersion === 12 && annualProject.familyId === familyId &&
      annualProject.goalId === goalId && annualProject.steps[0].familyId === undefined &&
      annualProject.steps[1].familyId === "" && annualProject.steps[1].goalId === "" &&
      annualProject.steps[0].year === annualYear - 1 && annualProject.steps[0].doneAt &&
      annualProject.points.length === 2 && annualProject.items[0].history.length === 2);
    page = await runCompletionChecks({ page, getApplication: () => application, launch, close, saved, onRoute,
      resultsDirectory, check });
    page = await runPreservationChecks({ page, getApplication: () => application, launch, close, saved, onRoute,
      resultsDirectory, check });
    page = await runMeetingContextChecks({ page, getApplication: () => application, launch, close, saved, onRoute,
      resultsDirectory, check });
    page = await runStatusChecks({ page, getApplication: () => application, launch, close, saved, onRoute,
      resultsDirectory, check });
    page = await runItemHistoryChecks({ page, getApplication: () => application, launch, close, saved, onRoute,
      resultsDirectory, check });
    page = await runBackupChecks({ page, getApplication: () => application, launch, close, saved, onRoute,
      profile, backupDirectory, resultsDirectory, check });
    page = await runDashboardImportChecks({ page, getApplication: () => application, launch, close, saved,
      profile, backupDirectory, resultsDirectory, check });
    page = await runDashboardMergeChecks({ page, getApplication: () => application, launch, close, saved, onRoute,
      profile, backupDirectory, resultsDirectory, check });
    page = await runOperationalChecks({ page, getApplication: () => application, saved, onRoute,
      backupDirectory, resultsDirectory, check });
    page = await runIntegratedChecks({ page, getApplication: () => application, saved, onRoute,
      backupDirectory, resultsDirectory, check });
    await page.locator("#new-project").click();
    await page.locator("#project-form").getByLabel("Titre du dossier", { exact: true }).fill("Unfinished form");
    await application.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
    await page.locator("#editor-error").waitFor({ state: "visible" });
    check("Unsubmitted dossier form prevents silent loss on close",
      (await page.locator("#editor-error").textContent()).includes("n’est pas enregistré"));
    await page.locator("#cancel-editor").click();
    await close();
    check("No application JavaScript errors occurred", pageErrors.length === 0);
    const result = {
      passed: checks.length, checks, runtime, sqliteVersion,
      profile: "Temporary synthetic profile, removed after this run.",
      executable: path.relative(root, executable)
    };
    fs.rmSync(path.join(resultsDirectory, "failure.json"), { force: true });
    fs.writeFileSync(path.join(resultsDirectory, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
    console.log(JSON.stringify(result, null, 2));
  } catch (error) {
    fs.writeFileSync(path.join(resultsDirectory, "failure.json"), JSON.stringify({
      message: error.stack, checks, pageErrors, url: currentPage?.url(),
      text: currentPage && !currentPage.isClosed() ? await currentPage.locator("body").innerText({ timeout: 5000 }) : ""
    }, null, 2));
    throw error;
  } finally {
    if (application) {
      const exit = application.waitForEvent("close", { timeout: 15000 });
      await application.evaluate(({ app }) => app.exit(0));
      await exit;
    }
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(backupDirectory, { recursive: true, force: true });
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
