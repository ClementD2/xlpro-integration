import assert from "node:assert/strict";

export default async function verifyItemHistory(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(baseUrl); await page.reload();
  // This validated synthetic fixture is not a source-export import path.
  await page.evaluate(() => {
    const value = XLProEvaluationState.initialSnapshot();
    value.workspace = XLProTrackingWorkflow.createProject(value.workspace, {
      title: "Historique partiel · exemples", description: "", scope: "local", contour: "Dev", family: "", activity: ""
    }, "history-example", "2024-01-02T10:00:00.000Z");
    const project = value.workspace.projects[0];
    project.updatedAt = "2025-01-02T10:00:00.000Z";
    project.items = ["open", "wip", "done"].map(known => ({
      id: `baseline-${known}`, type: "bug", title: `  Exemple\r\n${known} <img src=x onerror=alert(1)>  `,
      ref: "  REF\r\n42  ", state: known, createdAt: "2024-02-02T10:00:00.000Z",
      historyBaseline: { state: known }, history: []
    }));
    Object.assign(value.navigation, { activeId: project.id, route: "dossier", section: "items" });
    applySnapshot(value); render();
  });
  const current = () => page.evaluate(() => snapshot());
  const article = page.locator("[data-item='baseline-done']");
  const form = article.locator("[data-edit-item]");
  const before = await current();
  check("Known open, in-progress and completed items visibly distinguish undated baselines from dated history",
    await page.locator(".item-history-baseline").count() === 3 &&
    await page.locator(".item-updated time").count() === 0 &&
    await page.locator(".issue-history").count() === 0 &&
    (await article.textContent()).includes("date non renseignée"));
  check("Source titles and multiline references remain inert, not executable markup",
    (await article.locator("h3").textContent()).includes("<img src=x onerror=alert(1)>") &&
    await page.locator(".issue-entry img, .issue-entry script").count() === 0);
  await article.locator("summary").click();
  await form.locator("button[type='submit']").click();
  assert.deepEqual(await current(), before);
  check("Unchanged partial-item submission does not invent a modification time or alter raw CRLF metadata", true);
  await form.locator("[name='state']").selectOption("open");
  await page.locator("#tracking-nav a[href='#annual']").click();
  check("Dirty partial-item state is protected before navigation and remains uncommitted",
    page.url().endsWith("#dossier") && await page.locator("#tracking-error").isVisible() &&
    (await current()).workspace.projects[0].items.at(-1).state === "done");
  await form.locator("button[type='reset']").click();
  check("Reset restores the known state without turning it into a dated transition",
    await form.locator("[name='state']").inputValue() === "done" &&
    (await current()).workspace.projects[0].items.at(-1).history.length === 0);
  await form.locator("[name='state']").selectOption("open");
  await form.locator("button[type='submit']").click();
  const changed = await current();
  const reopened = changed.workspace.projects[0].items.at(-1);
  assert.deepEqual(reopened.historyBaseline, { state: "done" });
  assert.equal(reopened.title, before.workspace.projects[0].items.at(-1).title);
  assert.equal(reopened.ref, before.workspace.projects[0].items.at(-1).ref);
  assert.deepEqual(reopened.history, [{ state: "open", at: reopened.updatedAt }]);
  check("Actual reopening records only its real transition and retains raw text and the undated completed baseline",
    await article.locator(".issue-history li").count() === 1 &&
    await article.locator(".item-history-baseline time").count() === 0 &&
    await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "3");
  await form.locator("[name='ref']").fill("  Nouvelle référence  ");
  await form.locator("button[type='submit']").click();
  const metadata = (await current()).workspace.projects[0].items.at(-1);
  assert.equal(metadata.ref, "Nouvelle référence");
  assert.equal(metadata.title, reopened.title);
  assert.deepEqual(metadata.history, reopened.history);
  check("Editing reference metadata retains untouched multiline title and does not add another state event", true);
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-item-history-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-item-history-mobile.png`, fullPage: true });
  check("Partial-history explanations, inert text and edit controls fit a narrow browser",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator("#tracking-nav a[href='#annual']").click(); await page.locator("#annual-year").waitFor();
  check("Known item completion and reopening never invent annual step realizations",
    await page.locator("[data-annual-count='ok']").textContent() === "0" &&
    await page.locator("[data-annual-count='total']").textContent() === "0");
  assert.deepEqual(errors, []);
  return { passed: checks.length, checks };
}
