"use strict";

(function exposeMeetingWorkflow() {
  class MeetingWorkflowError extends Error {
    constructor(code) {
      super(code);
      this.name = "MeetingWorkflowError";
      this.code = code;
    }
  }

  /**
   * Plan a local meeting's effects without mutating state.
   * State contains projects and meetings; outcomes use stable IDs and an optional
   * projectId. General outcomes remain in the minutes, not in a dossier.
   * Throws MeetingWorkflowError for invalid outcomes or broken project links.
   * This contract is not the incumbent application's storage format.
   */
  function previewClose(state, meetingId) {
    const meeting = state.meetings.find(entry => entry.id === meetingId);
    if (!meeting) throw new MeetingWorkflowError("MISSING_MEETING");
    if (meeting.dashboardSource) throw new MeetingWorkflowError("MEETING_ARCHIVED");
    if (meeting.closedAt) return [];
    if (!Array.isArray(meeting.outcomes) || !meeting.outcomes.length) {
      throw new MeetingWorkflowError("EMPTY_MEETING");
    }
    const seen = new Set();
    return meeting.outcomes.map(outcome => {
      if (typeof outcome.id !== "string" || !outcome.id || seen.has(outcome.id)) {
        throw new MeetingWorkflowError("INVALID_OUTCOME_ID");
      }
      seen.add(outcome.id);
      if (!["action", "decision", "blocage", "note"].includes(outcome.kind)) {
        throw new MeetingWorkflowError("INVALID_KIND");
      }
      if (typeof outcome.text !== "string" || !outcome.text.trim() || outcome.text.length > 2000) {
        throw new MeetingWorkflowError("INVALID_TEXT");
      }
      if (typeof outcome.projectId !== "string") {
        throw new MeetingWorkflowError("UNKNOWN_PROJECT");
      }
      if (Object.hasOwn(outcome, "by") && (typeof outcome.by !== "string" || outcome.by.length > 160)) {
        throw new MeetingWorkflowError("INVALID_AUTHOR");
      }
      if (outcome.projectId && !state.projects.some(project => project.id === outcome.projectId)) {
        throw new MeetingWorkflowError("UNKNOWN_PROJECT");
      }
      return {
        outcomeId: outcome.id,
        projectId: outcome.projectId,
        kind: outcome.kind,
        text: outcome.text.trim(),
        ...(Object.hasOwn(outcome, "by") ? { by: outcome.by } : {}),
        effect: outcome.pushedAt ? "already-linked" : !outcome.projectId ? "minutes" : outcome.kind === "action" ? "step" : "point"
      };
    });
  }

  /**
   * Return a new preview state with all planned effects applied together.
   * Actions become meetingSteps; other linked outcomes become journal points.
   * Each contribution retains meetingId/outcomeId and an explicit ISO timestamp.
   * Already-closed meetings return the same state; pushed outcomes never repeat.
   * Throws MeetingWorkflowError before any state change if validation fails.
   */
  function closeMeeting(state, meetingId, now) {
    const plan = previewClose(state, meetingId);
    const meeting = state.meetings.find(entry => entry.id === meetingId);
    if (meeting.closedAt) return state;
    if (typeof now !== "string" || !Number.isFinite(Date.parse(now)) ||
        (meeting.createdAt && Date.parse(now) < Date.parse(meeting.updatedAt ?? meeting.createdAt))) {
      throw new MeetingWorkflowError("INVALID_TIMESTAMP");
    }
    const contributions = plan.filter(entry => entry.effect === "step" || entry.effect === "point");
    for (const project of state.projects) {
      if (contributions.some(entry => entry.projectId === project.id) &&
          ((project.meetingSteps !== undefined && !Array.isArray(project.meetingSteps)) ||
           (project.points !== undefined && !Array.isArray(project.points)))) {
        throw new MeetingWorkflowError("INVALID_PROJECT_COLLECTION");
      }
    }
    return {
      ...state,
      projects: state.projects.map(project => {
        const additions = contributions.filter(entry => entry.projectId === project.id);
        if (!additions.length) return project;
        const next = { ...project, meetingSteps: [...(project.meetingSteps || [])], points: [...(project.points || [])] };
        for (const entry of additions) {
          const contribution = { outcomeId: entry.outcomeId, meetingId, kind: entry.kind, text: entry.text, at: now,
            ...(Object.hasOwn(entry, "by") ? { by: entry.by } : {}) };
          next[entry.effect === "step" ? "meetingSteps" : "points"].push(contribution);
        }
        return next;
      }),
      meetings: state.meetings.map(entry => entry.id !== meetingId ? entry : {
        ...entry,
        closedAt: now,
        ...(entry.createdAt ? { updatedAt: now } : {}),
        outcomes: entry.outcomes.map(outcome => contributions.some(item => item.outcomeId === outcome.id) ?
          { ...outcome, pushedAt: now } : outcome)
      })
    };
  }

  const api = Object.freeze({ MeetingWorkflowError, previewClose, closeMeeting });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.XLProMeetingWorkflow = api;
}());
