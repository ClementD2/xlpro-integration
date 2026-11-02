"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const state = require("./evaluation-state");
const workflow = require("./meeting-workflow");
const at = "2026-01-02T10:00:00.000Z";
const later = "2026-01-03T10:00:00.000Z";
const final = "2026-01-04T10:00:00.000Z";
const context = () => ({ start: "2026-03-29T02:30", end: "2026-03-29T03:30", location: "Synthetic location",
  attendees: ["Synthetic participant"], projectIds: ["project"], agendaExtra: "Review conditions",
  notes: "  Keep these notes\r\nwithout interpretation.  ", icsUid: "inert-calendar-identifier" });
const workspace = () => tracking.createMeeting(tracking.createProject(tracking.initialWorkspace(), {
  title: "Dossier", description: "", scope: "local", contour: "Dev", family: "", activity: ""
}, "project", at), "Meeting", "meeting", at);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);
const details = (original, value = context(), now = later, title = "Meeting") =>
  tracking.updateMeetingDetails(original, "meeting", title, value, now);

test("meeting details retain exact civil times, participants, free text and calendar reference without touching dossiers", () => {
  const original = workspace();
  const before = structuredClone(original);
  const value = context();
  const updated = details(original, value);
  assert.deepEqual(updated.meetings[0], { ...original.meetings[0], context: value, updatedAt: later });
  assert.deepEqual(updated.projects, original.projects);
  assert.deepEqual(original, before);
  assert.equal(updated.meetings[0].context.start, "2026-03-29T02:30");
  assert.equal(Object.hasOwn(original.meetings[0], "context"), false);
  assert.equal(Object.hasOwn(original.meetings[0], "updatedAt"), false);
});

test("meeting details no-op ignores object key order, retains an omitted ICS UID and never advances its timestamp", () => {
  const original = details(workspace());
  const reordered = Object.fromEntries(Object.entries(context()).reverse());
  assert.deepEqual(details(original, reordered, final), original);
  delete reordered.icsUid;
  assert.deepEqual(details(original, reordered, final), original);
  const renamed = details(original, reordered, final, "Renamed");
  assert.equal(renamed.meetings[0].title, "Renamed");
  assert.equal(renamed.meetings[0].context.icsUid, context().icsUid);
  assert.deepEqual(renamed.meetings[0].outcomes, []);
});

test("meeting dates are optional exact Gregorian local minutes, not UTC timestamps or a device-zone conversion", () => {
  for (const [start, end] of [["", ""], ["2024-02-29T12:05", ""], ["", "0001-01-01T00:00"],
    ["2026-10-25T02:30", "2026-10-25T02:30"]]) {
    const value = { ...context(), start, end };
    assert.deepEqual(details(workspace(), value).meetings[0].context, value);
  }
  for (const start of ["2025-02-29T12:00", "0000-01-01T00:00", "2026-01-02T24:00",
    "2026-01-02T12:60", "2026-01-02T12:00:00", "2026-01-02T12:00Z", "2026-01-02T12:00+01:00", null]) {
    expectCode(() => details(workspace(), { ...context(), start }), "INVALID_MEETING_DETAILS");
  }
  expectCode(() => details(workspace(), { ...context(), end: "2026-03-28T23:59" }), "INVALID_MEETING_SCHEDULE");
});

test("all meeting text bounds accept their exact limit and reject one additional character", () => {
  const limits = { location: 160, agendaExtra: 4000, notes: 20000, icsUid: 512 };
  for (const [field, limit] of Object.entries(limits)) {
    const exact = { ...context(), [field]: "x".repeat(limit) };
    assert.equal(details(workspace(), exact).meetings[0].context[field].length, limit);
    expectCode(() => details(workspace(), { ...exact, [field]: `${exact[field]}x` }), "INVALID_MEETING_DETAILS");
    for (const bad of [null, 1, [], {}]) {
      expectCode(() => details(workspace(), { ...context(), [field]: bad }), "INVALID_MEETING_DETAILS");
    }
  }
  expectCode(() => details(workspace(), context(), later, ""), "INVALID_MEETING_DETAILS");
  expectCode(() => details(workspace(), context(), later, "x".repeat(161)), "INVALID_MEETING_DETAILS");
});

