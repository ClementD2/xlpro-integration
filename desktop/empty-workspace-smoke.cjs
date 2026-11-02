"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { openStore } = require("./store.cjs");
const { mergeFixture, at } = require("./dashboard-merge-fixture.cjs");
const { planDashboardMerge } = require("./dashboard-merge.cjs");
const { initialSnapshot } = require("../preview/domain/evaluation-state.js");

async function runEmptyWorkspaceChecks({ launch, close, saved, onRoute, check, resultsDirectory }) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-empty-ui-"));
  let running = false;
  try {
    let page = await launch(profile, false);
    running = true;
    await saved(page);
    check("Normal native startup has no demonstration dossiers or reserved reference numbers",
      (await page.evaluate(() => window.XLProDesktop.load())).snapshot.workspace.seq === 0 &&
      await page.locator(".dossier-button").count() === 0);
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-empty.png"), fullPage: true });
    for (const route of ["assistant", "dossier", "meetings", "planning", "annual", "about", "dashboard"]) {
      await page.evaluate(value => { location.hash = value; }, route);
      await onRoute(page, route);
      check(`Normal native empty ${route} route works without invented records`,
        await page.locator("#sheet").textContent() !== "" &&
        await page.locator(".dossier-button, #meeting-picker option").count() === 0);
    }
    await page.locator("#open-search").click();
    check("Empty-profile quick search offers creation instead of a fictitious dossier",
      await page.locator("[data-quick-action='new-project']").isVisible() &&
      await page.locator("[data-quick-action='assistant'], [data-quick-project]").count() === 0);
    await page.locator("[data-quick-action='new-project']").click();
    await page.locator("#project-form [name='title']").fill("Actual isolated first dossier");
    await page.locator("#project-form button[type='submit']").click();
    await onRoute(page, "dossier");
    await saved(page);
    check("The first actual native dossier keeps PV-0001 without demonstration collisions",
      await page.locator(".sheet-header .reference-badge").textContent() === "PV-0001" &&
      await page.locator(".dossier-button").count() === 1);
    await page.locator("#tracking-nav a[href='#meetings']").click();
    await onRoute(page, "meetings");
    await page.locator("#new-meeting").click();
    await page.locator("#new-meeting-form [name='title']").fill("Actual isolated first meeting");
    await page.locator("#new-meeting-form button[type='submit']").click();
    await page.locator("#add-outcome").waitFor();
    await saved(page);
    check("An empty native meeting list can create its first actual meeting without restoring the example",
      await page.locator("#meeting-picker option").count() === 1 &&
      (await page.locator("#meeting-picker").textContent()).includes("Actual isolated first meeting"));
    await close();
    running = false;
    page = await launch(profile, false);
    running = true;
    await saved(page);
    check("Native restart retains the actual dossier and meeting, with examples still absent",
      await page.locator(".dossier-button").count() === 1 &&
      await page.locator("#meeting-picker option").count() === 1);
    await page.locator("#tracking-nav a[href='#dashboard']").click();
    await onRoute(page, "dashboard");
    await page.setViewportSize({ width: 390, height: 844 });
    check("The normal narrow workspace remains free of horizontal overflow",
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await close();
    running = false;

    const raw = mergeFixture();
    raw.projects.forEach((project, index) => { project.num = index + 1; });
    const initial = initialSnapshot();
    initial.drafts = [["demo-envelope", "Existing legacy draft, preserved but not a dossier"]];
    const imported = planDashboardMerge(Buffer.from(JSON.stringify(raw)), initial, undefined, at);
    assert.equal(imported.preview.ready, true);
    imported.snapshot.meeting = { closedAt: at, outcomes: [{
      id: "legacy-real-decision", kind: "decision", text: "Retained decision linked to an actual dossier",
      projectId: imported.snapshot.workspace.projects[0].id
    }] };
    const filename = path.join(profile, "evaluation.sqlite");
    const store = openStore(filename);
    try { store.save(imported.snapshot, store.load().revision); }
    finally { store.close(); }
    page = await launch(profile, false);
    running = true;
    await saved(page);
    const state = await page.evaluate(() => window.XLProDesktop.load());
    check("Imported real PV-0001, PV-0002 and PV-0003 are visible without duplicate sample references",
      await page.locator(".dossier-button").count() === 3 &&
      state.snapshot.workspace.projects.map(project => project.num).join(",") === "1,2,3");
    check("An upgraded legacy profile retains existing draft text without exposing its sample dossier",
      state.snapshot.drafts[0][1] === initial.drafts[0][1] &&
      await page.locator("[data-project='demo-envelope']").count() === 0);
    await page.locator(".dossier-button").first().click();
    await onRoute(page, "dossier");
    await page.locator(".sheet-tabs [data-section='journal']").click();
    await page.locator("[data-fixture-source]").click();
    await onRoute(page, "meetings");
    check("A historical note linked to an actual dossier retains its closed source minutes without restoring demo dossiers",
      await page.locator("#meeting-picker option").count() === 1 &&
      await page.locator(".dossier-button").count() === 3 &&
      (await page.locator(".meeting-review-row").textContent()).includes("Retained decision linked to an actual dossier"));
    await close();
    running = false;
  } finally {
    if (running) await close(true);
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

module.exports = { runEmptyWorkspaceChecks };
