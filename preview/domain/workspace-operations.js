"use strict";

(function exposeWorkspaceOperations() {
  const tracking = typeof module !== "undefined" && module.exports ? require("./tracking-workflow.js") : globalThis.XLProTrackingWorkflow;
  const fail = code => { throw new tracking.TrackingError(code); };
  const reference = project => `PV-${String(project.num).padStart(4, "0")}`;
  const labels = { todo: "À faire", wip: "En cours", done: "Terminé", action: "Action",
    decision: "Décision", blocage: "Blocage", note: "Note", fait: "Fait" };

  function moveProject(workspace, projectId, status, beforeId, now) {
    let next = tracking.updateProjectStatus(workspace, projectId, { mode: "manual", status }, now);
    if (workspace.projects.find(project => project.id === projectId).status === status) next = structuredClone(workspace);
    if (beforeId === projectId) return next;
    const moving = next.projects.find(project => project.id === projectId);
    const rest = next.projects.filter(project => project.id !== projectId);
    const index = beforeId ? rest.findIndex(project => project.id === beforeId && project.status === status) : -1;
    if (beforeId && index < 0) fail("INVALID_PROJECT_POSITION");
    const position = index < 0 ? rest.reduce((last, project, offset) => project.status === status ? offset + 1 : last, rest.length) : index;
    rest.splice(position, 0, moving);
    return tracking.validateWorkspace({ ...next, projects: rest });
  }
  function agenda(workspace, meetingId, today) {
    const meeting = workspace.meetings.find(entry => entry.id === meetingId);
    if (!meeting) fail("MISSING_MEETING");
    const planning = tracking.planWorkspace(workspace, today);
    return (meeting.context?.projectIds || []).map(id => workspace.projects.find(project => project.id === id)).filter(Boolean).map(project => {
      const row = planning.find(entry => entry.id === project.id);
      const lines = [`Avancement : ${project.steps.filter(step => step.state === "ok").length}/${project.steps.length} étapes · ${labels[project.status]}`];
      for (const step of project.steps.filter(step => step.state === "blocked")) lines.push(`Débloquer : ${step.text}`);
      if (row.group === "overdue") lines.push(`Échéance dépassée : ${project.due}`);
      const next = project.steps.find(step => step.state === "wip") || project.steps.find(step => step.state === "todo");
      if (next) lines.push(`Prochaine étape : ${next.text}`);
      for (const item of project.items.filter(item => item.state !== "done").slice(0, 5)) {
        lines.push(`${item.type === "bug" ? "Anomalie" : "Évolution"} : ${item.ref ? `${item.ref} · ` : ""}${item.title}`);
      }
      const previous = workspace.meetings.filter(entry => entry.id !== meetingId && entry.context?.start &&
        meeting.context?.start && entry.context.start < meeting.context.start && entry.context.projectIds.includes(project.id))
        .sort((a, b) => b.context.start.localeCompare(a.context.start))[0];
      const since = previous?.closedAt || null;
      for (const point of [...project.points].sort((a, b) => b.at.localeCompare(a.at))
        .filter(point => point.meetingId !== meetingId && point.kind !== "note" && (!since || point.at >= since)).slice(0, 4)) {
        lines.push(`${labels[point.kind]} ${since ? "depuis la précédente clôture" : "récent"} : ${point.text}`);
      }
      return { id: project.id, reference: reference(project), title: project.title, lines };
    });
  }
  function meetingText(workspace, meetingId, mode, today) {
    const meeting = workspace.meetings.find(entry => entry.id === meetingId);
    if (!meeting || !["agenda", "minutes"].includes(mode)) fail("MISSING_MEETING");
    const context = meeting.context;
    const header = `${mode === "agenda" ? "Ordre du jour actualisé" : "Compte rendu"} · ${meeting.title}`;
    const facts = context ? `\nDébut indiqué : ${context.start || "non renseigné"}\nFin indiquée : ${context.end || "non renseignée"}\nLieu : ${context.location || "non renseigné"}\nParticipants indiqués : ${context.attendees.join(", ") || "non renseignés"}` : "";
    if (mode === "agenda") return `${header}${facts}\n\n${agenda(workspace, meetingId, today).map(block =>
      `${block.reference} · ${block.title}\n${block.lines.map(line => `- ${line}`).join("\n")}`).join("\n\n")}${context?.agendaExtra ? `\n\nComplément\n${context.agendaExtra}` : ""}`;
    return `${header}${facts}\n${meeting.dashboardSource ? "\nArchive source ; aucune ancienne transmission rejouée." : meeting.closedAt ? `\nClôture enregistrée : ${meeting.closedAt}` : "\nBrouillon non clôturé."}\n\n${meeting.outcomes.map(outcome => {
      const project = workspace.projects.find(entry => entry.id === outcome.projectId);
      return `[${labels[outcome.kind]} · ${project ? `${reference(project)} ${project.title}` : outcome.projectId ? outcome.projectId : "Général"}] ${outcome.text}${outcome.by ? `\nAuteur indiqué : ${outcome.by}` : ""}`;
    }).join("\n\n")}${context?.notes ? `\n\nNotes\n${context.notes}` : ""}`;
  }
  function followUp(workspace, meetingId, newId, now) {
    const previous = workspace.meetings.find(entry => entry.id === meetingId);
    if (!previous) fail("MISSING_MEETING");
    let next = tracking.createMeeting(workspace, previous.title, newId, now);
    const context = previous.context ? { ...previous.context, start: "", end: "",
      notes: `Suite de la réunion ${previous.id}. Repères copiés à vérifier ; aucun ancien élément ni effet retransmis.` } :
      { start: "", end: "", location: "", attendees: [], projectIds: [], agendaExtra: "",
        notes: `Suite de la réunion ${previous.id}. Aucun ancien élément ni effet retransmis.` };
    delete context.icsUid;
    return tracking.updateMeetingDetails(next, newId, previous.title, context, now);
  }
  function remove(workspace, kind, projectId, entityId, now) {
    const next = tracking.validateWorkspace(workspace);
    if (!["project", "step", "point", "item", "meeting"].includes(kind)) fail("INVALID_REMOVAL");
    const project = next.projects.find(entry => entry.id === projectId);
    const collection = kind === "project" ? next.projects : kind === "meeting" ? next.meetings :
      project?.[{ step: "steps", point: "points", item: "items" }[kind]];
    const index = collection?.findIndex(entry => entry.id === entityId);
    if (index === undefined || index < 0) fail("INVALID_REMOVAL");
    const record = collection[index];
    if (kind === "meeting" && (record.closedAt || record.dashboardSource)) fail("LINKED_RECORD");
    if (kind === "project" && (next.meetings.some(meeting => meeting.context?.projectIds.includes(entityId) ||
      meeting.outcomes.some(outcome => outcome.projectId === entityId)) ||
      record.steps.some(step => step.source || step.meetingId) || record.points.some(point => point.meetingId))) fail("LINKED_RECORD");
    if ((kind === "step" || kind === "point") && (record.source || record.meetingId)) fail("LINKED_RECORD");
    collection.splice(index, 1);
    if (project && !["project", "meeting"].includes(kind)) {
      if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
      project.updatedAt = now;
      if (kind === "step" && project.statusMode !== "manual") {
        const status = project.steps.length && project.steps.every(step => step.state === "ok") ? "done" :
          project.status === "todo" && project.steps.every(step => step.state === "todo") ? "todo" : "wip";
        project.status = status;
        if (status === "done") project.closedAt = project.closedAt || now;
        else delete project.closedAt;
      }
    }
    return { workspace: tracking.validateWorkspace(next), removed: { kind, projectId, record, index } };
  }
  function restore(workspace, removed, now) {
    const next = tracking.validateWorkspace(workspace);
    const { kind, projectId, record, index } = removed;
    const project = next.projects.find(entry => entry.id === projectId);
    const collection = kind === "project" ? next.projects : kind === "meeting" ? next.meetings :
      project?.[{ step: "steps", point: "points", item: "items" }[kind]];
    if (!collection || collection.some(entry => entry.id === record.id)) fail("INVALID_REMOVAL");
    collection.splice(Math.min(index, collection.length), 0, structuredClone(record));
    if (project && !["project", "meeting"].includes(kind)) {
      if (now < project.updatedAt) fail("INVALID_TIMESTAMP");
      project.updatedAt = now;
      if (kind === "step" && project.statusMode !== "manual") {
        project.status = project.steps.every(step => step.state === "ok") ? "done" :
          project.status === "todo" && project.steps.every(step => step.state === "todo") ? "todo" : "wip";
        if (project.status === "done") project.closedAt = project.closedAt || now;
        else delete project.closedAt;
      }
      if (kind === "point" && project.statusMode !== "manual" && project.status === "todo") project.status = "wip";
    }
    return tracking.validateWorkspace(next);
  }
  const api = Object.freeze({ moveProject, agenda, meetingText, followUp, remove, restore });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.XLProWorkspaceOperations = api;
}());
