import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import {
  createMetadata,
  isValidKebabCase,
  loadMetadata,
  saveMetadata,
  toKebabCase,
  validateMetadata,
} from "../src/metadata-store.js";

const tmp = () => mkdtempSync(join(tmpdir(), "forge-store-"));
const fields = (errors) => errors.map((e) => e.field);

test("createMetadata builds a valid initiative", () => {
  const m = createMetadata("my-init", "Ship it");
  assert.equal(m.stage, "planning");
  assert.equal(m.outcome, "Ship it");
  assert.equal(m.progress[0].entry, "Initiative created");
  assert.deepEqual(validateMetadata(m), []);
  assert.throws(() => createMetadata("Bad Name", "x"), /kebab-case/);
});

test("name helpers", () => {
  assert.ok(isValidKebabCase("a-b-1"));
  assert.ok(!isValidKebabCase("A-b") && !isValidKebabCase("-a") && !isValidKebabCase("a--") && !isValidKebabCase("a b"));
  assert.equal(toKebabCase("  Build the Thing!  "), "build-the-thing");
  assert.equal(toKebabCase("x".repeat(80)).length, 50);
});

test("validateMetadata catches the core mistakes", () => {
  const base = createMetadata("x", "X");
  assert.ok(fields(validateMetadata({ ...base, stage: "weird" })).includes("stage"));
  assert.ok(fields(validateMetadata({ ...base, name: "Not Kebab" })).includes("name"));
  assert.ok(fields(validateMetadata({ ...base, nextAction: "" })).includes("nextAction"));
  assert.ok(fields(validateMetadata({ ...base, updated: "yesterday" })).includes("updated"));
  for (const f of ["acceptanceCriteria", "progress", "decisions", "blockers"]) {
    assert.ok(fields(validateMetadata({ ...base, [f]: "no" })).includes(f), f);
  }
  assert.ok(fields(validateMetadata({ ...base, acceptanceCriteria: [{ criterion: "a", completed: "yes" }] })).includes("acceptanceCriteria[0].completed"));
  assert.ok(fields(validateMetadata({ ...base, decisions: [{ timestamp: base.created, decision: "d" }] })).includes("decisions[0].rationale"));
  assert.ok(fields(validateMetadata({ ...base, repos: [{ capturedAt: base.created }] })).includes("repos[0].path"));
});

test("validateMetadata checks the handoff note", () => {
  const base = createMetadata("x", "X");
  assert.deepEqual(
    validateMetadata({ ...base, handoff: { from: "a", at: base.created, summary: "s", nextSteps: [], triedAndFailed: [], verifyFirst: [] } }),
    []
  );
  const bad = fields(validateMetadata({ ...base, handoff: { from: "a", at: "nope", summary: "", nextSteps: "x" } }));
  for (const f of ["handoff.at", "handoff.summary", "handoff.nextSteps", "handoff.triedAndFailed", "handoff.verifyFirst"]) {
    assert.ok(bad.includes(f), f);
  }
});

test("save/load round-trip is atomic, validated and stamps `updated`", () => {
  const dir = tmp();
  try {
    const file = join(dir, "nested", "x.json");
    const m = createMetadata("x", "X");
    const before = m.updated;
    saveMetadata(file, m);
    assert.ok(m.updated >= before);
    assert.deepEqual(loadMetadata(file), m);
    assert.deepEqual(readdirSync(join(dir, "nested")), ["x.json"]); // no temp files
    assert.throws(() => saveMetadata(file, { ...m, stage: "weird" }), /Cannot save invalid metadata/);
    assert.equal(loadMetadata(file).stage, "planning"); // the invalid write did not touch the file
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("load fails clearly on missing, corrupt and invalid files", () => {
  const dir = tmp();
  try {
    const file = join(dir, "m.json");
    assert.throws(() => loadMetadata(file), /not found/);
    writeFileSync(file, "{ nope");
    assert.throws(() => loadMetadata(file), /Corrupted metadata file/);
    writeFileSync(file, JSON.stringify({ name: "x" }));
    assert.throws(() => loadMetadata(file), /Invalid metadata/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("load tolerates unknown fields and keeps them on save", () => {
  const dir = tmp();
  try {
    const file = join(dir, "m.json");
    writeFileSync(file, JSON.stringify({ ...createMetadata("x", "X"), memory: ["extra field"] }));
    saveMetadata(file, loadMetadata(file));
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).memory, ["extra field"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
