"use strict";

const http = require("node:http");
const { randomUUID } = require("node:crypto");

class AtelierError extends Error {
  constructor(code, message = code) { super(message); this.code = code; }
}
const fail = (code, message) => { throw new AtelierError(code, message); };
const exact = (input, required, optional = []) => input && typeof input === "object" && !Array.isArray(input) &&
  required.every(key => Object.hasOwn(input, key)) &&
  Object.keys(input).every(key => required.includes(key) || optional.includes(key));
const text = (value, limit, empty = false) => typeof value === "string" && value.length <= limit && (empty || Boolean(value.trim()));
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const actions = ["update", "configure", "build", "test", "run", "debug", "logs", "objects"];

/** Validate a user-selected Atelier session descriptor without accepting arbitrary hosts or URLs. */
function sessionAddress(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 4096) fail("INVALID_ATELIER_SESSION");
  let saved;
  try { saved = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) fail("INVALID_ATELIER_SESSION");
    throw error;
  }
  const match = exact(saved, ["url"]) && typeof saved.url === "string" &&
    /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/#([A-Za-z0-9_-]{43})$/.exec(saved.url);
  if (!match || Number(match[1]) > 65535) fail("INVALID_ATELIER_SESSION");
  return { origin: `http://127.0.0.1:${match[1]}`, token: match[2] };
}

/** Bound the operational state used for human decisions; malformed/partial successes are errors. */
function validateAtelierState(value) {
  const assistant = value?.assistant;
  if (!value || typeof value !== "object" || Array.isArray(value) || !assistant ||
      typeof assistant.available !== "boolean" || typeof assistant.busy !== "boolean" ||
      !Array.isArray(assistant.messages) || assistant.messages.length > 40 ||
      assistant.messages.some(message => !["user", "assistant"].includes(message?.role) || !text(message.text, 20000, true)) ||
      !Array.isArray(assistant.requests) || assistant.requests.length > 8 ||
      !Array.isArray(assistant.proposals) || assistant.proposals.length > 100) fail("INVALID_ATELIER_RESPONSE");
  const requests = new Set();
  for (const request of assistant.requests) {
    if (!text(request?.id, 180) || requests.has(request.id) ||
        !["question", "permission", "debugger", "command"].includes(request.kind) ||
        !text(request.title, 1000) || !text(request.details, 24000, true) ||
        !Array.isArray(request.choices) || request.choices.length > 20 ||
        request.choices.some(choice => !text(choice, 500)) || typeof request.allowFreeform !== "boolean") {
      fail("INVALID_ATELIER_RESPONSE");
    }
    requests.add(request.id);
  }
  const proposals = new Set();
  for (const proposal of assistant.proposals) {
    if (!text(proposal?.id, 180) || proposals.has(proposal.id) || !text(proposal.path, 2000) ||
        !text(proposal.reason, 2000) || !text(proposal.diff, 100000)) fail("INVALID_ATELIER_RESPONSE");
    proposals.add(proposal.id);
  }
  if (assistant.study !== null && assistant.study !== undefined &&
      (!text(assistant.study.name, 260) || !digest(assistant.study.sha256))) fail("INVALID_ATELIER_RESPONSE");
  return value;
}

/**
 * Create an ephemeral authenticated loopback client for the existing operational
 * engine. No discovery, history import, proxy, redirects, process launch or retry.
 * The caller owns native confirmations. Credentials never cross the public API.
 */
