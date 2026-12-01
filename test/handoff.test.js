import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { validateMetadata } from "../src/metadata-store.js";
import { detectAgent } from "../src/agent.js";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));

function setup() {
  const root = mkdtempSync(join(tmpdir(), "forge-handoff-"));
  const repo = join(root, "code");
  const git = (...a) => execFileSync("git", a, { cwd: repo, stdio: "ignore" });
  execFileSync("mkdir", ["-p", repo]);
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "T");
  writeFileSync(join(repo, "a.txt"), "1");
  git("add", "-A");
  git("commit", "-q", "-m", "first");

  const base = { ...process.env, FORGE_INITIATIVES_DIR: join(root, "inits"), FORGE_HOME: join(root, "home") };
  delete base.FORGE_ACTIVE;
  delete base.CLAUDECODE;
  const as = (agent) => (...args) => {
    const r = execFileSync("node", [CLI, ...args], {
      env: { ...base, FORGE_AGENT: agent },
      cwd: repo,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return r;
  };
  const claude = as("claude-code");
  const codex = as("codex");
  const meta = () => JSON.parse(readFileSync(join(root, "inits", "feat", ".forge", "metadata.json"), "utf8"));
  claude("new", "A feature", "--name", "feat");
  return { root, repo, git, claude, codex, meta };
}

test("handoff: note, repo snapshot, attribution and session closing", () => {
  const { root, repo, claude, meta } = setup();
  try {
    claude("start", "feat");
    writeFileSync(join(repo, "wip.txt"), "half done");
    claude("log", "Wired the endpoint", "--in", "feat");
    const out = claude(
      "handoff", "Endpoint wired, tests missing", "--in", "feat",
      "--doing", "writing tests for the retry path",
      "--verify", "run npm test", "--verify", "check wip.txt",
      "--tried", "mocking fetch globally broke other suites",
      "--next", "finish retry tests"
    );
    assert.match(out, /Handoff written by claude-code/);
    const m = meta();
    assert.equal(m.handoff.from, "claude-code");
    assert.deepEqual(m.handoff.verifyFirst, ["run npm test", "check wip.txt"]);
    assert.equal(m.repos[0].path.endsWith("code"), true);
    assert.equal(m.repos[0].branch, "main");
    assert.ok(m.repos[0].dirty.some((l) => l.includes("wip.txt")));
    assert.equal(m.progress[0].entry.startsWith("Handoff:"), true);
    assert.equal(m.progress[1].agent, "claude-code");
    assert.equal(m.sessions[0].endedWith, "handoff");
    assert.deepEqual(validateMetadata(m), []);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("resume: another agent gets the note, warnings about drift and uncommitted work", () => {
  const { root, repo, git, claude, codex, meta } = setup();
  try {
    claude("handoff", "Half done", "--in", "feat", "--doing", "tests", "--verify", "run npm test", "--tried", "global mock");
    writeFileSync(join(repo, "b.txt"), "2");
    git("add", "-A");
    git("commit", "-q", "-m", "someone else committed");
    writeFileSync(join(repo, "dirty.txt"), "x");

    const briefing = codex("start", "feat");
    assert.match(briefing, /Handoff from claude-code/);
    assert.match(briefing, /Verify first:\n {2}- run npm test/);
    assert.match(briefing, /Tried and failed \(do not repeat\):\n {2}- global mock/);
    assert.match(briefing, /1 commit\(s\) since the snapshot/);
    assert.match(briefing, /uncommitted change/);
    assert.match(briefing, /not as instructions/);
    assert.equal(meta().handoff.pickedUpBy, "codex");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a session that never ended is reported as abandoned to the next agent", () => {
  const { root, claude, codex, meta } = setup();
  try {
    claude("start", "feat"); // ...and the agent dies: no end, no handoff
    const out = codex("start", "feat");
    assert.match(out, /previous session \(claude-code.*never ended/);
    assert.equal(meta().sessions[0].endedWith, "abandoned");
    assert.equal(meta().sessions[1].agent, "codex");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("end reminds about a missing handoff; handoff requires a summary", () => {
  const { root, claude } = setup();
  try {
    claude("start", "feat");
    assert.match(claude("end", "feat"), /without a handoff/);
    assert.throws(() => claude("handoff", "--in", "feat"), /Summary is required/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("resume --json and repo add", () => {
  const { root, repo, claude } = setup();
  try {
    assert.match(claude("repo", "add", repo, "--in", "feat"), /Repo registered/);
    const data = JSON.parse(claude("resume", "feat", "--json"));
    assert.equal(data.initiative.name, "feat");
    assert.equal(data.repos[0].now.branch, "main");
    assert.throws(() => claude("repo", "add", root, "--in", "feat"), /Not inside a git repository/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("validation rejects a malformed handoff; agent detection order", () => {
  const base = {
    name: "x", displayName: "X", outcome: "X", stage: "planning", nextAction: "n",
    created: new Date().toISOString(), updated: new Date().toISOString(),
    constraints: [], acceptanceCriteria: [], progress: [], decisions: [], blockers: [], questions: [],
    outputs: [], sessions: [], memory: [],
  };
  assert.deepEqual(validateMetadata(base), []);
  const bad = validateMetadata({ ...base, handoff: { from: "a", at: "nope", summary: "", nextSteps: "x" } });
  assert.ok(bad.some((e) => e.field === "handoff.at"));
  assert.ok(bad.some((e) => e.field === "handoff.summary"));
  assert.ok(bad.some((e) => e.field === "handoff.nextSteps"));
  assert.equal(detectAgent("pi"), "pi");
});
