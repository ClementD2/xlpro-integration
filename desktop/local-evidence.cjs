"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { AtelierError } = require("./atelier-client.cjs");
const extensions = new Set([".txt", ".log", ".md", ".cpp", ".h", ".hpp", ".qml", ".js", ".ts",
  ".py", ".sql", ".xml", ".xsd", ".xslt", ".xl4fx", ".json", ".lua", ".csv", ".cmake"]);

/**
 * Read a native-selected regular file within a byte bound. Refuse linked ancestors
 * and changes during reading; never write, extract, execute or persist its contents.
 */
async function selectedBytes(filename, limit) {
  if (typeof filename !== "string" || !path.isAbsolute(filename) || !Number.isSafeInteger(limit) || limit < 1) throw new AtelierError("INVALID_EVIDENCE_FILE");
  let directory = filename;
  while (true) {
    if ((await fs.lstat(directory)).isSymbolicLink()) throw new AtelierError("LINKED_EVIDENCE_FILE");
    const parent = path.dirname(directory);
    if (parent === directory) break;
    directory = parent;
  }
  const resolved = await fs.realpath(filename);
  const handle = await fs.open(filename, "r");
  try {
    const before = await handle.stat();
    if (!before.isFile() || before.size > limit) throw new AtelierError("EVIDENCE_TOO_LARGE");
    const bytes = Buffer.alloc(before.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = await handle.read(bytes, length, bytes.length - length, length);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    const after = await handle.stat();
    const current = await fs.stat(filename);
    if (length !== before.size || after.size !== before.size || after.mtimeMs !== before.mtimeMs ||
        current.dev !== before.dev || current.ino !== before.ino || await fs.realpath(filename) !== resolved) {
      throw new AtelierError("EVIDENCE_FILE_CHANGED");
    }
    return bytes.subarray(0, length);
  } finally { await handle.close(); }
}

const decode = bytes => {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch (error) {
    if (error instanceof TypeError) throw new AtelierError("EVIDENCE_NOT_UTF8");
    throw error;
  }
};
const metadata = (filename, bytes, text) => ({
  name: path.basename(filename), sha256: createHash("sha256").update(bytes).digest("hex"),
  bytes: bytes.length, lines: text.split(/\r\n|\n|\r/).length,
  readAt: new Date().toISOString()
});

/** Read a bounded UTF-8 excerpt with exact-byte provenance, not a diagnosis or interpretation. */
async function readEvidence(filename) {
  if (typeof filename !== "string" || !extensions.has(path.extname(filename).toLowerCase())) throw new AtelierError("INVALID_EVIDENCE_FILE");
  const bytes = await selectedBytes(filename, 1024 * 1024), text = decode(bytes);
  const lines = text.split(/\r\n|\n|\r/);
  const excerpt = lines.slice(0, 120).map((line, index) => `${index + 1}: ${line}`).join("\n").slice(0, 16000);
  return { ...metadata(filename, bytes, text), excerpt, truncated: lines.length > 120 || excerpt.length === 16000 };
}

/**
 * Compare exact selected text bytes and bounded numbered-line differences.
 * Positional, not semantic: insertions shift subsequent lines. All changed lines
 * are counted; omitted rows/long lines are disclosed. Neither original is modified.
 */
async function compareEvidence(leftFile, rightFile) {
  for (const filename of [leftFile, rightFile]) {
    if (typeof filename !== "string" || !extensions.has(path.extname(filename).toLowerCase())) throw new AtelierError("INVALID_EVIDENCE_FILE");
  }
  const [leftBytes, rightBytes] = await Promise.all([selectedBytes(leftFile, 1024 * 1024), selectedBytes(rightFile, 1024 * 1024)]);
  const leftText = decode(leftBytes), rightText = decode(rightBytes);
  const left = leftText.split(/\r\n|\n|\r/), right = rightText.split(/\r\n|\n|\r/);
  const rows = [];
  let changed = 0;
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    if (left[index] !== right[index]) {
      changed++;
      if (rows.length < 120) rows.push({ line: index + 1, left: left[index]?.slice(0, 500) ?? null,
        right: right[index]?.slice(0, 500) ?? null, truncated: (left[index]?.length ?? 0) > 500 || (right[index]?.length ?? 0) > 500 });
    }
  }
  return { left: metadata(leftFile, leftBytes, leftText), right: metadata(rightFile, rightBytes, rightText),
    identicalBytes: leftBytes.equals(rightBytes), changedLines: changed, omittedRows: changed - rows.length, rows,
    interpretation: "positional-lines-not-semantic" };
}
/** Return a native-selected PNG/JPEG copy for a later explicitly consented send; never decode or execute it. */
async function readImage(filename) {
  if (typeof filename !== "string" || ![".png", ".jpg", ".jpeg"].includes(path.extname(filename).toLowerCase())) {
    throw new AtelierError("INVALID_IMAGE_FILE");
  }
  const bytes = await selectedBytes(filename, 2 * 1024 * 1024);
  const png = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (!png && !jpeg) throw new AtelierError("INVALID_IMAGE_FILE");
  return { name: path.basename(filename), mime: png ? "image/png" : "image/jpeg",
    bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), data: bytes.toString("base64") };
}
module.exports = { selectedBytes, readEvidence, compareEvidence, readImage };
