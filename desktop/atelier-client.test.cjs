"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const { sessionAddress, createAtelierClient, validateAtelierState } = require("./atelier-client.cjs");
const { atelierFixture } = require("./atelier-fixture.cjs");
const code = expected => error => error.code === expected;
const send = connectionId => ({ operation: "send", connectionId, text: "Synthetic investigation",
  consent: true, allowSources: false, allowData: false, allowStudy: false, agentMode: false, includeDiagnostic: false });
const question = { id: "question-1", kind: "question", title: "Expected result?", details: "", choices: ["A", "B"], allowFreeform: false };
const command = { id: "command-1", kind: "command", title: "Synthetic command", details: "Write-Output 'synthetic'", choices: [], allowFreeform: false };

test("transport limits cannot become unbounded through malformed or unsupported options", () => {
  for (const options of [null, [], { timeout: Infinity }, { timeout: 0 }, { timeout: 60001 },
    { maxBytes: NaN }, { maxBytes: 0 }, { maxBytes: 2097153 }, { proxy: "untrusted" }]) {
    assert.throws(() => createAtelierClient(options), code("INVALID_ATELIER_REQUEST"));
  }
});

test("session descriptors accept only exact canonical literal-loopback origins and never arbitrary paths, credentials or hosts", () => {
  assert.equal(sessionAddress(Buffer.from(JSON.stringify({ url: `http://127.0.0.1:49152/#${"x".repeat(43)}` }))).origin,
    "http://127.0.0.1:49152");
  for (const url of ["https://127.0.0.1:1234/", "http://localhost:1234/", "http://127.0.0.1:65536/",
    "http://127.0.0.1:1234/x", "http://127.0.0.1:01234/", "http://127.0.0.1:1234/?x=1",
    "http://127.0.0.1:1234@remote.test/", "http://[::1]:1234/", "http://127.0.0.2:1234/"]) {
    assert.throws(() => sessionAddress(Buffer.from(JSON.stringify({ url: `${url}#${"x".repeat(43)}` }))), code("INVALID_ATELIER_SESSION"));
  }
  for (const input of [Buffer.from("{"), Buffer.alloc(4097), Buffer.from('{"url":42}'), Buffer.from('{"url":"x","extra":true}')]) {
    assert.throws(() => sessionAddress(input), code("INVALID_ATELIER_SESSION"));
  }
});

test("authenticated connection is ephemeral, reads only state, hides all credentials and never retries after disconnect", async () => {
  const engine = await atelierFixture();
  try {
    const client = createAtelierClient();
    const result = await client.connect(engine.descriptor);
    assert.deepEqual(engine.calls.map(row => row.endpoint), ["/api/session", "/api/state"]);
    assert.ok(!JSON.stringify(result).includes("T".repeat(43)));
    assert.ok(!JSON.stringify(result).includes("C".repeat(43)));
    assert.deepEqual(await client.refresh(result.connectionId), engine.state);
    await client.disconnect(result.connectionId);
    await assert.rejects(client.refresh(result.connectionId), code("ATELIER_NOT_CONNECTED"));
    await assert.rejects(client.execute(send(result.connectionId)), code("ATELIER_NOT_CONNECTED"));
  } finally { await engine.close(); }
});

test("per-send consent is strict; agent mode cannot silently acquire unselected source/catalogue access", async () => {
  const engine = await atelierFixture();
  try {
    const client = createAtelierClient(), { connectionId } = await client.connect(engine.descriptor);
    const request = send(connectionId);
    for (const input of [{ ...request, consent: "true" }, { ...request, consent: false },
      { ...request, agentMode: true }, { ...request, allowSources: 1 }, { ...request, path: "/api/shutdown" },
      { ...request, text: "x".repeat(6001) }, { ...request, allowStudy: true, studySha256: "a".repeat(64) }]) {
      await assert.rejects(client.execute(input));
    }
    assert.equal(engine.calls.filter(row => row.endpoint === "/api/chat/send").length, 0);
    await client.execute(request);
    const { operation, connectionId: identifier, ...expected } = request;
    assert.deepEqual(engine.calls.at(-1).payload, expected);
  } finally { await engine.close(); }
});

test("human approvals are single current requests, strict booleans and separately host-confirmed; questions preserve exact choices", async () => {
  const engine = await atelierFixture();
  try {
    const client = createAtelierClient(), { connectionId } = await client.connect(engine.descriptor);
    engine.state.assistant.requests = [structuredClone(command), structuredClone(question)];
    const approval = { operation: "decide", connectionId, id: command.id, approved: true };
    assert.deepEqual(await client.approval(approval), command);
    await assert.rejects(client.execute(approval), code("ATELIER_CONFIRMATION_REQUIRED"));
    await assert.rejects(client.execute({ ...approval, approved: "true" }, true), code("INVALID_ATELIER_REQUEST"));
    await client.execute(approval, true);
    await assert.rejects(client.execute(approval, true), code("STALE_ATELIER_DECISION"));
    await assert.rejects(client.execute({ operation: "decide", connectionId, id: question.id, answer: "C" }), code("INVALID_ATELIER_REQUEST"));
    await client.execute({ operation: "decide", connectionId, id: question.id, answer: "B" });
    assert.deepEqual(engine.calls.at(-1).payload, { id: question.id, answer: "B" });
  } finally { await engine.close(); }
});

