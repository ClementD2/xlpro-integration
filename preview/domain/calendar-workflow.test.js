"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const calendar = require("./calendar-workflow.js");
const tracking = require("./tracking-workflow.js");
const file = body => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\n${body}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
const date = "2026-10-30T12:00:00.000Z";
test("Outlook UTC, quoted names, unfolding and escaped descriptions retain their content", () => {
  const result = calendar.parseCalendar(file('UID:unique\r\nSUMMARY:Projet\r\nDTSTART:20261030T090000Z\r\nDTEND:20261030T100000Z\r\nATTENDEE;CN="Nom: prénom":mailto:synthetic@example.invalid\r\nDESCRIPTION:Première ligne\\nSuite\\, avec\r\n  pliage'), "Europe/Paris");
  assert.equal(result[0].context.start, "2026-10-30T10:00");
  assert.equal(result[0].context.end, "2026-10-30T11:00");
  assert.equal(result[0].context.agendaExtra, "Première ligne\nSuite, avec pliage");
  assert.deepEqual(result[0].context.attendees, ["Nom: prénom"]);
  assert.equal(result[0].context.icsUid, "unique");
  assert.equal(calendar.parseCalendar(file(String.raw`SUMMARY:Literal\\name
DTSTART:20261030T090000
DESCRIPTION:Literal\\n and line\nnext`), "UTC")[0].context.agendaExtra, "Literal\\n and line\nnext");
});
test("Windows zones convert; floating and all-day dates remain civil; DST ambiguity refuses guessing", () => {
  const paris = calendar.parseCalendar(file("SUMMARY:Meeting\r\nDTSTART;TZID=Romance Standard Time:20260701T100000"), "UTC");
  assert.equal(paris[0].context.start, "2026-07-01T08:00");
  assert.equal(calendar.parseCalendar(file("SUMMARY:Day\r\nDTSTART;VALUE=DATE:20261030\r\nDTEND;VALUE=DATE:20261031"), "UTC")[0].context.end, "2026-10-31T00:00");
  assert.equal(calendar.parseCalendar(file("SUMMARY:Local\r\nDTSTART:20261030T090000"), "America/New_York")[0].context.start, "2026-10-30T09:00");
  for (const value of ["20260329T023000", "20261025T023000"]) {
    assert.throws(() => calendar.parseCalendar(file(`SUMMARY:DST\r\nDTSTART;TZID=Europe/Paris:${value}`), "UTC"), { code: "AMBIGUOUS_CALENDAR_TIME" });
  }
});
test("invalid dates, truncating fields, recurrence and unknown zones fail explicitly", () => {
  for (const body of ["SUMMARY:X\r\nDTSTART:20260230T090000Z",
    "SUMMARY:X\r\nDTSTART:20261030T256000", "SUMMARY:X\r\nDTSTART:20261030T090001",
    "SUMMARY:X\r\nDTSTART:20261030T090000\r\nRRULE:FREQ=WEEKLY",
    "SUMMARY:X\r\nDTSTART;TZID=Unknown/Unknown:20261030T090000",
    `SUMMARY:${"x".repeat(161)}\r\nDTSTART:20261030T090000`]) {
    assert.throws(() => calendar.parseCalendar(file(body), "UTC"), calendar.CalendarError);
  }
});
test("calendar transfer is atomic, UID-guarded and creates no dossier contribution", () => {
  const original = tracking.initialWorkspace();
  const events = calendar.parseCalendar(file("UID:one\r\nSUMMARY:Imported\r\nDTSTART:20261030T090000Z"), "UTC");
  const next = calendar.addMeetings(original, events, ["synthetic:meeting"], date, tracking);
  assert.equal(original.meetings.length, 0);
  assert.equal(next.meetings.length, 1);
  assert.deepEqual(next.meetings[0].outcomes, []);
  assert.deepEqual(next.projects, []);
  assert.throws(() => calendar.addMeetings(next, events, ["synthetic:second"], date, tracking), { code: "CALENDAR_ALREADY_IMPORTED" });
  assert.equal(next.meetings.length, 1);
});