test("meeting participant capacity and per-name bounds are exact without deduplication or identity inference", () => {
  const exact = { ...context(), attendees: Array(100).fill("x".repeat(160)) };
  assert.deepEqual(details(workspace(), exact).meetings[0].context.attendees, exact.attendees);
  for (const attendees of [[...exact.attendees, "extra"], ["x".repeat(161)], [""], [null], "not a list"]) {
    expectCode(() => details(workspace(), { ...context(), attendees }), "INVALID_MEETING_DETAILS");
  }
});

test("meeting dossier links are explicit, bounded and unique and create no projected effects", () => {
  const original = workspace();
  const template = original.projects[0];
  original.seq = 203;
  original.projects = Array.from({ length: 200 }, (_, index) => ({ ...template, id: `project-${index}`, num: index + 4 }));
  const projectIds = original.projects.map(project => project.id);
  const updated = details(original, { ...context(), projectIds });
  assert.deepEqual(updated.projects, original.projects);
  for (const invalid of [[...projectIds, "demo-envelope"], ["missing"], ["project-0", "project-0"], [null]]) {
    expectCode(() => details(original, { ...context(), projectIds: invalid }), "INVALID_MEETING_DETAILS");
  }
  assert.deepEqual(details(workspace(), { ...context(), projectIds: [] }).projects, workspace().projects);
});

test("closed minutes, unknown meetings and backwards changes reject atomically", () => {
  const original = details(workspace());
  const before = structuredClone(original);
  expectCode(() => details(original, context(), at), "INVALID_TIMESTAMP");
  original.meetings[0].outcomes = [{ id: "note", kind: "note", text: "Closed", projectId: "" }];
  expectCode(() => workflow.closeMeeting(original, "meeting", at), "INVALID_TIMESTAMP");
  assert.equal(original.meetings[0].closedAt, undefined);
  expectCode(() => tracking.updateMeetingDetails(original, "missing", "Title", context(), final), "MISSING_MEETING");
  original.meetings[0].outcomes = [{ id: "note", kind: "note", text: "Closed", projectId: "" }];
  original.meetings[0].closedAt = later;
  expectCode(() => details(original, context(), final), "MEETING_CLOSED");
  assert.deepEqual(before.projects, original.projects);
  expectCode(() => details(workspace(), { ...context(), unexpected: "must not disappear" }), "INVALID_WORKSPACE");
  expectCode(() => details(workspace(), null), "INVALID_WORKSPACE");
});

test("meeting context requires its real update date and rejects inconsistent closed chronology", () => {
  const current = details(workspace());
  delete current.meetings[0].updatedAt;
  expectCode(() => tracking.validateWorkspace(current), "INVALID_TIMESTAMP");
  current.meetings[0].updatedAt = at;
  current.meetings[0].outcomes = [{ id: "note", kind: "note", text: "Closed", projectId: "" }];
  current.meetings[0].closedAt = later;
  expectCode(() => tracking.validateWorkspace(current), "INVALID_TIMESTAMP");
});

