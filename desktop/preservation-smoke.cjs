"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");

/** Qualify schema-7 context preservation through actual packaged forms and restart. */
async function runPreservationChecks(context) {
  const { getApplication, launch, close, saved, onRoute, resultsDirectory, check } = context;
  let page = context.page;
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const initial = await state();
  const original = initial.snapshot.workspace.projects.find(project => project.num === 5);
  const goal = initial.snapshot.workspace.goals.find(goal => goal.id === original.goalId);
  await page.locator("#search").fill("PV-0005");
  await page.locator("#dossier-list [data-project]").click(); await onRoute(page, "dossier");
  await page.locator("#project-notes > summary").click();
  let notes = "Contexte de reprise conservé.\n\nComparer les conditions et le résultat attendu avant tout transfert.";
  await page.locator("#project-notes-form textarea").fill(notes);
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await page.locator("#tracking-error").waitFor({ state: "visible" });
  check("Actual native close protects free dossier notes before their explicit submission",
    await page.locator("#project-notes-form textarea").inputValue() === notes);
  await page.locator("#project-notes-form button[type='submit']").click(); await saved(page);
  const noted = (await state()).snapshot.workspace.projects.find(project => project.id === original.id);
  assert.deepEqual(noted, { ...original, notes, updatedAt: noted.updatedAt });
  check("Packaged notes preserve steps, correction dates, lifecycle, history and original journal",
    noted.notes === notes && noted.updatedAt >= original.updatedAt);
  await page.locator(".sheet-tabs [data-section='journal']").click();
  if (!(await page.locator(".record-composer").evaluate(element => element.open))) {
    await page.locator(".record-composer > summary").click();
  }
  await page.locator("#point-text").fill("Le contexte libre reste distinct du journal daté et du rapport.");
  const by = "Équipe de vérification · exemple";
  await page.locator("#add-point-form [name='by']").fill(by);
  await page.locator("#add-point-form button[type='submit']").click(); await saved(page);
  const attributed = (await state()).snapshot.workspace.projects.find(project => project.id === original.id);
  assert.equal(attributed.points.at(-1).by, by);
  assert.deepEqual(attributed.points.slice(0, -1), original.points);
  assert.deepEqual(attributed.steps, original.steps);
  check("Packaged journal persists an explicitly supplied author without rewriting prior events",
    await page.locator(".entry-author").filter({ hasText: by }).count() === 1 &&
    attributed.points.length === original.points.length + 1);
  await page.locator("#search").fill("Contexte de reprise conservé");
  check("Packaged search finds a dossier by its saved free notes", await page.locator("#dossier-list [data-project]").count() === 1);
  await page.locator("#search").fill(by);
  check("Packaged search finds a dossier by its declared journal author", await page.locator("#dossier-list [data-project]").count() === 1);
  const canonical = await state();
  notes = notes.replaceAll("\n", "\r\n");
  canonical.snapshot.workspace.projects.find(project => project.id === original.id).notes = notes;
  assert.equal((await page.evaluate(({ snapshot, revision }) => window.XLProDesktop.save(snapshot, revision), canonical)).ok, true);
  attributed.notes = notes;
  await close(); page = await launch(); await saved(page);
  assert.deepEqual((await state()).snapshot.workspace.projects.find(project => project.id === original.id), attributed);
  await page.locator("#search").fill("PV-0005");
  await page.locator("#project-notes > summary").click();
  check("Actual executable restart restores free notes and journal author separately from Assistant drafts",
    await page.locator("#project-notes-form textarea").inputValue() === notes.replaceAll("\r\n", "\n") &&
    await page.locator(".entry-author").filter({ hasText: by }).count() === 1);
  const unchanged = await state();
  await page.locator("#project-notes-form button[type='submit']").click(); await saved(page);
  assert.deepEqual(await state(), unchanged);
  check("Submitting unchanged notes preserves canonical CRLF bytes and the committed revision despite textarea normalization",
    (await state()).snapshot.workspace.projects.find(project => project.id === original.id).notes === notes);
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-preservation.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-preservation-narrow.png"), fullPage: true });
  check("Notes and attributed journal fit the real minimum desktop width",
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1000));
  await page.locator("#tracking-nav a[href='#annual']").click(); await onRoute(page, "annual");
  const beforeTarget = await state();
  await page.locator("#annual-year").selectOption(String(goal.year));
  await page.locator("#open-catalogues").click();
  let edit = page.locator(`[data-classification-id='${goal.id}'][data-classification-kind='goal']`);
  await edit.locator("..").locator("summary").first().click();
  await edit.locator("[name='target']").fill("2");
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await page.locator("#tracking-error").waitFor({ state: "visible" });
  check("Actual native close protects an unsubmitted annual target",
    await edit.locator("[name='target']").inputValue() === "2");
  await edit.locator("button[type='submit']").click(); await saved(page);
  const withTarget = await state();
  assert.deepEqual(withTarget.snapshot.workspace.projects, beforeTarget.snapshot.workspace.projects);
  check("Packaged goal target is explicit, bounded and separate from realized counts",
    withTarget.snapshot.workspace.goals.find(entry => entry.id === goal.id).target === 2 &&
    (await page.locator(`[data-annual-goal='${goal.id}'] .goal-target`).textContent()).includes("Cible annuelle : 2"));
  await edit.locator("[name='target']").fill(""); await edit.locator("button[type='submit']").click(); await saved(page);
  check("Clearing the target in the executable does not synthesize a replacement quota",
    !Object.hasOwn((await state()).snapshot.workspace.goals.find(entry => entry.id === goal.id), "target"));
  await edit.locator("[name='target']").fill("2"); await edit.locator("button[type='submit']").click(); await saved(page);
  await close(); page = await launch(); await saved(page);
  check("Annual targets survive actual executable restart in the current schema",
    (await state()).snapshot.schemaVersion === 12 &&
    (await state()).snapshot.workspace.goals.find(entry => entry.id === goal.id).target === 2);
  await page.locator(`[data-annual-goal='${goal.id}']`).screenshot({ path: path.join(resultsDirectory, "desktop-goal-target.png") });
  return page;
}

module.exports = { runPreservationChecks };