function createAtelierClient(options = {}) {
  if (!exact(options, [], ["timeout", "maxBytes"])) fail("INVALID_ATELIER_REQUEST");
  const { timeout = 10000, maxBytes = 2 * 1024 * 1024 } = options;
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 60000 ||
      !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 2 * 1024 * 1024) fail("INVALID_ATELIER_REQUEST");
  let connection;
  let busy = false;
  const transport = (address, endpoint, payload, cookie, upload) => new Promise((resolve, reject) => {
    const body = upload ? upload.bytes : payload === undefined ? undefined : Buffer.from(JSON.stringify(payload));
    const request = http.request(`${address.origin}${endpoint}`, {
      method: body ? "POST" : "GET", agent: false,
      headers: {
        Origin: address.origin,
        ...(cookie ? { Cookie: cookie, "X-XLPro-Action": "local" } : {}),
        ...(body ? { "Content-Type": upload ? "application/octet-stream" : "application/json",
          "Content-Length": body.length } : {}),
        ...(upload ? { "X-XLPro-Study-Name": encodeURIComponent(upload.name) } : {})
      }
    }, response => {
      const chunks = [];
      let size = 0;
      response.on("data", chunk => {
        size += chunk.length;
        if (size > maxBytes) response.destroy(new AtelierError("ATELIER_RESPONSE_TOO_LARGE"));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        let value;
        try { value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); }
        catch (error) {
          if (error instanceof SyntaxError || error instanceof TypeError) {
            reject(new AtelierError("INVALID_ATELIER_RESPONSE")); return;
          }
          reject(error); return;
        }
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new AtelierError(response.statusCode === 403 ? "ATELIER_AUTH_REQUIRED" : "ATELIER_REJECTED",
            text(value?.error, 2000) ? value.error : "L’atelier a refusé la demande.")); return;
        }
        resolve({ value, cookies: response.headers["set-cookie"] });
      });
    });
    const deadline = setTimeout(() => request.destroy(new AtelierError("ATELIER_TIMEOUT")), timeout);
    request.on("close", () => clearTimeout(deadline));
    request.setTimeout(timeout, () => request.destroy(new AtelierError("ATELIER_TIMEOUT")));
    request.on("error", error => reject(error instanceof AtelierError ? error :
      new AtelierError("ATELIER_UNAVAILABLE", "L’atelier local ne répond pas. Aucune opération n’est relancée automatiquement.")));
    request.end(body);
  });
  const state = async () => validateAtelierState((await transport(connection, "/api/state", undefined, connection.cookie)).value);
  const locked = async action => {
    if (busy) fail("ATELIER_BUSY");
    busy = true;
    try { return await action(); } finally { busy = false; }
  };
  const requireConnection = identifier => {
    if (!connection || identifier !== connection.id) fail("ATELIER_NOT_CONNECTED");
  };
  const validateRequest = (input, operation, keys, optional = []) => {
    if (!exact(input, ["operation", "connectionId", ...keys], optional) || input.operation !== operation) fail("INVALID_ATELIER_REQUEST");
    requireConnection(input.connectionId);
  };
  const pendingRequest = async input => {
    const current = await state();
    const request = current.assistant.requests.find(request => request.id === input.id);
    if (!request) fail("STALE_ATELIER_DECISION");
    return request;
  };
  return Object.freeze({
    /** Authenticate a selected local descriptor and read state only after the caller's connection approval. */
    connect: bytes => locked(async () => {
      connection = undefined;
      const address = sessionAddress(bytes);
      const result = await transport(address, "/api/session", { token: address.token });
      const cookie = result.cookies?.find(value => /^xlpro_session=[A-Za-z0-9_-]{43};/.test(value))?.split(";")[0];
      if (result.value?.ok !== true || !cookie) fail("INVALID_ATELIER_RESPONSE");
      const candidate = { origin: address.origin, cookie, id: randomUUID() };
      const current = validateAtelierState((await transport(candidate, "/api/state", undefined, cookie)).value);
      connection = candidate;
      return { connectionId: candidate.id, state: current };
    }),
    /** Forget only this connection. The operational engine and its jobs are not stopped. */
    disconnect: identifier => locked(async () => { requireConnection(identifier); connection = undefined; }),
    /** Read bounded current engine state; this does not authorize AI or job execution. */
    refresh: identifier => locked(async () => { requireConnection(identifier); return state(); }),
    /** Obtain the exact current command/permission preview before showing a native approval dialog. */
    approval: input => locked(async () => {
      validateRequest(input, "decide", ["id", "approved"]);
      if (input.approved !== true || !text(input.id, 180)) fail("INVALID_ATELIER_REQUEST");
      const request = await pendingRequest(input);
      if (request.kind === "question") fail("INVALID_ATELIER_REQUEST");
      return request;
    }),
    /** Execute only fixed operational contracts; destructive actions require an independent host confirmation. */
    execute: (input, confirmed = false) => locked(async () => {
      const simple = { interrupt: "/api/chat/interrupt", scan: "/api/scan", clear: "/api/chat/clear",
        restore: "/api/chat/restore", clearStudy: "/api/chat/study/clear" };
      let endpoint, payload;
      if (Object.hasOwn(simple, input?.operation)) {
        validateRequest(input, input.operation, input.operation === "clearStudy" ? ["studySha256"] : []);
        endpoint = simple[input.operation]; payload = {};
        if (["clear", "restore"].includes(input.operation)) {
          if (!confirmed) fail("ATELIER_CONFIRMATION_REQUIRED");
          payload.confirmed = true;
        }
        if (input.operation === "clearStudy") {
          if (!digest(input.studySha256)) fail("INVALID_ATELIER_REQUEST");
          payload.studySha256 = input.studySha256;
        }
      } else if (input?.operation === "send") {
        const flags = ["consent", "allowSources", "allowData", "allowStudy", "agentMode", "includeDiagnostic"];
        validateRequest(input, "send", ["text", ...flags], ["studySha256", "image"]);
        if (!text(input.text, 6000) || flags.some(key => typeof input[key] !== "boolean") || input.consent !== true ||
            (input.agentMode && (!input.allowSources || !input.allowData)) ||
            (input.allowStudy && !digest(input.studySha256)) ||
            (!input.allowStudy && Object.hasOwn(input, "studySha256"))) fail("INVALID_ATELIER_REQUEST");
        if (input.image) {
          const image = input.image;
          if (!exact(image, ["mime", "data"]) || !["image/png", "image/jpeg"].includes(image.mime) ||
              !text(image.data, 2800000) || !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)) fail("INVALID_ATELIER_REQUEST");
          const bytes = Buffer.from(image.data, "base64");
          if (bytes.length > 2 * 1024 * 1024 || bytes.toString("base64") !== image.data ||
              !(image.mime === "image/png" ? bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) :
                bytes.subarray(0, 3).equals(Buffer.from([255,216,255])))) fail("INVALID_ATELIER_REQUEST");
        } else if (Object.hasOwn(input, "image")) fail("INVALID_ATELIER_REQUEST");
        if (input.allowStudy && (await state()).assistant.study?.sha256 !== input.studySha256) fail("STALE_ATELIER_DECISION");
        endpoint = "/api/chat/send";
        const { operation, connectionId, ...body } = input; payload = body;
      } else if (input?.operation === "decide") {
        validateRequest(input, "decide", ["id"], ["approved", "answer"]);
        if (!text(input.id, 180)) fail("INVALID_ATELIER_REQUEST");
        const request = await pendingRequest(input);
        payload = { id: input.id }; endpoint = "/api/chat/decide";
        if (request.kind === "question") {
          if (Object.hasOwn(input, "approved") || !text(input.answer, 6000) ||
              (request.choices.length && !request.allowFreeform && !request.choices.includes(input.answer))) fail("INVALID_ATELIER_REQUEST");
          payload.answer = input.answer;
        } else {
          if (Object.hasOwn(input, "answer") || typeof input.approved !== "boolean") fail("INVALID_ATELIER_REQUEST");
          if (input.approved && !confirmed) fail("ATELIER_CONFIRMATION_REQUIRED");
          payload.approved = input.approved;
        }
      } else if (input?.operation === "apply") {
        validateRequest(input, "apply", ["id"]);
        if (!text(input.id, 180) || !confirmed) fail("ATELIER_CONFIRMATION_REQUIRED");
        if (!(await state()).assistant.proposals.some(proposal => proposal.id === input.id)) fail("STALE_ATELIER_DECISION");
        endpoint = "/api/chat/apply"; payload = { id: input.id, confirmed: true };
      } else if (input?.operation === "job") {
        validateRequest(input, "job", ["action"], ["preview"]);
        if (!actions.includes(input.action) || !confirmed ||
            (["logs", "objects"].includes(input.action) ? !Number.isFinite(input.preview) : Object.hasOwn(input, "preview"))) {
          fail("ATELIER_CONFIRMATION_REQUIRED");
        }
        endpoint = "/api/action"; payload = { action: input.action, confirmed: true,
          ...(Object.hasOwn(input, "preview") ? { preview: input.preview } : {}) };
      } else fail("INVALID_ATELIER_REQUEST");
      const result = (await transport(connection, endpoint, payload, connection.cookie)).value;
      if (result?.ok !== true) fail("INVALID_ATELIER_RESPONSE");
      return { accepted: true };
    }),
    /** Attach a native-picked bounded study to engine memory, never extract or run it. */
    attachStudy: (identifier, name, bytes) => locked(async () => {
      requireConnection(identifier);
      if (!text(name, 260) || /[/\\]/.test(name) || !name.toLowerCase().endsWith(".xl4") ||
          !Buffer.isBuffer(bytes) || !bytes.length || bytes.length > 64 * 1024 * 1024) fail("INVALID_ATELIER_REQUEST");
      const result = (await transport(connection, "/api/chat/study", null, connection.cookie, { name, bytes })).value;
      if (result?.ok !== true) fail("INVALID_ATELIER_RESPONSE");
      return { accepted: true };
    })
  });
}

module.exports = { AtelierError, sessionAddress, validateAtelierState, createAtelierClient };
