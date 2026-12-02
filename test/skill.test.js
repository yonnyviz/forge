import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const CLI = fileURLToPath(new URL("../bin/forge.js", import.meta.url));
const SKILL = fileURLToPath(new URL("../skills/forge/SKILL.md", import.meta.url));
const skill = readFileSync(SKILL, "utf8");

test("skill has valid frontmatter and never relies on the working directory", () => {
  const front = skill.match(/^---\nname: forge\ndescription: (.+)\n---\n/);
  assert.ok(front, "frontmatter with name and description");
  assert.ok(front[1].length > 40);
  assert.match(skill, /--in <name>/);
  assert.match(skill, /Never assume anything about your current folder/);
});

test("every `forge <command>` the skill mentions exists in the CLI", () => {
  const help = execFileSync("node", [CLI, "help"], { encoding: "utf8" });
  const known = new Set([...help.matchAll(/\bforge ([a-z][a-z-]*)/g)].map((m) => m[1]));
  const used = new Set([...skill.matchAll(/`?forge ([a-z][a-z-]*)/g)].map((m) => m[1]));
  known.add("help"); // exists, but the help text does not list itself
  used.delete("keeps"); // prose: "Forge keeps the state"
  for (const cmd of used) assert.ok(known.has(cmd), `skill uses 'forge ${cmd}' but the CLI has no such command`);
  assert.ok(used.size >= 8);
});

test("install-skill copies the skill to Claude Code and Codex locations, or to --to", () => {
  const home = mkdtempSync(join(tmpdir(), "forge-skill-"));
  try {
    const env = { ...process.env, HOME: home, USERPROFILE: home };
    const out = execFileSync("node", [CLI, "install-skill"], { env, encoding: "utf8" });
    for (const dir of [".claude", ".agents"]) {
      const file = join(home, dir, "skills", "forge", "SKILL.md");
      assert.ok(existsSync(file), file);
      assert.equal(readFileSync(file, "utf8"), skill);
      assert.match(out, new RegExp(`${dir}/skills/forge/SKILL.md`));
    }
    const custom = join(home, "custom-skills");
    mkdirSync(custom);
    execFileSync("node", [CLI, "install-skill", "--to", custom], { env, encoding: "utf8" });
    assert.equal(readFileSync(join(custom, "forge", "SKILL.md"), "utf8"), skill);
    execFileSync("node", [CLI, "install-skill"], { env, encoding: "utf8" }); // idempotent
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
