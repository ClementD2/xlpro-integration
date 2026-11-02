import assert from "node:assert/strict";

/** Drive free context, attributed journal and explicit goal quotas without native I/O. */
export default async function verifyPreservation(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(baseUrl);
  await page.reload();
  await page.locator("#tracking-nav a[href='#annual']").click();
  await page.locator("#annual-year").waitFor();
  await page.locator("#open-catalogues").click();
  const goalForm = page.locator("[data-classification-kind='goal']:not([data-classification-id])");
  await goalForm.locator("[name='name']").fill("Fiabiliser les contrôles de reprise");
  await goalForm.locator("[name='target']").fill("0");
  await goalForm.locator("button[type='submit']").click();
  check("Zero quota is refused by the native number field without creating an objective",
    await goalForm.locator("[name='target']").evaluate(field => !field.validity.valid) &&
    await page.locator("[data-classification-kind='goal'][data-classification-id]").count() === 0);
  await goalForm.locator("[name='target']").fill("1");
  await goalForm.locator("button[type='submit']").click();
  const goalId = await page.locator("[data-classification-kind='goal'][data-classification-id]").getAttribute("data-classification-id");
  await page.locator("#new-project").click();
  await page.locator("#project-form [name='title']").fill("Préserver le contexte de reprise");
  await page.locator("#project-form [name='goalId']").selectOption(goalId);
  await page.locator("#project-form button[type='submit']").click();
  await page.locator("#project-notes > summary").click();
  const notesField = page.locator("#project-notes-form textarea");
  const notes = "  Conditions de vérification\n\nConserver le contexte libre et les retours à la ligne.\t  ";
  await notesField.fill(notes);
  await page.locator("#assistant-link").click();
  check("Unsubmitted notes block navigation without becoming a report or journal entry",
    page.url().endsWith("#dossier") && await notesField.inputValue() === notes &&
    await page.locator("#tracking-error").isVisible());
  await page.locator("#project-notes-form button[type='reset']").click();
  check("Notes reset restores the saved value instead of retaining a hidden dirty draft", await notesField.inputValue() === "");
  const hostile = "</textarea><img src=x onerror=alert(1)>\nLiteral context";
  await notesField.fill(hostile); await page.locator("#project-notes-form button[type='submit']").click();
  check("Free notes are rendered as literal textarea content without creating executable markup",
    await notesField.inputValue() === hostile && await page.locator("#project-notes img, #project-notes script").count() === 0);
  await notesField.fill(notes); await page.locator("#project-notes-form button[type='submit']").click();
  await page.locator("#search").fill("retours à la ligne");
  check("Saved free dossier context participates in dossier search", await page.locator("#dossier-list [data-project]").count() === 1);
  await page.locator(".sheet-tabs [data-section='journal']").click();
  await page.locator("#point-text").fill("Le contexte de reprise est prêt pour une comparaison.");
  await page.locator("#add-point-form [name='by']").fill("<img src=x> synthetic author");
  await page.locator("#add-point-form button[type='submit']").click();
  check("Optional journal author is inert declared text, not an authenticated identity",
    (await page.locator(".manual-point .entry-author").textContent()).includes("<img src=x> synthetic author") &&
    await page.locator(".manual-point img").count() === 0 &&
    (await page.locator(".manual-point .entry-origin").textContent()).includes("Saisie manuelle"));
  await page.locator("#search").fill("synthetic author");
  check("Declared journal authors participate in dossier search", await page.locator("#dossier-list [data-project]").count() === 1);
  await page.locator(".record-composer > summary").click();
  await page.locator("#point-text").fill("Les étapes gardent leur historique distinct.");
  await page.locator("#add-point-form [name='by']").fill("Équipe de vérification · exemple");
  await page.locator("#add-point-form button[type='submit']").click();
  await page.locator("#search").fill("PV-0004");
  await page.locator("#project-notes > summary").click();
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-preservation-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-preservation-mobile.png`, fullPage: true });
  check("Notes and author controls wrap on a narrow browser viewport",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) &&
    await page.locator("#project-notes-form textarea").isVisible());
  await page.locator(".sheet-tabs [data-section='steps']").click();
  for (const text of ["Contrôler le contenu", "Vérifier la conservation"]) {
    await page.locator("#new-step-text").fill(text);
    await page.locator("#add-step-form button[type='submit']").click();
    const step = page.locator(".step").last();
    await step.locator("summary").click();
    await step.locator("[name='state']").selectOption("ok");
    await step.locator("button[type='submit']").click();
  }
  await page.locator("#project-notes > summary").click();
  await notesField.fill(""); await page.locator("#project-notes-form button[type='submit']").click();
  check("Clearing free notes does not reopen a completed dossier or delete its journal",
    await page.locator(".sheet-header .badge").textContent() === "Terminé" && await notesField.inputValue() === "");
  await notesField.fill(notes); await page.locator("#project-notes-form button[type='submit']").click();
  await page.locator("#tracking-nav a[href='#annual']").click();
  await page.locator("#annual-year").waitFor();
  check("Realized steps can exceed the explicit goal target without clamping annual totals",
    await page.locator("[data-annual-count='ok']").textContent() === "2" &&
    (await page.locator(`[data-annual-goal='${goalId}']`).textContent()).includes("2 terminée(s)") &&
    (await page.locator(".goal-target").textContent()).includes("Cible annuelle : 1"));
  await page.locator("#open-catalogues").click();
  const edit = page.locator(`[data-classification-id='${goalId}']`);
  await edit.locator("..").locator("summary").first().click();
  await edit.locator("[name='name']").fill("Conserver les informations sans perte");
  await edit.locator("button[type='submit']").click();
  check("Renaming an objective retains its explicit target", await edit.locator("[name='target']").inputValue() === "1");
  await edit.locator("[name='target']").fill("");
  await edit.locator("button[type='submit']").click();
  check("Clearing a quota removes the target without changing recorded achievements",
    (await page.locator(".goal-target").textContent()).includes("Aucune cible") &&
    await page.locator("[data-annual-count='ok']").textContent() === "2");
  check("Preservation workflows have no runtime JavaScript errors", errors.length === 0);
  return { passed: checks.length, checks };
}
