"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { inspectDashboard, inspectDashboardBytes, inspectDashboardFile } = require("./dashboard-import.cjs");
const { initialSnapshot } = require("../preview/domain/evaluation-state");
const tracking = require("../preview/domain/tracking-workflow");
const { MAX_BACKUP_BYTES, createBackup } = require("./backup.cjs");
const at = "2026-10-30T08:00:00.000Z";
const exportState = () => ({ version: 1, seq: 4, projects: [{
  id: "original-project", num: 4, name: "Synthetic original dossier", description: "", status: "todo", priority: 2,
  start: "2026-10-30", due: "", createdAt: at, updatedAt: at, steps: [], points: [], items: [], notes: ""
}], meetings: [], families: [], goals: [] });
const step = (overrides = {}) => ({ id: "step", text: "Check conditions", state: "todo", year: 2026, ...overrides });
const point = (overrides = {}) => ({ id: "point", text: "Recorded observation", kind: "fait", date: at, ...overrides });
const item = (overrides = {}) => ({ id: "item", type: "bug", title: "Check", ref: "REF-1", state: "open", createdAt: at, ...overrides });
const meeting = () => ({
  id: "meeting", title: "Review", start: "2026-10-30T10:00", end: "2026-10-30T11:00",
  location: "", attendees: [], projectIds: ["original-project"], agendaExtra: "", notes: "",
  outcomes: [], createdAt: at, updatedAt: at
});
const inspect = raw => inspectDashboard(raw, initialSnapshot());
const has = (report, code) => report.issues.some(issue => issue.code === code);
const expectCode = (action, code) => assert.throws(action, error => error.code === code);
const temporary = t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-import-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
};

test("meeting preservation preflight uses exact text and civil-time bounds without assuming a calendar timezone", () => {
  const source = exportState();
  const value = meeting();
  Object.assign(value, { start: "2026-03-29T02:30", end: "2026-03-29T03:30",
    location: "x".repeat(160), agendaExtra: "x".repeat(4000), notes: "x".repeat(20000),
    icsUid: "x".repeat(512), attendees: Array(100).fill("x".repeat(160)),
    outcomes: [{ id: "outcome", kind: "note", text: "Note", projectId: "", by: "x".repeat(160) }] });
  source.meetings = [value];
  const before = structuredClone(source);
  const valid = inspect(source);
  assert.deepEqual(valid.issues.map(issue => issue.code), ["MISSING_ENVIRONMENT"]);
  assert.deepEqual(source, before);
  for (const [field, limit] of Object.entries({ location: 160, agendaExtra: 4000, notes: 20000, icsUid: 512 })) {
    const invalid = structuredClone(source); invalid.meetings[0][field] = "x".repeat(limit + 1);
    assert.ok(inspect(invalid).issues.some(issue => issue.code === "INVALID_FIELD" &&
      issue.paths.includes(`meetings[0].${field}`)), field);
  }
  for (const [field, replacement, code] of [
    ["start", "2025-02-29T02:30", "INVALID_FIELD"], ["end", "2026-03-29T02:29", "REVERSED_MEETING_SCHEDULE"],
    ["attendees", [...value.attendees, "extra"], "CAPACITY"],
    ["projectIds", ["original-project", "original-project"], "DUPLICATE_PROJECT_LINK"]
  ]) {
    const invalid = structuredClone(source); invalid.meetings[0][field] = replacement;
    assert.ok(has(inspect(invalid), code), field);
  }
  const invalid = structuredClone(source); invalid.meetings[0].outcomes[0].by += "x";
  assert.ok(inspect(invalid).issues.some(issue => issue.code === "INVALID_FIELD" &&
    issue.paths.includes("meetings[0].outcomes[0].by")));
});

test("source-confirmed export is inspected without normalization, conversion or input mutation", () => {
  const raw = exportState();
  const snapshot = initialSnapshot();
  const before = structuredClone(raw);
  const targetBefore = structuredClone(snapshot);
  const result = inspectDashboard(raw, snapshot);
  assert.deepEqual(result.counts, { projects: 1, steps: 0, completedSteps: 0, points: 0, items: 0,
    meetings: 0, outcomes: 0, families: 0, goals: 0 });
  assert.deepEqual(result.issues, [{ code: "MISSING_ENVIRONMENT", severity: "blocker", count: 1, paths: ["projects[0]"] }]);
  assert.deepEqual(raw, before);
  assert.deepEqual(snapshot, targetBefore);
  assert.equal(result.blockers, 1);
  assert.equal(Object.hasOwn(result, "snapshot"), false);
  assert.equal(Object.hasOwn(result, "payload"), false);
});

