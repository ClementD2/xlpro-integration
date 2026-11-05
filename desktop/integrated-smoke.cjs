"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

async function runIntegratedChecks(context) {
  const { getApplication, page, saved, onRoute, backupDirectory, resultsDirectory, check } = context;
  const snapshot = () => page.evaluate(async () => (await window.XLProDesktop.load()).snapshot);
  const choose = filename => getApplication().evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, filename);
  await page.locator("#atelier-start").click();
  await page.locator("#atelier-connected").waitFor({ state: "visible", timeout: 60000 });
  await page.waitForFunction(() => !document.querySelector("#atelier-chat button[type=submit]").disabled);
  check("The exact packaged executable starts its real bundled engine without Python or the old Assistant",
    (await page.locator("#atelier-diagnostics").textContent()).includes('"workshopConfigured": false'));
  check("The new engine starts without importing an old conversation or inspecting a workshop",
    await page.locator("#atelier-transcript article").count() === 0 &&
    (await page.locator("#atelier-diagnostics").textContent()).includes('"repositories": null'));
  await getApplication().evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 0 }); });
  await page.locator("#atelier-login").click();
  await page.waitForFunction(() => document.querySelector("#atelier-feedback").textContent.includes("annulée"));
  check("Cancelling the separate sign-in confirmation does not launch a login or send a prompt",
    await page.locator("#atelier-transcript article").count() === 0);
  await getApplication().evaluate(({ app, dialog }) => {
    const require = process.getBuiltinModule("node:module").createRequire(`${app.getAppPath()}\\package.json`);
    const { OwnedEngine } = require("./desktop/owned-engine.cjs");
    const { AtelierError } = require("./desktop/atelier-client.cjs");
    globalThis.syntheticOriginalLogin = OwnedEngine.prototype.login;
    globalThis.syntheticLoginCalls = 0;
    OwnedEngine.prototype.login = async () => {
      globalThis.syntheticLoginCalls++;
      const outcome = globalThis.syntheticLoginOutcome;
      if (outcome.code) throw new AtelierError(outcome.code);
      return outcome;
    };
    dialog.showMessageBox = async () => ({ response: 1 });
  });
  try {
    for (const [outcome, text, isError] of [
      [{ authenticated: true }, "reconnue par le CLI", false],
      [{ code: "ENGINE_LOGIN_REQUIRED" }, "Relance", true],
      [{ code: "ENGINE_AUTH_CHECK_FAILED" }, "n’a pas pu être vérifié", true],
      [{ authenticated: true }, "reconnue par le CLI", false]
    ]) {
      await getApplication().evaluate((_, value) => { globalThis.syntheticLoginOutcome = value; }, outcome);
      await page.locator("#atelier-login").click();
      await page.locator(isError ? "#atelier-error" : "#atelier-feedback").filter({ hasText: text }).waitFor();
      check(`Native sign-in IPC presents ${outcome.code || "recognized authentication"} without generic completion`,
        await page.locator("#atelier-error").isVisible() === isError &&
        !(await page.locator("#atelier-feedback").textContent()).includes("Opération terminée"));
    }
    check("Synthetic native login outcomes do not invoke OAuth or send a model prompt",
      await getApplication().evaluate(() => globalThis.syntheticLoginCalls === 4) &&
      await page.locator("#atelier-transcript article").count() === 0);
  } finally {
    await getApplication().evaluate(({ app }) => {
      const require = process.getBuiltinModule("node:module").createRequire(`${app.getAppPath()}\\package.json`);
      require("./desktop/owned-engine.cjs").OwnedEngine.prototype.login = globalThis.syntheticOriginalLogin;
      delete globalThis.syntheticOriginalLogin;
      delete globalThis.syntheticLoginOutcome;
      delete globalThis.syntheticLoginCalls;
    });
  }
  await page.locator("#atelier-transcript").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-bundled-engine.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(840, 1000));
  check("The bundled-engine controls fit the narrow native viewport",
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.screenshot({ path: path.join(resultsDirectory, "desktop-bundled-engine-narrow.png"), fullPage: true });
  await getApplication().evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1440, 1000));
  if (await page.locator("#atelier-tools-panel").isHidden()) await page.getByRole("button", { name: "Atelier", exact: true }).click();
  if (!await page.locator(".workbench-connection").evaluate(element => element.open)) await page.locator(".workbench-connection > summary").click();
  await page.locator("#atelier-disconnect").click();
  await page.locator("#atelier-connected").waitFor({ state: "hidden" });
  await page.evaluate(() => { location.hash = "meetings"; });
  await onRoute(page, "meetings"); await saved(page);
  const file = path.join(backupDirectory, "synthetic-calendar.ics");
  fs.writeFileSync(file, "BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Unsupported recurrence\r\nDTSTART:20261030T090000Z\r\nRRULE:FREQ=DAILY\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n");
  const before = (await snapshot()).workspace.meetings.length;
  await choose(file);
  await page.locator("#calendar-file").click();
  await page.waitForFunction(() => document.querySelector("#calendar-error").textContent.includes("récurrence"));
  check("Native ICS recurrence refusal leaves the whole workspace unchanged",
    (await snapshot()).workspace.meetings.length === before);
  const contents = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:synthetic-integrated-calendar-proof\r\nSUMMARY:Synthetic calendar proof\r\nDTSTART:20261103T090000Z\r\nDTEND:20261103T100000Z\r\nDESCRIPTION:Local-only import proof\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
  fs.writeFileSync(file, contents);
  await choose(file);
  await page.locator("#calendar-file").click();
  await page.locator("#calendar-import-form").waitFor();
  check("A native-picked ICS file requires an explicit unchecked preview before adding records",
    !await page.locator("#calendar-import-form input[name=events]").isChecked() &&
    (await snapshot()).workspace.meetings.length === before);
  await page.locator("#calendar-import-form input[name=events]").check();
  await page.locator("#calendar-import-form button[type=submit]").click();
  await saved(page);
  let state = await snapshot();
  const imported = state.workspace.meetings.find(meeting => meeting.context?.icsUid === "synthetic-integrated-calendar-proof");
  check("Confirmed ICS import persists one named draft without closing minutes or creating effects",
    Boolean(imported) && !imported.closedAt && imported.outcomes.length === 0 &&
    fs.readFileSync(file, "utf8") === contents);
  await getApplication().evaluate(({ clipboard }) => {
    globalThis.syntheticCopiedText = null;
    clipboard.writeText = text => { globalThis.syntheticCopiedText = text; };
  });
  await page.locator("[data-copy-meeting=minutes]").evaluate(button => { button.closest("details").open = true; });
  await page.locator("[data-copy-meeting=minutes]").click();
  const copied = await getApplication().evaluate(() => globalThis.syntheticCopiedText);
  check("Minutes export uses the saved meeting and does not touch the real test-machine clipboard",
    copied.includes("Synthetic calendar proof") && copied.includes("Brouillon non clôturé"));
  await page.locator("#meeting-follow-up").click(); await saved(page);
  state = await snapshot();
  const followUp = state.workspace.meetings.find(meeting => meeting.id === state.navigation.meetingId);
  check("Follow-up preserves original minutes and starts with no dates, ICS UID or replayable outcomes",
    followUp.id !== imported.id && !followUp.context.start && !followUp.context.icsUid &&
    followUp.outcomes.length === 0 && state.workspace.meetings.some(meeting => meeting.id === imported.id));
  const removal = page.locator("[data-record-removal]");
  await removal.evaluate(form => { form.closest("details").open = true; });
  await removal.locator("[name=confirmation]").fill("RETIRER");
  await removal.locator("button[type=submit]").click(); await saved(page);
  check("A draft meeting can be removed without deleting its original calendar meeting",
    !(await snapshot()).workspace.meetings.some(meeting => meeting.id === followUp.id));
  await page.locator("#restore-record").click(); await saved(page);
  check("In-window undo restores the same draft meeting identity",
    (await snapshot()).workspace.meetings.some(meeting => meeting.id === followUp.id));
  await page.locator("#new-project").click();
  await page.locator("#project-form [name=title]").fill("Synthetic integrated board");
  await page.locator("#project-form button[type=submit]").click(); await saved(page);
  state = await snapshot();
  const project = state.workspace.projects.find(project => project.title === "Synthetic integrated board");
  assert.ok(project);
  await page.evaluate(() => { location.hash = "dashboard"; }); await onRoute(page, "dashboard");
  await page.locator(".workspace-board").evaluate(element => { element.open = true; });
  const board = page.locator(`[data-board-form="${project.id}"]`);
  await board.locator("[name=status]").selectOption("wip");
  await board.locator("button[type=submit]").click(); await saved(page);
  state = await snapshot();
  check("Board status movement is saved independently and does not fabricate step completion",
    state.workspace.projects.find(entry => entry.id === project.id).status === "wip" &&
    state.workspace.projects.find(entry => entry.id === project.id).steps.length === 0);
  await page.locator(`.board-columns [data-open-project="${project.id}"]`).click();
  await onRoute(page, "dossier"); await saved(page);
  await page.locator("#assistant-link").click(); await onRoute(page, "assistant");
  if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
  await page.locator("#report").fill("Synthetic retained return for removal and undo."); await saved(page);
  await page.evaluate(() => { location.hash = "dossier"; }); await onRoute(page, "dossier");
  const projectRemoval = page.locator("[data-record-removal]");
  await projectRemoval.evaluate(form => { form.closest("details").open = true; });
  await projectRemoval.locator("[name=confirmation]").fill("RETIRER");
  await projectRemoval.locator("button[type=submit]").click(); await saved(page);
  state = await snapshot();
  check("Dossier removal consumes neither another PV number nor leaves orphan report drafts",
    !state.workspace.projects.some(entry => entry.id === project.id) &&
    !state.drafts.some(pair => pair[0] === project.id) && state.workspace.seq >= project.num);
  await page.locator("#restore-record").click(); await saved(page);
  state = await snapshot();
  check("Dossier undo restores its exact identity and private report without overwriting other dossiers",
    state.workspace.projects.some(entry => entry.id === project.id) &&
    state.drafts.some(pair => pair[0] === project.id && pair[1].includes("Synthetic retained return")));
  return page;
}

module.exports = { runIntegratedChecks };
