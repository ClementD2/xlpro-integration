import path from "node:path";

export default async function verifyDailyWorkbench(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const check = (name, value) => {
    if (!value) throw new Error(name);
    checks.push(name);
  };
  await page.goto(baseUrl);
  await page.locator("#assistant-link").click();
  await page.evaluate(() => {
    globalThis.dailyCalls = [];
    globalThis.dailyState = {
      assistant: { available: true, busy: false, error: null, messages: [], requests: [], proposals: [], study: null },
      job: null, storage: null, storageBusy: false, storageError: null
    };
    globalThis.XLProOperationalAssistant.mount(document.querySelector("#operational-assistant"), {
      assistant: async input => {
        dailyCalls.push(input);
        if (input.operation === "startEngine") return { ok: true, connectionId: "synthetic-daily", state: structuredClone(dailyState) };
        if (input.operation === "refresh") return { ok: true, state: structuredClone(dailyState) };
        return { ok: false, code: "CANCELLED" };
      }
    }, { reference: "TEST", title: "Synthetic daily workbench" }, () => {});
  });
  await page.locator("#atelier-start").click();
  const visibleInside = selector => page.locator(selector).evaluate(element => {
    const bounds = element.getBoundingClientRect();
    return bounds.top >= 0 && bounds.bottom <= innerHeight && bounds.left >= 0 && bounds.right <= innerWidth;
  });
  for (const size of [{ width: 1440, height: 960 }, { width: 960, height: 720 }]) {
    await page.setViewportSize(size);
    check(`Composer and explicit agreements are visible at ${size.width}x${size.height}`,
      await visibleInside("#atelier-chat textarea") &&
      await visibleInside("#atelier-chat button[type='submit']") &&
      await visibleInside("#atelier-consent-summary"));
    check(`Desktop workbench has one bounded conversation instead of document overflow at ${size.width}`,
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth &&
        document.documentElement.scrollHeight <= innerHeight));
    await page.getByRole("button", { name: "Atelier", exact: true }).click();
    check(`Workshop commands are accessible directly at ${size.width}`,
      await page.locator("[data-atelier-job='debug']").isVisible() &&
      await page.locator("[data-atelier-job='build']").isVisible() &&
      await visibleInside("#atelier-chat button[type='submit']"));
    await page.getByRole("separator").focus(); await page.keyboard.press("End");
    check(`The exposed panel width matches the actual layout at ${size.width}`,
      await page.evaluate(() => Math.abs(document.querySelector("#atelier-tools-panel").getBoundingClientRect().width -
        Number(document.querySelector(".assistant-splitter").getAttribute("aria-valuenow"))) < 2));
    if (screenshotDirectory) await page.screenshot({ path: path.join(screenshotDirectory, `daily-workbench-${size.width}.png`) });
    await page.locator("[data-close-tools]").click();
  }
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByRole("button", { name: "Preuves", exact: true }).click();
  const splitter = page.getByRole("separator", { name: "Largeur du panneau de travail" });
  await splitter.focus(); await page.keyboard.press("End");
  check("Panel sizing is available from the keyboard with an exposed bounded value",
    await splitter.getAttribute("aria-valuenow") === await splitter.getAttribute("aria-valuemax") &&
    Number(await splitter.getAttribute("aria-valuenow")) <= 520);
  await page.keyboard.press("Home");
  check("Panel sizing respects the lower bound", await splitter.getAttribute("aria-valuenow") === "280");
  await page.locator(".panel-arrangement > summary").click();
  await page.getByRole("button", { name: "Élargir le panneau", exact: true }).click();
  check("Panel sizing has a clickable alternative to dragging", await splitter.getAttribute("aria-valuenow") === "320");
  await page.locator("#assistant-panel-side").click();
  check("Moving the panel changes only presentation",
    await page.locator(".assistant-workspace").getAttribute("data-panel-side") === "left" &&
    await page.evaluate(() => dailyCalls.every(input => ["startEngine", "refresh"].includes(input.operation))));
  await page.locator("#assistant-panel-reset").click();
  check("Resetting the layout leaves focus on a visible panel trigger",
    await page.locator("[data-assistant-panel='atelier']").evaluate(element => element === document.activeElement));
  await page.locator(".panel-arrangement > summary").click();
  await page.locator(".consent-disclosure > summary").click();
  await page.locator("#atelier-chat [name='consent']").check();
  await page.locator("#atelier-chat [name='allowSources']").check();
  check("All eight per-send choices remain distinct and the count reflects actual choices",
    await page.locator(".operational-consents input").count() === 8 &&
    (await page.locator("#atelier-consent-summary").textContent()).includes("2/8") &&
    !await page.locator("#atelier-chat [name='allowData']").isChecked());
  await page.keyboard.press("Escape");
  check("Closing the agreements returns focus without sending or granting native execution",
    await page.locator("#atelier-consent-summary").evaluate(element => element === document.activeElement) &&
    await page.evaluate(() => dailyCalls.every(input => input.operation !== "send")));
  await page.locator("#atelier-chat button[type='reset']").click();
  check("Discarding the draft resets all per-send rights",
    await page.locator(".operational-consents input:checked").count() === 0 &&
    (await page.locator("#atelier-consent-summary").textContent()).includes("aucun"));
  await page.evaluate(() => {
    dailyState.assistant.messages = Array.from({ length: 60 }, (_, index) => ({
      role: index % 2 ? "assistant" : "user",
      text: `Synthetic message ${index}. No model, real study or catalogue is contacted.\n${"Bounded synthetic text. ".repeat(24)}`
    }));
  });
  await page.locator("#atelier-refresh").click();
  await page.locator("#atelier-transcript").evaluate(element => { element.scrollTop = 120; });
  await page.evaluate(() => { dailyState.assistant.messages.push({ role: "assistant", text: "New synthetic response." }); });
  await page.locator("#atelier-refresh").click();
  check("New messages preserve the reader's position and offer an explicit return",
    await page.locator("#atelier-transcript").evaluate(element => Math.abs(element.scrollTop - 120) < 2) &&
    await page.locator("#atelier-latest").isVisible());
  await page.locator("#atelier-latest").click();
  check("Returning to new messages follows the actual conversation without moving input focus",
    await page.locator("#atelier-transcript").evaluate(element => element.scrollTop + element.clientHeight >= element.scrollHeight - 2) &&
    await page.locator("#atelier-latest").isHidden());
  await page.setViewportSize({ width: 390, height: 844 });
  check("The narrow fallback retains readable controls without horizontal overflow",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) &&
    await page.locator("#atelier-chat").isVisible());
  await page.evaluate(() => globalThis.XLProOperationalAssistant.unmount());
  await page.setViewportSize({ width: 1440, height: 1000 });
  return { passed: checks.length, checks };
}
