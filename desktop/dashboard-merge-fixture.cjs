"use strict";

const at = "2024-01-02T10:00:00.000Z";
const later = "2025-01-02T10:00:00.000Z";
function mergeFixture() {
  const project = (id, num, status) => ({
    id, num, name: `Dossier ${num} - exemple de migration`, description: "Synthetic approved test",
    status, priority: 2, start: "", due: "", createdAt: at, updatedAt: later, steps: [],
    points: [], items: [], notes: "  Exact notes\r\nSecond line  "
  });
  const first = project("original-one", 1, "done");
  first.familyId = "family"; first.goalId = "goal";
  first.points.push({ id: "point", date: at, kind: "decision", text: "  Exact decision\r\nSecond line  ", by: "" });
  first.items.push({ id: "item", type: "bug", title: "Known state", state: "done", ref: "  REF\r\n42  ", createdAt: at });
  return {
    version: 1, seq: 5, projects: [first, project("original-four", 4, "wip"), project("original-five", 5, "todo")],
    meetings: [], families: [{ id: "family", name: "Migration - exemple" }],
    goals: [{ id: "goal", name: "Objectif - exemple", year: 2026, target: 3 }]
  };
}

function historicalFixture() {
  const raw = mergeFixture();
  raw.projects[0].steps = [
    { id: "undated", text: "  Known completion, unknown date  ", state: "ok", year: 2024 },
    { id: "day-only", text: "Historic calendar day", state: "ok", doneAt: "2023-12-31", familyId: "" },
    { id: "historic-time", text: "Historic UTC timestamp", state: "ok", doneAt: "2023-12-30T23:30:00.000Z", year: 2023 },
    { id: "open-step", text: "  Source action without invented correspondence  ", state: "todo", year: 2025 }
  ];
  raw.meetings.push({ id: "old-meeting", title: "Historical source minutes", start: "2024-01-02T09:00", end: "2024-01-02T10:00",
    location: "Synthetic only", attendees: ["Declared author"], projectIds: ["original-one"],
    agendaExtra: "  Exact agenda\r\n  ", notes: "  Exact meeting notes\r\n  ", createdAt: at, updatedAt: later, closedAt: later,
    outcomes: [{ id: "old-action", kind: "action", text: raw.projects[0].steps[3].text,
      projectId: "original-one", by: "", pushedAt: at }], icsUid: "inert-source-uid" });
  raw.projects[0].points[0].meetingId = "old-meeting";
  return raw;
}

module.exports = { mergeFixture, historicalFixture, at, later };