test("fixed jobs, source proposals, history clearing and restore require explicit host confirmation without arbitrary URLs or shell commands", async () => {
  const engine = await atelierFixture();
  try {
    const client = createAtelierClient(), { connectionId } = await client.connect(engine.descriptor);
    for (const action of ["build", "test", "run", "configure", "update", "debug"]) {
      await assert.rejects(client.execute({ operation: "job", connectionId, action }), code("ATELIER_CONFIRMATION_REQUIRED"));
      await client.execute({ operation: "job", connectionId, action }, true);
      assert.equal(engine.calls.at(-1).endpoint, "/api/action");
    }
    await assert.rejects(client.execute({ operation: "job", connectionId, action: "powershell", command: "anything" }, true));
    await assert.rejects(client.execute({ operation: "job", connectionId, action: "logs" }, true));
    await client.execute({ operation: "job", connectionId, action: "logs", preview: 42 }, true);
    engine.state.assistant.proposals = [{ id: "proposal", path: "Sources\\sample.cpp", reason: "Synthetic only", diff: "-old\n+new" }];
    await client.execute({ operation: "apply", connectionId, id: "proposal" }, true);
    await assert.rejects(client.execute({ operation: "apply", connectionId, id: "missing" }, true), code("STALE_ATELIER_DECISION"));
    for (const operation of ["clear", "restore"]) {
      await assert.rejects(client.execute({ operation, connectionId }), code("ATELIER_CONFIRMATION_REQUIRED"));
      await client.execute({ operation, connectionId }, true);
    }
    await client.execute({ operation: "interrupt", connectionId });
    await client.execute({ operation: "scan", connectionId });
    await assert.rejects(client.execute({ operation: "shutdown", connectionId }, true), code("INVALID_ATELIER_REQUEST"));
  } finally { await engine.close(); }
});

test("study bytes stay native; per-send study consent is bound to the currently attached digest and image signatures are verified", async () => {
  const engine = await atelierFixture();
  try {
    const client = createAtelierClient(), { connectionId } = await client.connect(engine.descriptor);
    await assert.rejects(client.attachStudy(connectionId, "..\\other.xl4", Buffer.from("x")), code("INVALID_ATELIER_REQUEST"));
    await client.attachStudy(connectionId, "synthetic.xl4", Buffer.from("Synthetic test bytes; fixture engine only"));
    assert.equal(engine.calls.at(-1).headers["content-type"], "application/octet-stream");
    const input = { ...send(connectionId), allowStudy: true, studySha256: "a".repeat(64) };
    await client.execute(input);
    engine.state.assistant.study.sha256 = "b".repeat(64);
    await assert.rejects(client.execute(input), code("STALE_ATELIER_DECISION"));
    await assert.rejects(client.execute({ ...send(connectionId), image: { mime: "image/png", data: Buffer.from("not PNG").toString("base64") } }));
    await client.execute({ ...send(connectionId), image: { mime: "image/png", data: Buffer.from([137,80,78,71,13,10,26,10]).toString("base64") } });
  } finally { await engine.close(); }
});

test("malformed state is never presented as a connected or safely idle engine", () => {
  for (const assistant of [null, {}, { available: true, busy: false, messages: [], requests: [], proposals: [{ id: "bad" }] }]) {
    assert.throws(() => validateAtelierState({ assistant }), code("INVALID_ATELIER_RESPONSE"));
  }
});

test("unresponsive, oversized and redirect responses fail explicitly without following another origin", async () => {
  let mode = "timeout", hits = 0;
  const server = http.createServer((_request, response) => {
    hits++;
    if (mode === "timeout") return;
    if (mode === "large") response.end("x".repeat(8192));
    else { response.writeHead(302, { Location: "http://127.0.0.2:1/" }); response.end('{"error":"No redirect"}'); }
  });

  test("an absolute deadline also stops slow-drip responses rather than resetting on every byte", async () => {
    const server = http.createServer((_request, response) => {
      response.writeHead(200, { "Content-Type": "application/json" });
      response.write("{");
      const timer = setInterval(() => response.write(" "), 15);
      response.on("close", () => clearInterval(timer));
    });
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const descriptor = Buffer.from(JSON.stringify({ url: `http://127.0.0.1:${server.address().port}/#${"t".repeat(43)}` }));
    try { await assert.rejects(createAtelierClient({ timeout: 100 }).connect(descriptor), code("ATELIER_TIMEOUT")); }
    finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const descriptor = Buffer.from(JSON.stringify({ url: `http://127.0.0.1:${server.address().port}/#${"t".repeat(43)}` }));
  try {
    await assert.rejects(createAtelierClient({ timeout: 100 }).connect(descriptor), code("ATELIER_TIMEOUT"));
    mode = "large";
    await assert.rejects(createAtelierClient({ maxBytes: 4096 }).connect(descriptor), code("ATELIER_RESPONSE_TOO_LARGE"));
    mode = "redirect";
    await assert.rejects(createAtelierClient().connect(descriptor), code("ATELIER_REJECTED"));
    assert.equal(hits, 3);
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
