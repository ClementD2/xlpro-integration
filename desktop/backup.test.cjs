"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { createBackup, parseBackup, readBackup, writeBackup, MAX_BACKUP_BYTES } = require("./backup.cjs");
const { initialSnapshot } = require("../preview/domain/evaluation-state");
const { openStore } = require("./store.cjs");
const tracking = require("../preview/domain/tracking-workflow");
const at = "2026-10-30T08:00:00.000Z";
const temporary = t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-backup-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
};
const encode = snapshot => createBackup(snapshot, "0.6.0", at);
const expectCode = (callback, code) => assert.throws(callback, error => error.code === code);
const rejectCode = (callback, code) => assert.rejects(callback, error => error.code === code);
const rehash = envelope => {
  const { sha256, ...body } = envelope;
  return JSON.stringify({ ...body, sha256: createHash("sha256").update(JSON.stringify(body)).digest("hex") });
};

test("backup round trip preserves complete validated state, metadata and inert Unicode text", () => {
  const snapshot = initialSnapshot();
  snapshot.drafts = [["demo-envelope", "Écart <script>inert</script>"]];
  snapshot.reports = [["demo-reference", "Retour distinct"]];
  const before = structuredClone(snapshot);
  assert.deepEqual(parseBackup(encode(snapshot)), { snapshot, exportedAt: at, applicationVersion: "0.6.0" });
  assert.deepEqual(snapshot, before);
  assert.deepEqual(parseBackup(Buffer.from(encode(snapshot))).snapshot, snapshot);
});

for (const [label, change, code] of [
  ["changed payload", value => { value.payload = value.payload.replace("demo-envelope", "demo-script"); }, "BACKUP_INTEGRITY_ERROR"],
  ["changed export date", value => { value.exportedAt = "2026-10-31T08:00:00.000Z"; }, "BACKUP_INTEGRITY_ERROR"],
  ["changed application version", value => { value.applicationVersion = "0.7.0"; }, "BACKUP_INTEGRITY_ERROR"],
  ["future format", value => { value.formatVersion = 2; }, "UNSUPPORTED_BACKUP_VERSION"],
  ["another product", value => { value.format = "original-dashboard"; }, "INVALID_BACKUP"],
  ["unknown field", value => { value.path = "untrusted"; }, "INVALID_BACKUP"],
  ["malformed digest", value => { value.sha256 = "not-a-digest"; }, "INVALID_BACKUP"],
  ["invalid timestamp", value => { value.exportedAt = "2026-02-30T08:00:00.000Z"; }, "INVALID_BACKUP"]
]) {
  test(`backup rejects ${label} without changing a supplied snapshot`, () => {
    const snapshot = initialSnapshot();
    const value = JSON.parse(encode(snapshot));
    change(value);
    expectCode(() => parseBackup(JSON.stringify(value)), code);
    assert.deepEqual(snapshot, initialSnapshot());
  });
}

test("truncated, invalid UTF-8, array, oversized and future payloads fail explicitly", () => {
  expectCode(() => parseBackup(encode(initialSnapshot()).slice(0, -10)), "INVALID_BACKUP");
  expectCode(() => parseBackup(Buffer.from([0xff, 0xfe, 0xff])), "INVALID_BACKUP");
  expectCode(() => parseBackup("[]"), "INVALID_BACKUP");
  expectCode(() => parseBackup(" ".repeat(MAX_BACKUP_BYTES + 1)), "BACKUP_TOO_LARGE");
  const encoded = Buffer.from(encode(initialSnapshot()));
  assert.deepEqual(parseBackup(Buffer.concat([encoded, Buffer.alloc(MAX_BACKUP_BYTES - encoded.length, 32)])).snapshot, initialSnapshot());
  expectCode(() => parseBackup("\u00e9".repeat(MAX_BACKUP_BYTES / 2 + 1)), "BACKUP_TOO_LARGE");
  const future = JSON.parse(encode(initialSnapshot()));
  future.payload = JSON.stringify({ ...initialSnapshot(), schemaVersion: 13 });
  expectCode(() => parseBackup(rehash(future)), "UNSUPPORTED_BACKUP_VERSION");
  future.payload = JSON.stringify({ ...initialSnapshot(), navigation: { path: "untrusted" } });
  expectCode(() => parseBackup(rehash(future)), "INVALID_BACKUP");
  future.payload = "{";
  expectCode(() => parseBackup(rehash(future)), "INVALID_BACKUP");
});

for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
  test(`backup checks original version-${version} bytes before upgrading the snapshot`, () => {
    const old = initialSnapshot();
    old.schemaVersion = version;
    if (version < 5) delete old.navigation.annualYear;
    if (version === 1) { delete old.workspace; delete old.navigation.meetingId; }
    else if (version < 5) { delete old.workspace.families; delete old.workspace.goals; }
    const envelope = JSON.parse(encode(initialSnapshot()));
    envelope.payload = JSON.stringify(old, null, 2);
    const contents = rehash(envelope);
    assert.equal(parseBackup(contents).snapshot.schemaVersion, 12);
    assert.equal(JSON.parse(contents).payload, envelope.payload);
    envelope.payload += " ";
    expectCode(() => parseBackup(JSON.stringify(envelope)), "BACKUP_INTEGRITY_ERROR");
  });
}

test("atomic file export overwrites only after validation and leaves no temporary file", async t => {
  const directory = temporary(t);
  const filename = path.join(directory, "backup.json");
  await writeBackup(filename, encode(initialSnapshot()));
  const changed = initialSnapshot();
  changed.reports = [["demo-script", "New report"]];
  await writeBackup(filename, encode(changed));
  assert.deepEqual((await readBackup(filename)).snapshot, changed);
  assert.deepEqual(fs.readdirSync(directory), ["backup.json"]);
  const original = fs.readFileSync(filename);
  await rejectCode(() => writeBackup(filename, "{"), "INVALID_BACKUP");
  assert.deepEqual(fs.readFileSync(filename), original);
});

