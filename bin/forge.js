#!/usr/bin/env node
/**
 * Forge CLI: initiative state and handoff for any coding agent.
 */

import { copyFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildBriefing } from "../src/briefing.js";
import { createInitiative, initiativesDir, listInitiatives, metadataPath, resolveInitiative } from "../src/core.js";
import { loadMetadata, suggestInitiativeName, toKebabCase } from "../src/metadata-store.js";
import * as ops from "../src/ops.js";

const HELP = `forge - keep an initiative's state in a file, and hand it off between agents

  forge new "description" [--name kebab-name]   Create an initiative
  forge list                                    List initiatives
  forge resume [name]                           Briefing: handoff note, warnings, repo state
  forge show [name]                             The full metadata.json, as JSON (from any folder)
  forge path [name]                             Folder of the initiative (to read or open its files)

  forge handoff "summary" [--doing "..."] [--verify "..."] [--tried "..."] [--next "..."] [--repo path]
                                                Leave a note for the next agent
                                                (--verify, --tried and --next can be repeated)

  forge log "text"                              Record progress
  forge decide "text" --why "reason"            Record a decision
  forge next "text"                             Set the next action
  forge stage <stage>                           planning|building|blocked|review|paused|done
  forge ac add "text" | forge ac done <n|text>  Acceptance criteria
  forge block "text" | forge unblock <n|text> --why "how"

  forge install-skill [--to <skills dir>]       Install the Forge skill for Claude Code (~/.claude/skills)
                                                and Codex (~/.agents/skills), so agents use forge from any folder

Run inside an initiative folder, or add --in <name> from anywhere.
Initiatives live in $FORGE_INITIATIVES_DIR (default ~/Documents/initiatives).
Set FORGE_AGENT (or --agent <name>) so handoffs say who wrote them.`;

const REPEATABLE = new Set(["next", "tried", "verify"]);

/** Split argv into positionals and --flags (repeatable ones collect into arrays). */
function parseArgs(args) {
  const pos = [];
  const flags = { next: [], tried: [], verify: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (!a.startsWith("--")) pos.push(a);
    else if (REPEATABLE.has(a.slice(2))) flags[a.slice(2)].push(args[++i]);
    else flags[a.slice(2)] = args[++i];
  }
  return { pos, flags };
}

function main(argv) {
  const agentIdx = argv.indexOf("--agent");
  if (agentIdx !== -1 && argv[agentIdx + 1]) process.env.FORGE_AGENT = argv[agentIdx + 1];

  const [cmd, ...args] = argv;
  const { pos, flags } = parseArgs(args);
  const target = (positionalName) => resolveInitiative({ explicit: flags.in || positionalName });
  const text = () => pos.join(" ");

  switch (cmd) {
    case "new": {
      if (!text()) throw new Error('Usage: forge new "description" [--name kebab-name]');
      const name = flags.name ? toKebabCase(flags.name) : suggestInitiativeName(text());
      if (!name) throw new Error("Could not derive a name; pass --name");
      const { path } = createInitiative(name, text());
      console.log(`Created ${name}\n${path}\nOpen your agent (claude, codex, pi...) in that folder.`);
      return;
    }
    case "list": {
      const items = listInitiatives();
      if (!items.length) console.log(`No initiatives in ${initiativesDir()}`);
      for (const { metadata: m } of items) console.log(`${m.name}\t${m.stage}\t${m.nextAction}`);
      return;
    }
    case "resume":
      console.log(buildBriefing(loadFrom(target(pos[0]))));
      return;
    case "show":
      console.log(JSON.stringify(loadFrom(target(pos[0])), null, 2));
      return;
    case "path":
      console.log(target(pos[0]));
      return;
    case "handoff":
      console.log(
        ops.writeHandoff(
          target(),
          { summary: text(), inProgress: flags.doing, nextSteps: flags.next, triedAndFailed: flags.tried, verifyFirst: flags.verify },
          { repoPath: flags.repo }
        )
      );
      return;
    case "log":
      console.log(ops.logProgress(target(), text()));
      return;
    case "decide":
      console.log(ops.addDecision(target(), text(), flags.why));
      return;
    case "next":
      console.log(ops.setNext(target(), text()));
      return;
    case "stage":
      console.log(ops.setStage(target(), pos[0]));
      return;
    case "block":
      console.log(ops.addBlocker(target(), text()));
      return;
    case "unblock":
      console.log(ops.resolveBlocker(target(), text(), flags.why));
      return;
    case "ac": {
      const rest = pos.slice(1).join(" ");
      if (pos[0] === "add") console.log(ops.addAC(target(), rest));
      else if (pos[0] === "done") console.log(ops.completeAC(target(), rest));
      else throw new Error('Usage: forge ac add "text" | forge ac done <n|text>');
      return;
    }
    case "install-skill": {
      const source = fileURLToPath(new URL("../skills/forge/SKILL.md", import.meta.url));
      const dirs = flags.to ? [flags.to] : [join(homedir(), ".claude", "skills"), join(homedir(), ".agents", "skills")];
      for (const dir of dirs) {
        const target = join(dir, "forge", "SKILL.md");
        mkdirSync(join(dir, "forge"), { recursive: true });
        copyFileSync(source, target);
        console.log(`Installed ${target}`);
      }
      console.log("Restart the agent so it picks the skill up. To remove it, delete those forge folders.");
      return;
    }
    case undefined:
    case "help":
    case "--help":
    case "-h":
      console.log(HELP);
      return;
    default:
      throw new Error(`Unknown command '${cmd}'\n\n${HELP}`);
  }
}

const loadFrom = (initPath) => loadMetadata(metadataPath(initPath));

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`forge: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
