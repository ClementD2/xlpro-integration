import assert from "node:assert/strict";

/** Drive annual classification and reporting in disposable browser memory only. */
export default async function verifyAnnual(page, { baseUrl, screenshotDirectory }) {
  const checks = [];
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const check = (name, value) => { assert.ok(value, name); checks.push(name); };
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${baseUrl}#annual`);
  await page.locator("#annual-year").waitFor();
  const year = Number(await page.locator("#annual-year").inputValue());
  check("Browser preview exposes no native import or file-selection capability",
    await page.evaluate(() => typeof window.XLProDesktop === "undefined") &&
    await page.locator("#desktop-storage").isHidden() && await page.locator("#dashboard-import-panel").isHidden());
  check("Empty annual view excludes example dossiers and invents no achievements",
    await page.locator("[data-annual-count='total']").textContent() === "0" &&
    await page.locator(".annual-months meter[value='0']").count() === 12);
  await page.locator("#open-catalogues").click();
  const newFamily = page.locator("[data-classification-kind='family']:not([data-classification-id])");
  await newFamily.locator("[name='name']").fill("Développement XLPro");
  await page.locator("#tracking-nav a[href='#planning']").click();
  check("Unsubmitted catalogue form protects navigation",
    page.url().endsWith("#annual") && await newFamily.locator("[name='name']").inputValue() === "Développement XLPro");
  await page.locator("#annual-year").selectOption(String(year - 1));
  check("Unsubmitted catalogue form also protects year changes",
    await page.locator("#annual-year").inputValue() === String(year));
  await newFamily.locator("button[type='submit']").click();
  const familyId = await page.locator("[data-classification-kind='family'][data-classification-id]").getAttribute("data-classification-id");
  await newFamily.locator("[name='name']").fill("développement xlpro");
  await newFamily.locator("button[type='submit']").click();
  check("Duplicate family names fail visibly instead of creating parallel classifications",
    await page.locator("#tracking-error").isVisible() &&
    await page.locator("[data-classification-kind='family'][data-classification-id]").count() === 1);
  await newFamily.locator("button[type='reset']").click();
  const newGoal = page.locator("[data-classification-kind='goal']:not([data-classification-id])");
  await newGoal.locator("[name='name']").fill("Fiabiliser les scénarios de vérification");
  await newGoal.locator("button[type='submit']").click();
  const goalId = await page.locator("[data-classification-kind='goal'][data-classification-id]").getAttribute("data-classification-id");
  await page.locator("#dossier-list [data-project][aria-current]").click();
  await page.locator(".sheet-header .reference-badge").waitFor();
  check("Selecting the already-active dossier from Annual opens its fiche",
    page.url().endsWith("#dossier") && await page.locator(".sheet-header .reference-badge").textContent() === "PV-0001");
  await page.locator("#new-project").click();
  await page.locator("#project-form [name='title']").fill("Vérifier le scénario de sélection");
  await page.locator("#project-form [name='family']").fill("Catalogue");
  await page.locator("#project-form [name='familyId']").selectOption(familyId);
  await page.locator("#project-form [name='goalId']").selectOption(goalId);
  await page.locator("#project-form button[type='submit']").click();
  await page.locator("#new-step-text").fill("Définir les conditions et le résultat attendu");
  await page.locator("#add-step-form button[type='submit']").click();
  await page.locator("#new-step-text").fill("Contrôler la non-régression");
  await page.locator("#add-step-form button[type='submit']").click();
  let step = page.locator(".step").first();
  await step.locator("summary").click();
  await step.locator("[name='year']").fill(String(year - 1));
  await step.locator("[name='state']").selectOption("ok");
  await step.locator("button[type='submit']").click();
  step = page.locator(".step").last();
  await step.locator("summary").click();
  await step.locator("[name='year']").fill(String(year));
  await step.locator("[name='state']").selectOption("blocked");
  await step.locator("[name='goalId']").selectOption("");
  await step.locator("button[type='submit']").click();
  await page.locator("#tracking-nav a[href='#annual']").click();
  await page.locator("#annual-year").waitFor();
  check("Annual counts aggregate actual steps, not closed dossiers",
    await page.locator("[data-annual-count='total']").textContent() === "2" &&
    await page.locator("[data-annual-count='ok']").textContent() === "1" &&
    await page.locator("[data-annual-count='blocked']").textContent() === "1");
  check("Completed task uses realization year while retaining the different planned year",
    (await page.locator(".annual-task").first().textContent()).includes(`prévue en ${year - 1}`) &&
    await page.locator(".annual-months meter[value='1']").count() === 1);
  check("Explicit no-goal override is not silently inherited",
    (await page.locator("[data-annual-goal]").textContent()).includes("1 terminée(s) · 0 en cours · 0 à faire · 0 bloquée(s)") &&
    (await page.locator(".annual-task").last().textContent()).includes("Sans objectif"));
  await page.locator("#annual-state").selectOption("blocked");
  check("Annual status filter preserves overall counts and shows its actual task",
    await page.locator(".annual-task").count() === 1 &&
    await page.locator("[data-annual-count='total']").textContent() === "2");
  await page.locator(".annual-task [data-open-project]").click();
  await page.locator(".step-detail[open] [data-edit-step]").waitFor();
  check("Annual task action reveals and focuses its exact dossier step",
    (await page.locator(".step-detail[open]").textContent()).includes("Contrôler la non-régression") &&
    await page.evaluate(() => document.activeElement.matches(".step-detail > summary")));
  await page.locator("#tracking-nav a[href='#annual']").click();
  await page.locator("#annual-state").selectOption("__all");
  await page.locator("#annual-goal").selectOption("");
  check("No-goal filter distinguishes opt-out from inherited goal",
    await page.locator(".annual-task").count() === 1 &&
    (await page.locator(".annual-task h3").textContent()).includes("non-régression"));
  await page.locator("#annual-goal").selectOption("__all");
  await page.locator("#annual-query").fill("nothing matches");
  check("Annual search has an explicit no-match state", await page.locator(".annual-task").count() === 0);
  await page.locator("#annual-query").fill("");
  await page.locator("#open-catalogues").click();
  await page.locator(".annual-catalogue").first().locator("li > details > summary").click();
  await page.locator(".classification-removal > summary").first().click();
  await page.locator("[data-remove-kind='family']").click();
  check("Removing a family never deletes its tasks or dossier",
    await page.locator(".annual-task").count() === 2 &&
    await page.locator(".annual-families li").count() === 1);
  await page.locator("#undo-classification").click();
  check("Undo restores classification without replacing submitted work",
    await page.locator(".annual-families li").count() === 2 &&
    await page.locator(".annual-task").count() === 2);
  await page.locator(".annual-catalogue").last().locator("li > details > summary").click();
  const goalEditor = page.locator("[data-classification-kind='goal'][data-classification-id]");
  const hostileName = "Vérifier <img src=x onerror=alert(1)> sans exécution";
  await goalEditor.locator("[name='name']").fill(hostileName);
  await goalEditor.locator("button[type='submit']").click();
  check("Renaming an objective keeps its identity and counts while treating markup as inert text",
    await page.locator("[data-annual-goal] h3").textContent() === hostileName &&
    await page.locator("[data-annual-goal] img").count() === 0 &&
    await goalEditor.getAttribute("data-classification-id") === goalId &&
    (await page.locator("[data-annual-goal]").textContent()).includes("1 terminée(s)"));
  await goalEditor.locator("[name='name']").fill("Fiabiliser les scénarios de vérification");
  await goalEditor.locator("button[type='submit']").click();
  await page.locator("#annual-year").selectOption(String(year - 1));
  check("Planned previous-year completed task is not double-counted there",
    await page.locator("[data-annual-count='total']").textContent() === "0");
  await page.locator("#annual-year").selectOption(String(year));
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-annual-desktop.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  check("Annual reporting and four navigation tabs fit a narrow window",
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-annual-mobile.png`, fullPage: true });
  await page.locator(".annual-task [data-open-project]").first().click();
  await page.locator(".step-detail[open]").waitFor();
  check("Narrow step classifications remain editable without overflow",
    await page.locator(".step-detail[open] [name='familyId']").isVisible() &&
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const completeStep = page.locator(".step").first();
  const date = completeStep.locator("[name='completedOn']");
  const override = completeStep.locator("[name='correctCompletion']");
  const submit = completeStep.locator("button[type='submit']");
  const historical = `${year - 1}-12-31`;
  check("Completed step starts with its actual recorded date and no implicit correction",
    await date.isDisabled() && !await override.isChecked());
  await override.check();
  await date.fill(historical);
  await page.locator("#tracking-nav a[href='#annual']").click();
  check("Unsubmitted realization correction protects navigation and keeps its exact date",
    page.url().endsWith("#dossier") && await date.inputValue() === historical &&
    await page.locator("#tracking-error").isVisible());
  await completeStep.locator("button[type='reset']").click();
  check("Cancelling realization edits restores recorded-date mode and disables its date field",
    await date.isDisabled() && !await override.isChecked());
  await override.check();
  await date.fill(`${year + 1}-01-01`);
  check("Native date constraints reject future completion dates before submission",
    !await date.evaluate(element => element.checkValidity()));
  await completeStep.locator("form").evaluate(form => { form.noValidate = true; });
  await completeStep.locator("[name='text']").fill("Atomic failure must not change this step");
  await submit.click();
  check("Domain rejects future completion even without native validation and retains all unsent fields",
    (await page.locator("#tracking-error").textContent()).includes("pas être dans le futur") &&
    await completeStep.locator("summary strong").textContent() === "Définir les conditions et le résultat attendu" &&
    await completeStep.locator("[name='text']").inputValue() === "Atomic failure must not change this step");
  await completeStep.locator("button[type='reset']").click();
  await override.check();
  await date.fill(historical);
  await submit.click();
  check("Historical realization can precede dossier creation while keeping the step completed",
    await override.isChecked() && await date.inputValue() === historical &&
    await completeStep.locator("[name='state']").inputValue() === "ok" &&
    (await completeStep.locator(".step-detail-body > p").textContent()).includes("Réalisation corrigée"));
  await page.locator("#tracking-nav a[href='#annual']").click();
  await page.locator("#annual-year").waitFor();
  await page.locator("#annual-year").selectOption(String(year - 1));
  check("Corrected date moves the actual completion to the previous December without changing planned year",
    await page.locator("[data-annual-count='ok']").textContent() === "1" &&
    await page.locator(".annual-months meter").last().getAttribute("value") === "1" &&
    await page.locator(".annual-task").count() === 1 &&
    (await page.locator(".annual-task").textContent()).includes("date corrigée"));
  await page.locator("#annual-year").selectOption(String(year));
  check("The original realization year no longer double-counts the corrected completion",
    await page.locator("[data-annual-count='ok']").textContent() === "0" &&
    await page.locator("[data-annual-count='blocked']").textContent() === "1");
  await page.locator("#annual-year").selectOption(String(year - 1));
  await page.locator(".annual-task [data-open-project]").click();
  await completeStep.locator("form").waitFor();
  await override.uncheck();
  await submit.click();
  check("Explicit return to recorded date removes only the realization correction",
    !await override.isChecked() && await date.isDisabled() &&
    await completeStep.locator("[name='year']").inputValue() === String(year - 1));
  await page.locator("#tracking-nav a[href='#annual']").click();
  await page.locator("#annual-year").selectOption(String(year - 1));
  check("Removing correction restores automatic timezone-based reporting rather than planned-year achievement",
    await page.locator("[data-annual-count='ok']").textContent() === "0");
  await page.locator("#annual-year").selectOption(String(year));
  await page.locator(".annual-task [data-open-project]").first().click();
  await completeStep.locator("form").waitFor();
  await override.check(); await date.fill(historical);
  await submit.click();
  await completeStep.locator("[name='state']").selectOption("wip");
  check("Reopening disables completion correction fields before submission", await date.isDisabled() && await override.isDisabled());
  await submit.click();
  check("Reopened step removes realization correction controls", await completeStep.locator("[name='completedOn']").count() === 0);
  await completeStep.locator("[name='state']").selectOption("ok");
  await submit.click();
  check("Completing again creates a fresh recorded date without resurrecting the historical override",
    !await override.isChecked() && await date.isDisabled());
  await override.check(); await date.fill(historical); await submit.click();
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-completion-mobile.png`, fullPage: true });
  check("Completion controls and explanatory dates remain usable on narrow browser layout",
    await date.isVisible() && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.screenshot({ path: `${screenshotDirectory}\\xlpro-completion-desktop.png`, fullPage: true });
  check("Annual workflows have no runtime JavaScript errors", errors.length === 0);
  return { passed: checks.length, checks };
}
