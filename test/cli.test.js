import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));

function setup() {
  const root = mkdtempSync(join(tmpdir(), "forge-cli-"));
  const elsewhere = join(root, "elsewhere");
  mkdirSync(elsewhere);
  const env = { ...process.env, FORGE_INITIATIVES_DIR: join(root, "inits"), FORGE_AGENT: "test-agent" };
  const run = (cwd, ...args) => execFileSync("node", [CLI, ...args], { env, cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const here = (...args) => run(elsewhere, ...args);
  const dir = (name) => join(root, "inits", name);
  const meta = (name) => JSON.parse(readFileSync(join(dir(name), ".forge", "metadata.json"), "utf8"));
  return { root, run, here, dir, meta };
}

test("new creates the folder every harness reads, and nothing else", () => {
  const { root, here, dir, meta } = setup();
  try {
    here("new", "Landing page", "--name", "landing");
    for (const f of [".forge/metadata.json", "AGENTS.md", "CLAUDE.md", "outputs"]) assert.ok(existsSync(join(dir("landing"), f)), f);
    assert.equal(readFileSync(join(dir("landing"), "CLAUDE.md"), "utf8").trim(), "@AGENTS.md");
    assert.equal(meta("landing").stage, "planning");
    assert.match(readFileSync(join(dir("landing"), "AGENTS.md"), "utf8"), /forge resume/);
    assert.throws(() => here("new", "Landing page", "--name", "landing"), /already exists/);
    assert.match(here("new", "X", "--name", "Bad Name!"), /Created bad-name/); // normalised to kebab-case
    assert.throws(() => here("new", "X", "--name", "!!!"), /Could not derive/);
    assert.match(here("new", "Auto Named"), /Created auto-named/);
    assert.match(here("list"), /landing\tplanning/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("write commands work from any folder with --in, and from inside the initiative", () => {
  const { root, run, here, dir, meta } = setup();
  try {
    here("new", "Landing", "--name", "landing");
    here("log", "Hero done", "--in", "landing");
    here("decide", "Use Astro", "--why", "fast", "--in", "landing");
    here("next", "Write copy", "--in", "landing");
    here("ac", "add", "Lighthouse > 90", "--in", "landing");
    here("ac", "add", "Responsive", "--in", "landing");
    assert.match(here("ac", "done", "1", "--in", "landing"), /1 left/);
    assert.match(here("ac", "done", "respons", "--in", "landing"), /All acceptance criteria are met/);

    run(join(dir("landing"), "outputs"), "log", "from inside, no --in needed"); // cwd resolution walks up
    const m = meta("landing");
    assert.equal(m.progress[0].entry, "from inside, no --in needed");
    assert.equal(m.decisions[0].rationale, "fast");
    assert.equal(m.nextAction, "Write copy");
    assert.ok(m.acceptanceCriteria.every((a) => a.completed && a.completedAt));
    assert.match(readFileSync(join(dir("landing"), "AGENTS.md"), "utf8"), /2\/2 met/); // AGENTS.md follows every write
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("blockers drive the stage; stage done closes the next action", () => {
  const { root, here, meta } = setup();
  try {
    here("new", "X", "--name", "x");
    here("stage", "building", "--in", "x");
    here("block", "Waiting for API key", "--in", "x");
    assert.equal(meta("x").stage, "blocked");
    assert.match(here("unblock", "api", "--why", "Key received", "--in", "x"), /stage: building/);
    here("stage", "done", "--in", "x");
    assert.equal(meta("x").stage, "done");
    assert.equal(meta("x").nextAction, "None (completed)");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("clear errors for the usual mistakes", () => {
  const { root, here } = setup();
  try {
    here("new", "X", "--name", "x");
    assert.throws(() => here("log", "no target"), /No initiative here/);
    assert.throws(() => here("log", "x", "--in", "nope"), /not found/);
    assert.throws(() => here("stage", "weird", "--in", "x"), /Stage must be one of/);
    assert.throws(() => here("decide", "no reason", "--in", "x"), /rationale/);
    assert.throws(() => here("ac", "done", "9", "--in", "x"), /No criterion number 9/);
    assert.throws(() => here("bogus"), /Unknown command/);
    assert.match(here("help"), /forge handoff/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the full metadata and the initiative folder are reachable from any folder", () => {
  const { root, here, dir, meta } = setup();
  try {
    here("new", "Landing", "--name", "landing");
    here("decide", "Use Astro", "--why", "fast", "--in", "landing");
    const shown = JSON.parse(here("show", "landing"));
    assert.deepEqual(shown, meta("landing")); // everything, not a recap
    assert.equal(shown.decisions[0].decision, "Use Astro");
    assert.equal(here("path", "landing").trim(), dir("landing"));
    assert.equal(JSON.parse(here("show", "--in", "landing")).name, "landing");
    assert.throws(() => here("show", "nope"), /not found/);
    assert.throws(() => here("show"), /No initiative here/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