test("attributed outcomes retain their author through planning, closure, source links and repeated reconstruction", () => {
  const snapshot = state.initialSnapshot();
  snapshot.workspace = details(workspace());
  const by = "  <img src=x> synthetic author  ";
  const meeting = snapshot.workspace.meetings[0];
  meeting.outcomes = [
    { id: "action", kind: "action", text: "Check conditions", projectId: "project", by },
    { id: "decision", kind: "decision", text: "Retain the source", projectId: "project", by },
    { id: "general", kind: "note", text: "General note", projectId: "", by }
  ];
  const fixtures = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
  const display = state.materialize(snapshot, fixtures, workflow);
  const plan = workflow.previewClose(display, "meeting");
  assert.equal(plan[1].by, by);
  const closed = workflow.closeMeeting(display, "meeting", final);
  assert.equal(closed.meetings.find(meeting => meeting.id === "meeting").updatedAt, final);
  assert.equal(closed.projects.find(project => project.id === "project").points[0].by, by);
  meeting.closedAt = final; meeting.updatedAt = final;
  snapshot.workspace = tracking.linkActions(snapshot.workspace, [meeting]);
  const first = state.materialize(snapshot, fixtures, workflow);
  const second = state.materialize(state.validateSnapshot(snapshot), fixtures, workflow);
  assert.deepEqual(first, second);
  assert.equal(first.projects.find(project => project.id === "project").points.length, 1);
  assert.equal(first.projects.find(project => project.id === "project").points[0].meetingId, "meeting");
  assert.equal(first.projects.find(project => project.id === "project").points[0].by, by);
  assert.equal(snapshot.workspace.projects[0].steps.length, 1);
  assert.deepEqual(snapshot.workspace.projects[0].points, []);
  assert.deepEqual(snapshot.workspace.meetings[0].context, context());
  assert.deepEqual(workflow.closeMeeting(closed, "meeting", final), closed);
});

test("invalid authors fail in both persisted meeting contracts and the projection API", () => {
  for (const by of [null, 1, false, {}, [], "x".repeat(161)]) {
    const current = workspace();
    current.meetings[0].outcomes = [{ id: "note", kind: "note", text: "Note", projectId: "", by }];
    expectCode(() => tracking.validateWorkspace(current), "INVALID_POINT_AUTHOR");
    expectCode(() => workflow.previewClose({ projects: current.projects, meetings: current.meetings }, "meeting"), "INVALID_AUTHOR");
  }
  const current = workspace();
  current.meetings[0].outcomes = [{ id: "note", kind: "note", text: "Note", projectId: "" }];
  const plan = workflow.previewClose(current, "meeting");
  assert.equal(Object.hasOwn(plan[0], "by"), false);
});

test("reconstructing minutes neither invents an old update timestamp nor rewinds a later canonical update", () => {
  for (const version of [7, 8]) {
    const snapshot = { ...state.initialSnapshot(), schemaVersion: version, workspace: workspace() };
    const meeting = snapshot.workspace.meetings[0];
    meeting.outcomes = [{ id: "note", kind: "note", text: "General minutes", projectId: "" }];
    meeting.closedAt = later;
    if (version === 8) { meeting.context = context(); meeting.updatedAt = final; }
    const before = structuredClone(snapshot);
    const fixtures = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
    const materialized = state.materialize(snapshot, fixtures, workflow);
    assert.deepEqual(materialized.meetings.find(entry => entry.id === "meeting"), meeting);
    assert.deepEqual(snapshot, before);
    if (version === 7) assert.equal(Object.hasOwn(materialized.meetings[1], "updatedAt"), false);
  }
});

test("schema 7 remains byte-equivalent in memory apart from its version and cannot claim new meeting fields", () => {
  const old = { ...state.initialSnapshot(), schemaVersion: 7, workspace: workspace() };
  const before = structuredClone(old);
  assert.deepEqual(state.validateSnapshot(old), { ...old, schemaVersion: 12 });
  assert.deepEqual(old, before);
  for (const mutate of [
    raw => { raw.workspace.meetings[0].context = context(); },
    raw => { raw.workspace.meetings[0].updatedAt = later; },
    raw => { raw.workspace.meetings[0].outcomes = [{ id: "note", kind: "note", text: "", projectId: "", by: "" }]; },
    raw => { raw.meeting.outcomes[0].by = ""; }
  ]) {
    const raw = structuredClone(old); mutate(raw);
    expectCode(() => state.validateSnapshot(raw), "INVALID_STATE");
  }
});
