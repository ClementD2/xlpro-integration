"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { planDashboardMerge } = require("./dashboard-merge.cjs");
const { historicalFixture, at, later } = require("./dashboard-merge-fixture.cjs");
const { initialSnapshot, validateSnapshot, materialize } = require("../preview/domain/evaluation-state");
const tracking = require("../preview/domain/tracking-workflow");
const annual = require("../preview/domain/annual-workflow");
const workflow = require("../preview/domain/meeting-workflow");
const { openStore } = require("./store.cjs");
const { createBackup, parseBackup } = require("./backup.cjs");
const now = "2026-10-30T12:00:00.000Z";
const choices = { projects: [{ id: "original-one", action: "renumber" }], families: [], goals: [] };
const plan = raw => planDashboardMerge(Buffer.from(JSON.stringify(raw)), initialSnapshot(), choices, now);

test("historical completion retains exact precision and original fields without inventing timestamps, years or closure", () => {
  const raw = historicalFixture(), result = plan(raw);
  assert.equal(result.preview.ready, true);
  const project = result.snapshot.workspace.projects[0];
  assert.equal(result.preview.counts.meetings, 1);
  assert.equal(project.closedAt, undefined);
  assert.equal(project.steps[0].doneAt, undefined);
  assert.equal(project.steps[0].completedOn, undefined);
  assert.equal(project.steps[0].text, raw.projects[0].steps[0].text);
  assert.equal(project.steps[1].year, 2024);
  assert.equal(Object.hasOwn(project.steps[1].dashboardSource, "year"), false);
  assert.equal(project.steps[1].dashboardSource.doneAt, "2023-12-31");
  assert.equal(project.steps[1].doneAt, undefined);
  assert.equal(project.steps[2].doneAt, raw.projects[0].steps[2].doneAt);
  assert.equal(project.steps[1].familyId, "");
  const report = annual.annualWorkspace(result.snapshot.workspace, 2023, "Europe/Paris");
  assert.equal(report.counts.ok, 2);
  assert.equal(report.months[11], 2);
  const unknown = annual.annualWorkspace(result.snapshot.workspace, 2024, "Europe/Paris");
  assert.equal(unknown.counts.ok, 1);
  assert.equal(unknown.months.reduce((sum, count) => sum + count, 0), 0);
});

test("metadata edits do not turn undated completion into today's event; actual reopening/completion is newly timestamped", () => {
  const workspace = plan(historicalFixture()).snapshot.workspace, project = workspace.projects[0];
  const original = project.steps[0];
  const edited = tracking.updateStep(workspace, project.id, original.id, original.text, "ok", now);
  assert.equal(edited.projects[0].steps[0].doneAt, undefined);
  assert.equal(edited.projects[0].steps[0].text, original.text);
  const corrected = tracking.correctStepCompletion(edited, project.id, original.id, "2022-10-12", "Europe/Paris", now);
  const unchanged = tracking.updateStep(corrected, project.id, original.id, original.text, "ok", now);
  assert.equal(unchanged.projects[0].steps[0].completedOn, "2022-10-12");
  const reopened = tracking.updateStep(unchanged, project.id, original.id, original.text, "wip", now);
  const completed = tracking.updateStep(reopened, project.id, original.id, original.text, "ok", now);
  assert.equal(completed.projects[0].steps[0].doneAt, now);
  assert.equal(completed.projects[0].steps[0].completedOn, undefined);
  assert.deepEqual(completed.projects[0].steps[0].dashboardSource, original.dashboardSource);
});

test("archived source meetings preserve context, original transmission timestamps and explicit journal links without replay", () => {
  const raw = historicalFixture(), snapshot = plan(raw).snapshot;
  const meeting = snapshot.workspace.meetings[0], project = snapshot.workspace.projects[0];
  assert.equal(meeting.outcomes[0].pushedAt, at);
  assert.equal(meeting.context.notes, raw.meetings[0].notes);
  assert.equal(meeting.context.icsUid, raw.meetings[0].icsUid);
  assert.equal(meeting.outcomes[0].text, raw.meetings[0].outcomes[0].text);
  assert.equal(project.points[0].meetingId, meeting.id);
  assert.deepEqual(tracking.linkActions(snapshot.workspace, [meeting]), snapshot.workspace);
  const reconstructed = materialize(snapshot, [], workflow);
  assert.equal(reconstructed.projects[0].steps.length, 4);
  assert.equal(reconstructed.projects[0].points.length, 1);
  assert.equal(reconstructed.meetings[1].outcomes[0].pushedAt, at);
  assert.throws(() => tracking.updateMeetingDetails(snapshot.workspace, meeting.id, "Changed", meeting.context, now),
    error => error.code === "MEETING_ARCHIVED");
  assert.throws(() => workflow.previewClose(reconstructed, meeting.id), error => error.code === "MEETING_ARCHIVED");
});

test("open and empty closed source minutes keep their actual source state and never synthesize work", () => {
  for (const closed of [false, true]) {
    const raw = historicalFixture();
    raw.meetings[0].outcomes = [];
    if (!closed) delete raw.meetings[0].closedAt;
    const snapshot = plan(raw).snapshot;
    assert.ok(snapshot);
    assert.equal(Boolean(snapshot.workspace.meetings[0].closedAt), closed);
    assert.equal(materialize(snapshot, [], workflow).projects[0].steps.length, 4);
  }
});

test("excluded destinations and colliding archived identities stop the entire merge instead of dropping links", () => {
  const raw = historicalFixture();
  const decisions = { ...choices, projects: [{ id: "original-one", action: "skip" }] };
  const result = planDashboardMerge(Buffer.from(JSON.stringify(raw)), initialSnapshot(), decisions, now);
  assert.equal(result.snapshot, null);
  assert.ok(result.preview.conflicts.some(row => row.code === "MEETING_PROJECT_EXCLUDED"));
});

test("old schemas and ordinary local steps cannot claim imported historical precision", () => {
  const snapshot = plan(historicalFixture()).snapshot;
  assert.throws(() => validateSnapshot({ ...snapshot, schemaVersion: 11 }), error => error.code === "INVALID_STATE");
  const missingSource = structuredClone(snapshot);
  delete missingSource.workspace.projects[0].dashboardSource;
  assert.throws(() => validateSnapshot(missingSource), error => error.code === "INVALID_STATE");
  const noBaseline = structuredClone(snapshot);
  delete noBaseline.workspace.projects[0].steps[0].dashboardSource;
  assert.throws(() => validateSnapshot(noBaseline), error => error.code === "INVALID_STATE");
});

test("historical data and archive provenance survive SQLite restart and external backup with no duplicate effects", t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-history-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const filename = path.join(directory, "state.sqlite"), snapshot = plan(historicalFixture()).snapshot;
  let store = openStore(filename);
  store.save(snapshot, store.load().revision); store.close();
  store = openStore(filename);
  try {
    assert.deepEqual(store.load().snapshot, snapshot);
    const restored = parseBackup(createBackup(snapshot, "0.14.0", now)).snapshot;
    assert.deepEqual(restored, snapshot);
    assert.equal(materialize(restored, [], workflow).projects[0].steps.length, 4);
  } finally { store.close(); }
});