test("original-byte fingerprint is stable, whitespace-sensitive and does not expose raw records", () => {
  const raw = exportState();
  const bytes = Buffer.from(JSON.stringify(raw, null, 2));
  const result = inspectDashboardBytes(bytes, initialSnapshot());
  assert.equal(result.sourceDigest, createHash("sha256").update(bytes).digest("hex"));
  assert.equal(result.sourceBytes, bytes.length);
  assert.notEqual(result.sourceDigest, inspectDashboardBytes(Buffer.from(JSON.stringify(raw)), initialSnapshot()).sourceDigest);
  assert.equal(Object.hasOwn(result, "sourcePath"), false);
});

test("unknown/future, backup, truncated, array and invalid UTF-8 input cannot masquerade as an export", () => {
  for (const raw of [null, [], {}, { projects: [] }, { version: 1, seq: 0, projects: [] }, { ...exportState(), seq: -1 }]) {
    expectCode(() => inspect(raw), "INVALID_DASHBOARD_EXPORT");
  }
  expectCode(() => inspect({ ...exportState(), version: 2 }), "UNSUPPORTED_DASHBOARD_VERSION");
  for (const bytes of [Buffer.from("{"), Buffer.from([0xff, 0xfe]), Buffer.from(createBackup(initialSnapshot(), "0.7.0", at))]) {
    expectCode(() => inspectDashboardBytes(bytes, initialSnapshot()), "INVALID_DASHBOARD_EXPORT");
  }
  expectCode(() => inspectDashboardBytes(Buffer.alloc(MAX_BACKUP_BYTES + 1), initialSnapshot()), "DASHBOARD_TOO_LARGE");
});

test("supported notes and journal authors retain provenance blockers and an explicit partial item history notice", () => {
  const raw = exportState();
  const project = raw.projects[0];
  project.notes = "Do not lose these notes";
  project.points = [point({ by: "Synthetic author", meetingId: "missing" })];
  project.items = [item({ state: "done" })];
  project.status = "wip";
  const result = inspect(raw);
  for (const code of ["JOURNAL_MEETING_LINK", "BROKEN_MEETING_LINK", "MISSING_ITEM_HISTORY"]) {
    assert.ok(has(result, code), code);
  }
  assert.equal(result.issues.find(issue => issue.code === "MISSING_ITEM_HISTORY").severity, "notice");
  assert.equal(result.counts.points, 1);
  assert.equal(result.counts.items, 1);
  assert.ok(!has(result, "PROJECT_NOTES"));
  assert.ok(!has(result, "JOURNAL_AUTHOR"));
  assert.equal(result.issues.some(issue => issue.paths.some(path => path.includes("Synthetic author"))), false);
});

test("every source item state needs an undated baseline, including potentially reopened open items", () => {
  const raw = exportState();
  raw.projects[0].items = ["open", "wip", "done"].map((state, index) => item({ id: `item-${index}`, state }));
  const result = inspect(raw);
  const issue = result.issues.find(entry => entry.code === "MISSING_ITEM_HISTORY");
  assert.equal(issue.severity, "notice");
  assert.equal(issue.count, 3);
  assert.deepEqual(issue.paths, ["projects[0].items[0].state", "projects[0].items[1].state", "projects[0].items[2].state"]);
});

test("date-only and missing completions, historical timestamps and unknown planned years are separate migration gaps", () => {
  const raw = exportState();
  raw.projects[0].steps = [
    step({ id: "one", state: "ok", doneAt: "2025-12-31" }),
    step({ id: "two", state: "ok" }),
    step({ id: "three", state: "ok", doneAt: "2025-12-31T12:00:00.000Z" }),
    step({ id: "four", state: "ok", doneAt: "2026-10-30T10:00:00+01:00" }),
    step({ id: "five", doneAt: at })
  ];
  delete raw.projects[0].steps[0].year;
  const result = inspect(raw);
  for (const code of ["DATE_ONLY_COMPLETION", "UNDATED_COMPLETION", "HISTORICAL_TIMESTAMP",
    "NONCANONICAL_COMPLETION", "UNFINISHED_COMPLETION", "DERIVED_PLANNED_YEAR"]) assert.ok(has(result, code), code);
  assert.equal(result.counts.completedSteps, 4);
  assert.equal(result.notices, 2);
  assert.equal(raw.projects[0].steps[1].doneAt, undefined);
  raw.projects[0].start = ""; raw.projects[0].createdAt = "";
  assert.ok(has(inspect(raw), "MISSING_PLANNED_YEAR"));
});

