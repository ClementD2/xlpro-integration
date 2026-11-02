"use strict";

const { createHash } = require("node:crypto");
const { readSelectedFile, MAX_BACKUP_BYTES } = require("./backup.cjs");
const { validateSnapshot } = require("../preview/domain/evaluation-state");

class DashboardImportError extends Error {
  constructor(code, cause) { super(code, { cause }); this.code = code; }
}
const fail = (code, cause) => { throw new DashboardImportError(code, cause); };
const object = value => Boolean(value && typeof value === "object" && !Array.isArray(value));
const text = (value, max, empty = false) => typeof value === "string" && value.length <= max && (empty || Boolean(value.trim()));
const timestamp = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const day = value => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) &&
  !value.startsWith("0000") && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) &&
  new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
const year = value => Number.isInteger(value) && value >= 1900 && value <= 9999;
const localMinute = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(value) &&
  day(value.slice(0, 10));
const identity = value => text(value, 180) && /^[a-zA-Z0-9:-]+$/.test(value);

/**
 * Inspect a current version-1 Dashboard export against a validated evaluation
 * snapshot. Never normalize, mutate, convert or import records. The result is a
 * bounded compatibility report, not a commit token or claim of migration safety.
 * Paths identify source fields; issue counts are exhaustive within input limits.
 * Source-only inspection confirms exportJson/types/model/store/annual contracts.
 */
