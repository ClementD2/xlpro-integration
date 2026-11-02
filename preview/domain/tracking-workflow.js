"use strict";

(function exposeTrackingWorkflow() {
  const states = ["todo", "wip", "ok", "blocked"];
  const kinds = ["action", "decision", "blocage", "note"];
  const pointKinds = ["fait", "decision", "blocage", "note"];
  const itemStates = ["open", "wip", "done"];
  const fixtureIds = ["demo-envelope", "demo-reference", "demo-script"];
  const fixtureMeetingId = "demo-integration-meeting";
  class TrackingError extends Error {
    constructor(code = "INVALID_WORKSPACE") { super(code); this.code = code; }
  }
  const fail = code => { throw new TrackingError(code); };
  const object = (value, required, optional = []) => {
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        required.some(key => !Object.hasOwn(value, key)) ||
        Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) fail();
  };
  const id = (value, max = 180) => typeof value === "string" && value.length >= 1 && value.length <= max &&
    /^[a-zA-Z0-9:-]+$/.test(value);
  const text = (value, max, empty = false) => typeof value === "string" && value.length <= max &&
    (empty || Boolean(value.trim()));
  const date = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  const day = value => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value) &&
    !value.startsWith("0000") && Number.isFinite(Date.parse(`${value}T00:00:00.000Z`)) &&
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) === value;
  const schedule = project => [1, 2, 3].includes(project.priority) &&
    (project.start === "" || day(project.start)) && (project.due === "" || day(project.due)) &&
    (!project.start || !project.due || project.start <= project.due);
  const year = value => Number.isInteger(value) && value >= 1900 && value <= 9999;
  const completionDate = value => day(value) && year(Number(value.slice(0, 4)));
  const localMinute = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(value) &&
    day(value.slice(0, 10));
  const meetingContext = (context, projectIds) => {
    object(context, ["start", "end", "location", "attendees", "projectIds", "agendaExtra", "notes"], ["icsUid"]);
    if (![context.start, context.end].every(value => value === "" || localMinute(value)) ||
        !text(context.location, 160, true) || !text(context.agendaExtra, 4000, true) || !text(context.notes, 20000, true) ||
        (Object.hasOwn(context, "icsUid") && !text(context.icsUid, 512, true)) ||
        !Array.isArray(context.attendees) || context.attendees.length > 100 ||
        !context.attendees.every(value => text(value, 160)) ||
        !Array.isArray(context.projectIds) || context.projectIds.length > 200 ||
        new Set(context.projectIds).size !== context.projectIds.length ||
        !context.projectIds.every(value => projectIds.has(value))) fail("INVALID_MEETING_DETAILS");
    if (context.start && context.end && context.end < context.start) fail("INVALID_MEETING_SCHEDULE");
  };
  const classified = record => ["familyId", "goalId"].every(key =>
    record[key] === undefined || record[key] === "" || id(record[key]));
  const assignments = (input, workspace, previous = {}) => {
    for (const [key, collection] of [["familyId", "families"], ["goalId", "goals"]]) {
      if (input[key] !== undefined && input[key] !== "" && input[key] !== previous[key] &&
          !workspace[collection].some(entity => entity.id === input[key])) fail("INVALID_CLASSIFICATION");
    }
  };
  const requireDate = value => { if (!date(value)) fail("INVALID_TIMESTAMP"); };
  const clone = value => JSON.parse(JSON.stringify(value));
  const locate = (workspace, projectId) => {
    const project = workspace.projects.find(entry => entry.id === projectId);
    if (!project) fail("MISSING_PROJECT");
    return project;
  };
  const lifecycle = (steps, previous) => steps.length && steps.every(step => step.state === "ok") ? "done" :
    previous === "done" || previous === "wip" || steps.some(step => step.state !== "todo") ? "wip" : "todo";
  const touched = (project, steps, now) => {
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    const status = project.statusMode === "manual" ? project.status : lifecycle(steps, project.status);
    const next = { ...project, steps, status, updatedAt: now };
    if (status === "done") {
      if (project.statusMode !== "manual") next.closedAt = project.closedAt || now;
    }
    else delete next.closedAt;
    return next;
  };
  const replace = (workspace, next) => ({
    ...workspace, projects: workspace.projects.map(project => project.id === next.id ? next : project)
  });
  let dayFormatter;
  let dayTimeZone;

  /** Format a canonical UTC timestamp as a Gregorian calendar day in an explicit IANA time zone. */
  function calendarDay(timestamp, timeZone) {
    requireDate(timestamp);
    if (typeof timeZone !== "string" || !timeZone) fail("INVALID_TIME_ZONE");
    try {
      if (dayTimeZone !== timeZone) {
        const formatter = new Intl.DateTimeFormat("en", { timeZone, calendar: "gregory", numberingSystem: "latn",
          year: "numeric", month: "2-digit", day: "2-digit" });
        dayFormatter = formatter;
        dayTimeZone = timeZone;
      }
      const parts = Object.fromEntries(dayFormatter.formatToParts(new Date(timestamp)).map(part => [part.type, part.value]));
      return `${parts.year.padStart(4, "0")}-${parts.month}-${parts.day}`;
    } catch (error) {
      if (error instanceof RangeError) fail("INVALID_TIME_ZONE");
      throw error;
    }
  }

  /** Create an empty local workspace; the three historical fixtures reserve PV-0001..3. */
  function initialWorkspace() { return { seq: 3, projects: [], meetings: [], families: [], goals: [] }; }

  /**
   * Validate/clone bounded local project and meeting records. Reject unknown keys,
   * duplicate identities, invalid dates/statuses, broken outcome destinations and limits.
   * This is a new local contract, not the legacy Dashboard migration format.
   */
  function validateWorkspace(value) {
    object(value, ["seq", "projects", "meetings", "families", "goals"]);
    if (!Number.isSafeInteger(value.seq) || value.seq < 0 || value.seq > 999999 ||
        !Array.isArray(value.projects) || value.projects.length > 200 ||
        !Array.isArray(value.meetings) || value.meetings.length > 100) fail();
    for (const [kind, limit] of [["families", 100], ["goals", 200]]) {
      if (!Array.isArray(value[kind]) || value[kind].length > limit) fail("INVALID_CLASSIFICATION");
      const identities = new Set();
      const names = new Set();
      for (const entity of value[kind]) {
        object(entity, kind === "families" ? ["id", "name"] : ["id", "name", "year"], kind === "goals" ? ["target"] : []);
        if (!id(entity.id) || identities.has(entity.id) ||
            !text(entity.name, kind === "families" ? 120 : 200) ||
            (kind === "goals" && (!year(entity.year) || (Object.hasOwn(entity, "target") &&
              (!Number.isSafeInteger(entity.target) || entity.target < 1))))) fail("INVALID_CLASSIFICATION");
        const name = entity.name.trim().toLocaleLowerCase("fr");
        if (kind === "families" && names.has(name)) fail("DUPLICATE_FAMILY");
        identities.add(entity.id); names.add(name);
      }
    }
    const ids = new Set(fixtureIds);
    const numbers = new Set();
    const dashboardIds = new Set();
    for (const project of value.projects) {
      object(project, ["id", "num", "title", "description", "scope", "contour", "family", "activity",
        "status", "createdAt", "updatedAt", "steps", "points", "items", "priority", "start", "due"], ["closedAt", "familyId", "goalId", "notes", "statusMode", "dashboardSource"]);
      if (Object.hasOwn(project, "dashboardSource")) {
        const source = project.dashboardSource;
        object(source, ["id", "num", "digest", "importedAt"]);
        if (!id(source.id) || dashboardIds.has(source.id) || !Number.isSafeInteger(source.num) || source.num < 1 || source.num > 999999 ||
            typeof source.digest !== "string" || !/^[a-f0-9]{64}$/.test(source.digest) || !date(source.importedAt)) fail();
        dashboardIds.add(source.id);
      }
      if (Object.hasOwn(project, "statusMode") && project.statusMode !== "manual") fail("INVALID_STATUS_MODE");
      if (Object.hasOwn(project, "notes") && !text(project.notes, 20000, true)) fail("INVALID_NOTES");
      if (!classified(project)) fail("INVALID_CLASSIFICATION");
      if (!schedule(project)) fail("INVALID_SCHEDULE");
      if (!id(project.id) || ids.has(project.id) || !Number.isSafeInteger(project.num) ||
          project.num < 1 || project.num > value.seq || numbers.has(project.num) ||
          !text(project.title, 160) || !text(project.description, 4000, true) ||
          !["local", "global", "unknown"].includes(project.scope) || !["Dev", "Fra", "Ftp", "Ita", "Non précisé"].includes(project.contour) ||
          !text(project.family, 80, true) || !text(project.activity, 80, true) ||
          !["todo", "wip", "done"].includes(project.status) || !date(project.createdAt) ||
          !date(project.updatedAt) || project.updatedAt < project.createdAt ||
          !Array.isArray(project.steps) || project.steps.length > 100 ||
          !Array.isArray(project.points) || project.points.length > 100 ||
          !Array.isArray(project.items) || project.items.length > 100) fail();
      ids.add(project.id); numbers.add(project.num);
      const pointIds = new Set();
      for (const point of project.points) {
        object(point, ["id", "kind", "text", "at"], ["by", "origin", "meetingId"]);
        if (Object.hasOwn(point, "origin") && (point.origin !== "dashboard" || !project.dashboardSource)) fail();
        if (Object.hasOwn(point, "meetingId") && (point.origin !== "dashboard" || !id(point.meetingId))) fail();
        if (Object.hasOwn(point, "by") && !text(point.by, 160, true)) fail("INVALID_POINT_AUTHOR");
        if (!id(point.id) || pointIds.has(point.id) || !pointKinds.includes(point.kind) ||
            !text(point.text, 2000) || !date(point.at) || point.at < project.createdAt ||
            point.at > project.updatedAt) fail();
        pointIds.add(point.id);
      }
      const itemIds = new Set();
      for (const item of project.items) {
        object(item, ["id", "type", "title", "ref", "state", "createdAt", "history"], ["updatedAt", "historyBaseline"]);
        const partial = Object.hasOwn(item, "historyBaseline");
        if (partial) {
          object(item.historyBaseline, ["state"]);
          if (!itemStates.includes(item.historyBaseline.state)) fail();
        }
        const updated = Object.hasOwn(item, "updatedAt");
        if (!id(item.id) || itemIds.has(item.id) || !["bug", "feature"].includes(item.type) ||
            !text(item.title, 160) || !text(item.ref, 160, true) || !itemStates.includes(item.state) ||
            !date(item.createdAt) || item.createdAt < project.createdAt || item.createdAt > project.updatedAt ||
            (updated && (!date(item.updatedAt) || item.updatedAt < item.createdAt || item.updatedAt > project.updatedAt)) ||
            !Array.isArray(item.history) || item.history.length > 100 ||
            (!partial && (!updated || !item.history.length)) || (item.history.length && !updated)) fail();
        itemIds.add(item.id);
        for (let index = 0; index < item.history.length; index++) {
          const event = item.history[index];
          object(event, ["state", "at"]);
          const previous = item.history[index - 1];
          if (!itemStates.includes(event.state) || !date(event.at) || event.at < item.createdAt ||
              event.at > item.updatedAt || (previous && (event.at < previous.at || event.state === previous.state)) ||
              (!previous && partial && event.state === item.historyBaseline.state)) fail();
        }
        if (!partial && (item.history[0].state !== "open" || item.history[0].at !== item.createdAt)) fail();
        const last = item.history.at(-1);
        if ((last ? last.state : item.historyBaseline.state) !== item.state) fail();
      }
      const stepIds = new Set();
      const sources = new Set();
      for (const step of project.steps) {
        object(step, ["id", "text", "state", "year"], ["doneAt", "completedOn", "source", "familyId", "goalId", "dashboardSource"]);
        if (Object.hasOwn(step, "dashboardSource")) {
          object(step.dashboardSource, ["id", "state"], ["doneAt", "year"]);
          if (!project.dashboardSource || !id(step.dashboardSource.id) || step.dashboardSource.id !== step.id || !states.includes(step.dashboardSource.state) ||
              (step.dashboardSource.state !== "ok" && Object.hasOwn(step.dashboardSource, "doneAt")) ||
              (Object.hasOwn(step.dashboardSource, "year") && !year(step.dashboardSource.year)) ||
              (Object.hasOwn(step.dashboardSource, "doneAt") && step.dashboardSource.doneAt !== "" &&
                !date(step.dashboardSource.doneAt) && !completionDate(step.dashboardSource.doneAt))) fail();
        }
        const historical = step.dashboardSource?.state === "ok";
        if (!id(step.id, 400) || stepIds.has(step.id) || !text(step.text, 2000) || !states.includes(step.state) ||
            !year(step.year) || !classified(step) ||
            (step.state === "ok" ? !(date(step.doneAt) || (historical && step.doneAt === undefined)) : step.doneAt !== undefined)) fail();
        if (step.doneAt && (step.doneAt < project.createdAt || step.doneAt > project.updatedAt) &&
            step.doneAt !== step.dashboardSource?.doneAt) fail();
        if (Object.hasOwn(step, "completedOn") &&
            (step.state !== "ok" || !completionDate(step.completedOn))) fail("INVALID_COMPLETION_DATE");
        stepIds.add(step.id);
        if (step.source) {
          object(step.source, ["meetingId", "outcomeId"]);
          const key = `${step.source.meetingId}/${step.source.outcomeId}`;
          if (!id(step.source.meetingId) || !id(step.source.outcomeId) || sources.has(key)) fail();
          sources.add(key);
        }
      }
      if (project.statusMode === "manual") {
        if (Object.hasOwn(project, "closedAt") && (project.status !== "done" || !date(project.closedAt) ||
            project.closedAt < project.createdAt || project.closedAt > project.updatedAt)) fail();
      } else {
        if (project.status === "done" ?
          (!project.steps.length || project.steps.some(step => step.state !== "ok") || !date(project.closedAt) ||
           project.closedAt < project.createdAt || project.closedAt > project.updatedAt) :
          (project.closedAt !== undefined || (project.steps.length && project.steps.every(step => step.state === "ok")))) fail();
        if (project.status === "todo" && (project.points.length || project.steps.some(step => step.state !== "todo"))) fail();
      }
    }
    const meetingIds = new Set([fixtureMeetingId]);
    for (const meeting of value.meetings) {
      object(meeting, ["id", "title", "createdAt", "outcomes"], ["closedAt", "context", "updatedAt", "dashboardSource"]);
      if (Object.hasOwn(meeting, "dashboardSource")) {
        object(meeting.dashboardSource, ["id", "digest", "importedAt"]);
        if (!id(meeting.dashboardSource.id) || !/^[a-f0-9]{64}$/.test(meeting.dashboardSource.digest) ||
            !date(meeting.dashboardSource.importedAt) ||
            value.meetings.some(other => other !== meeting && other.dashboardSource?.id === meeting.dashboardSource.id)) fail();
      }
      if (!id(meeting.id) || meetingIds.has(meeting.id) || !text(meeting.title, 160) || !date(meeting.createdAt) ||
          !Array.isArray(meeting.outcomes) || meeting.outcomes.length > 100 ||
          (meeting.closedAt !== undefined && (!date(meeting.closedAt) || meeting.closedAt < meeting.createdAt)) ||
          (meeting.closedAt && !meeting.outcomes.length && !meeting.dashboardSource)) fail();
      if (Object.hasOwn(meeting, "updatedAt") && (!date(meeting.updatedAt) || meeting.updatedAt < meeting.createdAt ||
          (meeting.closedAt && meeting.updatedAt < meeting.closedAt))) fail("INVALID_TIMESTAMP");
      if (Object.hasOwn(meeting, "context")) {
        if (!Object.hasOwn(meeting, "updatedAt")) fail("INVALID_TIMESTAMP");
        meetingContext(meeting.context, ids);
      }
      meetingIds.add(meeting.id);
      const outcomeIds = new Set();
      for (const outcome of meeting.outcomes) {
        object(outcome, ["id", "kind", "text", "projectId"], ["by", "pushedAt"]);
        if (Object.hasOwn(outcome, "pushedAt") && (!meeting.dashboardSource || !date(outcome.pushedAt))) fail();
        if (Object.hasOwn(outcome, "by") && !text(outcome.by, 160, true)) fail("INVALID_POINT_AUTHOR");
        if (!id(outcome.id) || outcomeIds.has(outcome.id) || !kinds.includes(outcome.kind) ||
            !text(outcome.text, 2000, !meeting.closedAt) ||
            (outcome.projectId !== "" && !ids.has(outcome.projectId))) fail();
        outcomeIds.add(outcome.id);
      }
    }
    for (const project of value.projects) for (const point of project.points) {
      if (point.meetingId && !meetingIds.has(point.meetingId)) fail();
    }
    return clone(value);
  }

  /** Allocate the next human PV number with an independently supplied opaque identity. */
  function createProject(workspace, input, projectId, now) {
    const valid = validateWorkspace(workspace);
    requireDate(now);
    if (!id(projectId) || fixtureIds.includes(projectId) || valid.projects.some(project => project.id === projectId)) fail("DUPLICATE_ID");
    object(input, ["title", "description", "scope", "contour", "family", "activity"], ["priority", "start", "due", "familyId", "goalId"]);
    assignments(input, valid);
    if (!text(input.title, 160)) fail();
    const next = {
      ...valid, seq: valid.seq + 1,
      projects: [...valid.projects, {
        priority: 2, start: "", due: "", ...input,
        title: input.title.trim(), id: projectId, num: valid.seq + 1, status: "todo",
        createdAt: now, updatedAt: now, steps: [], points: [], items: []
      }]
    };
    return validateWorkspace(next);
  }

  /** Edit project metadata without changing its identity, order, completion or classification of steps. */
  function updateProject(workspace, projectId, input, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    object(input, ["title", "description", "scope", "contour", "family", "activity"], ["priority", "start", "due", "familyId", "goalId"]);
    assignments(input, valid, project);
    if (!text(input.title, 160)) fail();
    return validateWorkspace(replace(valid, { ...project, ...input, title: input.title.trim(), updatedAt: now }));
  }

  /**
   * Replace free dossier notes verbatim, including whitespace and empty text.
   * Notes do not create journal events or alter lifecycle, steps or provenance.
   * Reject more than 20,000 characters, missing projects and backwards timestamps.
   */
  function updateProjectNotes(workspace, projectId, notes, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    if (!text(notes, 20000, true)) fail("INVALID_NOTES");
    if ((project.notes ?? "") === notes) return valid;
    return validateWorkspace(replace(valid, { ...project, notes, updatedAt: now }));
  }

  /**
   * Choose an independent manual dossier status, or explicitly return to the
   * existing automatic lifecycle. No step, history or source is completed/rewritten.
   * A real transition to done records now; an unchanged undated manual closure
   * remains undated. Returning to automatic may reconfirm closure at now.
   * Missing projects, malformed mode/status and backwards clocks reject atomically.
   */
  function updateProjectStatus(workspace, projectId, input, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    object(input, ["mode"], ["status"]);
    if (!["automatic", "manual"].includes(input.mode) ||
        (input.mode === "automatic" && Object.hasOwn(input, "status"))) fail("INVALID_STATUS_MODE");
    if (input.mode === "manual" && !["todo", "wip", "done"].includes(input.status)) fail("INVALID_PROJECT_STATUS");
    const manual = input.mode === "manual";
    if ((project.statusMode === "manual") === manual && (!manual || project.status === input.status)) return valid;
    const hasPoints = project.points.length || valid.meetings.some(meeting => meeting.closedAt &&
      meeting.outcomes.some(outcome => outcome.projectId === projectId && outcome.kind !== "action"));
    const status = manual ? input.status : lifecycle(project.steps, hasPoints && project.status === "todo" ? "wip" : project.status);
    const next = { ...project, status, updatedAt: now };
    if (manual) next.statusMode = "manual";
    else delete next.statusMode;
    if (status !== "done") delete next.closedAt;
    else if (project.status !== "done" || !manual) next.closedAt = project.closedAt || now;
    return validateWorkspace(replace(valid, next));
  }

  /** Append a pending ordered step; automatic closed projects reopen, manual status remains unchanged. */
  function addStep(workspace, projectId, value, stepId, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    requireDate(now);
    if (!id(stepId) || project.steps.some(step => step.id === stepId)) fail("DUPLICATE_ID");
    if (!text(value, 2000)) fail("INVALID_STEP");
    const step = { id: stepId, text: value.trim(), state: "todo", year: new Date(now).getUTCFullYear() };
    return validateWorkspace(replace(valid, touched(project, [...project.steps, step], now)));
  }

  /**
   * Edit a step's text/state. Completion timestamp is stable on repeated completion
   * and cleared on reopen. Meeting-sourced text is immutable to preserve its provenance.
   */
  function updateStep(workspace, projectId, stepId, value, state, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    const step = project.steps.find(entry => entry.id === stepId);
    if (!step) fail("MISSING_STEP");
    requireDate(now);
    if (!text(value, 2000) || !states.includes(state) || (step.source && value.trim() !== step.text)) fail("INVALID_STEP");
    const next = { ...step, text: value === step.text ? step.text : value.trim(), state };
    if (state === "ok") {
      if (step.state !== "ok" || step.doneAt) next.doneAt = step.doneAt || now;
    }
    else { delete next.doneAt; delete next.completedOn; }
    return validateWorkspace(replace(valid, touched(project,
      project.steps.map(entry => entry.id === stepId ? next : entry), now)));
  }

  /**
   * Correct a completed step's realization day without inventing a historical
   * timestamp or changing lifecycle, recorded closure, order, source or plan.
   * A date-only correction may predate dossier creation, but cannot be in the
   * future in the explicitly supplied IANA zone. null returns to recorded time.
   * Invalid, unfinished or stale-clock edits fail atomically with TrackingError.
   */
  function correctStepCompletion(workspace, projectId, stepId, completedOn, timeZone, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    const step = project.steps.find(entry => entry.id === stepId);
    if (!step) fail("MISSING_STEP");
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    if (step.state !== "ok") fail("STEP_NOT_COMPLETED");
    const today = calendarDay(now, timeZone);
    if (completedOn !== null && (!completionDate(completedOn) || completedOn > today)) fail("INVALID_COMPLETION_DATE");
    if ((completedOn === null && step.completedOn === undefined) || completedOn === step.completedOn) return valid;
    const next = { ...step };
    if (completedOn === null) delete next.completedOn;
    else next.completedOn = completedOn;
    return validateWorkspace(replace(valid, { ...project, updatedAt: now,
      steps: project.steps.map(entry => entry.id === stepId ? next : entry) }));
  }

  /** Move an existing step by one position; out-of-range moves fail without mutation. */
  function moveStep(workspace, projectId, stepId, direction, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    const index = project.steps.findIndex(step => step.id === stepId);
    if (index < 0) fail("MISSING_STEP");
    if (![1, -1].includes(direction) || index + direction < 0 || index + direction >= project.steps.length) fail("INVALID_ORDER");
    const steps = [...project.steps];
    [steps[index], steps[index + direction]] = [steps[index + direction], steps[index]];
    return validateWorkspace(replace(valid, { ...project, steps, updatedAt: now }));
  }

  /** null removes an override (inherit); "" deliberately opts out. Never changes lifecycle or source. */
  function classifyStep(workspace, projectId, stepId, input, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    const step = project.steps.find(entry => entry.id === stepId);
    if (!step) fail("MISSING_STEP");
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    object(input, ["year", "familyId", "goalId"]);
    if (!year(input.year)) fail("INVALID_CLASSIFICATION");
    const next = { ...step, year: input.year };
    for (const key of ["familyId", "goalId"]) {
      if (input[key] === null) delete next[key];
      else next[key] = input[key];
    }
    assignments(next, valid, step);
    if (!classified(next)) fail("INVALID_CLASSIFICATION");
    return validateWorkspace(replace(valid, { ...project, updatedAt: now,
      steps: project.steps.map(entry => entry.id === stepId ? next : entry) }));
  }

  /**
   * Derive a deterministic date-only plan for custom dossiers at an explicit local
   * calendar day. Priority 1/2/3 means high/normal/low. Due today is not overdue;
   * upcoming includes the next seven calendar days. UTC day arithmetic avoids DST
   * duration errors without converting the caller's local day to a UTC date.
   * Completed dossiers stay in their own group, never overdue. Missing dates stay
   * missing. Sort by group, due date, priority, then PV number. No input is changed.
   * Throws TrackingError for invalid workspace/schedule or invalid reference day.
   */
  function planWorkspace(workspace, today) {
    const valid = validateWorkspace(workspace);
    if (!day(today)) fail("INVALID_PLANNING_DAY");
    const groups = ["overdue", "today", "upcoming", "later", "undated", "done"];
    const midnight = value => Date.parse(`${value}T00:00:00.000Z`);
    return valid.projects.map(project => {
      const daysRemaining = project.due ? (midnight(project.due) - midnight(today)) / 86400000 : null;
      const group = project.status === "done" ? "done" : !project.due ? "undated" :
        daysRemaining < 0 ? "overdue" : daysRemaining === 0 ? "today" : daysRemaining <= 7 ? "upcoming" : "later";
      return {
        id: project.id, num: project.num, priority: project.priority, start: project.start, due: project.due,
        status: project.status, group, daysRemaining,
        blocked: project.status !== "done" && project.steps.some(step => step.state === "blocked"),
        completedSteps: project.steps.filter(step => step.state === "ok").length, totalSteps: project.steps.length
      };
    }).sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group) ||
      (a.due || "9999-12-31").localeCompare(b.due || "9999-12-31") || a.priority - b.priority || a.num - b.num);
  }

  /**
   * Append a dated manual progress/decision/blockage/note entry. Entries are not
   * rewritten or deleted; corrections use a new entry. An automatic pending dossier becomes WIP,
   * while a completed dossier stays completed. Invalid input leaves state untouched.
   */
  function addPoint(workspace, projectId, input, pointId, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    object(input, ["kind", "text"], ["by"]);
    if (!pointKinds.includes(input.kind) || !text(input.text, 2000)) fail("INVALID_POINT");
    if (Object.hasOwn(input, "by") && !text(input.by, 160, true)) fail("INVALID_POINT_AUTHOR");
    if (!id(pointId) || project.points.some(point => point.id === pointId)) fail("DUPLICATE_ID");
    const point = { id: pointId, kind: input.kind, text: input.text.trim(), at: now,
      ...(Object.hasOwn(input, "by") ? { by: input.by } : {}) };
    return validateWorkspace(replace(valid, { ...project, updatedAt: now,
      status: project.status === "todo" && project.statusMode !== "manual" ? "wip" : project.status, points: [...project.points, point] }));
  }

  /**
   * Add a project-owned anomaly or requested evolution, initially open. Reference
   * text is inert, not a URL/synchronization capability. Step/project lifecycle is
   * independent. Capacity, identity, field and date failures reject atomically.
   */
  function addItem(workspace, projectId, input, itemId, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    object(input, ["type", "title", "ref"]);
    if (!["bug", "feature"].includes(input.type) || !text(input.title, 160) || !text(input.ref, 160, true)) fail("INVALID_ITEM");
    if (!id(itemId) || project.items.some(item => item.id === itemId)) fail("DUPLICATE_ID");
    const item = { ...input, title: input.title.trim(), ref: input.ref.trim(), id: itemId,
      state: "open", createdAt: now, updatedAt: now, history: [{ state: "open", at: now }] };
    return validateWorkspace(replace(valid, { ...project, updatedAt: now, items: [...project.items, item] }));
  }

  /**
   * Edit an item's title/reference/state without changing its type/identity.
   * State transitions append dated history, including reopening. Repeated states do
   * not append events or reset resolution dates. This local history is not a
   * tamper-proof audit trail; no remote issue is modified. An explicit undated
   * history baseline is retained, never converted to an invented opening event.
   * Unchanged metadata is preserved verbatim; unchanged submission is a no-op.
   */
  function updateItem(workspace, projectId, itemId, input, now) {
    const valid = validateWorkspace(workspace);
    const project = locate(valid, projectId);
    const item = project.items.find(entry => entry.id === itemId);
    if (!item) fail("MISSING_ITEM");
    requireDate(now);
    if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
    object(input, ["title", "ref", "state"]);
    if (!text(input.title, 160) || !text(input.ref, 160, true) || !itemStates.includes(input.state)) fail("INVALID_ITEM");
    const title = input.title === item.title ? item.title : input.title.trim();
    const ref = input.ref === item.ref ? item.ref : input.ref.trim();
    if (title === item.title && ref === item.ref && input.state === item.state) return valid;
    const next = { ...item, title, ref, state: input.state, updatedAt: now,
      history: input.state === item.state ? item.history : [...item.history, { state: input.state, at: now }] };
    return validateWorkspace(replace(valid, { ...project, updatedAt: now,
      items: project.items.map(entry => entry.id === itemId ? next : entry) }));
  }

  /** Create a separately named meeting draft, with no imported calendar or implicit effects. */
  function createMeeting(workspace, title, meetingId, now) {
    const valid = validateWorkspace(workspace);
    requireDate(now);
    if (!id(meetingId) || meetingId === fixtureMeetingId || valid.meetings.some(meeting => meeting.id === meetingId)) fail("DUPLICATE_ID");
    return validateWorkspace({ ...valid, meetings: [...valid.meetings, { id: meetingId, title, createdAt: now, outcomes: [] }] });
  }

  /**
   * Save a named draft meeting's title and bounded context, retaining civil local
   * minutes verbatim without resolving a time zone. Omitted ICS UID is preserved.
   * Closed minutes cannot be edited; no-op updates keep their recorded update date.
   * Reject missing meetings, invalid fields/chronology and backwards update times.
   */
  function updateMeetingDetails(workspace, meetingId, title, context, now) {
    const valid = validateWorkspace(workspace);
    const meeting = valid.meetings.find(entry => entry.id === meetingId);
    if (!meeting) fail("MISSING_MEETING");
    if (meeting.dashboardSource) fail("MEETING_ARCHIVED");
    if (meeting.closedAt) fail("MEETING_CLOSED");
    requireDate(now);
    if (now < (meeting.updatedAt ?? meeting.createdAt)) fail("INVALID_TIMESTAMP");
    if (!text(title, 160)) fail("INVALID_MEETING_DETAILS");
    meetingContext(context, new Set([...fixtureIds, ...valid.projects.map(project => project.id)]));
    const nextContext = { ...context };
    if (!Object.hasOwn(context, "icsUid") && Object.hasOwn(meeting.context ?? {}, "icsUid")) {
      nextContext.icsUid = meeting.context.icsUid;
    }
    const next = { ...meeting, title, context: nextContext };
    if (title === meeting.title && meeting.context &&
        ["start", "end", "location", "attendees", "projectIds", "agendaExtra", "notes", "icsUid"].every(key =>
          JSON.stringify(nextContext[key]) === JSON.stringify(meeting.context[key]))) return valid;
    next.updatedAt = now;
    return validateWorkspace({ ...valid, meetings: valid.meetings.map(entry => entry.id === meetingId ? next : entry) });
  }

  /**
   * Materialize closed meeting actions into editable local step lifecycles exactly
   * once. Caller supplies validated closed meetings, including the preserved fixture.
   * All additions validate before returning; capacity failures leave the input untouched.
   */
  function linkActions(workspace, meetings) {
    const valid = validateWorkspace(workspace);
    let next = valid;
    for (const meeting of meetings.filter(entry => entry.closedAt && !entry.dashboardSource)) {
      requireDate(meeting.closedAt);
      for (const outcome of meeting.outcomes.filter(entry => entry.kind !== "action" && entry.projectId)) {
        const project = next.projects.find(entry => entry.id === outcome.projectId);
        if (project?.status === "todo" && project.statusMode !== "manual") {
          next = replace(next, { ...project, status: "wip",
            updatedAt: project.updatedAt > meeting.closedAt ? project.updatedAt : meeting.closedAt });
        }
      }
      for (const outcome of meeting.outcomes.filter(entry => entry.kind === "action" && entry.projectId)) {
        const project = next.projects.find(entry => entry.id === outcome.projectId);
        if (!project || project.steps.some(step =>
          step.source?.meetingId === meeting.id && step.source.outcomeId === outcome.id)) continue;
        if (!text(outcome.text, 2000) || !id(meeting.id) || !id(outcome.id)) fail("INVALID_STEP");
        const step = {
          id: `source:${meeting.id.length}:${meeting.id}:${outcome.id}`, text: outcome.text.trim(), state: "todo",
          year: new Date(meeting.closedAt).getUTCFullYear(), source: { meetingId: meeting.id, outcomeId: outcome.id }
        };
        const now = project.updatedAt > meeting.closedAt ? project.updatedAt : meeting.closedAt;
        next = replace(next, touched(project, [...project.steps, step], now));
      }
    }
    return validateWorkspace(next);
  }

  const api = Object.freeze({ TrackingError, initialWorkspace, validateWorkspace, createProject, updateProject, updateProjectNotes, updateProjectStatus,
    addStep, updateStep, correctStepCompletion, calendarDay, moveStep, classifyStep, planWorkspace, addPoint,
    addItem, updateItem, createMeeting, updateMeetingDetails, linkActions });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.XLProTrackingWorkflow = api;
}());
