import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { planDashboardMerge } = require("../desktop/dashboard-merge.cjs");
const { mergeFixture } = require("../desktop/dashboard-merge-fixture.cjs");
const { initialSnapshot } = require("./domain/evaluation-state.js");

export default async function verifyMerge(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(baseUrl); await page.reload();
  const raw = mergeFixture();
  raw.projects[0].name = "Synthetic <img src=x onerror=alert(1)> title";
  const bytes = Buffer.from(JSON.stringify(raw));
  const at = "2026-10-30T12:00:00.000Z";
  const resolved = planDashboardMerge(bytes, initialSnapshot(), {
    projects: [{ id: "original-one", action: "renumber" }], families: [], goals: []
  }, at, true);
  await page.evaluate(value => {
    value.navigation.activeId = value.workspace.projects[0].id;
    value.navigation.route = "dossier";
    applySnapshot(value); render();
  }, resolved.snapshot);
  const id = resolved.snapshot.workspace.projects[0].id;
  check("Unknown imported environment and source reference are disclosed on the dossier, not converted to local",
    (await page.locator(".scope").textContent()).includes("Environnement non renseigné") &&
    (await page.locator(".aside-section").first().textContent()).includes("PV-0001"));
  await page.locator("#edit-project").click();
  check("Imported metadata editor preserves the unknown scope selection",
    await page.locator("#project-form [name='scope']").inputValue() === "unknown");
  await page.locator("#project-form [name='scope']").selectOption("local");
  await page.locator("#project-form button[type='submit']").click();
  const changed = await page.evaluate(id => snapshot().workspace.projects.find(project => project.id === id), id);
  assert.deepEqual(changed.dashboardSource, resolved.snapshot.workspace.projects[0].dashboardSource);
  assert.deepEqual(changed.items, resolved.snapshot.workspace.projects[0].items);
  check("An explicit later environment correction preserves imported identity, original reference and unknown item history",
    changed.scope === "local" && changed.notes === raw.projects[0].notes);
  await page.locator(".sheet-tabs [data-section='journal']").click();
  check("Imported journal creation is attributed to the old Dashboard rather than invented local creation",
    (await page.locator(".journal-entry").last().textContent()).includes("ancien Dashboard"));
  const unresolved = planDashboardMerge(bytes, initialSnapshot(), undefined, at, true);
  const display = { ok: true, token: "synthetic-browser-only", revision: 1, fileName: "synthetic-export.json", preview: unresolved.preview };
  await page.evaluate(value => {
    revision = 1;
    document.querySelector("#desktop-storage").hidden = false;
    document.querySelector("#dashboard-import-panel").hidden = false;
    showMergePlan(value);
  }, display);
  check("Merge preview requires an explicit occupied-PV decision and never renders source markup as executable HTML",
    await page.locator("#commit-dashboard-merge").isDisabled() &&
    await page.locator("[data-merge-kind='projects'] select").first().inputValue() === "" &&
    await page.locator("#dashboard-merge-preview img, #dashboard-merge-preview script").count() === 0 &&
    (await page.locator("#dashboard-merge-preview").textContent()).includes("<img src=x onerror=alert(1)>"));
  const familyMapping = page.locator("[data-merge-kind='families'] select");
  await familyMapping.selectOption("");
  check("A new catalogue name cannot be edited when its corresponding add decision is not selected",
    await page.locator("[data-merge-kind='families'] [name='newName']").isDisabled());
  await familyMapping.selectOption("add");
  check("Choosing a distinct catalogue entry explicitly enables its new name",
    await page.locator("[data-merge-kind='families'] [name='newName']").isEnabled());
  await page.locator("[data-merge-kind='projects'] select").first().selectOption("renumber");
  await page.locator("#merge-ack").check();
  check("Acknowledgment cannot bypass unresolved or unrecalculated merge decisions", await page.locator("#commit-dashboard-merge").isDisabled());
  await page.locator("#tracking-nav a[href='#annual']").click();
  check("Dirty merge decisions remain protected by the shared navigation guard",
    page.url().endsWith("#dossier") && await page.locator("#tracking-error").isVisible());
  await page.evaluate(value => showMergePlan(value), { ...display, preview: resolved.preview });
  await page.locator("#merge-ack").check();
  check("Commit becomes available only for a current, resolved, changed and explicitly acknowledged plan",
    await page.locator("#commit-dashboard-merge").isEnabled());
  await page.evaluate(() => { revision = 2; syncMergeControls(); });
  check("A changed target revision immediately disables commit and discloses a stale plan",
    await page.locator("#commit-dashboard-merge").isDisabled() && await page.locator("#merge-stale").isVisible());
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-merge-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-merge-mobile.png`, fullPage: true });
  check("Merge references, select controls, acknowledgment and provenance fit a narrow browser",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) &&
    await page.locator("#dashboard-import-panel").evaluate(panel => panel.scrollWidth <= panel.clientWidth));
  assert.deepEqual(errors, []);
  return { passed: checks.length, checks };
}
