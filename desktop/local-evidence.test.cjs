"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { readEvidence, compareEvidence, selectedBytes, readImage } = require("./local-evidence.cjs");

test("native-picked text retains exact fingerprint, inert content and unchanged bytes/mtime", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-evidence-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, "synthetic.xml"), content = '<example value="<img src=x onerror=alert(1)>">\r\nsafe\r\n</example>';
  fs.writeFileSync(file, content);
  const before = fs.statSync(file), evidence = await readEvidence(file);
  assert.equal(evidence.lines, 3); assert.equal(evidence.truncated, false);
  assert.match(evidence.excerpt, /<img src=x/); assert.match(evidence.sha256, /^[a-f0-9]{64}$/);
  assert.equal(fs.readFileSync(file, "utf8"), content); assert.equal(fs.statSync(file).mtimeMs, before.mtimeMs);
  const other = path.join(root, "other.xml"); fs.writeFileSync(other, content.replace("safe", "changed"));
  const difference = await compareEvidence(file, other);
  assert.equal(difference.identicalBytes, false); assert.equal(difference.changedLines, 1);
  assert.equal(difference.rows[0].line, 2); assert.equal(difference.rows[0].right, "changed");
  assert.equal((await compareEvidence(file, file)).identicalBytes, true);
  fs.writeFileSync(other, content.replaceAll("\r\n", "\n"));
  const endings = await compareEvidence(file, other);
  assert.equal(endings.identicalBytes, false); assert.equal(endings.changedLines, 0);
});

test("bounds, UTF-8 failures, excluded file kinds and display truncation are explicit", async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-evidence-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, "bounded.txt");
  fs.writeFileSync(file, Array.from({ length: 140 }, () => "x".repeat(600)).join("\n"));
  assert.equal((await readEvidence(file)).truncated, true);
  const other = path.join(root, "other.txt"); fs.writeFileSync(other, "different");
  const comparison = await compareEvidence(file, other);
  assert.equal(comparison.changedLines, 140); assert.equal(comparison.omittedRows, 20);
  assert.equal(comparison.rows[0].truncated, true);
  fs.writeFileSync(file, Buffer.from([255, 254, 0]));
  await assert.rejects(readEvidence(file), error => error.code === "EVIDENCE_NOT_UTF8");
  fs.writeFileSync(file, Buffer.alloc(1024 * 1024 + 1));
  await assert.rejects(readEvidence(file), error => error.code === "EVIDENCE_TOO_LARGE");
  await assert.rejects(readEvidence(path.join(root, "not-a-study.xl4")), error => error.code === "INVALID_EVIDENCE_FILE");
  await assert.rejects(selectedBytes("relative.txt", 4096), error => error.code === "INVALID_EVIDENCE_FILE");
  await assert.rejects(selectedBytes(null, 4096), error => error.code === "INVALID_EVIDENCE_FILE");
});

test("selected images retain exact bytes without decoding, cloud disclosure or persistence and reject invalid signatures and bounds", async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "xlpro-evaluation-test-images-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const filename = path.join(directory, "synthetic.png");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a0yMAAAAASUVORK5CYII=", "base64");
  fs.writeFileSync(filename, png);
  const result = await readImage(filename);
  assert.equal(result.mime, "image/png"); assert.equal(result.bytes, png.length);
  assert.deepEqual(Buffer.from(result.data, "base64"), png);
  assert.deepEqual(fs.readFileSync(filename), png);
  fs.writeFileSync(filename, "not an image");
  await assert.rejects(readImage(filename), error => error.code === "INVALID_IMAGE_FILE");
  fs.writeFileSync(filename, Buffer.alloc(2 * 1024 * 1024 + 1));
  await assert.rejects(readImage(filename), error => error.code === "EVIDENCE_TOO_LARGE");
  await assert.rejects(readImage(null), error => error.code === "INVALID_IMAGE_FILE");
});
