"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { atelierFixture } = require("./atelier-fixture.cjs");

/** Qualify the packaged bridge with an owned engine and native-picked synthetic files only. */
async function runOperationalChecks(context) {
  const { getApplication, saved, onRoute, backupDirectory, resultsDirectory, check } = context;
  const page = context.page, engine = await atelierFixture();
  const descriptor = path.join(backupDirectory, "synthetic-atelier-session.json");
  const left = path.join(backupDirectory, "synthetic-a.xml"), right = path.join(backupDirectory, "synthetic-b.xml");
  fs.writeFileSync(descriptor, engine.descriptor);
  fs.writeFileSync(left, "<synthetic>\r\nreference-A\r\n</synthetic>");
  fs.writeFileSync(right, "<synthetic>\r\nreference-B\r\n</synthetic>");
  const image = path.join(backupDirectory, "synthetic.png");
  fs.writeFileSync(image, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yMAAAAASUVORK5CYII=", "base64"));
  const dialogs = async (files, response = 1) => getApplication().evaluate(({ dialog }, options) => {
    let index = 0;
    globalThis.operationalPrompts = [];
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [options.files[index++]] });
    dialog.showMessageBox = async (_window, settings) => {
      globalThis.operationalPrompts.push(settings);
      return { response: options.response };
    };
  }, { files, response });
  try {
    await page.locator("#assistant-link").click(); await onRoute(page, "assistant"); await saved(page);
    check("Opening Assistant never discovers an incumbent service or silently reads its conversation", engine.calls.length === 0);
    await page.getByRole("button", { name: "Atelier", exact: true }).click();
    await dialogs([left]);
    await page.locator("[data-local='read']").click();
    await page.locator("#local-evidence").waitFor({ state: "visible" });
    check("Actual native-picked text is read locally with bounded excerpt and exact-byte fingerprint",
      (await page.locator("#local-evidence").textContent()).includes("reference-A") &&
      await page.locator("#local-evidence code").textContent() !== "");
    await dialogs([left, right]);
    await page.locator("[data-assistant-read='compare']").click();
    await page.locator("#local-comparison").waitFor({ state: "visible" });
    check("Actual native-picked file comparison reports both literal sides without modifying either file",
      (await page.locator("#local-comparison").textContent()).includes("reference-B") &&
      fs.readFileSync(left, "utf8").includes("reference-A") && fs.readFileSync(right, "utf8").includes("reference-B"));
    await dialogs([descriptor], 0);
    await page.getByRole("button", { name: "Atelier", exact: true }).click();
    await page.locator(".workbench-connection > summary").click();
    await page.locator("#atelier-connect").click();
    await page.waitForFunction(() => document.querySelector("#atelier-feedback").textContent.includes("annulée"));
    check("Native connection cancellation never authenticates or reads an engine", engine.calls.length === 0);
    await dialogs([descriptor]);
    await page.locator("#atelier-connect").click();
    await page.locator("#atelier-connected").waitFor({ state: "visible" });
    check("Explicit native connection uses authenticated loopback state without leaking the bootstrap or cookie",
      engine.calls.some(row => row.endpoint === "/api/session") &&
      !(await page.locator("#operational-assistant").textContent()).includes("T".repeat(43)) &&
      !(await page.locator("#operational-assistant").textContent()).includes("C".repeat(43)));
    check("Connected and unavailable controls are actually hidden, not merely marked with an overridden hidden attribute",
      await page.locator("#atelier-connect").isHidden() && await page.locator("#atelier-clear-study").isHidden() &&
      await page.locator("#atelier-interrupt").isHidden() && await page.locator("#atelier-restore").isHidden());
    engine.state.assistant.busy = true;
    engine.state.assistant.phase = "création de session";
    engine.state.assistant.activity = [{ text: "création de session", timestamp: 1793700000 }];
    await page.locator("#atelier-refresh").click();
    await page.waitForFunction(() => document.querySelector("#atelier-status").textContent.includes("création de session"));
    check("A busy Assistant shows its actual SDK phase, not a fictional percentage",
      (await page.locator("#atelier-status").textContent()).includes("création de session") &&
      await page.locator("#atelier-chat [name='text']").isDisabled());
    check("The last actual engine event is timestamped without claiming continuous progress",
      (await page.locator("#atelier-activity").textContent()).includes("création de session") &&
      (await page.locator("#atelier-activity").textContent()).includes("n’atteste pas une progression continue"));
    engine.state.assistant.busy = false;
    engine.state.assistant.phase = null;
    engine.state.assistant.activity = [];
    await page.locator("#atelier-refresh").click();
    await page.waitForFunction(() => !document.querySelector("#atelier-chat [name='text']").disabled);
    await page.locator("#atelier-chat [name='text']").fill("Private synthetic draft - never sent");
    await page.locator("#dashboard-link").click();
    check("An unsent operational draft is guarded without forcing cloud disclosure",
      page.url().endsWith("#assistant") && await page.locator("#tracking-error").isVisible() &&
      engine.calls.every(row => row.endpoint !== "/api/chat/send"));
    await page.getByRole("button", { name: "Effacer le brouillon", exact: true }).click();
    await page.locator("#dashboard-link").click(); await onRoute(page, "dashboard");
    await page.locator("#assistant-link").click(); await onRoute(page, "assistant");
    check("Explicit local draft discard frees navigation and sends nothing to the engine",
      await page.locator("#atelier-chat [name='text']").inputValue() === "" &&
      engine.calls.every(row => row.endpoint !== "/api/chat/send"));
    await dialogs([image]);
    await page.locator("#atelier-image").click();
    await page.waitForFunction(() => document.querySelector("#atelier-image-name").textContent.includes("synthetic.png"));
    check("Choosing an image keeps it local and does not silently grant its per-send disclosure permission",
      !await page.locator("[name='includeImage']").isChecked() &&
      engine.calls.every(row => row.endpoint !== "/api/chat/send"));
    await page.locator("#atelier-chat [name='text']").fill("Synthetic investigation only");
    const send = page.locator("#atelier-chat button[type='submit']");
    await send.click();
    check("A chat form without cloud consent never transmits the message",
      engine.calls.every(row => row.endpoint !== "/api/chat/send"));
    await page.locator("#atelier-chat [name='consent']").check();
    await page.locator("#atelier-chat [name='includeImage']").check();
    await page.locator(".consent-disclosure").evaluate(element => { element.open = false; });
    engine.delays["/api/state"] = 400;
    await send.click();
    await page.waitForFunction(() => !document.querySelector("#atelier-chat [name='text']").disabled);
    await page.locator("#atelier-chat [name='text']").fill("A newer synthetic draft must survive state refresh");
    await page.locator("#atelier-transcript").getByText("Synthetic observed evidence; no real XLPro runtime was contacted.").waitFor();
    await page.waitForFunction(() => !document.querySelector("#atelier-chat button[type='submit']").disabled);
    check("Finishing a send or background refresh never erases a newer editable draft",
      await page.locator("#atelier-chat [name='text']").inputValue() === "A newer synthetic draft must survive state refresh");
    engine.delays["/api/state"] = 0;
    await page.getByRole("button", { name: "Effacer le brouillon", exact: true }).click();
    const sent = engine.calls.find(row => row.endpoint === "/api/chat/send").payload;
    check("Actual integrated send requires explicit cloud consent and grants no unselected source, catalogue, study or agent permission",
      sent.consent === true && sent.allowSources === false && sent.allowData === false &&
      sent.allowStudy === false && sent.agentMode === false && sent.text === "Synthetic investigation only");
    check("An image reaches the synthetic engine only after both cloud and image disclosure agreements",
      sent.image.mime === "image/png" && sent.image.data === fs.readFileSync(image).toString("base64"));
    check("Per-send cloud consent resets after acceptance instead of silently persisting",
      !await page.locator("#atelier-chat [name='consent']").isChecked());
    engine.delays["/api/state"] = 400;
    await page.locator("#atelier-refresh").click();
    await page.locator("#dashboard-link").click(); await onRoute(page, "dashboard");
    await page.locator("#assistant-link").click(); await onRoute(page, "assistant");
    await page.waitForFunction(() => !document.querySelector("#atelier-refresh").disabled);
    engine.delays["/api/state"] = 0;
    check("Navigating away during an engine refresh never strands the remounted controls disabled",
      await page.locator("#atelier-refresh").isEnabled());
    await page.getByRole("button", { name: "Préparer ce texte dans le retour de ce dossier" }).click();
    check("A reviewed engine response enters only the selected dossier's editable return draft",
      (await page.locator("#report").inputValue()).includes("Synthetic observed evidence"));
    await saved(page);
    engine.state.assistant.requests = [{ id: "synthetic-command", kind: "command", title: "Synthetic command awaiting approval",
      details: "Write-Output 'synthetic-only'", choices: [], allowFreeform: false }];
    await page.locator("#atelier-refresh").click();
    await page.getByRole("button", { name: "Autoriser cette action une fois…" }).waitFor();
    await dialogs([], 0);
    await page.getByRole("button", { name: "Autoriser cette action une fois…" }).click();
    await page.waitForFunction(() => document.querySelector("#atelier-feedback").textContent.includes("annulée"));
    check("Cancelling a native command approval does not forward approval to the operational engine",
      engine.calls.every(row => row.endpoint !== "/api/chat/decide"));
    await dialogs([]);
    await page.getByRole("button", { name: "Refuser", exact: true }).click();
    await page.waitForFunction(() => !document.querySelector("#atelier-requests").textContent.includes("Synthetic command awaiting approval"));
    check("Explicit refusal reaches only the current pending request",
      engine.calls.find(row => row.endpoint === "/api/chat/decide").payload.approved === false);
    const jobBefore = engine.calls.filter(row => row.endpoint === "/api/action").length;
    check("Technical jobs are directly available in the separate workshop panel without granting permission",
      !await page.locator("[data-atelier-job='build']").isVisible() &&
      await page.locator(".consent-disclosure > summary").isVisible());
    await page.getByRole("button", { name: "Atelier", exact: true }).click();
    await dialogs([], 0);
    await page.locator("[data-atelier-job='build']").click();
    await page.waitForFunction(() => document.querySelector("#atelier-feedback").textContent.includes("annulée"));
    check("Fixed build operations require their own native confirmation", engine.calls.filter(row => row.endpoint === "/api/action").length === jobBefore);
    await dialogs([]);
    await page.locator("[data-atelier-job='build']").click();
    await page.waitForFunction(() => document.querySelector("#atelier-feedback").textContent.includes("acceptée"));
    assert.equal(engine.calls.filter(row => row.endpoint === "/api/action").length, jobBefore + 1);
    check("Accepted jobs are not represented as a successful build without an engine exit result",
      (await page.locator("#atelier-feedback").textContent()).includes("pas encore une réussite"));
    await page.locator("#search").fill(await page.locator(".sheet-header .reference-badge").textContent());
    await page.locator("#atelier-transcript").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-operational-assistant.png"), fullPage: true });
    await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(840, 1000); });
    check("Operational controls and consent text fit a narrow native window",
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.screenshot({ path: path.join(resultsDirectory, "desktop-operational-assistant-narrow.png"), fullPage: true });
    await getApplication().evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setSize(1440, 1000); });
    if (!await page.locator(".workbench-connection").evaluate(element => element.open)) await page.locator(".workbench-connection > summary").click();
    await page.locator("#atelier-disconnect").click();
    await page.locator("#atelier-connected").waitFor({ state: "hidden" });
    check("Disconnect forgets credentials without shutting down the external engine",
      engine.calls.every(row => row.endpoint !== "/api/shutdown"));
    return page;
  } finally { await engine.close(); }
}
module.exports = { runOperationalChecks };
