"use strict";

const { DatabaseSync } = require("node:sqlite");
const { createHash } = require("node:crypto");
const { validateSnapshot, initialSnapshot } = require("../preview/domain/evaluation-state");

class StoreError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const hash = text => createHash("sha256").update(text).digest("hex");
const decode = row => {
  if (!row || hash(row.payload) !== row.digest || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
      typeof row.saved_at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(row.saved_at) ||
      !Number.isFinite(Date.parse(row.saved_at)) || new Date(row.saved_at).toISOString() !== row.saved_at) {
    throw new StoreError("CORRUPT_STATE");
  }
  try {
    return { snapshot: validateSnapshot(JSON.parse(row.payload)), revision: row.revision, savedAt: row.saved_at };
  } catch (error) {
    if (error instanceof SyntaxError || error.code === "INVALID_STATE") throw new StoreError("CORRUPT_STATE");
    throw error;
  }
};

/**
 * Open the evaluation-only SQLite profile at an owner-selected path.
 * The renderer never selects this path. DELETE journaling and FULL synchronous
 * commits avoid active-WAL copy semantics. Schema versions are never downgraded.
 * Opening a damaged or unknown schema throws; it never replaces it with fixtures.
 */
function openStore(filename, { examples = true } = {}) {
  const db = new DatabaseSync(filename);
  try {
    const version = db.prepare("PRAGMA user_version").get().user_version;
    if (version !== 0 && version !== 1) throw new StoreError("UNSUPPORTED_SCHEMA");
    if (version === 0) {
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
      if (tables.length) throw new StoreError("UNSUPPORTED_SCHEMA");
    }
    db.exec("PRAGMA busy_timeout=3000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;");
    if (version === 0) {
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE current_state (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL,
          payload TEXT NOT NULL, digest TEXT NOT NULL, saved_at TEXT NOT NULL);
        CREATE TABLE checkpoints (revision INTEGER PRIMARY KEY, payload TEXT NOT NULL,
          digest TEXT NOT NULL, saved_at TEXT NOT NULL);
        CREATE TABLE revision_clock (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL);
        INSERT INTO revision_clock VALUES (1, 1);
        PRAGMA user_version=1;`);
      try {
        const payload = JSON.stringify(initialSnapshot({ examples }));
        db.prepare("INSERT INTO current_state VALUES (1, 1, ?, ?, ?)").run(payload, hash(payload), new Date().toISOString());
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }
  } catch (error) {
    db.close();
    throw error;
  }
  const current = () => db.prepare("SELECT * FROM current_state WHERE id=1").get();
  const checkRevision = expected => {
    if (!Number.isSafeInteger(expected) || expected < 0) throw new StoreError("INVALID_REVISION");
  };
  const load = () => {
    const row = current();
    return decode(row);
  };
  const commit = (expectedRevision, snapshot, recovering = false) => {
    checkRevision(expectedRevision);
    const valid = validateSnapshot(snapshot);
    const payload = JSON.stringify(valid);
    const savedAt = new Date().toISOString();
    db.exec("BEGIN IMMEDIATE");
    try {
      const live = current();
      if ((live?.revision ?? 0) !== expectedRevision) throw new StoreError("REVISION_CONFLICT");
      let preserveLive = !recovering;
      if (recovering === "external" && live) {
        try { decode(live); preserveLive = true; }
        catch (error) {
          if (!(error instanceof StoreError) || error.code !== "CORRUPT_STATE") throw error;
        }
      }
      if (!recovering) {
        if (live) decode(live);
        else load();
      }
      if (live && preserveLive) {
        db.prepare("INSERT OR REPLACE INTO checkpoints VALUES (?, ?, ?, ?)").run(
          live.revision, live.payload, live.digest, live.saved_at);
      }
      const latestCheckpoint = db.prepare("SELECT max(revision) AS latest FROM checkpoints").get().latest || 0;
      const clock = db.prepare("SELECT revision FROM revision_clock WHERE id=1").get()?.revision;
      if (!Number.isSafeInteger(clock) || clock < 1) throw new StoreError("CORRUPT_STATE");
      const revision = Math.max(expectedRevision, latestCheckpoint, clock) + 1;
      if (!Number.isSafeInteger(revision)) throw new StoreError("INVALID_REVISION");
      db.prepare(`INSERT INTO current_state VALUES (1, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET revision=excluded.revision, payload=excluded.payload,
        digest=excluded.digest, saved_at=excluded.saved_at`).run(revision, payload, hash(payload), savedAt);
      db.prepare("UPDATE revision_clock SET revision=? WHERE id=1").run(revision);
      db.exec("DELETE FROM checkpoints WHERE revision NOT IN (SELECT revision FROM checkpoints ORDER BY revision DESC LIMIT 5)");
      db.exec("COMMIT");
      return { snapshot: valid, revision, savedAt };
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  return {
    /** Load a validated snapshot/revision, or fresh fixtures only for a new empty profile. */
    load,
    /** Atomically save a validated snapshot if its expected revision is current. */
    save: (snapshot, expectedRevision) => commit(expectedRevision, snapshot),
    /** Capture an optimistic token even if the payload is damaged or its row is missing. */
    recoveryRevision: () => {
      const revision = current()?.revision ?? 0;
      checkRevision(revision);
      return revision;
    },
    /** Explicit external replacement preserves a valid current snapshot, but never checkpoints corrupt bytes. */
    restoreBackup: (snapshot, expectedRevision) => commit(expectedRevision, snapshot, "external"),
    /**
     * Restore the newest saved checkpoint on explicit user request.
     * Corrupt latest checkpoints fail visibly rather than silently skipping history.
     * Returns a new revision; never called automatically at startup.
     */
    restore: () => {
      const backup = db.prepare("SELECT * FROM checkpoints ORDER BY revision DESC LIMIT 1").get();
      if (!backup) throw new StoreError("NO_CHECKPOINT");
      const recovered = decode(backup);
      return commit(current()?.revision ?? 0, recovered.snapshot, true);
    },
    /** Release the database connection after all in-flight host calls finish. */
    close: () => db.close()
  };
}

module.exports = { openStore, StoreError };
