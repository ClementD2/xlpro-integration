"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");

async function runStatusChecks(context) {
  const { getApplication, launch, close, saved, onRoute, resultsDirectory, check } = context;
  let page = context.page;
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const original = (await state()).snapshot.workspace.projects.find(project => project.num === 5);
  await page.locator("#search").fill("PV-0005");
  await page.locator("#dossier-list [data-project]").click(); await onRoute(page, "dossier"); await saved(page);
  await page.locator("#project-status > summary").click();
  let form = page.locator("#project-status-form");
  await form.locator("[name='mode']").selectOption("manual");
  await form.locator("[name='status']").selectOption("done");
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await page.locator("#tracking-error").waitFor({ state: "visible" });
  check("Actual native close protects an unsubmitted independent dossier status",
    await form.locator("[name='status']").inputValue() === "done" &&
    (await state()).snapshot.workspace.projects.find(project => project.id === original.id).status === original.status);
  await form.locator("button[type='submit']").click(); await saved(page);
  const declared = (await state()).snapshot.workspace.projects.find(project => project.id === original.id);
  assert.deepEqual(declared.steps, original.steps);
  assert.deepEqual(declared.points, original.points);
  assert.deepEqual(declared.items, original.items);
  check("Manual dossier completion records an actual transition without completing work or rewriting history",
    declared.statusMode === "manual" && declared.status === "done" && declared.closedAt === declared.updatedAt &&
    declared.steps.some(step => step.state !== "ok"));
  await page.locator("#new-step-text").fill("Conserver le statut choisi pendant la vérification");
  await page.locator("#add-step-form button[type='submit']").click(); await saved(page);
  const modified = await state();
  const record = modified.snapshot.workspace.projects.find(project => project.id === original.id);
  assert.equal(record.status, "done");
  assert.equal(record.closedAt, declared.closedAt);
  assert.deepEqual(record.steps.slice(0, -1), original.steps);
  check("Adding pending work leaves a manually completed dossier and its recorded closure unchanged", record.steps.at(-1).state === "todo");
  delete record.closedAt;
  assert.equal((await page.evaluate(value => window.XLProDesktop.save(value.snapshot, value.revision), modified)).ok, true);
  await close(); page = await launch(); await saved(page);
  assert.deepEqual((await state()).snapshot, modified.snapshot);
  await page.locator("#project-status > summary").click();
  form = page.locator("#project-status-form");
  check("Actual executable represents an undated closed dossier without inventing a historical timestamp",
    (await page.locator("#project-closure-date").textContent()).includes("Date de clôture non renseignée") &&
    await page.locator(".next-step h2").textContent() === "Dossier déclaré terminé" &&
    await form.locator("[name='mode']").inputValue() === "manual" &&
    await page.locator(".sheet-header .badge").textContent() === "Terminé");
  const unchanged = await state();
  await form.locator("button[type='submit']").click(); await saved(page);
  assert.deepEqual(await state(), unchanged);
  check("Unchanged manual status submission retains missing closure, actual update time and committed revision", true);
  await page.locator("#search").fill("PV-0005");
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-status.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-status-narrow.png"), fullPage: true });
  check("Explicit status and honest undated-closure controls fit the minimum desktop window",
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1000));
  await page.locator("#tracking-nav a[href='#annual']").click(); await onRoute(page, "annual"); await saved(page);
  return page;
}

module.exports = { runStatusChecks };
