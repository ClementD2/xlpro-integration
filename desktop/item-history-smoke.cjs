"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const tracking = require("../preview/domain/tracking-workflow");

async function runItemHistoryChecks(context) {
  const { getApplication, launch, close, saved, onRoute, resultsDirectory, check } = context;
  let page = context.page;
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const seeded = await state();
  // Seed canonical synthetic records through the existing validated IPC, not a legacy import.
  seeded.snapshot.workspace = tracking.createProject(seeded.snapshot.workspace, {
    title: "Reprise d’historique · exemple", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "item-history-example", "2024-01-02T10:00:00.000Z");
  const project = seeded.snapshot.workspace.projects.at(-1);
  project.updatedAt = "2025-01-02T10:00:00.000Z";
  project.items = ["open", "wip", "done"].map(known => ({
    id: `baseline-${known}`, type: known === "wip" ? "feature" : "bug",
    title: known === "done" ? "  Reprendre\r\nla vérification · exemple  " : `État ${known === "open" ? "à traiter" : "en cours"} · exemple`,
    ref: "  REF\r\n42  ", state: known, createdAt: "2024-02-02T10:00:00.000Z",
    historyBaseline: { state: known }, history: []
  }));
  Object.assign(seeded.snapshot.navigation, { activeId: project.id, route: "dossier", section: "items" });
  assert.equal((await page.evaluate(value => window.XLProDesktop.save(value.snapshot, value.revision), seeded)).ok, true);
  await close(); page = await launch(); await saved(page);
  const baseline = await state();
  assert.deepEqual(baseline.snapshot, seeded.snapshot);
  const article = page.locator("[data-item='baseline-done']");
  const form = article.locator("[data-edit-item]");
  check("Actual executable restarts with all known item states and no invented historical events or update dates",
    await page.locator(".item-history-baseline").count() === 3 &&
    await page.locator(".item-updated time").count() === 0 &&
    await page.locator(".issue-history").count() === 0);
  await article.locator("summary").click();
  await form.locator("[name='title']").fill("Modification non enregistrée");
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await page.locator("#tracking-error").waitFor({ state: "visible" });
  assert.deepEqual(await state(), baseline);
  check("Actual native close protects an unsubmitted partial-history edit without committing it", true);
  await form.locator("button[type='reset']").click();
  await form.locator("button[type='submit']").click(); await saved(page);
  assert.deepEqual(await state(), baseline);
  check("Unchanged native submission preserves unknown modification date, exact multiline metadata and committed revision", true);
  await form.locator("[name='state']").selectOption("wip");
  await form.locator("button[type='submit']").click(); await saved(page);
  const transitioned = await state();
  const changed = transitioned.snapshot.workspace.projects.at(-1);
  const updated = changed.items.at(-1);
  assert.deepEqual(updated, { ...project.items.at(-1), state: "wip", updatedAt: changed.updatedAt,
    history: [{ state: "wip", at: changed.updatedAt }] });
  assert.deepEqual(changed.items.slice(0, -1), project.items.slice(0, -1));
  assert.deepEqual(changed.steps, project.steps);
  assert.equal(changed.status, project.status);
  check("Native reopening records one actual transition, preserving an undated baseline and other unknown histories",
    await article.locator(".issue-history li").count() === 1);
  await form.locator("[name='ref']").fill("  REF-actualisée  ");
  await form.locator("button[type='submit']").click(); await saved(page);
  const edited = await state();
  const metadata = edited.snapshot.workspace.projects.at(-1).items.at(-1);
  assert.equal(metadata.ref, "REF-actualisée");
  assert.equal(metadata.title, updated.title);
  assert.deepEqual(metadata.history, updated.history);
  assert.deepEqual(metadata.historyBaseline, updated.historyBaseline);
  await close(); page = await launch(); await saved(page);
  assert.deepEqual(await state(), edited);
  check("Actual restart retains metadata edits separately from state transitions and leaves missing history explicitly unknown",
    await page.locator(".item-history-baseline").count() === 3 &&
    await page.locator(".item-updated time").count() === 1);
  await page.locator("[data-item='baseline-done'] summary").click();
  await page.locator("#search").fill(`PV-${String(project.num).padStart(4, "0")}`);
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-item-history.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-item-history-narrow.png"), fullPage: true });
  check("Known versus missing item history fits the minimum desktop window",
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1000));
  await page.locator("#tracking-nav a[href='#annual']").click(); await onRoute(page, "annual"); await saved(page);
  return page;
}

module.exports = { runItemHistoryChecks };
