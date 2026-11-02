"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openStore } = require("./store.cjs");
const { planDashboardMerge } = require("./dashboard-merge.cjs");
const { inspectDashboardBytes } = require("./dashboard-import.cjs");
const { mergeFixture, at } = require("./dashboard-merge-fixture.cjs");
const { initialSnapshot, validateSnapshot } = require("../preview/domain/evaluation-state");
const tracking = require("../preview/domain/tracking-workflow");

test("normal fresh profiles have no sample outcomes and allocate the first actual PV", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-empty-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const store = openStore(path.join(directory, "evaluation.sqlite"), { examples: false });
  try {
    const state = store.load();
    assert.deepEqual(state.snapshot.meeting.outcomes, []);
    assert.equal(state.snapshot.workspace.seq, 0);
    state.snapshot.workspace = tracking.createProject(state.snapshot.workspace, {
      title: "First actual dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
    }, "actual", at);
    const saved = store.save(state.snapshot, state.revision);
    assert.equal(saved.snapshot.workspace.projects[0].num, 1);
    assert.equal(validateSnapshot(saved.snapshot).schemaVersion, 12);
  } finally { store.close(); }
});

test("actual PVs 1 through 3 are preserved and only actual occupied references conflict", () => {
  const raw = mergeFixture();
  raw.projects.forEach((project, index) => { project.num = index + 1; });
  const bytes = Buffer.from(JSON.stringify(raw));
  const initial = initialSnapshot({ examples: false });
  const report = inspectDashboardBytes(bytes, initial);
  assert.equal(report.issues.some(issue => issue.code === "REFERENCE_CONFLICT"), false);
  const merged = planDashboardMerge(bytes, initial, undefined, at);
  assert.equal(merged.preview.ready, true);
  assert.deepEqual(merged.snapshot.workspace.projects.map(project => project.num), [1, 2, 3]);
  assert.deepEqual(merged.preview.projects.map(project => project.action), ["keep", "keep", "keep"]);
  const occupied = structuredClone(initial);
  occupied.workspace = tracking.createProject(occupied.workspace, {
    title: "Existing actual dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "existing", at);
  const conflict = planDashboardMerge(bytes, occupied, undefined, at);
  assert.equal(conflict.preview.ready, false);
  assert.equal(conflict.preview.conflicts.length, 1);
  assert.equal(conflict.preview.projects[0].sourceNumber, 1);
  assert.deepEqual(occupied.workspace.projects.map(project => project.num), [1]);
});

test("legacy snapshot content stays unchanged and example reservations require explicit qualification mode", () => {
  const legacy = initialSnapshot();
  assert.deepEqual(validateSnapshot(legacy), legacy);
  const raw = mergeFixture();
  const bytes = Buffer.from(JSON.stringify(raw));
  assert.equal(planDashboardMerge(bytes, legacy, undefined, at).preview.ready, true);
  const qualified = planDashboardMerge(bytes, legacy, undefined, at, true);
  assert.equal(qualified.preview.ready, false);
  assert.equal(qualified.preview.projects[0].sourceNumber, 1);
  assert.throws(() => initialSnapshot({ examples: "yes" }), { code: "INVALID_STATE" });
  assert.throws(() => inspectDashboardBytes(bytes, legacy, "yes"), { code: "INVALID_DASHBOARD_EXPORT" });
});
