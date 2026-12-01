/**
 * `forge install`: make Forge discoverable from any folder by writing a global
 * skill and a marked instruction block into each harness's user-level config.
 * Dry-run unless apply === true. Only the marked block is ever touched.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { homedir } from "node:os";

const BEGIN = "<!-- forge:begin -->";
const END = "<!-- forge:end -->";

export const NOTE = `${BEGIN}
## Forge initiatives
The user keeps long-running work in "initiatives" managed by the \`forge\` CLI (works from any folder).
When they mention an initiative or ask to continue/track work, run \`forge list\`, then \`forge use <name>\` and \`forge show\` to load it.
Update initiatives only through \`forge\` commands (log, decide, next, stage, dod, block, unblock, remember), never by editing .forge/metadata.json by hand. Propose each change and run it after the user confirms. See the \`forge\` skill.
${END}`;

export const GLOBAL_SKILL = `---
name: "forge"
description: "Use when the user mentions a Forge initiative or wants to continue, track or checkpoint long-running work. Reads and updates initiatives from any folder through the forge CLI."
---

## Load an initiative
\`\`\`
forge list                    # initiatives, newest first
forge use <name>              # make it the active initiative (global)
forge show                    # outcome, next action, DoD, blockers, decisions, progress
\`\`\`
Target a specific one without switching: add \`--in <name>\` to any command.

## Checkpoint (propose first, run after the user confirms)
\`\`\`
forge log "Implemented login endpoint"
forge decide "Use bcrypt" --why "reason" --alt "argon2 (rejected: ...)"
forge next "Add refresh tokens"
forge stage building          # planning|building|blocked|review|paused|done
forge dod add "Login works"
forge dod done 1              # number or unique text
forge block "Waiting on API key"      # sets stage blocked
forge unblock 1 --why "Key received"
forge remember "User prefers PostgreSQL" --category preference
\`\`\`
Checkpoint at: decisions finalized, blockers added/resolved, DoD items completed, next action changed, session end, or when the user asks. Do not checkpoint routine steps.

When every DoD item is complete, offer \`forge complete "summary"\` (fills the completion record: summary, key decisions, artifacts).
`;

function home(...parts) {
  return join(process.env.FORGE_HARNESS_HOME || homedir(), ...parts);
}

export function installTargets() {
  return {
    skills: [home(".claude", "skills", "forge", "SKILL.md"), home(".agents", "skills", "forge", "SKILL.md")],
    notes: [home(".claude", "CLAUDE.md"), home(".codex", "AGENTS.md"), home(".pi", "agent", "AGENTS.md")],
  };
}

function withBlock(existing, block) {
  const start = existing.indexOf(BEGIN);
  const end = existing.indexOf(END);
  if (start !== -1 && end > start) {
    return existing.slice(0, start) + block + existing.slice(end + END.length);
  }
  return `${existing}${existing && !existing.endsWith("\n") ? "\n" : ""}${existing ? "\n" : ""}${block}\n`;
}

function withoutBlock(existing) {
  const start = existing.indexOf(BEGIN);
  const end = existing.indexOf(END);
  if (start === -1 || end < start) return existing;
  return (existing.slice(0, start) + existing.slice(end + END.length)).replace(/\n{3,}/g, "\n\n").trimStart();
}

/** Returns a list of { path, action } and writes them when apply is true. */
export function install({ apply = false, uninstall = false } = {}) {
  const { skills, notes } = installTargets();
  const plan = [];

  for (const file of skills) {
    plan.push({ path: file, action: uninstall ? "skip (remove manually)" : existsSync(file) ? "update" : "create" });
    if (apply && !uninstall) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, GLOBAL_SKILL, "utf8");
    }
  }

  for (const file of notes) {
    const current = existsSync(file) ? readFileSync(file, "utf8") : "";
    const has = current.includes(BEGIN);
    plan.push({
      path: file,
      action: uninstall ? (has ? "remove forge block" : "nothing to remove") : has ? "update forge block" : existsSync(file) ? "append forge block" : "create",
    });
    if (apply) {
      if (uninstall) {
        if (has) writeFileSync(file, withoutBlock(current), "utf8");
      } else {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, withBlock(current, NOTE), "utf8");
      }
    }
  }
  return plan;
}
