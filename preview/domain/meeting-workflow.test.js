"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { previewClose, closeMeeting, MeetingWorkflowError } = require("./meeting-workflow");
const now = "2026-10-29T16:00:00.000Z";
const fixture = () => ({
  projects: [{ id: "p1" }, { id: "p2", points: [], meetingSteps: [] }],
  meetings: [{
    id: "m1",
    outcomes: [
      { id: "a1", kind: "action", text: " Test selection ", projectId: "p1" },
      { id: "d1", kind: "decision", text: "Document expected result", projectId: "p2" },
      { id: "b1", kind: "blocage", text: "Missing input", projectId: "p2" },
      { id: "n1", kind: "note", text: "General minutes", projectId: "" }
    ]
  }]
});
const expectCode = (callback, code) => assert.throws(callback, error =>
  error instanceof MeetingWorkflowError && error.code === code);
const freeze = value => {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

test("review distinguishes steps, points and unassigned minutes without mutation", () => {
  const state = freeze(fixture());
  assert.deepEqual(previewClose(state, "m1").map(item => item.effect), ["step", "point", "point", "minutes"]);
  assert.equal(state.meetings[0].closedAt, undefined);
});

test("closing projects all effects and preserves source identity", () => {
  const state = freeze(fixture());
  const next = closeMeeting(state, "m1", now);
  assert.equal(next.projects[0].meetingSteps[0].text, "Test selection");
  assert.equal(next.projects[0].meetingSteps[0].meetingId, "m1");
  assert.equal(next.projects[0].meetingSteps[0].outcomeId, "a1");
  assert.deepEqual(next.projects[1].points.map(point => point.kind), ["decision", "blocage"]);
  assert.equal(next.meetings[0].closedAt, now);
  assert.equal(next.meetings[0].outcomes[0].pushedAt, now);
  assert.equal(next.meetings[0].outcomes[3].pushedAt, undefined);
  assert.equal(state.projects[0].meetingSteps, undefined);
});

test("repeated closure is a no-op, including after reload of serialized preview state", () => {
  const closed = closeMeeting(fixture(), "m1", now);
  assert.equal(closeMeeting(closed, "m1", now), closed);
  const restored = JSON.parse(JSON.stringify(closed));
  assert.equal(closeMeeting(restored, "m1", now), restored);
});

test("reopened meeting does not duplicate pushed effects", () => {
  const closed = closeMeeting(fixture(), "m1", now);
  const reopened = { ...closed, meetings: [{ ...closed.meetings[0], closedAt: undefined }] };
  assert.equal(previewClose(reopened, "m1")[0].effect, "already-linked");
  const next = closeMeeting(reopened, "m1", now);
  assert.equal(next.projects[0].meetingSteps.length, 1);
  assert.equal(next.projects[1].points.length, 2);
});

test("a later invalid outcome prevents all effects, including an earlier valid action", () => {
  const state = fixture();
  state.meetings[0].outcomes[2].projectId = "missing";
  const before = JSON.stringify(state);
  expectCode(() => closeMeeting(state, "m1", now), "UNKNOWN_PROJECT");
  assert.equal(JSON.stringify(state), before);
});

for (const kind of ["decision", "blocage", "note"]) {
  test(`${kind} creates a journal point, not a step`, () => {
    const state = fixture();
    state.meetings[0].outcomes = [{ id: "o", kind, text: "Example", projectId: "p1" }];
    const next = closeMeeting(state, "m1", now);
    assert.equal(next.projects[0].points[0].kind, kind);
    assert.equal(next.projects[0].meetingSteps.length, 0);
  });
}

for (const [label, change, code] of [
  ["empty text", outcome => { outcome.text = "   "; }, "INVALID_TEXT"],
  ["overlong text", outcome => { outcome.text = "x".repeat(2001); }, "INVALID_TEXT"],
  ["unknown kind", outcome => { outcome.kind = "execute"; }, "INVALID_KIND"],
  ["missing target field", outcome => { delete outcome.projectId; }, "UNKNOWN_PROJECT"],
  ["missing stable identity", outcome => { outcome.id = ""; }, "INVALID_OUTCOME_ID"]
]) {
  test(`invalid input: ${label}`, () => {
    const state = fixture();
    change(state.meetings[0].outcomes[0]);
    expectCode(() => closeMeeting(state, "m1", now), code);
  });
}

test("duplicate IDs cannot create ambiguous provenance", () => {
  const state = fixture();
  state.meetings[0].outcomes[1].id = "a1";
  expectCode(() => closeMeeting(state, "m1", now), "INVALID_OUTCOME_ID");
});
test("missing and empty meetings fail explicitly", () => {
  const state = fixture();
  expectCode(() => closeMeeting(state, "missing", now), "MISSING_MEETING");
  state.meetings[0].outcomes = [];
  expectCode(() => closeMeeting(state, "m1", now), "EMPTY_MEETING");
});
test("invalid dates and invalid destination collections leave state untouched", () => {
  const state = freeze(fixture());
  expectCode(() => closeMeeting(state, "m1", "invalid"), "INVALID_TIMESTAMP");
  const broken = fixture();
  broken.projects[1].points = {};
  const before = JSON.stringify(broken);
  expectCode(() => closeMeeting(broken, "m1", now), "INVALID_PROJECT_COLLECTION");
  assert.equal(JSON.stringify(broken), before);
});

test("the 2000-character limit accepts its exact boundary", () => {
  const state = fixture();
  state.meetings[0].outcomes[0].text = "x".repeat(2000);
  assert.equal(closeMeeting(state, "m1", now).projects[0].meetingSteps[0].text.length, 2000);
});

test("general outcomes never create dossier contributions", () => {
  const state = fixture();
  state.meetings[0].outcomes = [{ id: "general", kind: "action", text: "Unassigned action", projectId: "" }];
  const next = closeMeeting(state, "m1", now);
  assert.equal(next.projects[0], state.projects[0]);
  assert.equal(next.projects[1], state.projects[1]);
  assert.equal(next.meetings[0].outcomes[0].pushedAt, undefined);
  assert.equal(next.meetings[0].closedAt, now);
});

test("other meetings and unrelated dossiers retain their identity and content", () => {
  const state = fixture();
  state.projects.push({ id: "untouched", title: "Keep me" });
  state.meetings.push({ id: "unrelated", outcomes: [] });
  const next = closeMeeting(freeze(state), "m1", now);
  assert.equal(next.projects[2], state.projects[2]);
  assert.equal(next.meetings[1], state.meetings[1]);
});
