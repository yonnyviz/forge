import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createMetadata, validateMetadata } from "../src/metadata-store.js";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));

function setup() {
  const root = mkdtempSync(join(tmpdir(), "forge-epic-"));
  const env = { ...process.env, FORGE_INITIATIVES_DIR: join(root, "inits"), FORGE_HOME: join(root, "home") };
  delete env.FORGE_ACTIVE;
  const run = (...args) => execFileSync("node", [CLI, ...args], { env, cwd: root, encoding: "utf8" });
  const read = (name, file) => readFileSync(join(root, "inits", name, file), "utf8");
  const meta = (name) => JSON.parse(read(name, ".forge/metadata.json"));
  return { root, run, read, meta };
}

test("metadata validation covers type and parent", () => {
  assert.throws(() => createMetadata("e", "E", "E", { type: "epic", parent: "x" }), /epic cannot/);
  const m = createMetadata("c", "C", "C", { parent: "e" });
  assert.deepEqual(validateMetadata(m), []);
  assert.ok(validateMetadata({ ...m, type: "weird" }).some((e) => e.field === "type"));
  assert.ok(validateMetadata({ ...m, parent: "c" }).some((e) => e.field === "parent"));
  assert.ok(validateMetadata({ ...m, type: "epic" }).some((e) => e.field === "parent"));
});

test("epic with children: board, inherited context and cascading refresh", () => {
  const { root, run, read, meta } = setup();
  try {
    run("new", "Launch website", "--epic", "--name", "website");
    run("new", "Landing page", "--parent", "website", "--name", "landing");
    run("new", "Blog", "--parent", "website", "--name", "blog");
    assert.equal(meta("website").type, "epic");
    assert.equal(meta("landing").parent, "website");
    assert.equal("children" in meta("website"), false);

    run("decide", "Use Astro", "--why", "fast", "--in", "website");
    run("stage", "building", "--in", "landing");

    const childMd = read("landing", "AGENTS.md");
    assert.match(childMd, /Part of epic: Launch website/);
    assert.match(childMd, /Use Astro — fast/);
    assert.match(childMd, /`blog`/);

    const epicMd = read("website", "AGENTS.md");
    assert.match(epicMd, /Children:\*\* 0\/2 done/);
    assert.match(epicMd, /`landing` \| building/);

    assert.match(run("show", "--in", "website"), /Children \(0\/2 done\)/);
    assert.match(run("show", "--in", "landing"), /Part of epic: Launch website/);

    const tree = run("list", "--tree");
    assert.match(tree, /^website \[epic\]/m);
    assert.match(tree, /^ {2}└ landing/m);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("parent must be an existing epic; epics can't nest", () => {
  const { root, run } = setup();
  try {
    run("new", "Solo", "--name", "solo");
    assert.throws(() => run("new", "X", "--parent", "nope"), /not found/);
    assert.throws(() => run("new", "X", "--parent", "solo"), /not an epic/);
    assert.throws(() => run("new", "X", "--epic", "--parent", "solo"), /cannot have a parent/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("move initiatives between epics and detach", () => {
  const { root, run, meta } = setup();
  try {
    run("new", "A", "--epic", "--name", "epic-a");
    run("new", "B", "--epic", "--name", "epic-b");
    run("new", "Task", "--parent", "epic-a", "--name", "task");
    run("epic", "task", "epic-b");
    assert.equal(meta("task").parent, "epic-b");
    run("epic", "task", "--none");
    assert.equal("parent" in meta("task"), false);
    assert.throws(() => run("epic", "epic-a", "epic-b"), /cannot belong/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("an epic can't be completed while children are open, unless forced", () => {
  const { root, run, meta } = setup();
  try {
    run("new", "E", "--epic", "--name", "e");
    run("new", "C", "--parent", "e", "--name", "c");
    assert.throws(() => run("complete", "done", "--in", "e"), /not done: c/);
    run("complete", "child done", "--in", "c");
    run("complete", "all done", "--in", "e");
    assert.equal(meta("e").stage, "done");
    assert.equal(meta("e").nextAction, "None (completed)");
    assert.match(run("new", "Late", "--parent", "e", "--name", "late"), /in epic e/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
