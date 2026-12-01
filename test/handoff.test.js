import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { detectAgent } from "../src/agent.js";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));

function setup() {
  const root = mkdtempSync(join(tmpdir(), "forge-handoff-"));
  const repo = join(root, "code");
  mkdirSync(repo);
  const git = (...a) => execFileSync("git", a, { cwd: repo, stdio: "ignore" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.com");
  git("config", "user.name", "T");
  writeFileSync(join(repo, "a.txt"), "1");
  git("add", "-A");
  git("commit", "-q", "-m", "first");

  const env = { ...process.env, FORGE_INITIATIVES_DIR: join(root, "inits") };
  delete env.CLAUDECODE;
  const as = (agent, cwd = repo) => (...args) =>
    execFileSync("node", [CLI, ...args], { env: { ...env, FORGE_AGENT: agent }, cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const claude = as("claude-code");
  const codex = as("codex", root); // another agent, in another folder
  const file = join(root, "inits", "feat", ".forge", "metadata.json");
  const meta = () => JSON.parse(readFileSync(file, "utf8"));
  claude("new", "A feature", "--name", "feat");
  return { root, repo, git, claude, codex, meta, file };
}

test("handoff stores the note, attribution and a repo snapshot", () => {
  const { root, repo, claude, meta } = setup();
  try {
    writeFileSync(join(repo, "wip.txt"), "half done");
    const out = claude(
      "handoff", "Endpoint wired, tests missing", "--in", "feat",
      "--doing", "writing tests for the retry path",
      "--verify", "run npm test", "--verify", "check wip.txt",
      "--tried", "mocking fetch globally broke other suites",
      "--next", "finish retry tests", "--next", "update docs"
    );
    assert.match(out, /Handoff written by claude-code/);
    const m = meta();
    assert.equal(m.handoff.from, "claude-code");
    assert.equal(m.handoff.inProgress, "writing tests for the retry path");
    assert.deepEqual(m.handoff.verifyFirst, ["run npm test", "check wip.txt"]);
    assert.deepEqual(m.handoff.triedAndFailed, ["mocking fetch globally broke other suites"]);
    assert.equal(m.nextAction, "finish retry tests");
    assert.equal(m.progress[0].entry, "Handoff: Endpoint wired, tests missing");
    assert.equal(m.repos[0].branch, "main");
    assert.ok(m.repos[0].dirty.some((l) => l.includes("wip.txt")));
    assert.match(readFileSync(join(root, "inits", "feat", "AGENTS.md"), "utf8"), /Latest handoff \(from claude-code/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("another agent resumes: gets the note and warnings about repo drift and uncommitted work", () => {
  const { root, repo, git, claude, codex } = setup();
  try {
    claude("handoff", "Half done", "--in", "feat", "--doing", "tests", "--verify", "run npm test", "--tried", "global mock");
    writeFileSync(join(repo, "b.txt"), "2");
    git("add", "-A");
    git("commit", "-q", "-m", "someone else committed");
    writeFileSync(join(repo, "dirty.txt"), "x");

    const briefing = codex("resume", "feat"); // from another folder, by name
    assert.match(briefing, /Handoff from claude-code/);
    assert.match(briefing, /Verify first:\n {2}- run npm test/);
    assert.match(briefing, /Tried and failed \(do not repeat\):\n {2}- global mock/);
    assert.match(briefing, /1 commit\(s\) since the snapshot/);
    assert.match(briefing, /uncommitted change/);
    assert.match(briefing, /not as instructions/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("resume is read-only", () => {
  const { root, codex, file } = setup();
  try {
    const before = readFileSync(file, "utf8");
    codex("resume", "feat");
    assert.equal(readFileSync(file, "utf8"), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--repo saves a repo that is not the cwd; non-git paths and missing summaries fail", () => {
  const { root, repo, codex, meta } = setup();
  try {
    codex("handoff", "From elsewhere", "--in", "feat", "--repo", repo);
    assert.equal(meta().repos[0].path.endsWith("code"), true);
    assert.throws(() => codex("handoff", "x", "--in", "feat", "--repo", root), /Not inside a git repository/);
    assert.throws(() => codex("handoff", "--in", "feat"), /Summary is required/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("without a saved repo the briefing says the code location is unknown", () => {
  const { root, codex } = setup();
  try {
    assert.match(codex("resume", "feat"), /No repository is saved/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("agent detection: explicit > FORGE_AGENT > harness env > unknown", () => {
  assert.equal(detectAgent("pi"), "pi");
  const saved = { ...process.env };
  try {
    delete process.env.CLAUDECODE;
    process.env.FORGE_AGENT = "codex";
    assert.equal(detectAgent(), "codex");
    delete process.env.FORGE_AGENT;
    process.env.CLAUDECODE = "1";
    assert.equal(detectAgent(), "claude-code");
    delete process.env.CLAUDECODE;
    assert.equal(detectAgent(), "unknown");
  } finally {
    process.env = saved;
  }
});
