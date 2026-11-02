"use strict";

(function exposeEvaluationState() {
  const tracking = typeof module !== "undefined" && module.exports ? require("./tracking-workflow") : globalThis.XLProTrackingWorkflow;
  const projectIds = ["demo-envelope", "demo-reference", "demo-script"];
  const routes = ["dashboard", "dossier", "assistant", "planning", "annual", "meetings", "meeting-review", "about"];
  const kinds = ["action", "decision", "blocage", "note"];
  const meetingId = "demo-integration-meeting";
  class StateValidationError extends Error {
    constructor() {
      super("INVALID_STATE");
      this.code = "INVALID_STATE";
    }
  }
  const fail = () => { throw new StateValidationError(); };
  const exactKeys = (value, required, optional = []) => {
    if (!value || typeof value !== "object" || Array.isArray(value) ||
        required.some(key => !Object.hasOwn(value, key)) ||
        Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) fail();
  };
  const validDate = value => typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;

  /**
   * Validate/clone version 12 or upgrade valid version-1 through version-11 snapshots in memory.
   * Custom records are bounded by the tracking contract; no native paths,
   * credentials or executable command capability is supported.
   * Drafts may be incomplete. A closed meeting must have valid nonempty outcomes.
   * Throws StateValidationError; this is not a legacy Dashboard import format.
   */
  function validateSnapshot(value) {
    const legacy = value?.schemaVersion === 1;
    exactKeys(value, ["schemaVersion", "meeting", "drafts", "reports", "navigation", ...(legacy ? [] : ["workspace"])]);
    if (![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].includes(value.schemaVersion)) fail();
    let workspace;
    let rawWorkspace = value.workspace;
    if (!legacy && value.schemaVersion < 12 && (!Array.isArray(rawWorkspace?.projects) ||
        !Array.isArray(rawWorkspace?.meetings) ||
        rawWorkspace.projects.some(project => (Array.isArray(project?.steps) && project.steps.some(step => step && Object.hasOwn(step, "dashboardSource"))) ||
          (Array.isArray(project?.points) && project.points.some(point => point && Object.hasOwn(point, "meetingId")))) ||
        rawWorkspace.meetings.some(meeting => (meeting && Object.hasOwn(meeting, "dashboardSource")) ||
          (Array.isArray(meeting?.outcomes) && meeting.outcomes.some(outcome => outcome && Object.hasOwn(outcome, "pushedAt")))))) fail();
    if (!legacy && value.schemaVersion < 11 && (!Array.isArray(rawWorkspace?.projects) ||
        rawWorkspace.projects.some(project => !project || project.scope === "unknown" ||
          Object.hasOwn(project, "dashboardSource")))) fail();
    if (!legacy && value.schemaVersion < 10 && (!Array.isArray(rawWorkspace?.projects) ||
        rawWorkspace.projects.some(project => !project || (Array.isArray(project.items) &&
          project.items.some(item => !item || Object.hasOwn(item, "historyBaseline")))))) fail();
    if (!legacy && value.schemaVersion < 9 && (!Array.isArray(rawWorkspace?.projects) ||
        rawWorkspace.projects.some(project => !project || Object.hasOwn(project, "statusMode")))) fail();
    if (value.schemaVersion < 8) {
      if (!Array.isArray(value.meeting?.outcomes) ||
          value.meeting.outcomes.some(outcome => !outcome || Object.hasOwn(outcome, "by"))) fail();
      if (!legacy) {
        if (!Array.isArray(rawWorkspace?.meetings)) fail();
        for (const meeting of rawWorkspace.meetings) {
          if (!meeting || Object.hasOwn(meeting, "context") || Object.hasOwn(meeting, "updatedAt") ||
              !Array.isArray(meeting.outcomes) ||
              meeting.outcomes.some(outcome => !outcome || Object.hasOwn(outcome, "by"))) fail();
        }
      }
    }
    if (!legacy && value.schemaVersion < 7) {
      if (!Array.isArray(rawWorkspace?.projects)) fail();
      for (const project of rawWorkspace.projects) {
        if (!project || Object.hasOwn(project, "notes") ||
            (Array.isArray(project.points) && project.points.some(point => !point || Object.hasOwn(point, "by")))) fail();
      }
      if (Array.isArray(rawWorkspace.goals) &&
          rawWorkspace.goals.some(goal => !goal || Object.hasOwn(goal, "target"))) fail();
    }
    if (value.schemaVersion === 5) {
      if (!Array.isArray(rawWorkspace?.projects)) fail();
      for (const project of rawWorkspace.projects) {
        if (!Array.isArray(project?.steps) || project.steps.some(step => !step || Object.hasOwn(step, "completedOn"))) fail();
      }
    }
    if ([2, 3, 4].includes(value.schemaVersion)) {
      exactKeys(rawWorkspace, ["seq", "projects", "meetings"]);
      if (!Array.isArray(rawWorkspace.projects) || rawWorkspace.projects.length > 200) fail();
      rawWorkspace = { ...rawWorkspace, families: [], goals: [], projects: rawWorkspace.projects.map(project => {
        exactKeys(project, ["id", "num", "title", "description", "scope", "contour", "family", "activity",
          "status", "createdAt", "updatedAt", "steps", ...(value.schemaVersion >= 3 ? ["points", "items"] : []),
          ...(value.schemaVersion === 4 ? ["priority", "start", "due"] : [])], ["closedAt"]);
        if (!Array.isArray(project.steps)) fail();
        for (const step of project.steps) {
          exactKeys(step, ["id", "text", "state", "year"], ["doneAt", "source"]);
          if (!Number.isInteger(step.year) || step.year < 1970 || step.year > 9999) fail();
        }
        return { ...project, ...(value.schemaVersion === 2 ? { points: [], items: [] } : {}),
          ...(value.schemaVersion < 4 ? { priority: 2, start: "", due: "" } : {}) };
      }) };
    }
    try { workspace = legacy ? tracking.initialWorkspace() : tracking.validateWorkspace(rawWorkspace); }
    catch (error) {
      if (error instanceof tracking.TrackingError) fail();
      throw error;
    }
    const allowedIds = [...projectIds, ...workspace.projects.map(project => project.id)];
    exactKeys(value.meeting, ["outcomes"], ["closedAt"]);
    if (!Array.isArray(value.meeting.outcomes) || value.meeting.outcomes.length > 100) fail();
    if (value.meeting.closedAt !== undefined && !validDate(value.meeting.closedAt)) fail();
    if (value.meeting.closedAt && !value.meeting.outcomes.length) fail();
    const seen = new Set();
    for (const outcome of value.meeting.outcomes) {
      exactKeys(outcome, ["id", "kind", "text", "projectId"], ["by"]);
      if (Object.hasOwn(outcome, "by") && (typeof outcome.by !== "string" || outcome.by.length > 160)) fail();
      if (typeof outcome.id !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(outcome.id) || seen.has(outcome.id)) fail();
      seen.add(outcome.id);
      if (!kinds.includes(outcome.kind) || typeof outcome.text !== "string" || outcome.text.length > 2000 ||
          (outcome.projectId !== "" && !(legacy ? projectIds : allowedIds).includes(outcome.projectId))) fail();
      if (value.meeting.closedAt && !outcome.text.trim()) fail();
    }
    for (const collection of ["drafts", "reports"]) {
      if (!Array.isArray(value[collection]) || value[collection].length > allowedIds.length) fail();
      const ids = new Set();
      for (const pair of value[collection]) {
        if (!Array.isArray(pair) || pair.length !== 2 || !allowedIds.includes(pair[0]) ||
            ids.has(pair[0]) || typeof pair[1] !== "string" || pair[1].length > 4000) fail();
        if (collection === "reports" && !pair[1].trim()) fail();
        ids.add(pair[0]);
      }
    }
    exactKeys(value.navigation, ["activeId", "route", "section", "investigationView", ...(legacy ? [] : ["meetingId"]),
      ...(value.schemaVersion >= 5 ? ["annualYear"] : [])]);
    if (!allowedIds.includes(value.navigation.activeId) || !routes.includes(value.navigation.route) ||
        (value.schemaVersion < 4 && value.navigation.route === "planning") ||
        (value.schemaVersion < 5 && value.navigation.route === "annual") ||
        (value.schemaVersion >= 5 && value.navigation.annualYear !== null &&
          (!Number.isInteger(value.navigation.annualYear) || value.navigation.annualYear < 1900 || value.navigation.annualYear > 9999)) ||
        !["steps", "journal", "items"].includes(value.navigation.section) ||
        !["evidence", "compare"].includes(value.navigation.investigationView)) fail();
    const meetings = [{ ...value.meeting, id: meetingId }, ...workspace.meetings];
    if (!legacy && !meetings.some(meeting => meeting.id === value.navigation.meetingId)) fail();
    for (const project of workspace.projects) {
      for (const step of project.steps.filter(step => step.source)) {
        const meeting = meetings.find(entry => entry.id === step.source.meetingId);
        const outcome = meeting?.outcomes.find(entry => entry.id === step.source.outcomeId);
        if (!meeting?.closedAt || !outcome || outcome.kind !== "action" ||
            outcome.projectId !== project.id || outcome.text.trim() !== step.text) fail();
      }
    }
    let linked;
    try { linked = tracking.linkActions(workspace, meetings); }
    catch (error) {
      if (error instanceof tracking.TrackingError) fail();
      throw error;
    }
    if (JSON.stringify(linked) !== JSON.stringify(workspace)) fail();
    return JSON.parse(JSON.stringify({
      ...value, schemaVersion: 12, workspace,
      navigation: { ...value.navigation, annualYear: value.schemaVersion < 5 ? null : value.navigation.annualYear,
        meetingId: legacy ? meetingId : value.navigation.meetingId }
    }));
  }

  /** Create an empty snapshot, or explicitly retain the legacy demonstration fixture for qualification. */
  function initialSnapshot({ examples = true } = {}) {
    if (typeof examples !== "boolean") fail();
    return {
      schemaVersion: 12,
      workspace: { ...tracking.initialWorkspace(), seq: examples ? 3 : 0 },
      meeting: {
        outcomes: examples ? [
          { id: "demo-outcome-action", kind: "action", text: "Comparer la sélection et la règle dans le scénario local.", projectId: "demo-envelope" },
          { id: "demo-outcome-decision", kind: "decision", text: "Préciser le résultat attendu avant de consulter les données catalogue.", projectId: "demo-reference" },
          { id: "demo-outcome-note", kind: "note", text: "Conserver les conditions de test avec chaque constat.", projectId: "" }
        ] : []
      },
      drafts: [],
      reports: [],
      navigation: { activeId: projectIds[0], route: "dashboard", section: "steps", investigationView: "evidence", meetingId, annualYear: null }
    };
  }

  /**
   * Rebuild meeting effects from validated outcomes, never trusting renderer-
   * supplied project projections. Caller supplies the immutable fixture projects
   * and the shared meeting workflow. Rebuilding does not append existing effects.
   */
  function materialize(snapshot, fixtureProjects, workflow) {
    const valid = validateSnapshot(snapshot);
    const projects = fixtureProjects.filter(project => projectIds.includes(project.id)).map(project => {
      const next = { ...project };
      delete next.meetingSteps;
      delete next.points;
      return next;
    });
    const presentation = record => {
      const stateLabels = { todo: "À faire", wip: "En cours", ok: "Fait", blocked: "Bloqué" };
      const stepStyles = { todo: "pending", wip: "current", ok: "complete", blocked: "blocked" };
      const next = record.steps.find(step => step.state !== "ok");
      return {
        ...record, localRecord: true, reference: `PV-${String(record.num).padStart(4, "0")}`,
        scope: record.scope === "unknown" ? "Environnement non renseigné" :
          record.scope === "local" ? "Base locale" : "Base globale · lecture prévue",
        family: record.family || "Sans famille", activity: record.activity || "Non précisée",
        status: record.statusMode === "manual" ? { todo: "À faire", wip: "En cours", done: "Terminé" }[record.status] :
          record.status === "done" ? "Terminé" : record.steps.some(step => step.state === "blocked") ? "Bloqué" :
          record.status === "wip" ? "En cours" : "À faire",
        next: record.statusMode === "manual" && record.status === "done" ? "Dossier déclaré terminé" :
          next?.text || (record.steps.length ? "Toutes les étapes sont terminées" : "Définir la première étape"),
        nextNote: record.statusMode === "manual" ?
          `Le statut du dossier est choisi séparément. ${record.steps.filter(step => step.state !== "ok").length} étape(s) restent ouvertes ; aucun traitement XLPro n’est lancé.` :
          record.status === "done" ? "Ajouter ou rouvrir une étape remet le dossier en cours." : "Le statut suit les étapes. Aucun traitement XLPro n’est lancé.",
        steps: record.steps.map(step => [stepStyles[step.state], step.text,
          step.completedOn ? `Réalisation corrigée au ${step.completedOn.split("-").reverse().join("/")}` :
            step.doneAt ? `Terminée le ${new Date(step.doneAt).toLocaleString("fr-FR")}` :
              step.state === "ok" ? step.dashboardSource?.doneAt ? `Réalisation historique : ${step.dashboardSource.doneAt} · heure non renseignée` :
                "Terminée dans la source · date de réalisation non renseignée" : "Suivi local, sans exécution automatique.",
          stateLabels[step.state], step.source?.meetingId, step.id]),
        journal: `Dossier créé le ${record.createdAt.slice(0, 10)}. Dernière modification le ${record.updatedAt.slice(0, 10)}.`,
        points: record.points.map(point => ({ ...point })),
        observations: [], report: ""
      };
    };
    let state = {
      projects: [...projects, ...valid.workspace.projects.map(presentation)],
      meetings: [{ id: meetingId, title: "Point d’intégration XLPro", outcomes: valid.meeting.outcomes },
        ...valid.workspace.meetings.map(({ closedAt, createdAt, updatedAt, ...meeting }) => meeting)]
    };
    const savedMeetings = [{ ...valid.meeting, id: meetingId }, ...valid.workspace.meetings];
    for (const meeting of savedMeetings.filter(entry => entry.closedAt && !entry.dashboardSource)) {
      state = workflow.closeMeeting(state, meeting.id, meeting.closedAt);
    }
    // Replaying contributions is not an edit: retain the canonical metadata and its optional timestamps.
    state.meetings = state.meetings.map(meeting => ({
      ...meeting, ...savedMeetings.find(original => original.id === meeting.id), outcomes: meeting.outcomes
    }));
    state.projects = state.projects.map(project => {
      if (!project.localRecord) return project;
      const points = [...project.points].reverse().sort((a, b) => b.at.localeCompare(a.at));
      return { ...project, meetingSteps: [], points, journal: points[0]?.text || project.journal };
    });
    return state;
  }

  const api = Object.freeze({ validateSnapshot, initialSnapshot, materialize, StateValidationError });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.XLProEvaluationState = api;
}());