function inspectDashboard(raw, currentSnapshot, reserveExamples = false) {
  if (typeof reserveExamples !== "boolean") fail("INVALID_DASHBOARD_EXPORT");
  const current = validateSnapshot(currentSnapshot).workspace;
  if (!object(raw) || !Object.hasOwn(raw, "version")) fail("INVALID_DASHBOARD_EXPORT");
  if (raw.version !== 1) fail("UNSUPPORTED_DASHBOARD_VERSION");
  if (!Number.isSafeInteger(raw.seq) || raw.seq < 0 ||
      ["projects", "meetings", "families", "goals"].some(key => !Array.isArray(raw[key]))) fail("INVALID_DASHBOARD_EXPORT");
  const issues = new Map();
  let totalEntries = 0;
  const add = (code, path, severity = "blocker") => {
    let issue = issues.get(code);
    if (!issue) { issue = { code, severity, count: 0, paths: [] }; issues.set(code, issue); }
    issue.count++;
    if (issue.paths.length < 3) issue.paths.push(path);
  };
  const list = (value, path) => {
    if (!Array.isArray(value)) { add("INVALID_FIELD", path); return []; }
    totalEntries += value.length;
    if (value.length > 1000 || totalEntries > 50000) fail("DASHBOARD_TOO_COMPLEX");
    return value;
  };
  const shape = (value, path, required, optional = []) => {
    if (!object(value)) { add("INVALID_FIELD", path); return false; }
    for (const key of required) if (!Object.hasOwn(value, key)) add("MISSING_FIELD", `${path}.${key}`);
    for (const key of Object.keys(value)) {
      if (!required.includes(key) && !optional.includes(key)) add("UNKNOWN_FIELD", `${path}.[champ supplémentaire]`);
    }
    return true;
  };
  const field = (condition, path) => { if (!condition) add("INVALID_FIELD", path); };
  const ids = (records, path) => {
    const seen = new Set();
    records.forEach((record, index) => {
      if (!object(record)) return;
      if (!identity(record.id)) add("IDENTITY_MAPPING", `${path}[${index}].id`);
      else if (seen.has(record.id)) add("DUPLICATE_ID", `${path}[${index}].id`);
      seen.add(record.id);
    });
    return seen;
  };
  const projects = list(raw.projects, "projects");
  const meetings = list(raw.meetings, "meetings");
  const families = list(raw.families, "families");
  const goals = list(raw.goals, "goals");
  shape(raw, "$", ["version", "seq", "projects", "meetings", "families", "goals"]);
  const projectIds = ids(projects, "projects");
  const meetingIds = ids(meetings, "meetings");
  const familyIds = ids(families, "families");
  const goalIds = ids(goals, "goals");
  const currentIds = new Set(["demo-envelope", "demo-reference", "demo-script", ...current.projects.map(project => project.id)]);
  const numbers = new Set([...(reserveExamples ? [1, 2, 3] : []), ...current.projects.map(project => project.num)]);
  const sourceNumbers = new Set();
  const capacity = (source, existing, limit, path) => {
    if (source + existing > limit) add("CAPACITY", path);
  };
  capacity(projects.length, current.projects.length, 200, "projects");
  capacity(meetings.length, current.meetings.length, 100, "meetings");
  capacity(families.length, current.families.length, 100, "families");
  capacity(goals.length, current.goals.length, 200, "goals");
  const classifications = (record, path) => {
    for (const [key, available] of [["familyId", familyIds], ["goalId", goalIds]]) {
      if (!Object.hasOwn(record, key)) continue;
      field(typeof record[key] === "string", `${path}.${key}`);
      if (typeof record[key] === "string" && record[key] && !available.has(record[key])) {
        add("UNRESOLVED_CLASSIFICATION", `${path}.${key}`);
      }
    }
  };
  const counts = { projects: projects.length, steps: 0, completedSteps: 0, points: 0, items: 0,
    meetings: meetings.length, outcomes: 0, families: families.length, goals: goals.length };
  const rows = [];
  projects.forEach((project, index) => {
    const path = `projects[${index}]`;
    if (!shape(project, path, ["id", "num", "name", "description", "status", "priority", "start", "due",
      "createdAt", "updatedAt", "steps", "points", "items", "notes"], ["demo", "familyId", "goalId"])) return;
    field(Number.isSafeInteger(project.num) && project.num >= 1 && project.num <= raw.seq, `${path}.num`);
    if (sourceNumbers.has(project.num)) add("DUPLICATE_REFERENCE", `${path}.num`);
    sourceNumbers.add(project.num);
    if (numbers.has(project.num)) add("REFERENCE_CONFLICT", `${path}.num`);
    if (currentIds.has(project.id)) add("TARGET_ID_CONFLICT", `${path}.id`);
    field(text(project.name, 160), `${path}.name`);
    field(text(project.description, 4000, true), `${path}.description`);
    field(text(project.notes, 20000, true), `${path}.notes`);
    field(["todo", "wip", "done"].includes(project.status), `${path}.status`);
    field([1, 2, 3].includes(project.priority), `${path}.priority`);
    for (const key of ["start", "due"]) field(project[key] === "" || day(project[key]), `${path}.${key}`);
    if (day(project.start) && day(project.due) && project.due < project.start) add("REVERSED_SCHEDULE", `${path}.due`);
    field(timestamp(project.createdAt), `${path}.createdAt`);
    field(timestamp(project.updatedAt) && timestamp(project.createdAt) && project.updatedAt >= project.createdAt, `${path}.updatedAt`);
    if (Object.hasOwn(project, "demo")) {
      field(typeof project.demo === "boolean", `${path}.demo`);
      if (project.demo === true) add("DEMO_RECORD", path);
    }
    add("MISSING_ENVIRONMENT", path);
    classifications(project, path);
    const steps = list(project.steps, `${path}.steps`);
    const points = list(project.points, `${path}.points`);
    const items = list(project.items, `${path}.items`);
    counts.steps += steps.length; counts.points += points.length; counts.items += items.length;
    for (const [key, records] of [["steps", steps], ["points", points], ["items", items]]) {
      capacity(records.length, 0, 100, `${path}.${key}`);
      ids(records, `${path}.${key}`);
    }
    steps.forEach((step, stepIndex) => {
      const stepPath = `${path}.steps[${stepIndex}]`;
      if (!shape(step, stepPath, ["id", "text", "state"], ["doneAt", "year", "familyId", "goalId"])) return;
      field(text(step.text, 2000), `${stepPath}.text`);
      field(["todo", "wip", "ok", "blocked"].includes(step.state), `${stepPath}.state`);
      classifications(step, stepPath);
      if (step.year === undefined) {
        const source = project.start || project.createdAt;
        const derived = typeof source === "string" ? Number(source.slice(0, 4)) : NaN;
        if (year(derived)) add("DERIVED_PLANNED_YEAR", `${stepPath}.year`, "notice");
        else add("MISSING_PLANNED_YEAR", `${stepPath}.year`);
      } else field(year(step.year), `${stepPath}.year`);
      if (step.state === "ok") {
        counts.completedSteps++;
        if (!step.doneAt) add("UNDATED_COMPLETION", `${stepPath}.doneAt`);
        else if (day(step.doneAt)) add("DATE_ONLY_COMPLETION", `${stepPath}.doneAt`);
        else if (!timestamp(step.doneAt)) add("NONCANONICAL_COMPLETION", `${stepPath}.doneAt`);
        else if (!timestamp(project.createdAt) || !timestamp(project.updatedAt) ||
            step.doneAt < project.createdAt || step.doneAt > project.updatedAt) add("HISTORICAL_TIMESTAMP", `${stepPath}.doneAt`);
      } else if (Object.hasOwn(step, "doneAt")) add("UNFINISHED_COMPLETION", `${stepPath}.doneAt`);
    });
    points.forEach((point, pointIndex) => {
      const pointPath = `${path}.points[${pointIndex}]`;
      if (!shape(point, pointPath, ["id", "date", "text", "kind"], ["by", "meetingId"])) return;
      field(text(point.text, 2000), `${pointPath}.text`);
      field(["fait", "decision", "blocage", "note"].includes(point.kind), `${pointPath}.kind`);
      if (!timestamp(point.date) || !timestamp(project.createdAt) || !timestamp(project.updatedAt) ||
          point.date < project.createdAt || point.date > project.updatedAt) add("JOURNAL_DATE", `${pointPath}.date`);
      if (Object.hasOwn(point, "by")) field(text(point.by, 160, true), `${pointPath}.by`);
      if (Object.hasOwn(point, "meetingId")) {
        add("JOURNAL_MEETING_LINK", `${pointPath}.meetingId`);
        if (!meetingIds.has(point.meetingId)) add("BROKEN_MEETING_LINK", `${pointPath}.meetingId`);
      }
    });
    items.forEach((item, itemIndex) => {
      const itemPath = `${path}.items[${itemIndex}]`;
      if (!shape(item, itemPath, ["id", "type", "title", "state", "ref", "createdAt"])) return;
      field(["feature", "bug"].includes(item.type), `${itemPath}.type`);
      field(text(item.title, 160), `${itemPath}.title`);
      field(text(item.ref, 160, true), `${itemPath}.ref`);
      field(["open", "wip", "done"].includes(item.state), `${itemPath}.state`);
      field(timestamp(item.createdAt) && timestamp(project.createdAt) && timestamp(project.updatedAt) && item.createdAt >= project.createdAt &&
        item.createdAt <= project.updatedAt, `${itemPath}.createdAt`);
      if (["open", "wip", "done"].includes(item.state)) add("MISSING_ITEM_HISTORY", `${itemPath}.state`, "notice");
    });
    const allDone = steps.length > 0 && steps.every(step => step?.state === "ok");
    if ((project.status === "done") !== allDone ||
        (project.status === "todo" && (points.length || steps.some(step => step?.state !== "todo")))) add("INDEPENDENT_STATUS", `${path}.status`, "notice");
    if (project.status === "done") add("MISSING_CLOSURE_TIMESTAMP", `${path}.status`, "notice");
    if (rows.length < 200) rows.push({
      index, reference: Number.isSafeInteger(project.num) && project.num >= 1 ? `PV-${String(project.num).padStart(4, "0")}` : "Référence invalide",
      title: typeof project.name === "string" ? project.name.slice(0, 160) : "Titre invalide",
      steps: steps.length, points: points.length, items: items.length
    });
  });
  meetings.forEach((meeting, index) => {
    const path = `meetings[${index}]`;
    if (!shape(meeting, path, ["id", "title", "start", "end", "location", "attendees", "projectIds",
      "agendaExtra", "notes", "outcomes", "createdAt", "updatedAt"], ["closedAt", "icsUid"])) return;
    field(text(meeting.title, 160), `${path}.title`);
    field(timestamp(meeting.createdAt), `${path}.createdAt`);
    field(timestamp(meeting.updatedAt) && timestamp(meeting.createdAt) && meeting.updatedAt >= meeting.createdAt, `${path}.updatedAt`);
    if (Object.hasOwn(meeting, "closedAt")) field(timestamp(meeting.closedAt) && timestamp(meeting.createdAt) &&
      meeting.closedAt >= meeting.createdAt, `${path}.closedAt`);
    if (current.meetings.some(entry => entry.id === meeting.id) || meeting.id === "demo-integration-meeting") add("TARGET_ID_CONFLICT", `${path}.id`);
    for (const key of ["start", "end"]) field(meeting[key] === "" || localMinute(meeting[key]), `${path}.${key}`);
    if (localMinute(meeting.start) && localMinute(meeting.end) && meeting.end < meeting.start) {
      add("REVERSED_MEETING_SCHEDULE", `${path}.end`);
    }
    for (const [key, limit] of [["location", 160], ["agendaExtra", 4000], ["notes", 20000]]) {
      field(text(meeting[key], limit, true), `${path}.${key}`);
    }
    if (Object.hasOwn(meeting, "icsUid")) field(text(meeting.icsUid, 512, true), `${path}.icsUid`);
    if (timestamp(meeting.closedAt) && timestamp(meeting.updatedAt)) field(meeting.updatedAt >= meeting.closedAt, `${path}.updatedAt`);
    const attendees = list(meeting.attendees, `${path}.attendees`);
    field(attendees.every(entry => text(entry, 160)), `${path}.attendees`);
    capacity(attendees.length, 0, 100, `${path}.attendees`);
    const destinations = list(meeting.projectIds, `${path}.projectIds`);
    capacity(destinations.length, 0, 200, `${path}.projectIds`);
    if (new Set(destinations).size !== destinations.length) add("DUPLICATE_PROJECT_LINK", `${path}.projectIds`);
    if (destinations.some(entry => !projectIds.has(entry))) add("BROKEN_PROJECT_LINK", `${path}.projectIds`);
    const outcomes = list(meeting.outcomes, `${path}.outcomes`);
    counts.outcomes += outcomes.length;
    capacity(outcomes.length, 0, 100, `${path}.outcomes`);
    ids(outcomes, `${path}.outcomes`);
    outcomes.forEach((outcome, outcomeIndex) => {
      const outcomePath = `${path}.outcomes[${outcomeIndex}]`;
      if (!shape(outcome, outcomePath, ["id", "kind", "text", "projectId"], ["by", "pushedAt"])) return;
      field(["decision", "blocage", "action", "note"].includes(outcome.kind), `${outcomePath}.kind`);
      field(text(outcome.text, 2000, !meeting.closedAt), `${outcomePath}.text`);
      if (outcome.projectId !== "" && !projectIds.has(outcome.projectId)) add("BROKEN_PROJECT_LINK", `${outcomePath}.projectId`);
      if (Object.hasOwn(outcome, "by")) field(text(outcome.by, 160, true), `${outcomePath}.by`);
      if (Object.hasOwn(outcome, "pushedAt")) {
        field(timestamp(outcome.pushedAt), `${outcomePath}.pushedAt`);
        add("PROJECTED_OUTCOME", `${outcomePath}.pushedAt`);
      }
    });
  });
  const familyNames = new Set();
  families.forEach((family, index) => {
    const path = `families[${index}]`;
    if (!shape(family, path, ["id", "name"])) return;
    field(text(family.name, 120), `${path}.name`);
    if (typeof family.name === "string") {
      const name = family.name.trim().toLocaleLowerCase("fr");
      if (familyNames.has(name)) add("DUPLICATE_FAMILY", `${path}.name`);
      if (current.families.some(entry => entry.name.trim().toLocaleLowerCase("fr") === name)) add("CLASSIFICATION_CONFLICT", path);
      familyNames.add(name);
    }
    if (current.families.some(entry => entry.id === family.id)) add("CLASSIFICATION_CONFLICT", `${path}.id`);
  });
  goals.forEach((goal, index) => {
    const path = `goals[${index}]`;
    if (!shape(goal, path, ["id", "name", "year"], ["target"])) return;
    field(text(goal.name, 200), `${path}.name`);
    field(year(goal.year), `${path}.year`);
    if (Object.hasOwn(goal, "target")) {
      field(Number.isSafeInteger(goal.target) && goal.target >= 1, `${path}.target`);
    }
    if (current.goals.some(entry => entry.id === goal.id)) add("CLASSIFICATION_CONFLICT", `${path}.id`);
  });
  return {
    sourceVersion: 1, counts, projects: rows,
    issues: [...issues.values()],
    blockers: [...issues.values()].filter(issue => issue.severity === "blocker").reduce((sum, issue) => sum + issue.count, 0),
    notices: [...issues.values()].filter(issue => issue.severity === "notice").reduce((sum, issue) => sum + issue.count, 0),
    current: { projects: current.projects.length, meetings: current.meetings.length }
  };
}

