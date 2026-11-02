"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { mergeFixture, historicalFixture } = require("./dashboard-merge-fixture.cjs");
const { parseBackup, createBackup } = require("./backup.cjs");
const { openStore } = require("./store.cjs");

async function runDashboardMergeChecks(context) {
  const { getApplication, launch, close, saved, onRoute, profile, backupDirectory, resultsDirectory, check } = context;
  let page = context.page;
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const filename = path.join(backupDirectory, "synthetic-dashboard-merge.json");
  const backup = path.join(backupDirectory, "synthetic-before-merge.json");
  const raw = mergeFixture();
  const initial = await state();
  raw.families[0].name = initial.snapshot.workspace.families[0].name;
  raw.projects[0].goalId = initial.snapshot.workspace.goals[0].id;
  raw.goals[0].id = initial.snapshot.workspace.goals[0].id;
  const bytes = Buffer.from(JSON.stringify(raw, null, 2));
  fs.writeFileSync(filename, bytes);
  const dbPath = path.join(profile, "evaluation.sqlite");
  const finish = () => page.waitForFunction(() => !document.querySelector("#prepare-dashboard-merge").disabled);
  const openPanel = async () => {
    if (await page.locator("#dashboard-import-panel").isHidden()) await page.locator("#dashboard-import-toggle").click();
  };
  const dialogs = options => getApplication().evaluate(({ dialog, BrowserWindow }, options) => {
    globalThis.mergeCalls = [];
    const pause = async phase => {
      globalThis.mergePhase = phase;
      if (options.pause === phase) {
        await new Promise(resolve => {
          globalThis.resolveMergeDialog = resolve;
          void BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(`document.body.dataset.mergePhase = ${JSON.stringify(phase)}`);
        });
      }
    };
    dialog.showOpenDialog = async (_window, settings) => {
      globalThis.mergeCalls.push({ type: "open", settings }); await pause("open");
      return { canceled: Boolean(options.cancelOpen), filePaths: [options.source] };
    };
    dialog.showSaveDialog = async (_window, settings) => {
      globalThis.mergeCalls.push({ type: "save", settings }); await pause("save");
      return { canceled: Boolean(options.cancelSave), filePath: options.backup };
    };
    dialog.showMessageBox = async (_window, settings) => {
      globalThis.mergeCalls.push({ type: "confirm", settings }); await pause("confirm");
      return { response: options.cancelConfirm ? 0 : 1 };
    };
  }, { source: filename, backup, ...options });
  const prepare = async options => {
    await dialogs(options || {}); await openPanel();
    await page.locator("#prepare-dashboard-merge").click(); await finish();
  };
  const resolve = async () => {
    for (const select of await page.locator("[data-merge-kind='projects'] select").all()) await select.selectOption("renumber");
    await page.locator("[data-merge-kind='families'] select").selectOption(`reuse:${initial.snapshot.workspace.families[0].id}`);
    await page.locator("[data-merge-kind='goals'] select").selectOption(`reuse:${initial.snapshot.workspace.goals[0].id}`);
    assert.equal(await page.locator("[data-merge-kind='families'] [name='newName']").isDisabled(), true);
    assert.equal(await page.locator("[data-merge-kind='goals'] [name='newName']").isDisabled(), true);
    await page.locator("#merge-decisions button[type='submit']").click(); await finish();
    await page.locator("#merge-ack").check();
    assert.equal(await page.locator("#commit-dashboard-merge").isEnabled(), true);
  };
  const commit = async options => {
    await dialogs(options || {});
    await page.locator("#commit-dashboard-merge").click(); await finish();
  };
  await openPanel();
  const before = await state();
  const beforeDb = fs.readFileSync(dbPath);
  await prepare({ cancelOpen: true });
  assert.deepEqual(await state(), before);
  assert.deepEqual(fs.readFileSync(dbPath), beforeDb);
  check("Preparing additive migration can be cancelled without changing source, SQLite or checkpoints",
    await page.locator("#dashboard-merge-preview").isHidden());
  await prepare();
  assert.deepEqual(await state(), before);
  assert.deepEqual(fs.readFileSync(dbPath), beforeDb);
  assert.deepEqual(fs.readFileSync(filename), bytes);
  check("Actual native merge preparation is read-only and requires explicit occupied-reference/catalogue decisions",
    await page.locator("#commit-dashboard-merge").isDisabled() &&
    await page.locator("[data-merge-kind='projects'] select").first().inputValue() === "" &&
    await page.locator("[data-merge-kind='families'] select").inputValue() === "" &&
    (await page.locator("#dashboard-merge-preview").textContent()).includes("non renseigné"));
  await page.locator("[data-merge-kind='projects'] select").first().selectOption("renumber");
  await page.locator("#dashboard-link").click();
  check("Unrecalculated merge decisions cannot be silently discarded by navigation or submitted as a verified plan",
    await page.locator("#tracking-error").isVisible() && await page.locator("#commit-dashboard-merge").isDisabled());
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  assert.deepEqual(await state(), before);
  check("Actual Windows close protects unsubmitted merge decisions and leaves the profile unchanged", await page.locator("#tracking-error").isVisible());
  await resolve();
  assert.deepEqual(await state(), before);
  await page.locator("#search").fill(`PV-${String(initial.snapshot.workspace.projects.at(-1).num).padStart(4, "0")}`);
  await page.locator("#dashboard-import-panel").evaluate(panel => {
    panel.scrollTop = document.querySelector("#merge-heading").offsetTop - panel.offsetTop - 12;
  });
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-merge-plan.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-merge-plan-narrow.png"), fullPage: true });
  check("Explicit merge references and classifications fit the minimum Windows window",
    await page.locator("#dashboard-import-panel").evaluate(panel => panel.scrollWidth <= panel.clientWidth));
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1000));
  await commit({ cancelSave: true });
  assert.deepEqual(await state(), before);
  check("Cancelling mandatory pretransfer backup prevents any merge", !fs.existsSync(backup));
  await commit({ backup: filename });
  assert.deepEqual(await state(), before);
  assert.deepEqual(fs.readFileSync(filename), bytes);
  check("The source export cannot be overwritten by the pretransfer backup",
    await page.locator("#dashboard-import-error").isVisible());
  const denied = path.join(backupDirectory, "merge-directory.json");
  fs.mkdirSync(denied);
  await commit({ backup: denied });
  assert.deepEqual(await state(), before);
  check("Failed backup leaves the source/profile unchanged and cannot become a successful transfer",
    fs.statSync(denied).isDirectory() &&
    !fs.readdirSync(backupDirectory).some(name => name.startsWith(".xlpro-backup-")));
  await commit({ cancelConfirm: true });
  assert.deepEqual(await state(), before);
  assert.deepEqual(parseBackup(fs.readFileSync(backup)).snapshot, before.snapshot);
  const confirmation = await getApplication().evaluate(() => globalThis.mergeCalls.find(call => call.type === "confirm").settings);
  check("Fusion has a separate default-cancel confirmation after a verified complete external backup",
    confirmation.defaultId === 0 && confirmation.cancelId === 0 && confirmation.detail.includes("restent inchangés"));
  fs.appendFileSync(filename, " ");
  await commit();
  assert.deepEqual(await state(), before);
  check("Changed source bytes invalidate the prepared transfer before any record is committed",
    await page.locator("#dashboard-merge-preview").isHidden() &&
    (await page.locator("#dashboard-import-error").textContent()).includes("a changé"));
  fs.writeFileSync(filename, bytes);
  await prepare(); await resolve();
  await dialogs({ pause: "confirm" });
  await page.locator("#commit-dashboard-merge").click();
  await page.waitForFunction(() => document.body.dataset.mergePhase === "confirm");
  check("Merge confirmation excludes overlapping native backup and preparation operations",
    (await page.evaluate(revision => window.XLProDesktop.exportBackup(revision), before.revision)).code === "BACKUP_BUSY");
  const writer = openStore(dbPath);
  let concurrent;
  try { const latest = writer.load(); concurrent = writer.save(latest.snapshot, latest.revision); }
  finally { writer.close(); }
  await getApplication().evaluate(() => globalThis.resolveMergeDialog());
  await finish();
  assert.deepEqual(await state(), { ok: true, ...concurrent, examplesEnabled: true });
  check("An external writer during final confirmation invalidates the plan rather than overwriting newer work",
    await page.locator("#dashboard-merge-preview").isHidden());
  await page.reload(); await saved(page); await prepare(); await resolve();
  const sourceMtime = fs.statSync(filename).mtimeMs;
  const previous = await state();
  await commit();
  await saved(page);
  const merged = await state();
  assert.equal(merged.snapshot.workspace.projects.length, previous.snapshot.workspace.projects.length + 3);
  assert.deepEqual(merged.snapshot.workspace.projects.slice(0, -3), previous.snapshot.workspace.projects);
  assert.deepEqual(merged.snapshot.workspace.families, previous.snapshot.workspace.families);
  assert.deepEqual(merged.snapshot.workspace.goals, previous.snapshot.workspace.goals);
  assert.deepEqual(merged.snapshot.workspace.meetings, previous.snapshot.workspace.meetings);
  assert.deepEqual(merged.snapshot.drafts, previous.snapshot.drafts);
  assert.deepEqual(merged.snapshot.reports, previous.snapshot.reports);
  assert.deepEqual(merged.snapshot.navigation, previous.snapshot.navigation);
  assert.deepEqual(parseBackup(fs.readFileSync(backup)).snapshot, previous.snapshot);
  assert.deepEqual(fs.readFileSync(filename), bytes);
  assert.equal(fs.statSync(filename).mtimeMs, sourceMtime);
  const first = merged.snapshot.workspace.projects.at(-3);
  assert.equal(first.scope, "unknown"); assert.equal(first.contour, "Non précisé");
  assert.equal(first.notes, raw.projects[0].notes);
  assert.deepEqual(first.points, raw.projects[0].points.map(({ date, ...point }) => ({ ...point, at: date, origin: "dashboard" })));
  assert.equal(first.items[0].ref, raw.projects[0].items[0].ref);
  assert.deepEqual(first.items[0].historyBaseline, { state: "done" });
  assert.equal(Object.hasOwn(first.items[0], "updatedAt"), false);
  assert.equal(Object.hasOwn(first, "closedAt"), false);
  check("Confirmed native migration atomically adds source-faithful unknown-environment dossiers without replacing current work",
    first.dashboardSource.num === 1 && first.dashboardSource.id === raw.projects[0].id &&
    first.statusMode === "manual" && first.status === "done" && merged.revision > previous.revision);
  assert.deepEqual(parseBackup(createBackup(merged.snapshot, "0.13.0", new Date().toISOString())).snapshot, merged.snapshot);
  check("Merged original identities, references, raw notes/authors and unknown histories survive a full checksummed backup", true);
  await close(); page = await launch(); await saved(page);
  assert.deepEqual(await state(), merged);
  check("Actual executable restart preserves the entire committed fusion and original-source provenance",
    await page.locator("#dashboard-merge-preview").isHidden());
  await page.locator("#dashboard-link").click(); await onRoute(page, "dashboard"); await saved(page);
  await page.locator("#search").fill(first.title);
  await page.locator(`#dossier-list [data-project='${first.id}']`).click(); await onRoute(page, "dossier"); await saved(page);
  check("Imported dossier discloses its unknown environment and old reference without claiming it was created locally",
    (await page.locator(".scope").textContent()).includes("Environnement non renseigné") &&
    (await page.locator(".aside-section").first().textContent()).includes("PV-0001"));
  await page.locator("#edit-project").click();
  check("Editing an imported dossier retains explicit unknown scope instead of defaulting to local",
    await page.locator("#project-form [name='scope']").inputValue() === "unknown");
  await page.locator("#cancel-editor").click();
  await page.locator(".sheet-tabs [data-section='journal']").click();
  check("Historical source journal does not assert that the dossier was created in the new application",
    (await page.locator(".journal-entry").last().textContent()).includes("ancien Dashboard") &&
    (await page.locator(".imported-point .entry-origin").textContent()).includes("ancien Dashboard"));
  await page.locator("#tracking-nav a[href='#dashboard']").click(); await onRoute(page, "dashboard"); await saved(page);
  const row = page.locator(".today-row").filter({ has: page.locator(`[data-open-project='${first.id}']`) });
  check("Daily overview distinguishes an unknown imported environment from an isolated local base",
    await row.locator(".environment-pill").textContent() === "Non renseigné");
  await prepare();
  check("A repeated or updated export is matched by original identity, never duplicated by title or a new file hash",
    (await page.locator("[data-merge-kind='projects'] select").evaluateAll(selects => selects.every(select => select.value === "skip"))));
  await page.locator("#cancel-dashboard-merge").click(); await finish();
  check("Discarding a repeat-import plan changes no dossier",
    (await state()).snapshot.workspace.projects.length === merged.snapshot.workspace.projects.length);
  const history = historicalFixture(), historyBefore = await state();
  history.projects = [history.projects[0]];
  const historicalProject = history.projects[0];
  historicalProject.id = "synthetic-historical-project";
  historicalProject.num = historyBefore.snapshot.workspace.seq + 1;
  history.seq = historicalProject.num;
  historicalProject.name = "Historical precision - synthetic dossier";
  delete historicalProject.familyId; delete historicalProject.goalId;
  history.families = []; history.goals = [];
  history.meetings[0].projectIds = [historicalProject.id];
  history.meetings[0].outcomes[0].projectId = historicalProject.id;
  const historicalBytes = Buffer.from(JSON.stringify(history));
  fs.writeFileSync(filename, historicalBytes);
  await prepare();
  check("Historical step and meeting transfer is supported by the actual native preparation journey",
    (await page.locator("#dashboard-merge-preview").textContent()).includes("1 réunion(s) archivée(s)") &&
    await page.locator("#merge-decisions [name='action']").first().inputValue() === "keep");
  await page.locator("#merge-ack").check();
  await commit({ backup: path.join(backupDirectory, "synthetic-before-historical.json") }); await saved(page);
  const historical = await state(), imported = historical.snapshot.workspace.projects.at(-1);
  assert.equal(imported.steps.length, 4);
  assert.equal(imported.steps[0].doneAt, undefined);
  assert.equal(imported.steps[1].dashboardSource.doneAt, "2023-12-31");
  assert.equal(imported.steps[2].doneAt, historicalProject.steps[2].doneAt);
  const archive = historical.snapshot.workspace.meetings.at(-1);
  assert.equal(archive.outcomes[0].pushedAt, historicalProject.points[0].date);
  assert.equal(imported.points[0].meetingId, archive.id);
  assert.deepEqual(historical.snapshot.workspace.projects.slice(0, -1), historyBefore.snapshot.workspace.projects);
  check("Native transfer preserves missing, day-only and exact UTC completions and explicit meeting links without replay", true);
  await close(); page = await launch(); await saved(page);
  assert.deepEqual(await state(), historical);
  check("Packaged restart retains historical precision and does not recreate an extra meeting action",
    (await state()).snapshot.workspace.projects.at(-1).steps.length === 4);
  await page.locator("#tracking-nav a[href='#meetings']").click(); await onRoute(page, "meetings");
  await page.locator("#meeting-picker").selectOption(archive.id);
  check("Imported minutes are clearly archived, read-only and never advertise a second closure",
    (await page.locator(".meeting-header").textContent()).includes("Archive") &&
    await page.locator("#close-meeting").count() === 0 && await page.locator("#add-outcome").count() === 0 &&
    (await page.locator(".meeting-guide").textContent()).includes("Aucun rapprochement"));
  await page.locator("#dashboard-link").click(); await onRoute(page, "dashboard");
  await page.locator("#search").fill(imported.title);
  await page.locator(`#dossier-list [data-project='${imported.id}']`).click(); await onRoute(page, "dossier");
  await page.locator(".step-detail summary").first().click();
  check("Historical completion editor shows the missing date instead of fabricating a current timestamp",
    (await page.locator("[data-edit-step='undated']").textContent()).includes("date et heure non renseignées") &&
    await page.locator("[data-edit-step='undated'] [name='completedOn']").inputValue() === "");
  await page.locator("[data-edit-step='undated'] button[type='submit']").click(); await saved(page);
  const unchanged = (await state()).snapshot.workspace.projects.at(-1);
  assert.deepEqual(unchanged.steps[0], imported.steps[0]);
  check("Unchanged native historical-step submission retains original whitespace, precision and source identity", true);
  assert.deepEqual(fs.readFileSync(filename), historicalBytes);
  return page;
}

module.exports = { runDashboardMergeChecks };
