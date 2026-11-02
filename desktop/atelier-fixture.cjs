"use strict";

const http = require("node:http");
const { once } = require("node:events");

/** Start an owned synthetic operational engine; never discover or contact an installed Atelier. */
async function atelierFixture() {
  const token = "T".repeat(43), cookie = "C".repeat(43);
  const state = {
    assistant: { available: true, authenticated: true, busy: false, error: null, messages: [],
      requests: [], proposals: [], study: null, canRestore: false, activity: [] },
    job: null, output: [], repositories: null, repositoryError: null,
    application: { running: false }, environment: { profileVerified: false, debuggerVerified: false },
    runtime: null, storage: null, storageBusy: false
  };
  const calls = [];
  const delays = {};
  let origin;
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const session = request.url === "/api/session";
    if (request.headers.host !== new URL(origin).host ||
        (request.method === "POST" && request.headers.origin !== origin) ||
        (!session && request.headers.cookie !== `xlpro_session=${cookie}`) ||
        (!session && request.method === "POST" && request.headers["x-xlpro-action"] !== "local")) {
      response.writeHead(403, { "Content-Type": "application/json" }); response.end('{"error":"Authentication required"}'); return;
    }
    let payload;
    if (request.headers["content-type"] === "application/json") payload = JSON.parse(bytes.toString("utf8"));
    if (session && payload?.token !== token) {
      response.writeHead(403, { "Content-Type": "application/json" }); response.end('{"error":"Invalid token"}'); return;
    }
    calls.push({ endpoint: request.url, payload, bytes, headers: request.headers });
    if (delays[request.url]) await new Promise(resolve => setTimeout(resolve, delays[request.url]));
    response.writeHead(200, { "Content-Type": "application/json",
      ...(session ? { "Set-Cookie": `xlpro_session=${cookie}; HttpOnly; SameSite=Strict; Path=/` } : {}) });
    if (request.url === "/api/state") response.end(JSON.stringify(state));
    else {
      if (request.url === "/api/chat/send") {
        state.assistant.messages.push({ role: "user", text: payload.text }, { role: "assistant", text: "Synthetic observed evidence; no real XLPro runtime was contacted." });
      }
      if (request.url === "/api/chat/decide") state.assistant.requests = state.assistant.requests.filter(row => row.id !== payload.id);
      if (request.url === "/api/chat/study") {
        state.assistant.study = { name: decodeURIComponent(request.headers["x-xlpro-study-name"]), sha256: "a".repeat(64), bytes: bytes.length };
      }
      response.end('{"ok":true}');
    }
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
  return { state, calls, delays, descriptor: Buffer.from(JSON.stringify({ url: `${origin}/#${token}` })),
    close: () => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) };
}
module.exports = { atelierFixture };