test("manual dossier status and missing project closure timestamps are not rewritten to step-derived lifecycle", () => {
  const raw = exportState();
  raw.projects[0].status = "done";
  const result = inspect(raw);
  assert.ok(has(result, "INDEPENDENT_STATUS"));
  assert.ok(has(result, "MISSING_CLOSURE_TIMESTAMP"));
  assert.ok(result.issues.filter(issue => ["INDEPENDENT_STATUS", "MISSING_CLOSURE_TIMESTAMP"].includes(issue.code))
    .every(issue => issue.severity === "notice"));
  raw.projects[0].steps = [step({ state: "ok", doneAt: at })];
  const completed = inspect(raw);
  assert.ok(!has(completed, "INDEPENDENT_STATUS"));
  assert.ok(has(completed, "MISSING_CLOSURE_TIMESTAMP"));
});

test("supported meeting metadata and authors do not hide pushed outcomes or broken destination links", () => {
  const raw = exportState();
  raw.meetings = [meeting()];
  raw.meetings[0].closedAt = at;
  raw.meetings[0].outcomes = [
    { id: "action", kind: "action", text: "Already pushed", projectId: "original-project", pushedAt: at, by: "Synthetic author" },
    { id: "decision", kind: "decision", text: "Missing dossier", projectId: "missing" }
  ];
  const result = inspect(raw);
  for (const code of ["PROJECTED_OUTCOME", "BROKEN_PROJECT_LINK"]) {
    assert.ok(has(result, code), code);
  }
  assert.equal(result.counts.outcomes, 2);
  assert.equal(result.counts.steps, 0);
  assert.ok(!has(result, "MEETING_METADATA"));
  assert.ok(!has(result, "OUTCOME_AUTHOR"));
});

test("annual quotas, inheritance exceptions, removed classifications and duplicate family names are accounted for", () => {
  const raw = exportState();
  raw.families = [{ id: "family", name: "Development" }, { id: "family-two", name: " DEVELOPMENT " }];
  raw.goals = [{ id: "goal", name: "Reliability", year: 2026, target: 20 }];
  raw.projects[0].familyId = "family"; raw.projects[0].goalId = "goal";
  raw.projects[0].steps = [step({ familyId: "", goalId: "removed" })];
  const result = inspect(raw);
  assert.ok(!has(result, "GOAL_TARGET"));
  assert.ok(has(result, "UNRESOLVED_CLASSIFICATION"));
  assert.ok(has(result, "DUPLICATE_FAMILY"));
  assert.equal(result.issues.find(issue => issue.code === "UNRESOLVED_CLASSIFICATION").count, 1);
  assert.equal(raw.projects[0].steps[0].familyId, "");
});

test("preflight applies actual notes, author and quota limits without importing or truncating source values", () => {
  const raw = exportState();
  raw.projects[0].notes = "x".repeat(20000);
  raw.projects[0].points = [point({ by: "x".repeat(160) })];
  raw.goals = [{ id: "goal", name: "Reliability", year: 2026, target: Number.MAX_SAFE_INTEGER }];
  const valid = inspect(raw);
  assert.ok(!has(valid, "INVALID_FIELD"));
  raw.projects[0].notes += "x";
  raw.projects[0].points[0].by += "x";
  raw.goals[0].target = 0;
  const before = structuredClone(raw);
  const invalid = inspect(raw).issues.find(issue => issue.code === "INVALID_FIELD");
  assert.equal(invalid.count, 3);
  assert.deepEqual(invalid.paths, ["projects[0].notes", "projects[0].points[0].by", "goals[0].target"]);
  assert.deepEqual(raw, before);
});

