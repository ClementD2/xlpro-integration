"use strict";

(function exposeAnnualWorkflow() {
  const tracking = typeof module !== "undefined" && module.exports ? require("./tracking-workflow") : globalThis.XLProTrackingWorkflow;
  const fail = code => { throw new tracking.TrackingError(code); };
  const collection = kind => kind === "family" ? "families" : kind === "goal" ? "goals" : fail("INVALID_CLASSIFICATION");

  /**
   * Create/update an identified classification. Goal target is an optional positive
   * safe integer counting completed steps in its year; omission preserves an existing
   * target, while explicit null removes it. No quota is inferred from planned work.
   */
  function saveEntity(workspace, kind, input, entityId, editing = false) {
    const valid = tracking.validateWorkspace(workspace);
    const key = collection(kind);
    const previous = valid[key].find(entity => entity.id === entityId);
    if (editing && !previous) fail("MISSING_CLASSIFICATION");
    if (!editing && previous) fail("DUPLICATE_ID");
    const keys = kind === "family" ? ["name"] : ["name", "year"];
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).some(key => !keys.includes(key) && !(kind === "goal" && key === "target")) ||
        keys.some(key => !Object.hasOwn(input, key)) ||
        typeof input.name !== "string") fail("INVALID_CLASSIFICATION");
    const entity = { ...previous, ...input, name: input.name.trim(), id: entityId };
    if (entity.target === null) delete entity.target;
    return tracking.validateWorkspace({ ...valid,
      [key]: editing ? valid[key].map(entry => entry.id === entityId ? entity : entry) : [...valid[key], entity] });
  }

  /** Keep references and all work untouched. Unresolved references count as unclassified, not inherited. */
  function removeEntity(workspace, kind, entityId) {
    const valid = tracking.validateWorkspace(workspace);
    const key = collection(kind);
    if (!valid[key].some(entity => entity.id === entityId)) fail("MISSING_CLASSIFICATION");
    return tracking.validateWorkspace({ ...valid, [key]: valid[key].filter(entity => entity.id !== entityId) });
  }

  /** Restore just the removed catalogue entry; never replace projects edited since its removal. */
  function restoreEntity(workspace, kind, entity) {
    const valid = tracking.validateWorkspace(workspace);
    const key = collection(kind);
    if (!entity || valid[key].some(entry => entry.id === entity.id)) fail("DUPLICATE_ID");
    return tracking.validateWorkspace({ ...valid, [key]: [...valid[key], entity] });
  }

  /**
   * Current-state annual projection, not a frozen historical ledger. Pending tasks
   * use their planned year; completed tasks use their completion day in an explicit
   * IANA time zone. Project defaults apply only when the step override is absent.
   * No dates, classifications or quotas are invented; fixtures are never included.
   */
  function annualWorkspace(workspace, year, timeZone) {
    const valid = tracking.validateWorkspace(workspace);
    if (!Number.isInteger(year) || year < 1900 || year > 9999) fail("INVALID_ANNUAL_YEAR");
    tracking.calendarDay("2000-01-01T00:00:00.000Z", timeZone);
    const families = new Set(valid.families.map(entity => entity.id));
    const goals = new Set(valid.goals.map(entity => entity.id));
    const all = valid.projects.flatMap(project => project.steps.map(step => {
      const completionDay = step.state === "ok" ? step.completedOn ?? (step.doneAt ? tracking.calendarDay(step.doneAt, timeZone) :
        /^\d{4}-\d\d-\d\d$/.test(step.dashboardSource?.doneAt ?? "") ? step.dashboardSource.doneAt : "") : "";
      const familyId = step.familyId ?? project.familyId ?? "";
      const goalId = step.goalId ?? project.goalId ?? "";
      return { projectId: project.id, projectNum: project.num, projectTitle: project.title,
        stepId: step.id, text: step.text, state: step.state, plannedYear: step.year,
        year: completionDay ? Number(completionDay.slice(0, 4)) : step.year, completionDay,
        completionCorrected: step.completedOn !== undefined,
        familyId: families.has(familyId) ? familyId : "", goalId: goals.has(goalId) ? goalId : "" };
    }));
    const rows = all.filter(row => row.year === year);
    const counts = rows => Object.fromEntries(["total", "todo", "wip", "ok", "blocked"].map(state =>
      [state, state === "total" ? rows.length : rows.filter(row => row.state === state).length]));
    return {
      year, timeZone, rows, counts: counts(rows),
      years: [...new Set([...all.map(row => row.year), ...all.map(row => row.plannedYear), ...valid.goals.map(goal => goal.year)])].sort((a, b) => b - a),
      months: Array.from({ length: 12 }, (_, index) =>
        rows.filter(row => row.state === "ok" && Number(row.completionDay.slice(5, 7)) === index + 1).length),
      families: [...valid.families, { id: "", name: "Sans famille" }].map(family => ({
        ...family, counts: counts(rows.filter(row => row.familyId === family.id))
      })),
      goals: valid.goals.filter(goal => goal.year === year).map(goal => ({
        ...goal, counts: counts(rows.filter(row => row.goalId === goal.id)),
        outsideYear: all.filter(row => row.goalId === goal.id && row.year !== year).length
      }))
    };
  }

  const api = Object.freeze({ saveEntity, removeEntity, restoreEntity, annualWorkspace });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.XLProAnnualWorkflow = api;
})();
