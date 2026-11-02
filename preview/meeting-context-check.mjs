import assert from "node:assert/strict";

export default async function verifyMeetingContext(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(baseUrl); await page.reload();
  await page.locator("#new-project").click();
  await page.locator("#project-form [name='title']").fill("Dossier pour la réunion");
  await page.locator("#project-form button[type='submit']").click();
  await page.locator("#tracking-nav a[href='#meetings']").click();
  await page.locator("#new-meeting").click();
  await page.locator("#new-meeting-form [name='title']").fill("Préparer la vérification");
  await page.locator("#new-meeting-form button[type='submit']").click();
  const meetingId = await page.locator("#meeting-picker").inputValue();
  check("New meetings do not invent dates, participants or context", await page.locator(".meeting-context-facts").count() === 0);
  await page.locator("#meeting-context-editor > summary").click();
  const form = page.locator("#meeting-context-form");
  await form.locator("[name='location']").fill("Cadre non validé");
  await page.locator("#add-outcome").click();
  await page.locator("#review-meeting").click();
  await page.locator("#meeting-picker").selectOption("demo-integration-meeting");
  check("Unsubmitted meeting context blocks outcome reconstruction, review and meeting switching",
    await page.locator("#meeting-picker").inputValue() === meetingId &&
    await page.locator(".meeting-outcome").count() === 0 && !page.url().endsWith("#meeting-review") &&
    await form.locator("[name='location']").inputValue() === "Cadre non validé");
  await page.locator("#assistant-link").click();
  check("Meeting details remain on screen when navigation is blocked", page.url().endsWith("#meetings"));
  await form.locator("button[type='reset']").click();
  const hostile = "</textarea><img src=x onerror=alert(1)> · texte littéral";
  await form.locator("[name='start']").fill("2026-03-29T02:30");
  await form.locator("[name='end']").fill("2026-03-29T02:00");
  await form.locator("[name='location']").fill(hostile);
  await form.locator("button[type='submit']").click();
  check("Reversed civil schedule is visibly rejected without discarding its fields",
    await page.locator("#tracking-error").isVisible() && await form.locator("[name='end']").inputValue() === "2026-03-29T02:00");
  await form.locator("[name='end']").fill("2026-03-29T03:30");
  await form.locator("[name='attendees']").fill("Participant déclaré\n\nSeconde personne");
  await form.locator("[name='agendaExtra']").fill(hostile);
  await form.locator("[name='notes']").fill("  Notes de réunion\nÀ conserver sans journal automatique.  ");
  await form.locator("[name='projectIds']").last().check();
  await form.locator("button[type='submit']").click();
  check("Saved meeting metadata renders inert text and preserves nonexistent DST civil minutes",
    await form.locator("[name='start']").inputValue() === "2026-03-29T02:30" &&
    (await page.locator(".meeting-context-facts").textContent()).includes(hostile) &&
    await page.locator(".meeting-context-section img, .meeting-context-section script").count() === 0 &&
    await form.locator("[name='attendees']").inputValue() === "Participant déclaré\nSeconde personne");
  const timeZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const session = await page.context().newCDPSession(page);
  await session.send("Emulation.setTimezoneOverride", { timezoneId: "America/Los_Angeles" });
  await page.locator("#tracking-nav a[href='#dashboard']").click();
  await page.locator("#tracking-nav a[href='#meetings']").click();
  await page.locator("#meeting-context-editor > summary").click();
  check("Changing the actual browser timezone does not reinterpret persisted civil meeting times",
    await form.locator("[name='start']").inputValue() === "2026-03-29T02:30" &&
    (await page.locator(".meeting-context-facts").textContent()).includes("29/03/2026 à 02:30"));
  await session.send("Emulation.setTimezoneOverride", { timezoneId: timeZone });
  await session.detach();
  await page.locator("#add-outcome").click();
  let row = page.locator(".meeting-outcome").first();
  check("Metadata dossier links do not choose an outcome destination", await row.locator("[data-field='projectId']").inputValue() === "");
  const projectId = await row.locator("[data-field='projectId'] option").last().getAttribute("value");
  await row.locator("[data-field='projectId']").selectOption(projectId);
  await row.locator("[data-field='kind']").selectOption("decision");
  await row.locator("[data-field='text']").fill("Préserver les conditions de vérification");
  await row.locator("[data-field='by']").fill(hostile);
  await page.locator("#add-outcome").click();
  row = page.locator(".meeting-outcome").last();
  await row.locator("[data-field='kind']").selectOption("action");
  await row.locator("[data-field='projectId']").selectOption(projectId);
  await row.locator("[data-field='text']").fill("Comparer les résultats attendus");
  await row.locator("[data-field='by']").fill("Équipe de vérification · exemple");
  await page.locator("#review-meeting").click();
  await page.locator("#close-meeting").waitFor();
  check("Review shows metadata and literal declared authors without exposing a metadata editor",
    await page.locator("#meeting-context-form").count() === 0 &&
    (await page.locator(".meeting-review-row .entry-author").first().textContent()).includes(hostile) &&
    await page.locator(".meeting-review-row img").count() === 0);
  const now = await page.evaluate(() => Date.now());
  await page.clock.setFixedTime(new Date(now - 86400000));
  await page.locator("#close-meeting").click();
  check("Backwards device clock cannot rewrite the last update when closing minutes",
    await page.locator("#meeting-error").isVisible() && page.url().endsWith("#meeting-review"));
  await page.clock.setFixedTime(new Date(now + 1000));
  await page.locator("#close-meeting").click();
  await page.waitForFunction(() => location.hash === "#meetings" && document.querySelectorAll(".meeting-review-row").length === 2);
  check("Closed minutes retain context and attributed outcomes read-only", await page.locator("#meeting-context-form").count() === 0 &&
    await page.locator(".meeting-context-facts").count() === 1);
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-meeting-context-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-meeting-context-mobile.png`, fullPage: true });
  check("Meeting metadata and attributed minutes fit a narrow browser", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator(".meeting-review-row").first().locator("[data-open-project]").click();
  await page.waitForFunction(() => document.body.dataset.workspace === "dossier" && location.hash === "#dossier");
  check("Projected decision retains its declared author and real meeting source",
    (await page.locator(".meeting-point .entry-author").textContent()).includes(hostile) &&
    await page.locator(`[data-source-meeting='${meetingId}']`).count() === 1);
  await page.locator(`[data-source-meeting='${meetingId}']`).click();
  check("Journal source returns to the same preserved minutes", await page.locator("#meeting-picker").inputValue() === meetingId &&
    await page.locator(".meeting-context-facts").count() === 1);
  check("Meeting context workflows have no runtime JavaScript errors", errors.length === 0);
  return { passed: checks.length, checks };
}
