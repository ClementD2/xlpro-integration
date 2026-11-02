"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const tracking = require("./tracking-workflow");
const state = require("./evaluation-state");
const workflow = require("./meeting-workflow");
const at = "2026-01-02T10:00:00.000Z";
const later = "2026-01-03T10:00:00.000Z";
const final = "2026-01-04T10:00:00.000Z";
const states = ["open", "wip", "done"];
function workspace(known = "done") {
  const current = tracking.createProject(tracking.initialWorkspace(), {
    title: "Known state, unknown history", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "project", at);
  current.projects[0].updatedAt = later;
  current.projects[0].items = [{
    id: "partial", type: "bug", title: "  Known\r\nitem  ", ref: "  REF\r\n42  ",
    state: known, createdAt: at, historyBaseline: { state: known }, history: []
  }];
  return current;
}
const item = current => current.projects[0].items[0];
const edit = (current, input = {}, now = final) => tracking.updateItem(current, "project", "partial", {
  title: item(current).title, ref: item(current).ref, state: item(current).state, ...input
}, now);
const invalid = action => assert.throws(action, error => error.code === "INVALID_WORKSPACE");

test("all known item states retain an explicit undated baseline without inventing opening, resolution or modification", () => {
  for (const known of states) for (const type of ["bug", "feature"]) {
    const current = workspace(known); item(current).type = type;
    const before = structuredClone(current);
    const valid = tracking.validateWorkspace(current);
    assert.deepEqual(valid, current);
    assert.deepEqual(item(valid).history, []);
    assert.equal(Object.hasOwn(item(valid), "updatedAt"), false);
    assert.deepEqual(edit(current), current);
    assert.deepEqual(current, before);
    item(valid).historyBaseline.state = "changed";
    assert.deepEqual(current, before);
  }
});

test("the first actual transition follows every undated baseline without a synthetic initial event or metadata loss", () => {
  for (const from of states) for (const to of states.filter(value => value !== from)) {
    const current = workspace(from); const before = structuredClone(current);
    const next = edit(current, { state: to });
    assert.deepEqual(item(next), {
      ...item(current), state: to, updatedAt: final, history: [{ state: to, at: final }]
    });
    assert.deepEqual(next.projects[0].steps, current.projects[0].steps);
    assert.deepEqual(next.projects[0].points, current.projects[0].points);
    assert.equal(next.projects[0].status, current.projects[0].status);
    assert.deepEqual(edit(next), next);
    assert.deepEqual(current, before);
  }
});

test("metadata edits record their real update time but never create a state transition or date the baseline", () => {
  const current = workspace();
  const changed = edit(current, { title: "  Revised title  " });
  assert.equal(item(changed).title, "Revised title");
  assert.equal(item(changed).ref, item(current).ref);
  assert.equal(item(changed).updatedAt, final);
  assert.deepEqual(item(changed).history, []);
  assert.deepEqual(item(changed).historyBaseline, { state: "done" });
  assert.deepEqual(edit(changed), changed);
  assert.throws(() => edit(changed, { ref: "Changed" }, later), error => error.code === "INVALID_TIMESTAMP");
});

test("partial history rejects malformed markers, invented dated baselines and inconsistent current state", () => {
  for (const baseline of [undefined, null, [], "unrecorded", {}, { state: "unknown" },
    { state: "done", at }, { state: "done", origin: "guessed" }]) {
    const current = workspace(); item(current).historyBaseline = baseline;
    invalid(() => tracking.validateWorkspace(current));
  }
  const mutations = [
    entry => { delete entry.historyBaseline; },
    entry => { entry.state = "wip"; },
    entry => { entry.updatedAt = undefined; },
    entry => { entry.updatedAt = "2026-01-02"; },
    entry => { entry.updatedAt = "2026-01-01T10:00:00.000Z"; },
    entry => { entry.updatedAt = final; },
    entry => { entry.createdAt = final; },
    entry => { entry.createdAt = "2026-01-01T10:00:00.000Z"; },
    entry => { entry.history = [{ state: "open", at: later }]; entry.state = "open"; }
  ];
  for (const mutate of mutations) {
    const current = workspace(); mutate(item(current));
    const before = structuredClone(current);
    invalid(() => tracking.validateWorkspace(current));
    assert.deepEqual(current, before);
  }
});

test("partial transitions obey exact event shape, chronology, no-repeat and final-state invariants", () => {
  const valid = edit(workspace(), { state: "open" });
  for (const mutate of [
    entry => { entry.history[0].state = "done"; entry.state = "done"; },
    entry => { entry.history[0].state = "executed"; },
    entry => { entry.history[0].at = "2026-01-02"; },
    entry => { entry.history[0].at = "2026-01-01T10:00:00.000Z"; },
    entry => { entry.history[0].at = "2026-01-05T10:00:00.000Z"; },
    entry => { entry.history[0].guess = true; },
    entry => { entry.state = "wip"; },
    entry => { delete entry.updatedAt; },
    entry => { entry.history.push({ state: "open", at: final }); },
    entry => { entry.history.push({ state: "wip", at: later }); entry.state = "wip"; }
  ]) {
    const current = structuredClone(valid); mutate(item(current));
    invalid(() => tracking.validateWorkspace(current));
  }
  const reopened = edit(valid, { state: "wip" });
  assert.deepEqual(item(reopened).history, [{ state: "open", at: final }, { state: "wip", at: final }]);
  assert.deepEqual(item(reopened).historyBaseline, { state: "done" });
});

test("history capacity remains 100 actual transitions for partial history and metadata stays editable at capacity", () => {
  const full = workspace("open");
  item(full).history = Array.from({ length: 100 }, (_, index) => ({ state: index % 2 ? "open" : "wip", at: later }));
  item(full).updatedAt = later;
  const before = structuredClone(full);
  invalid(() => edit(full, { state: "done" }));
  assert.deepEqual(full, before);
  const updated = edit(full, { ref: "Updated" });
  assert.equal(item(updated).history.length, 100);
  assert.deepEqual(item(updated).historyBaseline, { state: "open" });
});

test("fully recorded local items retain strict initial history; creation and editing cannot opt into a partial baseline", () => {
  const current = workspace(); current.projects[0].items = [];
  const input = { title: "Created here", ref: "", type: "bug" };
  const created = tracking.addItem(current, "project", input, "local", later);
  const local = created.projects[0].items[0];
  assert.equal(Object.hasOwn(local, "historyBaseline"), false);
  assert.deepEqual(local.history, [{ state: "open", at: later }]);
  for (const mutate of [
    entry => { delete entry.updatedAt; },
    entry => { entry.history = []; },
    entry => { entry.history[0].state = "done"; entry.state = "done"; },
    entry => { entry.history[0].at = at; }
  ]) {
    const bad = structuredClone(created); mutate(bad.projects[0].items[0]);
    invalid(() => tracking.validateWorkspace(bad));
  }
  invalid(() => tracking.addItem(current, "project", { ...input, historyBaseline: { state: "done" } }, "other", final));
  invalid(() => tracking.updateItem(created, "project", "local", {
    title: input.title, ref: "", state: "open", historyBaseline: { state: "open" }
  }, final));
  assert.deepEqual(tracking.updateItem(created, "project", "local", {
    title: input.title, ref: "", state: "open"
  }, final), created);
});

test("schema 10 preserves partial history through materialization while schema 9 retains complete history and rejects the new marker", () => {
  const snapshot = state.initialSnapshot(); snapshot.workspace = workspace();
  const valid = state.validateSnapshot(snapshot);
  const fixture = ["demo-envelope", "demo-reference", "demo-script"].map(id => ({ id }));
  const displayed = state.materialize(valid, fixture, workflow);
  assert.deepEqual(displayed.projects.at(-1).items, valid.workspace.projects[0].items);
  assert.deepEqual(state.validateSnapshot({ ...snapshot, schemaVersion: 10 }), valid);
  for (const schemaVersion of [3, 4, 5, 6, 7, 8, 9]) {
    assert.throws(() => state.validateSnapshot({ ...snapshot, schemaVersion }), error => error.code === "INVALID_STATE");
  }
  const old = structuredClone(valid); old.schemaVersion = 9;
  old.workspace.projects[0].items = [];
  old.workspace = tracking.addItem(old.workspace, "project", { title: "Recorded", ref: "", type: "bug" }, "recorded", later);
  const upgraded = state.validateSnapshot(old);
  assert.deepEqual(upgraded, { ...old, schemaVersion: 12 });
  assert.equal(Object.hasOwn(upgraded.workspace.projects[0].items[0], "historyBaseline"), false);
});
