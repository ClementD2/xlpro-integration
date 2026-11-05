import assert from "node:assert/strict";

/** Exercise custom-record forms, draft protection and narrow layouts in disposable browser memory. */
export default async function verifyTracking(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  await page.clock.install({ time: new Date() });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(baseUrl);
  await page.locator("#sheet [data-new-project]").click();
  await page.locator("#project-form [name='title']").fill("Nouveau dossier — essai sans données métier");
  await page.locator("#project-form [name='description']").fill("Définir un cas attendu et une vérification reproductible.");
  await page.locator("#project-form [name='contour']").selectOption("Dev");
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-project-form-desktop.png`, fullPage: true });
  check("Project form has a visible label and no invented default contour",
    await page.locator("#project-form").getByLabel("Contour", { exact: true }).inputValue() === "Dev");
  await page.setViewportSize({ width: 390, height: 844 });
  check("Narrow project form has no horizontal document overflow",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-project-form-mobile.png`, fullPage: true });
  await page.locator("#project-form").getByRole("button", { name: "Créer le dossier", exact: true }).click();
  await page.locator("#add-step-form").waitFor({ state: "visible" });
  const title = await page.locator(".sheet-header h1").textContent();
  check("A custom dossier can be created on a narrow window",
    title === "Nouveau dossier — essai sans données métier" &&
    await page.locator(".sheet-header .reference-badge").textContent() === "PV-0004");
  await page.locator("#new-step-text").fill("Brouillon à préserver");
  await page.locator("#assistant-link").click();
  check("Unsubmitted new step blocks navigation without losing text",
    page.url().endsWith("#dossier") && await page.locator("#tracking-error").isVisible() &&
    await page.locator("#new-step-text").inputValue() === "Brouillon à préserver");
  await page.locator("#add-step-form").getByRole("button", { name: "Ajouter une étape", exact: true }).click();
  check("Step submission creates one ordered pending step",
    await page.locator(".step").count() === 1 && await page.locator(".step-state").textContent() === "À faire");
  await page.locator(".step summary").click();
  await page.locator(".step textarea").fill("Modification non validée");
  await page.locator("#assistant-link").click();
  check("Unsubmitted step edit blocks navigation until reset or submit",
    page.url().endsWith("#dossier") && await page.locator(".step textarea").inputValue() === "Modification non validée");
  await page.locator(".step").getByRole("button", { name: "Annuler les modifications", exact: true }).click();
  check("Cancelling a step edit restores the last submitted text",
    await page.locator(".step textarea").inputValue() === "Brouillon à préserver");
  await page.locator(".step select[name='state']").selectOption("ok");
  await page.locator(".step").getByRole("button", { name: "Enregistrer l’étape 1", exact: true }).click();
  check("Narrow step editor retains automatic dossier completion",
    await page.locator(".sheet-header .badge").textContent() === "Terminé" &&
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-custom-dossier-mobile.png`, fullPage: true });
  await page.locator("#tracking-nav").getByRole("link", { name: "Réunions" }).click();
  await page.locator("#new-meeting").click();
  await page.locator("#new-meeting-form [name='title']").fill("Nouveau point de suivi");
  await page.locator("#new-meeting-form").getByRole("button", { name: "Créer la réunion", exact: true }).click();
  await page.locator("#add-outcome").click();
  const localId = await page.locator("#dossier-list [aria-current]").getAttribute("data-project");
  await page.getByLabel("Destination de l’élément 1", { exact: true }).selectOption(localId);
  await page.getByRole("textbox", { name: "Texte de l’élément 1", exact: true }).fill("Consigner la prochaine vérification.");
  await page.locator("#review-meeting").click();
  await page.locator("#close-meeting").waitFor({ state: "visible" });
  check("Narrow named meeting review includes its custom dossier",
    await page.locator(".meeting-review-row").count() === 1 &&
    (await page.locator(".meeting-review-row").textContent()).includes("PV-0004") &&
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-custom-meeting-mobile.png`, fullPage: true });
  await page.locator("#close-meeting").click();
  await page.locator("#meeting-picker").waitFor({ state: "visible" });
  await page.locator("#meeting-picker").selectOption("demo-integration-meeting");
  await page.getByRole("textbox", { name: "Texte de l’élément 1", exact: true }).fill("Le brouillon exemple reste indépendant.");
  const customOption = await page.locator("#meeting-picker option").last().getAttribute("value");
  await page.locator("#meeting-picker").selectOption(customOption);
  check("Editing one meeting does not alter another meeting's outcomes",
    await page.locator(".meeting-review-row p").textContent() === "Consigner la prochaine vérification.");
  await page.locator("#assistant-link").click();
  await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
  await page.locator("#report").waitFor({ state: "visible" });
  check("Custom dossier starts its manual report without synthetic conclusions",
    await page.locator("#report").inputValue() === "" && await page.locator(".evidence-entry").count() === 0);
  await page.getByRole("button", { name: "Preuves", exact: true }).click();
  await page.getByRole("button", { name: "Comparer les deux côtés", exact: false }).click();
  check("Custom comparison does not fabricate expected/observed data",
    await page.locator(".comparison-table").count() === 0 &&
    await page.getByRole("heading", { name: "Comparer deux fichiers sélectionnés.", exact: true }).isVisible());
  await page.getByRole("link", { name: "Revenir au suivi", exact: true }).click();
  await page.locator(".sheet-tabs [data-section='journal']").click();
  await page.locator(".record-composer > summary").click();
  await page.locator("#point-text").fill("Constat local : le cas de vérification est défini.");
  await page.locator("#assistant-link").click();
  check("Unsubmitted journal point is retained and blocks navigation",
    page.url().endsWith("#dossier") && await page.locator("#tracking-error").isVisible() &&
    (await page.locator("#point-text").inputValue()).includes("Constat local"));
  await page.locator("#add-point-form button[type='submit']").click();
  check("Manual point joins the meeting journal without claiming a meeting source",
    await page.locator(".manual-point").count() === 1 && await page.locator(".meeting-point").count() === 1 &&
    await page.locator(".manual-point .entry-origin").textContent() === "Saisie manuelle · ce dossier" &&
    await page.evaluate(() => document.activeElement.matches(".manual-point")));
  await page.locator(".record-composer > summary").click();
  await page.locator("#point-kind").selectOption("blocage");
  await page.locator("#point-text").fill("Attendre la validation du résultat attendu.");
  await page.locator("#add-point-form button[type='submit']").click();
  check("Blockage point is newest and does not secretly reopen the completed dossier",
    await page.locator(".manual-point").first().locator(".badge").textContent() === "Blocage" &&
    await page.locator(".sheet-header .badge").textContent() === "Terminé" &&
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-journal-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-journal-desktop.png`, fullPage: true });
  await page.locator(".sheet-tabs [data-section='items']").click();
  const itemForm = page.locator("#add-item-form");
  await itemForm.locator("[name='title']").fill("Clarifier le résultat attendu");
  await itemForm.locator("[name='ref']").fill("ESSAI-42");
  await page.locator(".sheet-tabs [data-section='journal']").click();
  check("Unsubmitted anomaly form blocks section changes without losing its reference",
    await page.locator(".sheet-tabs [data-section='items']").getAttribute("aria-pressed") === "true" &&
    await itemForm.locator("[name='ref']").inputValue() === "ESSAI-42");
  await itemForm.locator("button[type='submit']").click();
  check("Creating an anomaly focuses the new item and updates the open count",
    await page.locator(".issue-entry").count() === 1 &&
    await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "1" &&
    await page.evaluate(() => document.activeElement.matches(".issue-entry")));
  await page.locator(".issue-editor > summary").click();
  await page.locator("[data-edit-item] [name='state']").selectOption("done");
  await page.locator("[data-edit-item] button[type='submit']").click();
  check("Resolution records history and removes the item from the open count",
    await page.locator(".issue-history li").count() === 2 &&
    await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "0");
  await page.locator("[data-edit-item] [name='title']").fill("Texte à conserver");
  await page.locator("[data-edit-item] button[type='reset']").click();
  check("Cancelling an item edit restores its submitted title",
    await page.locator("[data-edit-item] [name='title']").inputValue() === "Clarifier le résultat attendu");
  await page.locator("[data-edit-item] [name='state']").selectOption("open");
  await page.locator("[data-edit-item] button[type='submit']").click();
  check("Reopening retains the earlier resolution and restores the open count",
    await page.locator(".issue-history li").count() === 3 &&
    await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "1");
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-anomalies-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  check("Anomaly editor and history fit a narrow window",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-anomalies-mobile.png`, fullPage: true });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator("#dashboard-link").click();
  await page.locator(".daily-issues [data-open-project]").click();
  check("Daily outstanding-item shortcut opens its actual dossier anomaly section",
    await page.locator(".sheet-tabs [data-section='items']").getAttribute("aria-pressed") === "true" &&
    await page.locator(".sheet-header .reference-badge").textContent() === "PV-0004");
  await page.locator("#search").fill("ESSAI-42");
  check("External anomaly reference finds its dossier without opening a remote service",
    await page.locator(".dossier-button").count() === 1 &&
    (await page.locator(".dossier-button .reference").textContent()).includes("PV-0004"));
  await page.locator("#search").fill("");
  await page.locator("#open-search").click();
  await page.locator("#quick-query").fill("Attendre la validation");
  check("Quick search includes manually authored journal text",
    await page.locator("[data-quick-project]").count() === 1);
  await page.keyboard.press("Escape");
  check("Escape closes a populated search and restores its opener focus",
    await page.locator("#quick-switch").evaluate(element => !element.open) &&
    await page.locator("#open-search").evaluate(element => document.activeElement === element));
  await page.locator(".record-composer > summary").click();
  await itemForm.locator("[name='type']").selectOption("feature");
  await itemForm.locator("[name='title']").fill("Afficher les conditions de vérification");
  await itemForm.locator("button[type='submit']").click();
  check("Anomalies and evolutions coexist as separately typed records",
    await page.locator(".issue-entry").count() === 2 &&
    await page.locator(".issue-entry").first().locator(".issue-heading .entry-origin").textContent() === "Évolution" &&
    await page.locator(".sheet-tabs [data-section='items'] span").textContent() === "2");
  const dates = await page.evaluate(() => {
    const day = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    return { today: day(now), yesterday: day(yesterday) };
  });
  await page.locator("#edit-project").click();
  await page.locator("#project-priority").selectOption("1");
  await page.locator("#project-form [name='start']").fill(dates.today);
  await page.locator("#project-form [name='due']").fill(dates.yesterday);
  await page.locator("#project-form button[type='submit']").click();
  check("Reversed dates fail visibly without discarding the project form",
    await page.locator("#editor-error").isVisible() &&
    await page.locator("#project-form [name='due']").inputValue() === dates.yesterday);
  await page.locator("#project-form [name='start']").fill(dates.yesterday);
  await page.locator("#project-form button[type='submit']").click();
  check("Priority and date edits preserve completed dossier lifecycle",
    await page.locator(".sheet-header .badge").textContent() === "Terminé" &&
    (await page.locator(".dossier-schedule").textContent()).includes("Priorité haute"));
  await page.locator("#tracking-nav a[href='#planning']").click();
  await page.locator(".planning-controls").waitFor({ state: "visible" });
  check("Planning hides completed dossiers by default without claiming they are overdue",
    await page.locator(".planning-row").count() === 0 &&
    await page.getByRole("heading", { name: "Tous les dossiers sont terminés.", exact: true }).isVisible() &&
    await page.locator("#tracking-nav a[href='#planning']").getAttribute("aria-current") === "page" &&
    await page.locator("#tracking-nav a[aria-current]").count() === 1);
  await page.locator("#planning-show-done").check();
  check("Completed planning rows have their own group and retain exact dates",
    await page.locator("[data-planning-group='done'] .planning-row").count() === 1 &&
    await page.locator(".planning-dates time").last().getAttribute("datetime") === dates.yesterday &&
    await page.locator(".planning-row .deadline-alert").count() === 0);
  await page.locator(".planning-project").click();
  await page.locator(".sheet-tabs [data-section='steps']").click();
  await page.locator(".step summary").click();
  await page.locator(".step select[name='state']").selectOption("wip");
  await page.locator(".step button[type='submit']").click();
  await page.locator("#tracking-nav a[href='#planning']").click();
  await page.locator(".planning-controls").waitFor({ state: "visible" });
  check("Reopening a completed step restores the original overdue date without moving it",
    await page.locator("[data-planning-group='overdue'] .planning-row").count() === 1 &&
    await page.locator(".planning-row .deadline-alert").textContent() === "En retard de 1 j");
  await page.locator("#sheet [data-new-project]").click();
  await page.locator("#project-form [name='title']").fill("Préparer la prochaine vérification");
  await page.locator("#project-form [name='due']").fill(dates.today);
  await page.locator("#project-form button[type='submit']").click();
  await page.locator("#tracking-nav a[href='#planning']").click();
  await page.locator(".planning-controls").waitFor({ state: "visible" });
  check("Planning separates today's deadline from overdue work and excludes example rows",
    await page.locator("[data-planning-group='today'] .planning-row").count() === 1 &&
    await page.locator(".planning-row").count() === 2);
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-planning-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  check("Planning fits a narrow window and retains a reachable dossier action",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth) &&
    await page.locator("[data-planning-group='today'] .planning-project").isVisible());
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-planning-mobile.png`, fullPage: true });
  await page.locator("[data-planning-group='today'] .planning-project").click();
  await page.locator("#edit-project").click();
  await page.locator("#project-form [name='due']").fill("");
  await page.locator("#project-priority").selectOption("3");
  await page.locator("#project-form button[type='submit']").click();
  await page.locator("#tracking-nav a[href='#planning']").click();
  await page.locator(".planning-controls").waitFor({ state: "visible" });
  check("Clearing a deadline moves only that dossier into the undated group",
    await page.locator("[data-planning-group='undated'] .planning-row").count() === 1 &&
    await page.locator("[data-planning-group='today']").count() === 0 &&
    (await page.locator("[data-planning-group='undated'] .priority-label").textContent()).includes("basse"));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator("#dashboard-link").click();
  await page.locator(".daily-planning").waitFor({ state: "visible" });
  check("Daily overview exposes the overdue dossier without hiding its independent issue count",
    await page.locator(".daily-planning li").count() === 1 && await page.locator(".daily-issues").isVisible());
  await page.locator("#open-search").click();
  await page.locator("#quick-query").fill("Consulter le planning");
  await page.locator("[data-quick-action='planning']").click();
  await page.locator(".planning-controls").waitFor({ state: "visible" });
  check("Keyboard quick command opens the planning route",
    page.url().endsWith("#planning") && await page.locator(".planning-controls").isVisible());
  const untilTomorrow = () => page.evaluate(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 12).getTime() - now.getTime();
  });
  await page.clock.fastForward(await untilTomorrow());
  check("An open planning view advances at local midnight without a reload",
    await page.locator("[data-planning-group='overdue'] .deadline-alert").textContent() === "En retard de 2 j");
  await page.locator("[data-planning-group='overdue'] .planning-project").click();
  await page.locator(".sheet-tabs [data-section='steps']").click();
  await page.locator("#new-step-text").fill("Brouillon à préserver pendant la nuit");
  await page.clock.fastForward(await untilTomorrow());
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  check("Midnight and focus refresh never replace an unsubmitted form",
    await page.locator("#new-step-text").inputValue() === "Brouillon à préserver pendant la nuit" &&
    (await page.locator(".dossier-schedule").textContent()).includes("En retard de 2 j"));
  await page.locator("#add-step-form button[type='reset']").click();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  check("After cancelling the form, focus refresh uses the current local day",
    (await page.locator(".dossier-schedule").textContent()).includes("En retard de 3 j"));
  check("Journal, anomaly and planning workflows have no runtime JavaScript errors", errors.length === 0);
  await page.goto(baseUrl);
  check("Browser reload still resets local-only demo edits",
    await page.locator(".today-row").count() === 3);
  return { passed: checks.length, checks };
}