test("reference, identity, classification and capacity conflicts compare against the current profile without allocation", () => {
  const raw = exportState();
  const snapshot = initialSnapshot();
  snapshot.workspace = tracking.createProject(snapshot.workspace, {
    title: "Current", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "original-project", at);
  snapshot.workspace.families = [{ id: "family", name: "Development" }];
  snapshot.workspace.goals = [{ id: "goal", name: "Reliability", year: 2026 }];
  raw.families = [{ id: "family", name: " DEVELOPMENT " }];
  raw.goals = [{ id: "goal", name: "Reliability", year: 2026 }];
  const result = inspectDashboard(raw, snapshot);
  for (const code of ["REFERENCE_CONFLICT", "TARGET_ID_CONFLICT", "CLASSIFICATION_CONFLICT"]) assert.ok(has(result, code), code);
  assert.equal(snapshot.workspace.seq, 4);
  raw.projects[0].num = 1;
  assert.equal(has(inspect(raw), "REFERENCE_CONFLICT"), false);
  assert.ok(has(inspectDashboard(raw, initialSnapshot(), true), "REFERENCE_CONFLICT"));
  raw.projects[0].steps = Array.from({ length: 101 }, (_, index) => step({ id: `step-${index}` }));
  assert.ok(has(inspect(raw), "CAPACITY"));
});

test("shape errors, unknown fields, duplicates and invalid values are reported rather than silently defaulted", () => {
  const raw = exportState();
  raw.extra = "must not be ignored";
  raw.projects[0].extra = "must not be ignored";
  raw.projects[0].priority = 0;
  raw.projects[0].start = "2026-10-31"; raw.projects[0].due = "2026-10-30";
  raw.projects[0].demo = true;
  raw.projects[0].steps = [step(), step()];
  raw.projects.push({ ...raw.projects[0] });
  const result = inspect(raw);
  for (const code of ["UNKNOWN_FIELD", "INVALID_FIELD", "DUPLICATE_ID", "DUPLICATE_REFERENCE", "REVERSED_SCHEDULE", "DEMO_RECORD"]) {
    assert.ok(has(result, code), code);
  }
  assert.equal(raw.projects[0].priority, 0);
});

test("malformed nested JSON values never trigger coercion or unhandled type errors", () => {
  for (const malformed of [null, [], 0, true, "", { toString: null, valueOf: null }]) {
    const raw = exportState();
    Object.assign(raw.projects[0], { createdAt: malformed, updatedAt: at, start: malformed, due: malformed });
    raw.projects[0].steps = [step({ year: undefined, state: "ok", doneAt: at })];
    raw.projects[0].points = [point()];
    raw.projects[0].items = [item()];
    assert.ok(inspect(raw).blockers > 0);
  }
  const raw = exportState();
  raw.projects = [null, [], 0, { name: "Incomplete" }];
  assert.ok(inspect(raw).blockers > 0);
});

test("report summaries are bounded while counts remain exhaustive, and over-complex exports fail explicitly", () => {
  const raw = exportState();
  raw.seq = 300;
  raw.projects = Array.from({ length: 300 }, (_, index) => ({
    ...exportState().projects[0], id: `project-${index}`, num: index + 1
  }));
  const result = inspect(raw);
  assert.equal(result.counts.projects, 300);
  assert.equal(result.projects.length, 200);
  const missingContext = result.issues.find(issue => issue.code === "MISSING_ENVIRONMENT");
  assert.equal(missingContext.count, 300);
  assert.equal(missingContext.paths.length, 3);
  raw.projects = Array(1001).fill(null);
  expectCode(() => inspect(raw), "DASHBOARD_TOO_COMPLEX");
  raw.projects = Array.from({ length: 60 }, () => ({ ...exportState().projects[0], steps: Array(1000).fill(null) }));
  expectCode(() => inspect(raw), "DASHBOARD_TOO_COMPLEX");
});

test("file inspection does not rewrite, normalize, back up or create any source file", async t => {
  const directory = temporary(t);
  const filename = path.join(directory, "registre-suivi-synthetic.json");
  const bytes = Buffer.from(JSON.stringify(exportState(), null, 2));
  fs.writeFileSync(filename, bytes);
  const before = fs.statSync(filename);
  const report = await inspectDashboardFile(filename, initialSnapshot());
  assert.equal(report.counts.projects, 1);
  assert.deepEqual(fs.readFileSync(filename), bytes);
  assert.equal(fs.statSync(filename).mtimeMs, before.mtimeMs);
  assert.deepEqual(fs.readdirSync(directory), ["registre-suivi-synthetic.json"]);
  await assert.rejects(() => inspectDashboardFile(path.join(directory, "missing.json"), initialSnapshot()),
    error => error.code === "DASHBOARD_READ_ERROR");
  fs.truncateSync(filename, MAX_BACKUP_BYTES + 1);
  await assert.rejects(() => inspectDashboardFile(filename, initialSnapshot()), error => error.code === "DASHBOARD_TOO_LARGE");
});
