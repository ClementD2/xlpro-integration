"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openStore } = require("./store.cjs");
const { createBackup, MAX_BACKUP_BYTES } = require("./backup.cjs");

/** Qualify read-only migration preflight with synthetic exports and real packaged IPC/file I/O. */
async function runDashboardImportChecks(context) {
  const { getApplication, launch, close, saved, profile, backupDirectory, resultsDirectory, check } = context;
  let page = context.page;
  const filename = path.join(backupDirectory, "registre-suivi-synthetic.json");
  const dbPath = path.join(profile, "evaluation.sqlite");
  const stamp = "2026-10-30T08:00:00.000Z";
  const project = (id, num, name) => ({ id, num, name, description: "", status: "wip", priority: 2,
    start: "2026-10-01", due: "2026-11-15", createdAt: stamp, updatedAt: stamp, steps: [], points: [], items: [], notes: "" });
  const source = { version: 1, seq: 4, projects: [
    { ...project("old-one", 1, "Ancien dossier <img src=x onerror=alert(1)>"), status: "done", notes: "Notes à préserver",
      familyId: "family", goalId: "goal", steps: [
        { id: "one", text: "Ancienne réalisation datée", state: "ok", year: 2025, doneAt: "2025-12-31" },
        { id: "two", text: "Ancienne réalisation sans date", state: "ok", year: 2026 }
      ],
      points: [{ id: "point", text: "Décision source", kind: "decision", date: stamp, by: "Auteur fictif", meetingId: "old-meeting" }],
      items: [{ id: "issue", title: "Anomalie historique", type: "bug", state: "done", ref: "REF-1", createdAt: stamp }]
    },
    { ...project("old-two", 4, "Préparer une comparaison reproductible"), steps: [
      { id: "three", text: "Contrôler le cas attendu", state: "wip", familyId: "", goalId: "" }
    ] }
  ], families: [{ id: "family", name: "Développement" }], goals: [{ id: "goal", name: "Fiabilité", year: 2026, target: 3 }],
  meetings: [{ id: "old-meeting", title: "Revue historique", start: "2026-10-30T10:00", end: "2026-10-30T11:00",
    location: "Lieu fictif", attendees: ["Participant fictif"], projectIds: ["old-one"], agendaExtra: "", notes: "Conserver les minutes",
    createdAt: stamp, updatedAt: stamp, closedAt: stamp,
    outcomes: [
      { id: "action", kind: "action", text: "Action déjà transmise", projectId: "old-one", pushedAt: stamp },
      { id: "note", kind: "note", text: "Note générale", projectId: "" }
    ] }]
  };
  fs.writeFileSync(filename, JSON.stringify(source, null, 2));
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const finish = () => page.waitForFunction(() => !document.querySelector("#inspect-dashboard").disabled);
  const openPanel = async () => {
    if (await page.locator("#dashboard-import-panel").isHidden()) await page.locator("#dashboard-import-toggle").click();
  };
  const dialogs = async (options = {}) => {
    await getApplication().evaluate(async ({ dialog, BrowserWindow }, options) => {
      globalThis.dashboardPickerCalls = 0;
      await BrowserWindow.getAllWindows()[0].webContents.executeJavaScript("document.body.dataset.dashboardPicker = ''");
      dialog.showOpenDialog = async () => {
        globalThis.dashboardPickerCalls++;
        if (options.pause) await new Promise(resolve => {
          globalThis.resolveDashboardPicker = resolve;
          void BrowserWindow.getAllWindows()[0].webContents.executeJavaScript("document.body.dataset.dashboardPicker = 'open'");
        });
        return { canceled: Boolean(options.cancel), filePaths: [options.filePath] };
      };
    }, options);
  };
  const inspectFile = async (filePath, options = {}) => {
    await dialogs({ filePath, ...options });
    await page.locator("#inspect-dashboard").click(); await finish();
  };
  await openPanel(); await dialogs({ filePath: filename });
  await page.locator("#new-project").click();
  await page.locator("#project-form [name='title']").fill("Unsubmitted project");
  await page.locator("#inspect-dashboard").click();
  check("Migration preflight protects an unsubmitted editor before selecting any file",
    await page.locator("#editor-error").isVisible() &&
    await getApplication().evaluate(() => globalThis.dashboardPickerCalls) === 0);
  await page.locator("#cancel-editor").click();
  await saved(page);
  const before = await state();
  const beforeDb = fs.readFileSync(dbPath);
  const beforeFile = fs.readFileSync(filename);
  const beforeMtime = fs.statSync(filename).mtimeMs;
  await inspectFile(filename, { cancel: true });
  assert.deepEqual(await state(), before);
  assert.deepEqual(fs.readFileSync(dbPath), beforeDb);
  check("Native preflight cancellation leaves profile and file bytes unchanged",
    await page.locator("#dashboard-import-report").isHidden() &&
    (await page.locator("#dashboard-import-status").textContent()).includes("annulée"));
  await inspectFile(filename);
  assert.deepEqual(await state(), before);
  assert.deepEqual(fs.readFileSync(dbPath), beforeDb);
  assert.deepEqual(fs.readFileSync(filename), beforeFile);
  assert.equal(fs.statSync(filename).mtimeMs, beforeMtime);
  check("Actual packaged analysis reads an original-format export without writing SQLite, checkpoints or source bytes",
    await page.locator("[data-import-count='projects']").textContent() === "2" &&
    await page.locator("[data-import-count='steps']").textContent() === "3" &&
    await page.locator("[data-import-count='completedSteps']").textContent() === "2" &&
    await page.locator("[data-import-count='outcomes']").textContent() === "2");
  for (const code of ["MISSING_ENVIRONMENT", "REFERENCE_CONFLICT", "DATE_ONLY_COMPLETION",
    "UNDATED_COMPLETION", "JOURNAL_MEETING_LINK", "MISSING_ITEM_HISTORY",
    "PROJECTED_OUTCOME", "DERIVED_PLANNED_YEAR", "MISSING_CLOSURE_TIMESTAMP"]) {
    assert.equal(await page.locator(`[data-import-issue='${code}']`).count(), 1, code);
  }
  for (const supported of ["PROJECT_NOTES", "JOURNAL_AUTHOR", "GOAL_TARGET", "MEETING_METADATA", "OUTCOME_AUTHOR"]) {
    assert.equal(await page.locator(`[data-import-issue='${supported}']`).count(), 0, supported);
  }
  check("The compatibility report exposes source-proven preservation gaps rather than fabricating historical data",
    (await page.locator("#dashboard-import-report").textContent()).includes("Aucun import n’est exécuté"));
  await page.locator(".import-projects > summary").click();
  check("Source titles render as inert text and never become image or script elements",
    (await page.locator(".import-rows").textContent()).includes("<img src=x onerror=alert(1)>") &&
    await page.locator("#dashboard-import-report img, #dashboard-import-report script").count() === 0);
  await page.locator(".import-fingerprint > summary").click();
  check("Preflight identifies original bytes and source references without claiming a transfer",
    (await page.locator(".import-fingerprint").textContent()).includes("SHA-256") &&
    (await page.locator(".import-rows").textContent()).includes("PV-0001") &&
    await page.locator("#dashboard-import-report button").count() === 0);
  source.projects[0].name = "Vérifier une sélection historique";
  fs.writeFileSync(filename, JSON.stringify(source, null, 2));
  await inspectFile(filename);
  await page.locator("#search").fill("PV-0005");
  await page.locator("#dashboard-import-panel").evaluate(panel => { panel.scrollTop = 0; });
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-import-preflight.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-import-preflight-narrow.png"), fullPage: true });
  check("Migration preflight fits the real minimum desktop width without hiding its analysis action",
    await page.locator("#inspect-dashboard").isVisible() &&
    await page.locator("#dashboard-import-panel").evaluate(panel => panel.scrollWidth <= panel.clientWidth &&
      panel.getBoundingClientRect().height <= window.innerHeight * 0.65 + 1) &&
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1000));
  if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
  await page.locator("#report").fill("Updated after migration preflight");
  await saved(page);
  check("A later local edit explicitly marks the old conflict report as stale",
    await page.locator("#dashboard-preview-stale").isVisible());
  const afterEdit = await state();
  const afterEditDb = fs.readFileSync(dbPath);
  const backup = path.join(backupDirectory, "not-original-export.json");
  fs.writeFileSync(backup, createBackup(afterEdit.snapshot, "0.8.0", stamp));
  const invalidFiles = [
    ["backup", backup, "export complet"],
    ["truncated", path.join(backupDirectory, "truncated-dashboard.json"), "export complet"],
    ["future", path.join(backupDirectory, "future-dashboard.json"), "version"],
    ["oversized", path.join(backupDirectory, "oversized-dashboard.json"), "16 Mo"]
  ];
  fs.writeFileSync(invalidFiles[1][1], "{");
  fs.writeFileSync(invalidFiles[2][1], JSON.stringify({ ...source, version: 2 }));
  fs.writeFileSync(invalidFiles[3][1], ""); fs.truncateSync(invalidFiles[3][1], MAX_BACKUP_BYTES + 1);
  for (const [label, invalid, message] of invalidFiles) {
    await inspectFile(invalid);
    assert.deepEqual(await state(), afterEdit);
    assert.deepEqual(fs.readFileSync(dbPath), afterEditDb);
    check(`Actual packaged preflight refuses ${label} input without leaving a stale success report visible`,
      await page.locator("#dashboard-import-report").isHidden() &&
      (await page.locator("#dashboard-import-error").textContent()).includes(message));
  }
  check("Migration IPC accepts only an optimistic revision, not a renderer filesystem path",
    (await page.evaluate(() => window.XLProDesktop.inspectDashboard({ path: "untrusted" }))).code === "INVALID_REVISION");
  await dialogs({ filePath: filename, pause: true });
  await page.locator("#inspect-dashboard").click();
  await page.waitForFunction(() => document.body.dataset.dashboardPicker === "open");
  check("Backup dialogs cannot overlap the original-export inspector",
    (await page.evaluate(revision => window.XLProDesktop.exportBackup(revision), afterEdit.revision)).code === "BACKUP_BUSY");
  const writer = openStore(dbPath);
  let concurrent;
  try { const latest = writer.load(); concurrent = writer.save(latest.snapshot, latest.revision); }
  finally { writer.close(); }
  await getApplication().evaluate(() => globalThis.resolveDashboardPicker());
  await finish();
  assert.deepEqual(await state(), { ok: true, ...concurrent, examplesEnabled: true });
  check("A profile revision changed during the native picker invalidates comparison rather than presenting stale compatibility",
    await page.locator("#dashboard-import-report").isHidden() &&
    (await page.locator("#dashboard-import-error").textContent()).includes("a changé"));
  await page.reload(); await saved(page); await openPanel(); await inspectFile(filename);
  check("A fresh reanalysis is available after conflict without importing any source dossier",
    await page.locator("#dashboard-import-report").isVisible() &&
    !(await state()).snapshot.workspace.projects.some(project => project.id === "old-one"));
  await close(); page = await launch(); await saved(page);
  check("Original-export reports and raw source records are not persisted across executable restart",
    await page.locator("#dashboard-import-panel").isHidden() &&
    await page.locator("#dashboard-import-report").isHidden() &&
    !(await page.locator("#dashboard-import-report").textContent()).includes("Vérifier une sélection historique"));
  return page;
}

module.exports = { runDashboardImportChecks };
