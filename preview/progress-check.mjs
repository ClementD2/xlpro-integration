import path from "node:path";

export default async function verifyProgress(page, { baseUrl, screenshotDirectory }) {
  await page.goto(baseUrl);
  await page.evaluate(() => {
    const region = document.createElement("section");
    region.id = "synthetic-progress";
    document.querySelector("main").replaceChildren(region);
    globalThis.progressCalls = [];
    globalThis.progressState = {
      assistant: { available: true, busy: false, error: null, messages: [], requests: [], proposals: [], study: null },
      job: null, storage: null, storageBusy: false, storageError: null
    };
    globalThis.XLProOperationalAssistant.mount(region, {
      assistant: async input => {
        globalThis.progressCalls.push(input);
        if (input.operation === "refresh") return globalThis.progressRefreshFailure || { ok: true, state: structuredClone(globalThis.progressState) };
        if (input.operation === "startEngine") return { ok: true, connectionId: "synthetic-progress", state: structuredClone(globalThis.progressState) };
        if (input.operation === "decide") return { ok: false, code: "CANCELLED" };
        return { ok: true, accepted: true };
      }
    }, { reference: "TEST", title: "Synthetic progress feedback" }, () => {});
  });
  const checks = [];
  const check = (name, value) => {
    if (!value) throw new Error(name);
    checks.push(name);
  };
  const feedback = page.locator("#atelier-feedback");
  const refresh = () => page.locator("#atelier-refresh").click();
  const send = async () => {
    await page.locator("#atelier-chat textarea").fill("Synthetic request; no model is contacted.");
    await page.locator(".consent-disclosure").evaluate(element => { element.open = true; });
    await page.locator("#atelier-chat input[name='consent']").check();
    await page.locator(".consent-disclosure").evaluate(element => { element.open = false; });
    await page.getByRole("button", { name: "Envoyer à Copilot", exact: true }).click();
  };
  await page.locator("#atelier-start").click();
  await page.evaluate(() => { progressState.assistant.busy = true; });
  await send();
  await feedback.filter({ hasText: "Copilot traite la demande" }).waitFor();
  check("Accepted model requests show processing rather than a stale accepted banner",
    !(await feedback.textContent()).includes("Actualisation du résultat"));
  await page.evaluate(() => { globalThis.progressRefreshFailure = { ok: false, code: "ATELIER_UNAVAILABLE" }; });
  await refresh();
  await feedback.filter({ hasText: "Actualisation impossible" }).waitFor();
  check("Failed state polling exposes uncertainty without retrying commands",
    await page.locator("#atelier-error").isVisible() &&
    await page.evaluate(() => progressCalls.filter(input => input.operation === "send").length === 1));
  await page.evaluate(() => { globalThis.progressRefreshFailure = null; });
  await refresh();
  await feedback.filter({ hasText: "Copilot traite la demande" }).waitFor();
  check("Explicit state recovery clears only the obsolete polling error",
    !(await page.locator("#atelier-error").isVisible()));
  await page.evaluate(() => {
    progressState.assistant.requests = [{ id: "synthetic-permission", kind: "command", title: "Synthetic permission",
      details: "No command is executed.", choices: [] }];
  });
  await refresh();
  await feedback.filter({ hasText: "Une réponse ou une autorisation est attendue" }).waitFor();
  await page.locator("#atelier-show-request").click();
  check("A visible permission shortcut focuses the request without approving it",
    await page.evaluate(() => document.activeElement === document.querySelector("#atelier-requests article") &&
      progressCalls.every(input => input.operation !== "decide")));
  await page.getByRole("button", { name: "Autoriser cette action une fois…" }).click();
  await feedback.filter({ hasText: "annulée" }).waitFor();
  await refresh();
  check("Cancelling native approval remains visible while the same decision is still pending",
    (await feedback.textContent()).includes("annulée") && await page.locator("#atelier-show-request").isVisible());
  if (screenshotDirectory) await page.screenshot({ path: path.join(screenshotDirectory, "assistant-progress-permission.png"), fullPage: true });
  await page.evaluate(() => {
    progressState.assistant.requests = [];
    progressState.assistant.busy = false;
    progressState.assistant.messages = [{ role: "assistant", text: "Synthetic bounded result." }];
  });
  await refresh();
  await feedback.filter({ hasText: "Réponse reçue" }).waitFor();
  check("A completed response replaces acceptance without claiming command success",
    !(await page.locator("#atelier-show-request").isVisible()) && !(await feedback.textContent()).includes("réussite"));
  await page.evaluate(() => { progressState.assistant.error = "Synthetic model failure."; });
  await send();
  await page.locator("#atelier-error").filter({ hasText: "Synthetic model failure" }).waitFor();
  check("Model failure remains an explicit error, never a successful completion",
    (await feedback.textContent()).includes("arrêtée"));
  await page.evaluate(() => {
    progressState.assistant.error = null;
    progressState.assistant.busy = true;
  });
  await send();
  await feedback.filter({ hasText: "Copilot traite la demande" }).waitFor();
  check("A new accepted request does not resurrect the previous snapshot's model error",
    !(await page.locator("#atelier-error").isVisible()) &&
    await page.locator("#atelier-chat input[name='consent']").isChecked() === false);
  await page.evaluate(() => {
    progressState.assistant.busy = false;
    progressState.assistant.error = "Demande interrompue. Les actions déjà exécutées ne sont pas annulées.";
  });
  await refresh();
  check("Interruption is distinct from a successful model response",
    (await feedback.textContent()).includes("arrêtée") &&
    (await page.locator("#atelier-error").textContent()).includes("ne sont pas annulées"));
  await page.evaluate(() => {
    progressState.assistant.error = null;
    progressState.job = { action: "debug", running: true, exitCode: null };
  });
  await page.locator(".operational-tools > summary").click();
  await page.locator("[data-atelier-job='debug']").click();
  await feedback.filter({ hasText: "encore en cours" }).waitFor();
  check("Native command progress is not a successful build or an active debugger session",
    (await feedback.textContent()).includes("pas encore une réussite"));
  await page.evaluate(() => {
    progressState.job = { action: "debug", running: false, exitCode: null, outcome: "requested",
      message: "Ouverture de l’atelier demandée à VS Code. Vérifie sa fenêtre ; XLPro4 n’est pas lancé par cette action." };
  });
  await refresh();
  await feedback.filter({ hasText: "Ouverture de l’atelier demandée" }).waitFor();
  check("GUI dispatch is represented as requested, not proof of an open window or launched XLPro",
    (await feedback.textContent()).includes("Vérifie sa fenêtre") &&
    !(await feedback.textContent()).includes("Opération terminée"));
  await page.evaluate(() => {
    progressState.job = { action: "build", running: false, exitCode: 1, message: "Synthetic command failed; inspect its log." };
  });
  await page.locator("[data-atelier-job='build']").click();
  await page.locator("#atelier-error").filter({ hasText: "Synthetic command failed" }).waitFor();
  check("Failed native commands surface their result rather than remaining accepted",
    (await feedback.textContent()).includes("arrêtée"));
  await page.evaluate(() => { progressState.job.exitCode = 0; });
  await page.locator("[data-atelier-job='build']").click();
  await feedback.filter({ hasText: "Commande locale terminée" }).waitFor();
  check("Command completion requires the engine's actual zero exit result",
    !(await page.locator("#atelier-error").isVisible()));
  await page.setViewportSize({ width: 840, height: 1000 });
  check("Updated progress controls fit the narrow workbench without page overflow",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (screenshotDirectory) await page.screenshot({ path: path.join(screenshotDirectory, "assistant-progress-narrow.png"), fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.evaluate(() => globalThis.XLProOperationalAssistant.unmount());
  return { passed: checks.length, checks };
}
