import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));

function setup() {
  const root = mkdtempSync(join(tmpdir(), "forge-global-"));
  const env = {
    ...process.env,
    FORGE_INITIATIVES_DIR: join(root, "inits"),
    FORGE_HOME: join(root, "home"),
    FORGE_HARNESS_HOME: join(root, "harness"),
  };
  delete env.FORGE_ACTIVE;
  const elsewhere = join(root, "elsewhere");
  execFileSync("mkdir", ["-p", elsewhere]);
  const run = (...args) => execFileSync("node", [CLI, ...args], { env, cwd: elsewhere, encoding: "utf8" });
  return { root, env, run, elsewhere };
}

test("use + write commands work from an unrelated folder", () => {
  const { root, run } = setup();
  try {
    run("new", "Landing page", "--name", "landing");
    assert.throws(() => run("show"), /No active initiative/);
    run("use", "landing");
    run("log", "Hero section done");
    run("decide", "Use Astro", "--why", "fast", "--alt", "Next.js (heavier)");
    run("next", "Write copy");
    run("ac", "add", "Deployed");
    run("ac", "add", "Lighthouse > 90");
    assert.match(run("ac", "done", "1"), /1 left/);
    assert.match(run("ac", "done", "Lighthouse"), /All Acceptance Criteria/);
    run("block", "Waiting on domain");
    assert.match(run("unblock", "1", "--why", "Bought"), /stage: building/);
    run("stage", "review");
    assert.match(run("complete", "Shipped the landing page"), /completed/);
    run("remember", "Prefers dark theme", "--category", "preference");

    const m = JSON.parse(readFileSync(join(root, "inits", "landing", ".forge", "metadata.json"), "utf8"));
    assert.equal(m.stage, "done");
    assert.equal(m.completion.summary, "Shipped the landing page");
    assert.deepEqual(m.completion.keyDecisions, ["Use Astro"]);
    assert.equal(m.nextAction, "None (completed)");
    assert.equal(m.progress[0].entry, "Hero section done");
    assert.deepEqual(m.decisions[0].alternatives, ["Next.js (heavier)"]);
    assert.equal(m.memory[0].category, "preference");
    assert.match(run("show"), /\[x\] Deployed|\[x\] Lighthouse/);
    assert.match(readFileSync(join(root, "inits", "landing", "AGENTS.md"), "utf8"), /Stage:\*\* done/);
    assert.match(run("check"), /valid/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("complete refuses pending AC items unless --force", () => {
  const { run } = setup();
  run("new", "X", "--name", "x");
  run("ac", "add", "Never done", "--in", "x");
  assert.throws(() => run("complete", "done", "--in", "x"), /pending/);
  assert.match(run("complete", "done", "--force", "--in", "x"), /completed/);
});

test("--in targets an initiative without switching; invalid input is rejected", () => {
  const { root, run } = setup();
  try {
    run("new", "One", "--name", "one");
    run("new", "Two", "--name", "two");
    run("log", "hello", "--in", "two");
    assert.match(readFileSync(join(root, "inits", "two", ".forge", "metadata.json"), "utf8"), /hello/);
    assert.throws(() => run("stage", "bogus", "--in", "one"), /Stage must be/);
    assert.throws(() => run("decide", "x", "--in", "one"), /rationale/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("install is a dry run by default, preserves existing notes, and uninstalls cleanly", () => {
  const { root, run } = setup();
  try {
    const claudeMd = join(root, "harness", ".claude", "CLAUDE.md");
    execFileSync("mkdir", ["-p", join(root, "harness", ".claude")]);
    writeFileSync(claudeMd, "# My rules\nBe concise.\n");

    run("install");
    assert.equal(readFileSync(claudeMd, "utf8"), "# My rules\nBe concise.\n");

    run("install", "--apply");
    run("install", "--apply"); // idempotent
    const after = readFileSync(claudeMd, "utf8");
    assert.match(after, /Be concise\./);
    assert.equal(after.split("forge:begin").length - 1, 1);
    assert.ok(existsSync(join(root, "harness", ".agents", "skills", "forge", "SKILL.md")));
    assert.ok(existsSync(join(root, "harness", ".codex", "AGENTS.md")));

    run("install", "--apply", "--uninstall");
    assert.equal(readFileSync(claudeMd, "utf8").trim(), "# My rules\nBe concise.");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