test("failed export preserves its destination and cleans its exact temporary file", async t => {
  const directory = temporary(t);
  const destination = path.join(directory, "existing.json");
  fs.mkdirSync(destination);
  fs.writeFileSync(path.join(destination, "preserve.txt"), "preserve");
  await rejectCode(() => writeBackup(destination, encode(initialSnapshot())), "BACKUP_WRITE_ERROR");
  assert.equal(fs.readFileSync(path.join(destination, "preserve.txt"), "utf8"), "preserve");
  assert.deepEqual(fs.readdirSync(directory), ["existing.json"]);
  await rejectCode(() => writeBackup(path.join(directory, "missing", "backup.json"), encode(initialSnapshot())), "BACKUP_WRITE_ERROR");
});

test("bounded file reader rejects missing files, directories, malformed and oversized input", async t => {
  const directory = temporary(t);
  const filename = path.join(directory, "bad.json");
  await rejectCode(() => readBackup(filename), "BACKUP_READ_ERROR");
  await assert.rejects(() => readBackup(directory), error => ["INVALID_BACKUP", "BACKUP_READ_ERROR"].includes(error.code));
  fs.writeFileSync(filename, "{}");
  await rejectCode(() => readBackup(filename), "INVALID_BACKUP");
  const handle = fs.openSync(filename, "w");
  fs.ftruncateSync(handle, MAX_BACKUP_BYTES + 1); fs.closeSync(handle);
  await rejectCode(() => readBackup(filename), "BACKUP_TOO_LARGE");
});

test("external replacement checkpoints healthy current state and persists in a fresh profile", async t => {
  const directory = temporary(t);
  const filename = path.join(directory, "backup.json");
  const snapshot = initialSnapshot();
  snapshot.workspace = tracking.createProject(snapshot.workspace, {
    title: "Historical completion", description: "", scope: "local", contour: "Dev", family: "", activity: ""
  }, "project", at);
  snapshot.workspace = tracking.addStep(snapshot.workspace, "project", "Check", "step", at);
  snapshot.workspace = tracking.updateStep(snapshot.workspace, "project", "step", "Check", "ok", at);
  snapshot.workspace = tracking.correctStepCompletion(snapshot.workspace, "project", "step", "2024-02-29", "UTC", at);
  snapshot.reports = [["demo-script", "Saved elsewhere"]];
  await writeBackup(filename, encode(snapshot));
  const profile = path.join(directory, "fresh.sqlite");
  let store = openStore(profile);
  const before = store.load();
  const imported = store.restoreBackup((await readBackup(filename)).snapshot, before.revision);
  assert.equal(imported.revision, 2);
  store.close(); store = openStore(profile);
  try {
    assert.deepEqual(store.load(), imported);
    assert.equal(store.load().snapshot.workspace.projects[0].steps[0].completedOn, "2024-02-29");
    assert.deepEqual(store.restore().snapshot, before.snapshot);
    assert.deepEqual((await readBackup(filename)).snapshot, snapshot);
  } finally { store.close(); }
});

test("external replacement rejects stale tokens and invalid snapshots without changing rows or checkpoints", t => {
  const directory = temporary(t);
  const store = openStore(path.join(directory, "evaluation.sqlite"));
  try {
    const token = store.recoveryRevision();
    const before = store.save(initialSnapshot(), token);
    expectCode(() => store.restoreBackup(initialSnapshot(), token), "REVISION_CONFLICT");
    expectCode(() => store.restoreBackup({ path: "untrusted" }, before.revision), "INVALID_STATE");
    assert.deepEqual(store.load(), before);
    assert.equal(store.restore().revision, before.revision + 1);
  } finally { store.close(); }
});

test("explicit external recovery repairs a corrupt or missing payload without reseeding or copying corrupt bytes", t => {
  const directory = temporary(t);
  const filename = path.join(directory, "evaluation.sqlite");
  const store = openStore(filename);
  const connection = new DatabaseSync(filename);
  const snapshot = initialSnapshot();
  snapshot.drafts = [["demo-envelope", "Recovered externally"]];
  try {
    connection.exec("UPDATE current_state SET payload='damaged'");
    expectCode(() => store.load(), "CORRUPT_STATE");
    assert.equal(store.recoveryRevision(), 1);
    const recovered = store.restoreBackup(snapshot, 1);
    assert.equal(recovered.revision, 2);
    assert.deepEqual(recovered.snapshot, snapshot);
    assert.equal(connection.prepare("SELECT count(*) AS total FROM checkpoints").get().total, 0);
    connection.exec("DELETE FROM current_state");
    assert.equal(store.recoveryRevision(), 0);
    assert.equal(store.restoreBackup(snapshot, 0).revision, 3);
    assert.deepEqual(store.load().snapshot, snapshot);
  } finally { connection.close(); store.close(); }
});

test("external restore rolls back current state and checkpoint on a failed SQLite commit", t => {
  const directory = temporary(t);
  const filename = path.join(directory, "evaluation.sqlite");
  const store = openStore(filename);
  const connection = new DatabaseSync(filename);
  try {
    const before = store.load();
    connection.exec("CREATE TRIGGER reject_restore BEFORE UPDATE ON current_state BEGIN SELECT RAISE(FAIL, 'test restore failure'); END");
    assert.throws(() => store.restoreBackup(initialSnapshot(), before.revision), /test restore failure/);
    assert.deepEqual(store.load(), before);
    assert.equal(connection.prepare("SELECT count(*) AS total FROM checkpoints").get().total, 0);
  } finally { connection.close(); store.close(); }
});
