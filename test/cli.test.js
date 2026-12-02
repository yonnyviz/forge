import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));

function setup() {
  const root = mkdtempSync(join(tmpdir(), "forge-cli-"));
  const cwd = join(root, "anywhere");
  mkdirSync(cwd);
  const env = { ...process.env, FORGE_HOME: join(root, "forge"), FORGE_AGENT: "test-agent" };
  const run = (...args) => execFileSync("node", [CLI, ...args], { env, cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const file = (project, name) => join(root, "forge", project, "initiatives", `${name}.json`);
  const meta = (project, name) => JSON.parse(readFileSync(file(project, name), "utf8"));
  return { root, run, file, meta };
}

test("new writes only metadata in the global store: no work folders", () => {
  const { root, run, file, meta } = setup();
  try {
    run("new", "Landing page", "--name", "landing", "--project", "shendly");
    assert.deepEqual(readdirSync(join(root, "forge")), ["shendly"]);
    assert.deepEqual(readdirSync(join(root, "forge", "shendly")).sort(), ["initiatives", "project.json"]);
    assert.deepEqual(readdirSync(join(root, "forge", "shendly", "initiatives")), ["landing.json"]);
    assert.equal(JSON.parse(readFileSync(join(root, "forge", "shendly", "project.json"), "utf8")).name, "shendly");
    assert.equal(meta("shendly", "landing").stage, "planning");

    assert.throws(() => run("new", "Landing page", "--name", "landing", "--project", "shendly"), /already exists/);
    assert.match(run("new", "X", "--name", "Bad Name!"), /Created general\/bad-name/); // kebab-cased, default project
    assert.throws(() => run("new", "X", "--name", "!!!"), /Could not derive/);
    assert.match(run("new", "Auto Named"), /Created general\/auto-named/);
    assert.ok(existsSync(file("general", "auto-named")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("projects group initiatives; list and projects show them", () => {
  const { root, run } = setup();
  try {
    run("new", "Landing", "--name", "landing", "--project", "shendly");
    run("new", "Billing", "--name", "billing", "--project", "shendly");
    run("new", "Docs", "--name", "docs", "--project", "veneia");
    run("stage", "done", "--in", "billing");

    const all = run("list");
    for (const l of ["shendly/landing", "shendly/billing", "veneia/docs"]) assert.match(all, new RegExp(l));
    const only = run("list", "--project", "shendly");
    assert.match(only, /shendly\/landing/);
    assert.doesNotMatch(only, /veneia/);

    const projects = run("projects");
    assert.match(projects, /shendly\t2 initiative\(s\), 1 active/);
    assert.match(projects, /veneia\t1 initiative\(s\), 1 active/);
    assert.match(run("new", "X", "--name", "x", "--project", "Bad Project!"), /Created bad-project\/x/); // kebab-cased
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("names are unique per project; a repeated name needs project/name", () => {
  const { root, run, meta } = setup();
  try {
    run("new", "A", "--name", "api", "--project", "one");
    run("new", "B", "--name", "api", "--project", "two");
    run("new", "C", "--name", "only-here", "--project", "two");

    assert.throws(() => run("log", "x", "--in", "api"), /several projects.*one\/api.*two\/api/);
    run("log", "in two", "--in", "two/api");
    assert.equal(meta("two", "api").progress[0].entry, "in two");
    assert.equal(meta("one", "api").progress.length, 1);
    run("log", "bare name works when unique", "--in", "only-here");
    assert.match(run("resume", "two/api"), /Project: two/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("write commands work from any folder with --in", () => {
  const { root, run, meta } = setup();
  try {
    run("new", "Landing", "--name", "landing", "--project", "shendly");
    run("log", "Hero done", "--in", "landing");
    run("decide", "Use Astro", "--why", "fast", "--in", "landing");
    run("next", "Write copy", "--in", "landing");
    run("ac", "add", "Lighthouse > 90", "--in", "landing");
    run("ac", "add", "Responsive", "--in", "landing");
    assert.match(run("ac", "done", "1", "--in", "landing"), /1 left/);
    assert.match(run("ac", "done", "respons", "--in", "landing"), /All acceptance criteria are met/);

    const m = meta("shendly", "landing");
    assert.equal(m.progress[0].entry, "Hero done");
    assert.equal(m.decisions[0].rationale, "fast");
    assert.equal(m.nextAction, "Write copy");
    assert.ok(m.acceptanceCriteria.every((a) => a.completed && a.completedAt));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("blockers drive the stage; stage done closes the next action", () => {
  const { root, run, meta } = setup();
  try {
    run("new", "X", "--name", "x");
    run("stage", "building", "--in", "x");
    run("block", "Waiting for API key", "--in", "x");
    assert.equal(meta("general", "x").stage, "blocked");
    assert.match(run("unblock", "api", "--why", "Key received", "--in", "x"), /stage: building/);
    run("stage", "done", "--in", "x");
    assert.equal(meta("general", "x").stage, "done");
    assert.equal(meta("general", "x").nextAction, "None (completed)");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("clear errors for the usual mistakes", () => {
  const { root, run } = setup();
  try {
    run("new", "X", "--name", "x");
    assert.throws(() => run("log", "no target"), /Name the initiative/);
    assert.throws(() => run("resume"), /Name the initiative/);
    assert.throws(() => run("log", "x", "--in", "nope"), /not found/);
    assert.throws(() => run("log", "x", "--in", "nope/x"), /not found/);
    assert.throws(() => run("stage", "weird", "--in", "x"), /Stage must be one of/);
    assert.throws(() => run("decide", "no reason", "--in", "x"), /rationale/);
    assert.throws(() => run("ac", "done", "9", "--in", "x"), /No criterion number 9/);
    assert.throws(() => run("bogus"), /Unknown command/);
    assert.match(run("help"), /forge handoff/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("show prints the full metadata from any folder", () => {
  const { root, run, meta } = setup();
  try {
    run("new", "Landing", "--name", "landing", "--project", "shendly");
    run("decide", "Use Astro", "--why", "fast", "--in", "landing");
    const shown = JSON.parse(run("show", "landing"));
    assert.deepEqual(shown, meta("shendly", "landing"));
    assert.equal(shown.decisions[0].decision, "Use Astro");
    assert.equal(JSON.parse(run("show", "--in", "shendly/landing")).name, "landing");
    assert.throws(() => run("show", "nope"), /not found/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
