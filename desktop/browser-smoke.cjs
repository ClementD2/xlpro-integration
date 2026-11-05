"use strict";

const { chromium } = require("playwright-core");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const root = path.resolve(__dirname, "..");
const assets = new Set(["/", "/index.html", "/app.js", "/assistant.js", "/theme.css",
  "/domain/meeting-workflow.js", "/domain/evaluation-state.js", "/domain/tracking-workflow.js", "/domain/annual-workflow.js",
  "/domain/calendar-workflow.js", "/domain/workspace-operations.js",
  "/assets/integration-logo.svg", "/assets/integration-symbol.svg", "/assets/integration-icon.png"]);
const server = http.createServer((request, response) => {
  const asset = new URL(request.url, "http://127.0.0.1").pathname;
  if (!assets.has(asset)) { response.writeHead(404); response.end(); return; }
  const filename = path.join(root, "preview", asset === "/" ? "index.html" : asset.slice(1));
  response.setHeader("Content-Type", asset.endsWith(".js") ? "text/javascript; charset=utf-8" :
    asset.endsWith(".css") ? "text/css; charset=utf-8" : asset.endsWith(".svg") ? "image/svg+xml" :
      asset.endsWith(".png") ? "image/png" : "text/html; charset=utf-8");
  fs.createReadStream(filename).pipe(response);
});

(async () => {
  let browser;
  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    browser = await chromium.launch({ channel: "msedge", headless: true });
    const page = await browser.newPage();
    const origin = `http://127.0.0.1:${server.address().port}/`;
    if (process.argv.includes("--daily")) {
      const { default: verifyDailyWorkbench } = await import(pathToFileURL(path.join(root, "preview", "daily-workbench-check.mjs")));
      const screenshotDirectory = path.join(root, "desktop-test-results", "browser");
      fs.mkdirSync(screenshotDirectory, { recursive: true });
      const result = await verifyDailyWorkbench(page, { baseUrl: `${origin}?examples=qualification`, screenshotDirectory });
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    const emptyChecks = [];
    const emptyErrors = [];
    const onEmptyError = error => emptyErrors.push(error.message);
    page.on("pageerror", onEmptyError);
    await page.goto(origin);
    for (const route of ["dashboard", "assistant", "dossier", "meetings", "planning", "annual", "about"]) {
      await page.evaluate(value => { location.hash = value; }, route);
      await page.waitForFunction(value => document.body.dataset.workspace === value, route);
      if (await page.locator(".dossier-button, #meeting-picker option").count() !== 0)
        throw new Error(`Unexpected demonstration record on the normal ${route} route.`);
      emptyChecks.push(`Ordinary browser ${route} route starts without example records`);
    }
    if (emptyErrors.length) throw new Error(emptyErrors.join("\n"));
    page.off("pageerror", onEmptyError);
    const { default: verifyPreview } = await import(pathToFileURL(path.join(root, "preview", "browser-check.mjs")));
    const { default: verifyTracking } = await import(pathToFileURL(path.join(root, "preview", "tracking-check.mjs")));
    const { default: verifyAnnual } = await import(pathToFileURL(path.join(root, "preview", "annual-check.mjs")));
    const { default: verifyPreservation } = await import(pathToFileURL(path.join(root, "preview", "preservation-check.mjs")));
    const { default: verifyMeetingContext } = await import(pathToFileURL(path.join(root, "preview", "meeting-context-check.mjs")));
    const { default: verifyStatus } = await import(pathToFileURL(path.join(root, "preview", "status-check.mjs")));
    const { default: verifyItemHistory } = await import(pathToFileURL(path.join(root, "preview", "item-history-check.mjs")));
    const { default: verifyMerge } = await import(pathToFileURL(path.join(root, "preview", "merge-check.mjs")));
    const screenshotDirectory = path.join(root, "desktop-test-results", "browser");
    fs.mkdirSync(screenshotDirectory, { recursive: true });
    const result = await verifyPreview(page, {
      baseUrl: `${origin}?examples=qualification`,
      screenshotDirectory
    });
    const trackingResult = await verifyTracking(page, {
      baseUrl: `${origin}?examples=qualification`, screenshotDirectory
    });
    result.passed += trackingResult.passed;
    result.checks.push(...trackingResult.checks);
    const annualResult = await verifyAnnual(page, {
      baseUrl: `${origin}?examples=qualification`, screenshotDirectory
    });
    result.passed += annualResult.passed;
    result.checks.push(...annualResult.checks);
    const preservationResult = await verifyPreservation(page, {
      baseUrl: `${origin}?examples=qualification`, screenshotDirectory
    });
    result.passed += preservationResult.passed;
    result.checks.push(...preservationResult.checks);
    const meetingResult = await verifyMeetingContext(page, {
      baseUrl: `${origin}?examples=qualification`, screenshotDirectory
    });
    result.passed += meetingResult.passed;
    result.checks.push(...meetingResult.checks);
    const statusResult = await verifyStatus(page, {
      baseUrl: `${origin}?examples=qualification`, screenshotDirectory
    });
    result.passed += statusResult.passed;
    result.checks.push(...statusResult.checks);
    const itemHistoryResult = await verifyItemHistory(page, {
      baseUrl: `${origin}?examples=qualification`, screenshotDirectory
    });
    result.passed += itemHistoryResult.passed;
    result.checks.push(...itemHistoryResult.checks);
    const mergeResult = await verifyMerge(page, {
      baseUrl: `${origin}?examples=qualification`, screenshotDirectory
    });
    result.passed += mergeResult.passed;
    result.checks.push(...mergeResult.checks);
    result.passed += emptyChecks.length;
    result.checks.push(...emptyChecks);
    const { default: verifyDailyWorkbench } = await import(pathToFileURL(path.join(root, "preview", "daily-workbench-check.mjs")));
    const dailyResult = await verifyDailyWorkbench(page, { baseUrl: `${origin}?examples=qualification`, screenshotDirectory });
    result.passed += dailyResult.passed;
    result.checks.push(...dailyResult.checks);
    const { default: verifyAuthentication } = await import(pathToFileURL(path.join(root, "preview", "authentication-check.mjs")));
    const authenticationResult = await verifyAuthentication(page, { baseUrl: origin });
    result.passed += authenticationResult.passed;
    result.checks.push(...authenticationResult.checks);
    const { default: verifyProgress } = await import(pathToFileURL(path.join(root, "preview", "progress-check.mjs")));
    const progressResult = await verifyProgress(page, { baseUrl: origin, screenshotDirectory });
    result.passed += progressResult.passed;
    result.checks.push(...progressResult.checks);
    fs.writeFileSync(path.join(screenshotDirectory, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
