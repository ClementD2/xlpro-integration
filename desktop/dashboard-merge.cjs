"use strict";

const { createHash } = require("node:crypto");
const { inspectDashboardBytes, DashboardImportError } = require("./dashboard-import.cjs");
const { validateSnapshot } = require("../preview/domain/evaluation-state");
const fail = code => { throw new DashboardImportError(code); };
const hash = value => createHash("sha256").update(value).digest("hex");
const sourceId = (kind, id) => `dashboard:${kind}:${hash(id)}`;
const exact = (value, keys) => value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const canonical = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

/**
 * Plan an additive version-1 Dashboard merge without I/O or input mutation.
 * Historical steps keep their original completion precision. Imported minutes are
 * archives: existing projected effects are preserved, never guessed or replayed.
 * Decisions never overwrite or merge an existing dossier. Each occupied PV needs
 * explicit renumber-or-skip; catalogue reuse/renaming is explicit on conflicts.
 * Returned snapshot is host-only; preview contains bounded inert display values.
 */
function planDashboardMerge(bytes, currentSnapshot, decisions = { projects: [], families: [], goals: [] }, importedAt, reserveExamples = false) {
  const current = validateSnapshot(currentSnapshot);
  const report = inspectDashboardBytes(bytes, current, reserveExamples);
  const raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!canonical(importedAt)) fail("INVALID_MERGE_PLAN");
  if (!exact(decisions, ["projects", "families", "goals"])) fail("INVALID_MERGE_PLAN");
  for (const key of ["projects", "families", "goals"]) {
    if (!Array.isArray(decisions[key]) || decisions[key].length > raw[key].length) fail("INVALID_MERGE_PLAN");
    const seen = new Set();
    for (const choice of decisions[key]) {
      if (!(key === "projects" ? exact(choice, ["id", "action"]) : exact(choice, ["id", "action", "value"])) ||
          typeof choice.id !== "string" || seen.has(choice.id) || !raw[key].some(entry => entry.id === choice.id) ||
          !(key === "projects" ? ["keep", "renumber", "skip"].includes(choice.action) :
            ["add", "reuse"].includes(choice.action) && typeof choice.value === "string")) fail("INVALID_MERGE_PLAN");
      seen.add(choice.id);
    }
  }
  const resolvable = new Set(["MISSING_ENVIRONMENT", "REFERENCE_CONFLICT", "TARGET_ID_CONFLICT", "CLASSIFICATION_CONFLICT", "CAPACITY",
    "UNDATED_COMPLETION", "DATE_ONLY_COMPLETION", "HISTORICAL_TIMESTAMP", "JOURNAL_MEETING_LINK", "PROJECTED_OUTCOME"]);
  const unsupported = report.issues.filter(issue => issue.severity === "blocker" && !resolvable.has(issue.code));
  if (raw.seq > 999999 ||
      raw.projects.some(project => project.num > 999999) || unsupported.length) fail("UNSUPPORTED_MERGE_CONTENT");
  const next = structuredClone(current);
  const workspace = next.workspace;
  const conflicts = [];
  const projectRows = [];
  const catalogues = {};
  const mappings = {};
  const choices = key => new Map(decisions[key].map(choice => [choice.id, choice]));
  for (const key of ["families", "goals"]) {
    const selected = choices(key);
    const map = new Map(); mappings[key] = map;
    catalogues[key] = [];
    for (const entity of raw[key]) {
      const id = sourceId(key, entity.id);
      const conflict = workspace[key].some(existing => existing.id === id || existing.id === entity.id ||
        (key === "families" && existing.name.trim().toLocaleLowerCase("fr") === entity.name.trim().toLocaleLowerCase("fr")));
      const explicit = selected.get(entity.id);
      const action = explicit?.action ?? (conflict ? "" : "add");
      const value = explicit?.value ?? entity.name;
      const row = { id: entity.id, name: entity.name, action, value, conflict,
        ...(key === "goals" ? { year: entity.year, ...(Object.hasOwn(entity, "target") ? { target: entity.target } : {}) } : {}) };
      catalogues[key].push(row);
      if (action === "reuse") {
        if (!workspace[key].some(existing => existing.id === value)) fail("INVALID_MERGE_PLAN");
        map.set(entity.id, value);
      } else if (action === "add" && value.trim() && !workspace[key].some(existing => existing.id === id ||
          (key === "families" && existing.name.trim().toLocaleLowerCase("fr") === value.trim().toLocaleLowerCase("fr")))) {
        workspace[key].push({ ...entity, id, name: value });
        map.set(entity.id, id);
      } else conflicts.push({ kind: key, id: entity.id, code: "CATALOGUE_CONFLICT" });
    }
  }
  const used = new Set([...(reserveExamples ? [1, 2, 3] : []), ...workspace.projects.map(project => project.num)]);
  const existingIds = new Set(["demo-envelope", "demo-reference", "demo-script", ...workspace.projects.map(project => project.id)]);
  const selections = choices("projects");
  let seq = Math.max(workspace.seq, raw.seq);
  for (const project of raw.projects) {
    const id = sourceId("project", project.id);
    const duplicate = workspace.projects.some(existing => existing.dashboardSource?.id === project.id);
    const conflict = used.has(project.num) || existingIds.has(project.id) || existingIds.has(id);
    const action = selections.get(project.id)?.action ?? (duplicate ? "skip" : conflict ? "" : "keep");
    let number = project.num;
    if (action === "renumber" && !duplicate) {
      do { number = ++seq; } while (used.has(number));
    }
    const row = { id: project.id, title: project.name, sourceNumber: project.num,
      targetNumber: action && action !== "skip" ? number : null, action, conflict, duplicate };
    projectRows.push(row);
    if (action === "skip") continue;
    if (!action || duplicate || number > 999999 || used.has(number) || existingIds.has(id)) {
      conflicts.push({ kind: "projects", id: project.id, code: duplicate ? "ALREADY_IMPORTED" : "PROJECT_CONFLICT" });
      continue;
    }
    const classification = record => Object.fromEntries(["familyId", "goalId"].filter(key => Object.hasOwn(record, key))
      .map(key => [key, record[key] === "" ? "" : mappings[key === "familyId" ? "families" : "goals"].get(record[key])]));
    const imported = {
      id, num: number, title: project.name, description: project.description, notes: project.notes,
      scope: "unknown", contour: "Non précisé", family: "", activity: "",
      status: project.status, statusMode: "manual", createdAt: project.createdAt, updatedAt: project.updatedAt,
      priority: project.priority, start: project.start, due: project.due, ...classification(project),
      steps: project.steps.map(step => {
        const { doneAt, year, ...fields } = step;
        const plannedYear = year ?? Number((project.start || project.createdAt).slice(0, 4));
        return { ...fields, ...classification(step), year: plannedYear,
          ...(canonical(doneAt) ? { doneAt } : {}),
          dashboardSource: { id: step.id, state: step.state, ...(Object.hasOwn(step, "doneAt") ? { doneAt } : {}),
            ...(Object.hasOwn(step, "year") ? { year } : {}) } };
      }),
      points: project.points.map(({ date, meetingId, ...point }) => ({ ...point, at: date, origin: "dashboard",
        ...(meetingId ? { meetingId: sourceId("meeting", meetingId) } : {}) })),
      items: project.items.map(item => ({ ...item, historyBaseline: { state: item.state }, history: [] })),
      dashboardSource: { id: project.id, num: project.num, digest: report.sourceDigest, importedAt }
    };
    workspace.projects.push(imported);
    used.add(number); existingIds.add(id);
  }
  const projectMapping = new Map(workspace.projects.filter(project => project.dashboardSource)
    .map(project => [project.dashboardSource.id, project.id]));
  let addedMeetings = 0;
  for (const original of raw.meetings) {
    if (workspace.meetings.some(meeting => meeting.dashboardSource?.id === original.id)) continue;
    const id = sourceId("meeting", original.id);
    if (workspace.meetings.some(meeting => meeting.id === id)) {
      conflicts.push({ kind: "meetings", id: original.id, code: "MEETING_CONFLICT" }); continue;
    }
    const required = [...original.projectIds, ...original.outcomes.map(outcome => outcome.projectId).filter(Boolean)];
    if (required.some(projectId => !projectMapping.has(projectId))) {
      conflicts.push({ kind: "meetings", id: original.id, code: "MEETING_PROJECT_EXCLUDED" }); continue;
    }
    const { title, createdAt, updatedAt, outcomes, closedAt, ...context } = original;
    delete context.id;
    context.projectIds = original.projectIds.map(projectId => projectMapping.get(projectId));
    workspace.meetings.push({ id, title, createdAt, updatedAt, context,
      outcomes: outcomes.map(outcome => ({ ...outcome, projectId: outcome.projectId ? projectMapping.get(outcome.projectId) : "" })),
      ...(closedAt ? { closedAt } : {}),
      dashboardSource: { id: original.id, digest: report.sourceDigest, importedAt } });
    addedMeetings++;
  }
  workspace.seq = Math.max(seq, ...workspace.projects.map(project => project.num));
  const counts = { projects: workspace.projects.length - current.workspace.projects.length,
    families: workspace.families.length - current.workspace.families.length,
    goals: workspace.goals.length - current.workspace.goals.length, meetings: addedMeetings };
  if (workspace.projects.length > 200 || workspace.meetings.length > 100 || workspace.families.length > 100 || workspace.goals.length > 200) {
    conflicts.push({ kind: "workspace", id: "", code: "CAPACITY" });
  }
  const ready = conflicts.length === 0;
  return {
    snapshot: ready ? validateSnapshot(next) : null,
    preview: {
      ready, digest: report.sourceDigest, bytes: report.sourceBytes, counts, projects: projectRows, catalogues,
      existing: { projects: current.workspace.projects.length, families: current.workspace.families, goals: current.workspace.goals },
      conflicts, changed: Object.values(counts).some(count => count > 0),
      scope: "unknown", contour: "Non précisé"
    }
  };
}

module.exports = { planDashboardMerge };