/** Decode a bounded UTF-8 export and report the fingerprint of original bytes without returning its raw records. */
function inspectDashboardBytes(bytes, snapshot, reserveExamples = false) {
  if (!Buffer.isBuffer(bytes)) fail("INVALID_DASHBOARD_EXPORT");
  if (bytes.length > MAX_BACKUP_BYTES) fail("DASHBOARD_TOO_LARGE");
  let raw;
  try { raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) fail("INVALID_DASHBOARD_EXPORT", error);
    throw error;
  }
  return { ...inspectDashboard(raw, snapshot, reserveExamples), sourceDigest: createHash("sha256").update(bytes).digest("hex"),
    sourceBytes: bytes.length };
}

/** Read only the host's user-selected file. No source path, record or report is persisted. */
async function inspectDashboardFile(filename, snapshot, reserveExamples = false) {
  try { return inspectDashboardBytes(await readSelectedFile(filename), snapshot, reserveExamples); }
  catch (error) {
    const translated = { BACKUP_READ_ERROR: "DASHBOARD_READ_ERROR", BACKUP_TOO_LARGE: "DASHBOARD_TOO_LARGE",
      BACKUP_FILE_CHANGED: "DASHBOARD_FILE_CHANGED", INVALID_BACKUP: "INVALID_DASHBOARD_EXPORT" }[error.code];
    if (translated) fail(translated, error);
    throw error;
  }
}

module.exports = { DashboardImportError, inspectDashboard, inspectDashboardBytes, inspectDashboardFile };
