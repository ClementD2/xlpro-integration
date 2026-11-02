"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { validateSnapshot, initialSnapshot } = require("../preview/domain/evaluation-state");

const MAX_BACKUP_BYTES = 16 * 1024 * 1024;
const format = "xlpro-integration-evaluation-backup";
class BackupError extends Error {
  constructor(code, cause) { super(code, { cause }); this.code = code; }
}
const fail = (code, cause) => { throw new BackupError(code, cause); };
const digest = value => createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex");
const validDate = value => typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
const metadata = value => typeof value.applicationVersion === "string" &&
  /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$/.test(value.applicationVersion) &&
  value.applicationVersion.length <= 80 && validDate(value.exportedAt);
const body = value => ({ format: value.format, formatVersion: value.formatVersion,
  exportedAt: value.exportedAt, applicationVersion: value.applicationVersion, payload: value.payload });

/** UTF-8 envelope with a checksum of metadata and exact payload bytes, not authentication/encryption. */
function createBackup(snapshot, applicationVersion, exportedAt) {
  const value = { format, formatVersion: 1, applicationVersion, exportedAt,
    payload: JSON.stringify(validateSnapshot(snapshot)) };
  if (!metadata(value)) fail("INVALID_BACKUP");
  const contents = `${JSON.stringify({ ...body(value), sha256: digest(body(value)) }, null, 2)}\n`;
  if (Buffer.byteLength(contents, "utf8") > MAX_BACKUP_BYTES) fail("BACKUP_TOO_LARGE");
  return contents;
}

/** Check the original envelope before upgrading any supported evaluation snapshot in memory. */
function parseBackup(contents) {
  if (!(typeof contents === "string" || Buffer.isBuffer(contents))) fail("INVALID_BACKUP");
  if (Buffer.byteLength(contents) > MAX_BACKUP_BYTES) fail("BACKUP_TOO_LARGE");
  let value;
  try {
    value = JSON.parse(typeof contents === "string" ? contents : new TextDecoder("utf-8", { fatal: true }).decode(contents));
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) fail("INVALID_BACKUP", error);
    throw error;
  }
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).sort().join(",") !== "applicationVersion,exportedAt,format,formatVersion,payload,sha256" ||
      value.format !== format) fail("INVALID_BACKUP");
  if (value.formatVersion !== 1) fail("UNSUPPORTED_BACKUP_VERSION");
  if (!metadata(value) || typeof value.payload !== "string" ||
      typeof value.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(value.sha256)) fail("INVALID_BACKUP");
  if (digest(body(value)) !== value.sha256) fail("BACKUP_INTEGRITY_ERROR");
  let snapshot;
  try {
    const raw = JSON.parse(value.payload);
    if (Number.isInteger(raw?.schemaVersion) && raw.schemaVersion > initialSnapshot().schemaVersion) {
      fail("UNSUPPORTED_BACKUP_VERSION");
    }
    snapshot = validateSnapshot(raw);
  } catch (error) {
    if (error instanceof SyntaxError || error.code === "INVALID_STATE") fail("INVALID_BACKUP", error);
    throw error;
  }
  return { snapshot, exportedAt: value.exportedAt, applicationVersion: value.applicationVersion };
}

/** Read exact bytes of a regular, bounded user-selected file; reject changes/truncation. */
async function readSelectedFile(filename) {
  let handle;
  try {
    handle = await fs.open(filename, "r");
    const before = await handle.stat();
    if (!before.isFile()) fail("INVALID_BACKUP");
    if (before.size > MAX_BACKUP_BYTES) fail("BACKUP_TOO_LARGE");
    const bytes = Buffer.alloc(before.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = await handle.read(bytes, length, bytes.length - length, length);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    const after = await handle.stat();
    if (length !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs) fail("BACKUP_FILE_CHANGED");
    return bytes.subarray(0, length);
  } catch (error) {
    if (error instanceof BackupError) throw error;
    fail("BACKUP_READ_ERROR", error);
  } finally { if (handle) await handle.close(); }
}

/** Read and verify a user-selected backup using the same bounded file I/O as migration preflight. */
async function readBackup(filename) { return parseBackup(await readSelectedFile(filename)); }

/** Sync a same-directory temporary file, then rename it; failure never truncates an existing backup. */
async function writeBackup(filename, contents) {
  parseBackup(contents);
  const temporary = path.join(path.dirname(filename), `.xlpro-backup-${randomUUID()}.tmp`);
  let handle;
  let created = false;
  let renamed = false;
  try {
    handle = await fs.open(temporary, "wx", 0o600);
    created = true;
    await handle.writeFile(contents, "utf8");
    await handle.sync();
    await handle.close(); handle = null;
    await fs.rename(temporary, filename);
    renamed = true;
  } catch (error) { fail("BACKUP_WRITE_ERROR", error); }
  finally {
    if (handle) await handle.close();
    if (created && !renamed) await fs.unlink(temporary);
  }
}

module.exports = { createBackup, parseBackup, readBackup, readSelectedFile, writeBackup, BackupError, MAX_BACKUP_BYTES };
