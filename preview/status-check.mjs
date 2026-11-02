import assert from "node:assert/strict";

export default async function verifyStatus(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(baseUrl); await page.reload();
  await page.locator("#new-project").click();
  await page.locator("#project-form [name='title']").fill("Séparer le statut des réalisations");
  await page.locator("#project-form button[type='submit']").click();
  await page.locator("#new-step-text").fill("Vérifier les conditions");
  await page.locator("#add-step-form button[type='submit']").click();
  await page.locator("#project-status > summary").click();
  const form = page.locator("#project-status-form");
  check("Existing automatic mode is the default and does not expose an active manual state",
    await form.locator("[name='mode']").inputValue() === "automatic" && await form.locator("[name='status']").isDisabled());
  await form.locator("[name='mode']").selectOption("manual");
  await form.locator("[name='status']").selectOption("done");
  await page.locator("#tracking-nav a[href='#annual']").click();
  check("Unsubmitted status changes cannot be discarded by navigation",
    page.url().endsWith("#dossier") && await page.locator("#tracking-error").isVisible() &&
    await page.locator(".sheet-header .badge").textContent() !== "Terminé");
  await form.locator("button[type='reset']").click();
  check("Reset restores automatic mode and disables manual status without persisting it",
    await form.locator("[name='mode']").inputValue() === "automatic" && await form.locator("[name='status']").isDisabled());
  await form.locator("[name='mode']").selectOption("manual");
  await form.locator("[name='status']").selectOption("done");
  await form.locator("button[type='submit']").click();
  check("Declaring a dossier done neither completes its pending step nor claims all steps are finished",
    await page.locator(".sheet-header .badge").textContent() === "Terminé" &&
    await page.locator(".step-state").textContent() === "À faire" &&
    await page.locator(".next-step h2").textContent() === "Dossier déclaré terminé");
  await page.locator("#tracking-nav a[href='#annual']").click(); await page.locator("#annual-year").waitFor();
  check("Manual dossier completion does not invent an annual realization",
    await page.locator("[data-annual-count='ok']").textContent() === "0" &&
    await page.locator("[data-annual-count='total']").textContent() === "1");
  await page.locator("#tracking-nav a[href='#planning']").click(); await page.locator(".planning-controls").waitFor();
  check("Planning respects the independently completed dossier rather than its pending step", await page.locator(".planning-row").count() === 0);
  await page.locator("#planning-show-done").check();
  check("Independently completed dossiers remain available in the completed planning group",
    await page.locator("[data-planning-group='done'] .planning-row").count() === 1);
  await page.locator(".planning-project").click();
  await page.locator(".step summary").click();
  await page.locator("[data-edit-step] [name='state']").selectOption("ok");
  await page.locator("[data-edit-step] button[type='submit']").click();
  await page.locator("#project-status > summary").click();
  await form.locator("[name='status']").selectOption("todo");
  await form.locator("button[type='submit']").click();
  check("An independent pending dossier can retain a genuinely completed step and its recorded completion",
    await page.locator(".sheet-header .badge").textContent() === "À faire" &&
    await page.locator(".step-state").textContent() === "Fait" &&
    await page.locator("#project-closure-date").count() === 0);
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-status-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-status-mobile.png`, fullPage: true });
  check("Independent status controls fit a narrow browser", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.locator("#tracking-nav a[href='#annual']").click(); await page.locator("#annual-year").waitFor();
  check("Real step completion counts annually even while dossier status remains pending",
    await page.locator("[data-annual-count='ok']").textContent() === "1");
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator("#search").fill("PV-0004");
  await page.locator("#dossier-list [data-project]").click();
  await page.locator("#project-status > summary").click();
  await form.locator("[name='mode']").selectOption("automatic");
  await form.locator("button[type='submit']").click();
  check("Explicit return to automatic recomputes dossier completion without changing its completed step",
    await form.locator("[name='mode']").inputValue() === "automatic" &&
    await page.locator(".sheet-header .badge").textContent() === "Terminé" &&
    await page.locator(".step-state").textContent() === "Fait");
  await page.locator("#new-step-text").fill("Vérifier le fonctionnement automatique");
  await page.locator("#add-step-form button[type='submit']").click();
  check("Automatic reopening remains unchanged after leaving manual mode",
    await page.locator(".sheet-header .badge").textContent() === "En cours" && await page.locator(".step").count() === 2);
  const second = page.locator(".step").last();
  await second.locator("summary").click();
  await second.locator("[name='state']").selectOption("blocked");
  await second.locator("button[type='submit']").click();
  await page.locator("#project-status > summary").click();
  await form.locator("[name='mode']").selectOption("manual");
  await form.locator("[name='status']").selectOption("todo");
  await form.locator("button[type='submit']").click();
  await page.locator("#tracking-nav a[href='#planning']").click(); await page.locator(".planning-controls").waitFor();
  check("Planning distinguishes a blocked step from the independently chosen pending dossier status",
    (await page.locator(".planning-state").textContent()).includes("À faire") &&
    (await page.locator(".planning-progress").textContent()).includes("étape bloquée"));
  check("Independent status workflows have no runtime JavaScript errors", errors.length === 0);
  return { passed: checks.length, checks };
}
