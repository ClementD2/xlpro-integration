import assert from "node:assert/strict";

/**
 * Exercise the isolated preview in a supplied Playwright page.
 * The caller owns the browser and optional screenshot directory.
 * This uses synthetic in-memory records only and throws on a failed check.
 */
export default async function verifyPreview(page, { baseUrl, screenshotDirectory } = {}) {
  assert.ok(baseUrl, "Supply the isolated preview URL.");
  const errors = [];
  const recordError = error => errors.push(error.message);
  page.on("pageerror", recordError);
  const results = [];
  const check = (name, value) => {
    assert.ok(value, name);
    results.push(name);
  };
  const onRoute = async route => {
    await page.waitForFunction(expected => location.hash === `#${expected}` &&
      document.body.dataset.workspace === expected, route);
  };
  const capture = async name => {
    if (screenshotDirectory) {
      await page.screenshot({ path: `${screenshotDirectory}\\${name}.png`, fullPage: true });
    }
  };
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(baseUrl);
    check("The dedicated local XLPro logo is loaded", await page.locator(".brand img").evaluate(image =>
      image.complete && image.naturalWidth > 0 && image.getAttribute("src") === "assets/integration-logo.svg"));
    check("The original vector symbol is the application favicon",
      await page.locator('link[rel="icon"]').getAttribute("href") === "assets/integration-symbol.svg");
    check("Discarded promotional scaffolding is absent",
      await page.locator(".daily-clarification, .daily-continuity, .brand-mark, .workspace-heading").count() === 0);
    check("The resource index uses the replacement light visual world",
      await page.locator(".dossier-index").evaluate(element => getComputedStyle(element).backgroundColor === "rgb(237, 241, 243)"));
    check("Daily overview exposes the three dossiers", await page.locator(".today-row").count() === 3);
    await capture("xlpro-studio-dashboard");
    await page.getByRole("button", { name: "Reprendre ce dossier" }).click();
    await onRoute("dossier");
    await page.locator(".skip").focus();
    await page.keyboard.press("Enter");
    check("Skip navigation retains the dossier route and focuses content", page.url().endsWith("#dossier") && await page.locator("main").evaluate(element => element === document.activeElement));
    await page.locator(".step-detail summary").first().click();
    check("Step detail opens without changing its status", await page.locator(".step-detail").first().evaluate(element => element.open) && await page.locator(".step-state").first().textContent() === "Fait");
    await page.getByRole("link", { name: "Ouvrir dans l’Assistant", exact: true }).click();
    await onRoute("assistant");
    check("Illustrations are secondary and do not masquerade as an operational diagnosis",
      await page.locator(".example-evidence").count() === 1 && await page.locator(".evidence-entry").first().isHidden() &&
      await page.locator("#atelier-start").isVisible());
    check("Workspace switch retains dossier identity", await page.locator(".sheet-header .reference-badge").textContent() === "PV-0001");
    await capture("xlpro-studio-assistant");
    const reportText = "EXEMPLE : retour sans sauvegarde. <script>alert(1)</script>";
    await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
    await page.locator("#report").fill(reportText);
    await page.getByRole("button", { name: "Voir ce retour dans le Dashboard" }).click();
    await onRoute("dossier");
    check("Report returns as inert text", await page.locator(".return-notice p").textContent() === reportText && await page.locator(".return-notice script").count() === 0);
    await page.getByRole("link", { name: "Tous les dossiers" }).click();
    await page.getByRole("button", { name: "Reprendre ce dossier" }).click();
    await onRoute("dossier");
    check("Daily resumption retains the dossier report", await page.locator(".return-notice p").textContent() === reportText);
    await page.getByRole("link", { name: "Ouvrir dans l’Assistant", exact: true }).click();
    await onRoute("assistant");
    check("Report draft survives workspace navigation", await page.locator("#report").inputValue() === reportText);
    await page.locator("#report").fill("");
    await page.getByRole("button", { name: "Voir ce retour dans le Dashboard" }).click();
    check("Empty report does not imply a successful return", page.url().endsWith("#assistant") && await page.locator("#report").evaluate(element => !element.checkValidity()));
    await page.locator("#report").fill(reportText);
    await page.keyboard.press("Control+k");
    await page.locator("#quick-query").fill("Comparer les deux côtés");
    await page.keyboard.press("Enter");
    check("Contextual command opens comparison without changing dossier", await page.locator(".comparison-table").isVisible() && await page.locator(".sheet-header .reference-badge").textContent() === "PV-0001");
    check("Comparison preserves the in-memory report", await page.locator("#report").inputValue() === reportText);
    await capture("xlpro-studio-comparison");
    await page.getByRole("button", { name: "Constats & pistes", exact: true }).click();
    check("Evidence returns from comparison", await page.locator(".evidence-entry").count() === 3);
    await page.keyboard.press("Control+k");
    await page.locator("#quick-query").fill("Consulter le journal");
    await page.keyboard.press("Enter");
    await onRoute("dossier");
    check("Contextual journal command opens the current dossier journal", page.url().endsWith("#dossier") && await page.locator(".sheet-tabs [data-section='journal']").getAttribute("aria-pressed") === "true");
    await page.getByRole("link", { name: "Investigation", exact: false }).click();
    await onRoute("assistant");
    await page.keyboard.press("Control+k");
    check("Keyboard shortcut opens focused search", await page.locator("#quick-switch").evaluate(element => element.open) && await page.locator("#quick-query").evaluate(element => element === document.activeElement));
    await page.locator("#quick-query").fill("PV-0002");
    check("Quick search filters by reference", await page.locator("[data-quick-project]").count() === 1);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    check("Keyboard result opens the same workspace with the chosen dossier", page.url().endsWith("#assistant") && await page.locator(".sheet-header .reference-badge").textContent() === "PV-0002");
    await page.getByRole("button", { name: "Rechercher un dossier ou une action" }).click();
    await page.keyboard.press("Escape");
    check("Search dismissal restores focus", await page.locator("#open-search").evaluate(element => element === document.activeElement));
    await page.getByRole("button", { name: "Activer le mode concentration" }).click();
    check("Focus mode hides secondary navigation", await page.locator(".dossier-index").isHidden());
    await page.getByRole("button", { name: "Quitter le mode concentration" }).click();
    check("Focus mode restores navigation", await page.locator(".dossier-index").isVisible());
    if (await page.locator("#assistant-return-panel").isHidden()) await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
    await page.locator(".permission-details summary").click();
    check("Permission details distinguish per-send cloud agreement from separately confirmed native operations",
      await page.getByText("Accord à chaque envoi", { exact: true }).isVisible() &&
      await page.getByText("Confirmation distincte", { exact: true }).isVisible());
    await page.emulateMedia({ reducedMotion: "reduce" });
    check("Reduced motion disables transitions", await page.locator(".button").first().evaluate(element => getComputedStyle(element).transitionDuration === "0s"));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(baseUrl);
    check("Narrow layout collapses the dossier index", await page.locator("#dossier-list").isHidden());
    check("Narrow layout has no document horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    check("Narrow daily resumption precedes weekly information and the full register",
      await page.evaluate(() => {
        const resume = document.querySelector(".resume-panel").getBoundingClientRect();
        const register = document.querySelector(".today-register").getBoundingClientRect();
        const weekly = document.querySelector(".daily-summary").getBoundingClientRect();
        return resume.top < register.top && resume.top < weekly.top;
      }));
    await capture("xlpro-studio-mobile-dashboard");
    await page.locator("#mobile-dossiers").click();
    await page.locator("#dossier-list").getByRole("button", { name: /PV-0003/ }).click();
    await onRoute("dossier");
    check("Mobile dossier selection closes the index", await page.locator(".sheet-header .reference-badge").textContent() === "PV-0003" && await page.locator("#dossier-list").isHidden());
    await page.getByRole("link", { name: "Ouvrir dans l’Assistant", exact: true }).click();
    await onRoute("assistant");
    check("Mobile assistant has no document horizontal overflow", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await capture("xlpro-studio-mobile-assistant");
    await page.getByRole("button", { name: "Retour au suivi", exact: true }).click();
    check("Narrow layout offers direct report access", await page.locator("#report").evaluate(element => element === document.activeElement));
    await page.getByRole("button", { name: "Preuves", exact: true }).click();
    await page.getByRole("button", { name: "Comparer les deux côtés" }).click();
    check("Narrow comparison does not overflow the document", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await capture("xlpro-studio-mobile-comparison");
    await page.reload();
    check("Reload truthfully resets temporary state", await page.locator(".sheet-header .reference-badge").textContent() === "PV-0001" && await page.locator("#report").inputValue() !== reportText);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.locator("#dashboard-link").click();
    await page.locator("#tracking-nav").getByRole("link", { name: "Réunions" }).click();
    await onRoute("meetings");
    check("Meeting workflow starts with three editable synthetic outcomes", await page.locator(".meeting-outcome").count() === 3);
    await capture("xlpro-meeting-draft");
    await page.getByRole("button", { name: "Ajouter un élément" }).click();
    await page.getByRole("textbox", { name: "Texte de l’élément 4" }).fill("Confirmer les cas de non-régression avant la modification.");
    await page.getByLabel("Type de l’élément 4", { exact: true }).selectOption("blocage");
    await page.getByLabel("Destination de l’élément 4", { exact: true }).selectOption("demo-script");
    check("Draft summary updates destinations and effect types", (await page.locator("#meeting-summary strong").allTextContents()).join(",") === "1,2,1");
    await page.getByRole("button", { name: "Retirer l’élément 4", exact: true }).click();
    await page.getByRole("button", { name: "Annuler le retrait", exact: true }).click();
    check("Undo restores the outcome at its original position", await page.getByRole("textbox", { name: "Texte de l’élément 4" }).inputValue() === "Confirmer les cas de non-régression avant la modification.");
    await page.locator("#assistant-link").click();
    await onRoute("assistant");
    check("Meeting draft navigation keeps the active dossier", await page.locator(".sheet-header .reference-badge").textContent() === "PV-0001");
    await page.keyboard.press("Control+k");
    await page.locator("#quick-query").fill("Préparer une réunion");
    await page.keyboard.press("Enter");
    await onRoute("meetings");
    check("Contextual meeting navigation restores the edited draft", await page.locator(".meeting-outcome").count() === 4 && await page.getByLabel("Type de l’élément 4", { exact: true }).inputValue() === "blocage");
    await page.getByRole("textbox", { name: "Texte de l’élément 1" }).fill("   ");
    await page.getByRole("button", { name: "Prévisualiser la clôture" }).click();
    check("Whitespace-only outcome blocks review with an explicit error", page.url().endsWith("#meetings") && await page.locator("#meeting-error").isVisible());
    await page.getByRole("textbox", { name: "Texte de l’élément 1" }).fill("Comparer la sélection et la règle dans le scénario local.");
    await page.setViewportSize({ width: 390, height: 844 });
    check("Narrow meeting editor has no document overflow", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await capture("xlpro-meeting-mobile-draft");
    await page.getByRole("button", { name: "Prévisualiser la clôture" }).click();
    await onRoute("meeting-review");
    check("Review names all outcomes and leaves state unclosed", await page.locator(".meeting-review-row").count() === 4 && await page.locator("#close-meeting").isVisible());
    check("Narrow meeting review has no document overflow", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await capture("xlpro-meeting-mobile-review");
    await page.setViewportSize({ width: 1440, height: 1000 });
    await capture("xlpro-meeting-review");
    await page.getByRole("link", { name: "Revenir au brouillon" }).click();
    await onRoute("meetings");
    check("Returning from review retains all edits", await page.locator(".meeting-outcome").count() === 4 && await page.getByLabel("Type de l’élément 4", { exact: true }).inputValue() === "blocage");
    const adversarialAction = "Comparer <img src=x onerror=alert(1)> sans exécuter ce texte.";
    await page.getByRole("textbox", { name: "Texte de l’élément 1" }).fill(adversarialAction);
    await page.getByRole("button", { name: "Prévisualiser la clôture" }).click();
    await onRoute("meeting-review");
    check("Review renders edited text without creating markup", await page.locator(".meeting-review-row p").first().textContent() === adversarialAction && await page.locator(".meeting-review-row img").count() === 0);
    await page.locator("#meeting-form").evaluate(form => { form.requestSubmit(); form.requestSubmit(); });
    await onRoute("meetings");
    check("Meeting closure is explicit and cannot be submitted again", await page.getByText("Clôturée · aperçu", { exact: true }).isVisible() && await page.locator("#close-meeting").count() === 0);
    await page.getByRole("button", { name: "Voir dans PV-0001", exact: true }).click();
    await onRoute("dossier");
    check("Closing twice adds exactly one pending action", await page.locator(".step").count() === 5 && await page.locator(".step-state").last().textContent() === "À faire");
    check("Projected action stays inert and retains its meeting source", await page.locator(".step-detail summary strong").last().textContent() === adversarialAction && await page.locator(".step img").count() === 0);
    await page.locator(".step-detail summary").last().click();
    await page.locator(".step-detail").last().getByRole("link", { name: "Source" }).click();
    await page.getByRole("button", { name: "Voir dans PV-0002", exact: true }).click();
    await onRoute("dossier");
    check("A decision opens the linked dossier journal, not its steps", await page.locator(".sheet-tabs [data-section='journal']").getAttribute("aria-pressed") === "true" && await page.locator(".meeting-point").count() === 1);
    await page.locator(".meeting-point").getByRole("link", { name: "Source" }).click();
    await page.getByRole("button", { name: "Voir dans PV-0003", exact: true }).click();
    await onRoute("dossier");
    check("A blockage keeps its type in the linked journal", await page.locator(".meeting-point .badge").textContent() === "Blocage");
    await page.locator(".meeting-point").getByRole("link", { name: "Source" }).click();
    await onRoute("meetings");
    await page.reload();
    check("Reload explicitly resets meeting and projected contributions", await page.locator(".meeting-outcome").count() === 3 && await page.locator("#review-meeting").isVisible());
    check("No application JavaScript errors", errors.length === 0);
    return { passed: results.length, checks: results };
  } finally {
    page.off("pageerror", recordError);
  }
}
