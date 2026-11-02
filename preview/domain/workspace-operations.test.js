"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow.js");
const operations = require("./workspace-operations.js");
const time = "2026-10-30T09:00:00.000Z", later = "2026-10-30T10:00:00.000Z";
const project = () => tracking.createProject(tracking.initialWorkspace(), { title: "Synthetic",
  description: "", scope: "local", contour: "Dev", family: "", activity: "" }, "one", time);
test("board movements retain all steps and select independent status with explicit ordering", () => {
  let state = tracking.addStep(project(), "one", "Verify", "step", time);
  state = tracking.createProject(state, { title: "Second", description: "", scope: "local", contour: "Dev", family: "", activity: "" }, "two", time);
  const original = structuredClone(state);
  state = operations.moveProject(state, "two", "todo", "one", later);
  assert.deepEqual(state.projects.map(entry => entry.id), ["two", "one"]);
  for (const project of original.projects) assert.deepEqual(state.projects.find(entry => entry.id === project.id), project);
  const completed = operations.moveProject(state, "one", "done", null, later);
  assert.equal(completed.projects.find(entry => entry.id === "one").steps[0].state, "todo");
  assert.equal(completed.projects.find(entry => entry.id === "one").statusMode, "manual");
  assert.throws(() => operations.moveProject(state, "one", "done", "unknown", later), { code: "INVALID_PROJECT_POSITION" });
});
test("removal and restoration retain the PV sequence and do not overwrite intervening records", () => {
  const state = project();
  const removal = operations.remove(state, "project", "one", "one", later);
  assert.equal(removal.workspace.seq, 4);
  assert.equal(state.projects.length, 1);
  const restored = operations.restore(removal.workspace, removal.removed, later);
  assert.deepEqual(restored, state);
  assert.throws(() => operations.restore(state, removal.removed, later), { code: "INVALID_REMOVAL" });
});
test("linked records and closed minutes cannot be deleted; follow-up never replays their outcomes", () => {
  let state = tracking.createMeeting(project(), "Synthetic review", "meeting", time);
  state.meetings[0].outcomes.push({ id: "action", kind: "action", text: "Verify", projectId: "one" });
  state.meetings[0].closedAt = later;
  state = tracking.linkActions(state, state.meetings);
  assert.throws(() => operations.remove(state, "project", "one", "one", later), { code: "LINKED_RECORD" });
  assert.throws(() => operations.remove(state, "meeting", "", "meeting", later), { code: "LINKED_RECORD" });
  assert.throws(() => operations.remove(state, "step", "one", state.projects[0].steps[0].id, later), { code: "LINKED_RECORD" });
  const followUp = operations.followUp(state, "meeting", "next", later);
  assert.deepEqual(followUp.meetings[1].outcomes, []);
  assert.deepEqual(followUp.projects, state.projects);
  assert.equal(followUp.meetings[0].closedAt, later);
});
test("agenda uses current linked dossiers while minutes retain authors and closure facts", () => {
  let state = tracking.createMeeting(project(), "Review", "meeting", time);
  state = tracking.updateMeetingDetails(state, "meeting", "Review", { start: "2026-10-30T11:00",
    end: "", location: "", attendees: [], projectIds: ["one"], agendaExtra: "", notes: "" }, later);
  state.meetings[0].outcomes.push({ id: "note", kind: "decision", text: "Keep it local", projectId: "one", by: "Declared author" });
  assert.match(operations.meetingText(state, "meeting", "agenda", "2026-10-30"), /PV-0004/);
  assert.match(operations.meetingText(state, "meeting", "minutes", "2026-10-30"), /Declared author/);
  assert.match(operations.meetingText(state, "meeting", "minutes", "2026-10-30"), /Brouillon non clôturé/);
});
