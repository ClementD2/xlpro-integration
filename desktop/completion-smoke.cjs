"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");

/** Qualify historical-date corrections in the actual packaged UI and its persisted profile. */
async function runCompletionChecks(context) {
  const { getApplication, launch, close, saved, onRoute, resultsDirectory, check } = context;
  let page = context.page;
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const before = await state();
  const original = before.snapshot.workspace.projects.find(project => project.num === 5);
  const year = new Date().getFullYear();
  const historical = `${year - 1}-12-31`;
  await page.locator("#search").fill("PV-0005");
  await page.locator("#dossier-list [data-project]").click(); await onRoute(page, "dossier");
  let step = page.locator(".step").first();
  await step.locator("summary").click();
  await step.locator("[name='correctCompletion']").check();
  await step.locator("[name='completedOn']").fill(historical);
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await page.locator("#tracking-error").waitFor({ state: "visible" });
  check("Actual native close protects an unsubmitted realization correction",
    await step.locator("[name='completedOn']").inputValue() === historical &&
    await page.locator("#tracking-error").isVisible());
  await step.locator("button[type='submit']").click(); await saved(page);
  const corrected = (await state()).snapshot.workspace.projects.find(project => project.num === 5);
  assert.deepEqual(corrected.steps[0], { ...original.steps[0], completedOn: historical });
  assert.deepEqual(corrected.steps.slice(1), original.steps.slice(1));
  assert.deepEqual(corrected.points, original.points);
  assert.deepEqual(corrected.items, original.items);
  check("Packaged historical correction preserves recorded timestamp, project lifecycle, source order, planning and journal",
    corrected.createdAt === original.createdAt && corrected.closedAt === original.closedAt &&
    corrected.status === original.status && corrected.due === original.due &&
    corrected.priority === original.priority && corrected.familyId === original.familyId &&
    corrected.goalId === original.goalId && historical < corrected.createdAt.slice(0, 10));
  await page.locator("#tracking-nav a[href='#annual']").click(); await onRoute(page, "annual");
  await page.locator("#annual-year").selectOption(String(year - 1));
  await page.locator("#annual-query").fill("PV-0005");
  check("Actual packaged annual totals move corrected realization into the prior December",
    await page.locator(".annual-task").count() === 2 &&
    await page.locator("[data-annual-count='ok']").textContent() === "1" &&
    await page.locator(".annual-months meter").last().getAttribute("value") === "1");
  await saved(page); await close();
  page = await launch(); await saved(page);
  const reloaded = (await state()).snapshot.workspace.projects.find(project => project.num === 5);
  assert.deepEqual(reloaded, corrected);
  check("Historical realization survives actual executable restart and rebuilds the annual result",
    await page.locator("#annual-year").inputValue() === String(year - 1) &&
    await page.locator("[data-annual-count='ok']").textContent() === "1");
  await page.locator("#annual-state").selectOption("ok");
  await page.locator(".annual-task [data-open-project]").click(); await onRoute(page, "dossier");
  step = page.locator(".step").first();
  await step.locator("[name='correctCompletion']").uncheck();
  await step.locator("button[type='submit']").click(); await saved(page);
  const restored = (await state()).snapshot.workspace.projects.find(project => project.num === 5);
  assert.deepEqual(restored.steps[0], original.steps[0]);
  check("Packaged return to recorded date removes only the explicit correction",
    await step.locator("[name='completedOn']").isDisabled() && restored.closedAt === original.closedAt);
  await step.locator("[name='correctCompletion']").check();
  await step.locator("[name='completedOn']").fill(historical);
  await step.locator("button[type='submit']").click(); await saved(page);
  await page.locator("#search").fill("PV-0005");
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-completion.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-completion-narrow.png"), fullPage: true });
  check("Realization date controls fit the actual minimum desktop width without horizontal overflow",
    await step.locator("[name='completedOn']").isVisible() &&
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1000));
  await page.locator("#tracking-nav a[href='#annual']").click(); await onRoute(page, "annual");
  await page.locator("#annual-state").selectOption("__all");
  await saved(page);
  return page;
}

module.exports = { runCompletionChecks };
