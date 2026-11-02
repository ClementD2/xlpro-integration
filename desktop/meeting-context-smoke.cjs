"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");

async function runMeetingContextChecks(context) {
  const { getApplication, launch, close, saved, onRoute, resultsDirectory, check } = context;
  let page = context.page;
  const state = () => page.evaluate(() => window.XLProDesktop.load());
  const original = (await state()).snapshot.workspace.projects.find(project => project.num === 5);
  await page.locator("#tracking-nav a[href='#meetings']").click(); await onRoute(page, "meetings");
  await page.locator("#new-meeting").click();
  await page.locator("#new-meeting-form [name='title']").fill("Préparer la reprise et les vérifications");
  await page.locator("#new-meeting-form button[type='submit']").click(); await saved(page);
  const id = await page.locator("#meeting-picker").inputValue();
  const created = (await state()).snapshot.workspace.meetings.find(entry => entry.id === id);
  check("New named meeting does not invent context or an update timestamp",
    !Object.hasOwn(created, "context") && !Object.hasOwn(created, "updatedAt"));
  await page.locator("#meeting-context-editor > summary").click();
  let form = page.locator("#meeting-context-form");
  await form.locator("[name='notes']").fill("Notes non validées");
  await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].close(); });
  await page.locator("#tracking-error").waitFor({ state: "visible" });
  check("Actual native close protects unsubmitted meeting context", await form.locator("[name='notes']").inputValue() === "Notes non validées");
  await form.locator("[name='start']").fill("2026-03-29T02:30");
  await form.locator("[name='end']").fill("2026-03-29T03:30");
  await form.locator("[name='location']").fill("Espace de vérification · exemple");
  await form.locator("[name='attendees']").fill("Équipe intégration · exemple\nÉquipe développement · exemple");
  await form.locator("[name='projectIds']").last().check();
  await form.locator("[name='agendaExtra']").fill("Comparer les conditions et le résultat attendu.");
  await form.locator("[name='notes']").fill("Conserver les constats et les prochaines actions dans leur dossier.");
  await form.locator("button[type='submit']").click(); await saved(page);
  const seeded = await state();
  const meeting = seeded.snapshot.workspace.meetings.find(entry => entry.id === id);
  meeting.context.projectIds = [original.id, "demo-envelope"];
  meeting.context.icsUid = "synthetic-inert-calendar-identifier";
  meeting.context.agendaExtra += "\r\nConserver le texte source.";
  meeting.context.notes += "\r\nNe pas réinterpréter les dates locales.";
  meeting.context.attendees.push("  Participant déclaré · exemple  ");
  assert.equal((await page.evaluate(value => window.XLProDesktop.save(value.snapshot, value.revision), seeded)).ok, true);
  await close(); page = await launch(); await saved(page);
  await page.locator("#meeting-context-editor > summary").click();
  form = page.locator("#meeting-context-form");
  const unchanged = await state();
  await form.locator("button[type='submit']").click(); await saved(page);
  assert.deepEqual(await state(), unchanged);
  check("Unchanged metadata submission retains raw CRLF, participant text, ICS UID, dossier order and revision",
    await form.locator("[name='start']").inputValue() === "2026-03-29T02:30");
  for (const [kind, text] of [
    ["decision", "Conserver le contexte et la source de chaque décision."],
    ["action", "Vérifier la conservation avant de préparer le transfert."]
  ]) {
    await page.locator("#add-outcome").click();
    const row = page.locator(".meeting-outcome").last();
    await row.locator("[data-field='kind']").selectOption(kind);
    await row.locator("[data-field='projectId']").selectOption(original.id);
    await row.locator("[data-field='text']").fill(text);
    await saved(page);
    check(`An untouched empty ${kind} author field does not invent author metadata`,
      !Object.hasOwn((await state()).snapshot.workspace.meetings.find(entry => entry.id === id).outcomes.at(-1), "by"));
    await row.locator("[data-field='by']").fill("Équipe de vérification · exemple");
  }
  await saved(page);
  const before = (await state()).snapshot;
  assert.deepEqual(before.workspace.projects.find(project => project.id === original.id), original);
  check("Meeting details and draft outcomes do not mutate their linked dossiers", true);
  await page.locator("#review-meeting").click(); await onRoute(page, "meeting-review");
  check("Actual executable presents context read-only before closure", await page.locator("#meeting-context-form").count() === 0);
  await page.locator("#close-meeting").click(); await onRoute(page, "meetings"); await saved(page);
  const closed = (await state()).snapshot;
  const minutes = closed.workspace.meetings.find(entry => entry.id === id);
  assert.deepEqual(minutes.context, meeting.context);
  assert.equal(minutes.updatedAt, minutes.closedAt);
  assert.ok(minutes.outcomes.every(outcome => outcome.by === "Équipe de vérification · exemple"));
  check("Closed minutes preserve declared context and authors with actual canonical closure time", true);
  await page.locator("#search").fill("PV-0005");
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-meeting-context.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(820, 900));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-meeting-context-narrow.png"), fullPage: true });
  check("Preserved minutes fit the real minimum desktop window",
    await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1440, 1000));
  await close(); page = await launch(); await saved(page);
  assert.deepEqual((await state()).snapshot, closed);
  check("Actual executable restart preserves all minutes metadata without duplicate canonical journal events", true);
  await page.locator(".meeting-review-row").first().locator("[data-open-project]").click(); await onRoute(page, "dossier");
  check("Decision author and real source are reconstructed after restart",
    await page.locator(`[data-source-meeting='${id}']`).count() === 1 &&
    await page.locator(".entry-author").filter({ hasText: "Équipe de vérification · exemple" }).count() >= 2);
  await page.locator(`[data-source-meeting='${id}']`).click(); await onRoute(page, "meetings");
  await page.locator(".meeting-review-row").last().locator("[data-open-project]").click(); await onRoute(page, "dossier");
  check("The source action is materialized once after restart without an invented journal entry",
    (await state()).snapshot.workspace.projects.find(project => project.id === original.id).steps.filter(step => step.source?.meetingId === id).length === 1 &&
    (await state()).snapshot.workspace.projects.find(project => project.id === original.id).points.length === original.points.length);
  await page.locator("#tracking-nav a[href='#annual']").click(); await onRoute(page, "annual"); await saved(page);
  return page;
}

module.exports = { runMeetingContextChecks };
