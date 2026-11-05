"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { parseBackup, MAX_BACKUP_BYTES } = require("./backup.cjs");
const { openStore } = require("./store.cjs");

async function runBackupChecks(context) {
  const { getApplication, launch, close, saved, onRoute, profile, backupDirectory, resultsDirectory, check } = context;
  let page = context.page;
  const filename = path.join(backupDirectory, "XLPro-Integration-evaluation.json");
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const finish = () => page.waitForFunction(() => !document.querySelector("#import-backup").disabled);
  const openPanel = async () => {
    if (await page.locator("#backup-panel").isHidden()) await page.locator("#backup-toggle").click();
  };
  const dialogs = async (options = {}) => {
    // Replace native choices only in this owned packaged test process. All file and SQLite I/O remains real.
    await getApplication().evaluate(async ({ dialog, BrowserWindow }, options) => {
      globalThis.backupCalls = [];
      const mark = async phase => BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(
        `document.body.dataset.backupDialog = ${JSON.stringify(phase)}`);
      await mark("");
      dialog.showSaveDialog = async (_window, settings) => {
        globalThis.backupCalls.push({ type: "save", settings });
        await mark("save");
        return { canceled: Boolean(options.cancelSave), filePath: options.filePath };
      };
      dialog.showOpenDialog = async (_window, settings) => {
        globalThis.backupCalls.push({ type: "open", settings });
        await mark("open");
        return { canceled: Boolean(options.cancelOpen), filePaths: [options.filePath] };
      };
      dialog.showMessageBox = async (_window, settings) => {
        globalThis.backupCalls.push({ type: "confirmation", settings });
        if (options.pauseConfirmation) {
          await new Promise(resolve => {
            globalThis.resolveBackupConfirmation = resolve;
            void mark("confirmation");
          });
        } else await mark("confirmation");
        return { response: options.cancelConfirmation ? 0 : 1 };
      };
    }, options);
  };
  const calls = () => getApplication().evaluate(() => globalThis.backupCalls);
  const importFile = async (filePath, options = {}) => {
    await dialogs({ filePath, ...options });
    await page.locator("#import-backup").click();
    await finish();
  };
  await openPanel();
  await dialogs({ cancelSave: true });
  await page.locator("#new-project").click();
  await page.locator("#project-form [name='title']").fill("Never exported form");
  await page.locator("#export-backup").click();
  check("External export protects an unsubmitted project editor before opening a file picker",
    await page.locator("#editor-error").isVisible() && (await calls()).length === 0);
  await page.locator("#cancel-editor").click();
  await page.locator("#open-catalogues").click();
  const familyDraft = page.locator("[data-classification-kind='family']:not([data-classification-id])");
  await familyDraft.locator("[name='name']").fill("Never exported classification");
  await page.locator("#import-backup").click();
  check("External restore protects an unsubmitted inline form without selecting a file",
    await page.locator("#tracking-error").isVisible() && (await calls()).length === 0 &&
    await familyDraft.locator("[name='name']").inputValue() === "Never exported classification");
  await familyDraft.locator("button[type='reset']").click();
  await saved(page);
  const beforeCancel = await state();
  await page.locator("#export-backup").click(); await finish();
  assert.deepEqual(await state(), beforeCancel);
  const saveSettings = (await calls())[0].settings;
  check("Native export cancellation preserves state and requests explicit Windows overwrite confirmation",
    (await page.locator("#backup-status").textContent()).includes("annulée") &&
    saveSettings.properties.includes("showOverwriteConfirmation"));
  const blocked = path.join(profile, "must-not-write.json");
  await dialogs({ filePath: blocked });
  await page.locator("#export-backup").click(); await finish();
  check("Backup selection cannot write inside the application's own profile",
    !fs.existsSync(blocked) && (await page.locator("#backup-error").textContent()).includes("hors du dossier"));
  const denied = path.join(backupDirectory, "unwritable.json");
  fs.mkdirSync(denied);
  await dialogs({ filePath: denied });
  await page.locator("#export-backup").click(); await finish();
  check("An actual failed file replacement stays explicit without losing the local state or temporary-file cleanup",
    (await page.locator("#backup-error").textContent()).includes("n’a pas abouti") &&
    fs.statSync(denied).isDirectory() &&
    !fs.readdirSync(backupDirectory).some(name => name.startsWith(".xlpro-backup-")));
  await page.locator("#assistant-link").click();
  await onRoute(page, "assistant");
  const report = "Brouillon conservé dans la sauvegarde externe du suivi.";
  if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
  await page.locator("#report").fill(report);
  await dialogs({ filePath: filename });
  await page.locator("#export-backup").click(); await finish();
  const sourceBytes = fs.readFileSync(filename);
  const source = parseBackup(sourceBytes).snapshot;
  assert.deepEqual(source, (await state()).snapshot);
  check("Native external backup retains undated item baselines, absent update dates and only actual later transitions",
    source.workspace.projects.some(project => project.items.some(item =>
      item.historyBaseline?.state === "open" && !Object.hasOwn(item, "updatedAt") && item.history.length === 0) &&
      project.items.some(item => item.historyBaseline?.state === "done" && item.state === "wip" &&
        item.history.length === 1 && item.history[0].state === "wip" && item.ref === "REF-actualisée")));
  check("External backup preserves independent dossier status and intentionally unknown historical closure",
    source.workspace.projects.some(project => project.statusMode === "manual" && project.status === "done" &&
      !Object.hasOwn(project, "closedAt") && project.steps.some(step => step.state !== "ok")));
  check("External backup includes minutes context, civil dates, inert calendar reference and declared outcome authors",
    source.workspace.meetings.some(meeting => meeting.context?.start === "2026-03-29T02:30" &&
      meeting.context.icsUid === "synthetic-inert-calendar-identifier" && meeting.updatedAt === meeting.closedAt &&
      meeting.outcomes.every(outcome => outcome.by === "Équipe de vérification · exemple")));
  check("External file retains free dossier notes, declared journal authors and explicit annual targets",
    source.workspace.projects.some(project => project.notes?.includes("Contexte de reprise conservé") &&
      project.points.some(point => point.by === "Équipe de vérification · exemple")) &&
    source.workspace.goals.some(goal => goal.target === 2));
  check("Actual packaged export flushes the latest report and writes the entire verified snapshot outside the profile",
    source.drafts.some(([, text]) => text === report) && source.workspace.projects.length >= 2 &&
    source.workspace.goals.length > 0 && await page.locator("#backup-error").isHidden());
  check("External backup includes explicit historical realization dates without rewriting recorded completion times",
    source.schemaVersion === 12 && source.workspace.projects.some(project =>
      project.steps.some(step => step.completedOn && step.doneAt && step.completedOn < project.createdAt.slice(0, 10))));
  const beforeImport = await state();
  await importFile(filename, { cancelOpen: true });
  assert.deepEqual(await state(), beforeImport);
  check("Native open-picker cancellation leaves the whole local snapshot unchanged", (await calls()).length === 1);
  await importFile(filename, { cancelConfirmation: true });
  assert.deepEqual(await state(), beforeImport);
  const confirmation = (await calls()).find(call => call.type === "confirmation").settings;
  check("Restoration has a separate default-cancel whole-state warning after file verification",
    confirmation.defaultId === 0 && confirmation.cancelId === 0 &&
    confirmation.detail.includes("seront remplacés") && confirmation.detail.includes("uniquement s’il est valide"));
  const changed = JSON.parse(sourceBytes);
  changed.payload += " ";
  const future = JSON.parse(sourceBytes); future.formatVersion = 2;
  for (const [name, contents, errorText] of [
    ["truncated", sourceBytes.subarray(0, 40), "valide"],
    ["changed", JSON.stringify(changed), "endommagé"],
    ["future", JSON.stringify(future), "autre version"],
    ["oversized", null, "16 Mo"]
  ]) {
    const invalid = path.join(backupDirectory, `${name}.json`);
    fs.writeFileSync(invalid, contents || "");
    if (!contents) fs.truncateSync(invalid, MAX_BACKUP_BYTES + 1);
    await importFile(invalid);
    assert.deepEqual(await state(), beforeImport);
    check(`Actual packaged import rejects ${name} backup before replacement confirmation`,
      (await page.locator("#backup-error").textContent()).includes(errorText) &&
      !(await calls()).some(call => call.type === "confirmation"));
  }
  check("A healthy profile cannot request the corrupt-profile recovery token",
    (await page.evaluate(() => window.XLProDesktop.importBackup(null))).code === "INVALID_REVISION");
  check("Backup IPC refuses non-revision payloads rather than exposing a generic path capability",
    (await page.evaluate(() => window.XLProDesktop.exportBackup({ path: "untrusted" }))).code === "INVALID_REVISION");
  await dialogs({ filePath: filename, pauseConfirmation: true });
  await page.locator("#import-backup").click();
  await page.waitForFunction(() => document.body.dataset.backupDialog === "confirmation");
  check("Concurrent native backup requests are refused while the confirmation remains open",
    (await page.evaluate(revision => window.XLProDesktop.exportBackup(revision), beforeImport.revision)).code === "BACKUP_BUSY");
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  check("The owned window cannot close while an external restore is awaiting native confirmation", !page.isClosed());
  const writer = openStore(path.join(profile, "evaluation.sqlite"));
  let concurrent;
  try {
    const latest = writer.load();
    latest.snapshot.reports = [["demo-envelope", "Concurrent writer must be preserved"]];
    concurrent = writer.save(latest.snapshot, latest.revision);
  } finally { writer.close(); }
  await getApplication().evaluate(() => globalThis.resolveBackupConfirmation());
  await finish();
  assert.deepEqual(await state(), { ok: true, ...concurrent, examplesEnabled: true });
  check("A revision changed during native confirmation prevents the external restore and preserves the other writer",
    (await page.locator("#backup-error").textContent()).includes("a changé") && await page.locator("#save-error").isVisible());
  await page.reload(); await saved(page); await openPanel();
  const prior = await state();
  await importFile(filename);
  assert.deepEqual((await state()).snapshot, source);
  const inspect = new DatabaseSync(path.join(profile, "evaluation.sqlite"), { readOnly: true });
  const previous = inspect.prepare("SELECT payload FROM checkpoints ORDER BY revision DESC LIMIT 1").get();
  inspect.close();
  assert.deepEqual(JSON.parse(previous.payload), prior.snapshot);
  assert.deepEqual(fs.readFileSync(filename), sourceBytes);
  check("Confirmed restoration atomically replaces the whole state, keeps the valid previous state and leaves its source file intact",
    (await state()).revision > prior.revision && await page.locator("#save-error").isHidden());
  await page.locator("#search").fill("PV-0005");
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-backup.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-backup-narrow.png"), fullPage: true });
  check("Expanded external backup controls remain usable at the actual minimum desktop width",
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth) &&
    await page.locator("#export-backup").isVisible() && await page.locator("#import-backup").isVisible());
  await close();
  const freshProfile = path.join(backupDirectory, "xlpro-evaluation-test-restored");
  page = await launch(freshProfile); await saved(page); await openPanel();
  check("The restoration target starts as an independent fresh profile", (await state()).snapshot.workspace.projects.length === 0);
  await importFile(filename);
  assert.deepEqual((await state()).snapshot, source);
  check("External file alone restores dossiers, annual catalogues, meetings, reports and navigation into a fresh profile",
    (await state()).revision === 2);
  await close();
  page = await launch(freshProfile); await saved(page);
  assert.deepEqual((await state()).snapshot, source);
  check("The externally restored fresh profile survives a real packaged restart without duplicate meeting projections", true);
  await close();
  const corrupt = new DatabaseSync(path.join(freshProfile, "evaluation.sqlite"));
  corrupt.exec("UPDATE current_state SET payload='damaged'");
  corrupt.close();
  page = await launch(freshProfile);
  await page.locator("#save-error").waitFor({ state: "visible" });
  check("Damaged current payload fails closed before explicit external recovery",
    await page.locator(".app-layout").getAttribute("inert") !== null && (await state()).code === "CORRUPT_STATE");
  await openPanel(); await importFile(filename); await saved(page);
  assert.deepEqual((await state()).snapshot, source);
  check("Native confirmed external restoration recovers an unreadable payload without silently reseeding examples",
    await page.locator(".app-layout").getAttribute("inert") === null && (await state()).revision === 3);
  await close();
  const brokenFile = path.join(freshProfile, "evaluation.sqlite");
  fs.writeFileSync(brokenFile, "Deliberately invalid SQLite file");
  const brokenBytes = fs.readFileSync(brokenFile);
  page = await launch(freshProfile);
  await page.locator("#save-error").waitFor({ state: "visible" });
  await openPanel(); await importFile(filename);
  assert.deepEqual(fs.readFileSync(brokenFile), brokenBytes);
  check("Structural SQLite damage stays explicit and is not falsely presented as repaired by backup import",
    await page.locator("#backup-error").isVisible() && (await calls()).length === 0 &&
    await page.locator(".app-layout").getAttribute("inert") !== null);
  await close(true);
  page = await launch(); await saved(page);
  assert.deepEqual((await state()).snapshot, source);
  return page;
}

module.exports = { runBackupChecks };
