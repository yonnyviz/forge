import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import {
  createInitiative,
  findInitiativeRoot,
  listInitiatives,
  syncInitiative,
} from "../src/core.js";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));
const tmp = () => mkdtempSync(join(tmpdir(), "forge-test-"));

test("createInitiative writes files for every harness", () => {
  const base = tmp();
  try {
    const { path } = createInitiative("demo", "Demo initiative", base);
    for (const f of [
      ".forge/metadata.json",
      "AGENTS.md",
      "CLAUDE.md",
      ".claude/skills/forge/SKILL.md",
      ".agents/skills/forge/SKILL.md",
      "outputs",
    ]) {
      assert.ok(existsSync(join(path, f)), `${f} missing`);
    }
    assert.equal(readFileSync(join(path, "CLAUDE.md"), "utf8").trim(), "@AGENTS.md");
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("createInitiative rejects duplicates and bad names", () => {
  const base = tmp();
  try {
    createInitiative("demo", "x", base);
    assert.throws(() => createInitiative("demo", "x", base), /already exists/);
    assert.throws(() => createInitiative("Bad Name", "x", base), /kebab-case/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("sync keeps a customised CLAUDE.md and refreshes AGENTS.md", () => {
  const base = tmp();
  try {
    const { path } = createInitiative("demo", "x", base);
    writeFileSync(join(path, "CLAUDE.md"), "custom\n");
    writeFileSync(join(path, "AGENTS.md"), "stale\n");
    syncInitiative(path);
    assert.equal(readFileSync(join(path, "CLAUDE.md"), "utf8"), "custom\n");
    assert.match(readFileSync(join(path, "AGENTS.md"), "utf8"), /Forge Initiative Workspace/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("findInitiativeRoot walks up from subdirectories; listInitiatives finds it", () => {
  const base = tmp();
  try {
    const { path } = createInitiative("demo", "x", base);
    assert.equal(findInitiativeRoot(join(path, "outputs")), path);
    assert.equal(listInitiatives(base).length, 1);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("CLI new / status / check / list", () => {
  const base = tmp();
  const env = { ...process.env, FORGE_INITIATIVES_DIR: base };
  const run = (...args) => execFileSync("node", [CLI, ...args], { env, encoding: "utf8" });
  try {
    run("new", "Build a thing", "--name", "build-thing");
    assert.match(run("list"), /build-thing\tplanning/);
    const dir = join(base, "build-thing");
    assert.match(run("status", dir), /Stage: planning/);
    assert.match(run("check", dir), /valid/);
    assert.equal(run("path", "build-thing").trim(), dir);
    assert.throws(() => run("status", tmpdir()), /not found/);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});

test("legacy definitionOfDone is migrated to acceptanceCriteria on load", async () => {
  const { loadMetadata } = await import("../src/metadata-store.js");
  const base = tmp();
  try {
    const { path } = createInitiative("old", "Old", base);
    const file = join(path, ".forge", "metadata.json");
    const data = JSON.parse(readFileSync(file, "utf8"));
    data.definitionOfDone = [{ criterion: "Works", completed: true }];
    delete data.acceptanceCriteria;
    writeFileSync(file, JSON.stringify(data));
    const loaded = loadMetadata(file);
    assert.equal(loaded.acceptanceCriteria[0].criterion, "Works");
    assert.equal("definitionOfDone" in loaded, false);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
