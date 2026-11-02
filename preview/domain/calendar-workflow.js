"use strict";

(function exposeCalendarWorkflow() {
  class CalendarError extends Error {
    constructor(code) { super(code); this.code = code; }
  }
  const fail = code => { throw new CalendarError(code); };
  const unescape = value => value.replace(/\\([nN,;\\])/g, (_match, escaped) =>
    escaped === "n" || escaped === "N" ? "\n" : escaped).trim();
  const zones = { "Romance Standard Time": "Europe/Paris", "W. Europe Standard Time": "Europe/Berlin",
    "GMT Standard Time": "Europe/London", "Eastern Standard Time": "America/New_York", UTC: "UTC" };
  const parts = (date, timeZone) => Object.fromEntries(new Intl.DateTimeFormat("en", {
    timeZone, calendar: "gregory", numberingSystem: "latn", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date).map(part => [part.type, part.value]));
  const minute = value => `${value.year}-${value.month}-${value.day}T${value.hour}:${value.minute}`;
  const epoch = values => {
    const date = new Date(0);
    date.setUTCFullYear(Number(values.year), Number(values.month) - 1, Number(values.day));
    date.setUTCHours(Number(values.hour || 0), Number(values.minute || 0), Number(values.second || 0), 0);
    return date.getTime();
  };
  function parseDate(value, parameters, deviceZone) {
    const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value);
    if (!match) fail("INVALID_CALENDAR_DATE");
    const [, year, month, day, hour = "00", mins = "00", second = "00", utc] = match;
    const fields = { year, month, day, hour, minute: mins, second };
    const target = `${year}-${month}-${day}T${hour}:${mins}`;
    if (year === "0000" || second !== "00" || minute(parts(epoch(fields), "UTC")) !== target) fail("INVALID_CALENDAR_DATE");
    const dateOnly = !match[4];
    if (parameters.VALUE && parameters.VALUE !== (dateOnly ? "DATE" : "DATE-TIME")) fail("INVALID_CALENDAR_DATE");
    if (dateOnly) {
      if (parameters.TZID || utc) fail("INVALID_CALENDAR_DATE");
      return { value: target, allDay: true, zone: "date" };
    }
    if (utc && parameters.TZID) fail("INVALID_CALENDAR_DATE");
    if (!utc && !parameters.TZID) return { value: target, allDay: false, zone: "local" };
    let instant = epoch(fields);
    const zone = utc ? "UTC" : zones[parameters.TZID] || parameters.TZID;
    try {
      if (!utc) {
        const offsets = new Set([-86400000, 0, 86400000].map(delta =>
          epoch(parts(instant + delta, zone)) - (instant + delta)));
        const candidates = [...offsets].map(offset => instant - offset)
          .filter(candidate => minute(parts(candidate, zone)) === target);
        if (candidates.length !== 1) fail("AMBIGUOUS_CALENDAR_TIME");
        instant = candidates[0];
      }
      return { value: minute(parts(instant, deviceZone)), allDay: false, zone };
    } catch (error) {
      if (error instanceof RangeError) fail("UNSUPPORTED_CALENDAR_ZONE");
      throw error;
    }
  }
  function split(value, separator) {
    const result = []; let quoted = false, start = 0;
    for (let index = 0; index < value.length; index++) {
      if (value[index] === '"' && value[index - 1] !== "\\") quoted = !quoted;
      if (!quoted && value[index] === separator) { result.push(value.slice(start, index)); start = index + 1; }
    }
    if (quoted) fail("INVALID_CALENDAR");
    result.push(value.slice(start)); return result;
  }
  function property(line) {
    let quoted = false, boundary = -1;
    for (let index = 0; index < line.length; index++) {
      if (line[index] === '"' && line[index - 1] !== "\\") quoted = !quoted;
      if (!quoted && line[index] === ":") { boundary = index; break; }
    }
    if (boundary < 1) fail("INVALID_CALENDAR");
    const [name, ...raw] = split(line.slice(0, boundary), ";"), parameters = {};
    for (const parameter of raw) {
      const equals = parameter.indexOf("=");
      if (equals < 1) fail("INVALID_CALENDAR");
      const key = parameter.slice(0, equals).toUpperCase();
      if (Object.hasOwn(parameters, key)) fail("INVALID_CALENDAR");
      parameters[key] = parameter.slice(equals + 1).replace(/^"(.*)"$/, "$1");
    }
    return { name: name.toUpperCase(), parameters, value: line.slice(boundary + 1) };
  }
  /** File import, not a calendar connection. Unsupported recurrence is never silently flattened. */
  function parseCalendar(raw, deviceZone) {
    if (typeof raw !== "string" || raw.length > 1048576 || raw.includes("\0")) fail("INVALID_CALENDAR");
    try { parts(0, deviceZone); } catch { fail("UNSUPPORTED_CALENDAR_ZONE"); }
    const lines = raw.replace(/^\uFEFF/, "").replace(/\r?\n[ \t]/g, "").split(/\r?\n/);
    const stack = [], events = [], uids = new Set();
    let event = null, calendars = 0;
    for (const line of lines) {
      if (!line) continue;
      const item = property(line);
      if (item.name === "BEGIN") {
        if (item.value === "VCALENDAR") {
          if (stack.length || ++calendars !== 1) fail("INVALID_CALENDAR");
        } else if (!stack.length) fail("INVALID_CALENDAR");
        if (item.value === "VEVENT") {
          if (stack.at(-1) !== "VCALENDAR" || event) fail("INVALID_CALENDAR");
          event = { attendees: [] };
        }
        stack.push(item.value);
        if (stack.length > 8) fail("INVALID_CALENDAR");
        continue;
      }
      if (item.name === "END") {
        if (stack.pop() !== item.value) fail("INVALID_CALENDAR");
        if (item.value === "VEVENT") {
          if (!event.start || !event.title?.trim() || (event.end && event.end.value < event.start.value) ||
              (event.end && event.end.allDay !== event.start.allDay)) fail("INVALID_CALENDAR_EVENT");
          const uid = event.uid?.trim();
          if (uid && uids.has(uid)) fail("DUPLICATE_CALENDAR_UID");
          if (uid) uids.add(uid);
          const context = { start: event.start.value, end: (event.end || event.start).value,
            location: event.location || "", attendees: [...new Set(event.attendees)],
            projectIds: [], agendaExtra: event.description || "",
            notes: `Import ICS. Fuseau source : ${event.start.zone}. Fuseau de conversion : ${deviceZone}.${event.start.allDay ? " Journée entière ; date de fin exclusive." : ""}`,
            ...(uid ? { icsUid: uid } : {}) };
          if (event.title.length > 160 || context.location.length > 160 || context.agendaExtra.length > 4000 ||
              context.attendees.length > 100 || context.attendees.some(name => name.length > 160) ||
              (uid && uid.length > 512)) fail("CALENDAR_FIELD_TOO_LONG");
          events.push({ title: event.title, context, zone: event.start.zone, allDay: event.start.allDay });
          if (events.length > 500) fail("CALENDAR_TOO_LARGE");
          event = null;
        }
        continue;
      }
      if (!stack.length) fail("INVALID_CALENDAR");
      if (stack.at(-1) !== "VEVENT") continue;
      const key = item.name, value = unescape(item.value);
      if (["RRULE", "RDATE", "EXDATE", "RECURRENCE-ID"].includes(key)) fail("CALENDAR_RECURRENCE_UNSUPPORTED");
      if (key === "STATUS" && value === "CANCELLED") fail("CALENDAR_CANCELLED_EVENT");
      if (key === "ATTENDEE" || key === "ORGANIZER") {
        event.attendees.push(unescape(item.parameters.CN || value.replace(/^mailto:/i, "")));
      } else {
        const field = { SUMMARY: "title", DESCRIPTION: "description", LOCATION: "location",
          UID: "uid", DTSTART: "start", DTEND: "end" }[key];
        if (!field) continue;
        if (Object.hasOwn(event, field)) fail("INVALID_CALENDAR_EVENT");
        event[field] = ["start", "end"].includes(field) ? parseDate(value, item.parameters, deviceZone) : value;
      }
    }
    if (stack.length || event || calendars !== 1 || !events.length) fail("INVALID_CALENDAR");
    return events;
  }
  function addMeetings(workspace, events, ids, now, tracking) {
    if (!Array.isArray(events) || !events.length || events.length !== ids.length) fail("INVALID_CALENDAR_SELECTION");
    const existing = new Set(workspace.meetings.map(meeting => meeting.context?.icsUid).filter(Boolean));
    let next = tracking.validateWorkspace(workspace);
    for (let index = 0; index < events.length; index++) {
      const event = events[index];
      if (event.context?.icsUid && existing.has(event.context.icsUid)) fail("CALENDAR_ALREADY_IMPORTED");
      next = tracking.createMeeting(next, event.title, ids[index], now);
      next = tracking.updateMeetingDetails(next, ids[index], event.title, event.context, now);
      if (event.context?.icsUid) existing.add(event.context.icsUid);
    }
    return tracking.validateWorkspace(next);
  }
  const api = Object.freeze({ CalendarError, parseCalendar, addMeetings });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.XLProCalendarWorkflow = api;
}());
