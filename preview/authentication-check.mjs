export default async function verifyAuthentication(page, { baseUrl }) {
  await page.goto(baseUrl);
  await page.evaluate(() => {
    const region = document.createElement("section");
    region.id = "synthetic-authentication";
    document.querySelector("main").replaceChildren(region);
    globalThis.syntheticAuthenticationCalls = [];
    globalThis.XLProOperationalAssistant.mount(region, {
      assistant: async input => {
        globalThis.syntheticAuthenticationCalls.push(input);
        return globalThis.syntheticAuthenticationReply;
      }
    }, { reference: "TEST", title: "Synthetic authentication feedback" }, () => {});
  });
  const checks = [];
  const check = (name, value) => {
    if (!value) throw new Error(name);
    checks.push(name);
  };
  for (const [name, reply, expected, isError] of [
    ["Recognized authentication has explicit verified feedback", { ok: true, authenticated: true }, "reconnue par le CLI", false],
    ["A success-shaped reply without status is refused", { ok: true }, "n’a pas pu être vérifié", true],
    ["A false status cannot appear as a successful connection", { ok: true, authenticated: false }, "n’a pas pu être vérifié", true],
    ["Missing authentication has an actionable recovery", { ok: false, code: "ENGINE_LOGIN_REQUIRED" }, "Relance", true],
    ["Status-check failure does not imply authentication", { ok: false, code: "ENGINE_AUTH_CHECK_FAILED" }, "n’a pas pu être vérifié", true],
    ["Login failure is distinguished from completion", { ok: false, code: "ENGINE_LOGIN_FAILED" }, "n’a pas abouti", true],
    ["Cancelled login is not an authentication failure", { ok: false, code: "CANCELLED" }, "annulée", false],
    ["Successful retry clears the previous authentication error", { ok: true, authenticated: true }, "reconnue par le CLI", false]
  ]) {
    await page.evaluate(value => { globalThis.syntheticAuthenticationReply = value; }, reply);
    await page.locator("#atelier-login").click();
    const target = page.locator(isError ? "#atelier-error" : "#atelier-feedback");
    await target.filter({ hasText: expected }).waitFor();
    check(name, await page.locator("#atelier-error").isVisible() === isError &&
      !(await page.locator("#atelier-feedback").textContent()).includes("Opération terminée"));
  }
  check("Authentication feedback never dispatches a model request or adds a dossier",
    await page.evaluate(() => syntheticAuthenticationCalls.length === 8 &&
      syntheticAuthenticationCalls.every(input => Object.keys(input).join(",") === "operation" &&
        input.operation === "loginEngine")));
  await page.evaluate(() => globalThis.XLProOperationalAssistant.unmount());
  return { passed: checks.length, checks };
}
