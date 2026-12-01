#!/usr/bin/env node
/**
 * Forge CLI - works with any agent harness (Claude Code, Codex, Pi, ...).
 */

import { relative } from "node:path";
import {
  createInitiative,
  initiativesDir,
  listInitiatives,
  metadataPath,
  resolveInitiative,
  setActive,
  syncInitiative,
} from "../src/core.js";
import { install } from "../src/install.js";
import * as ops from "../src/ops.js";
import {
  loadMetadata,
  suggestInitiativeName,
  toKebabCase,
} from "../src/metadata-store.js";

const HELP = `forge - initiative workspaces for any coding agent

Usage:
  forge new "description" [--name kebab-name]   Create an initiative
  forge list                                    List initiatives
  forge use <name>                              Set the active initiative (global, any folder)
  forge show | status                           Full state / one-line summary
  forge sync | check | path <name>              Regenerate files / validate / print directory

Update (propose first, run after the user confirms):
  forge log "text"                              Add a progress entry
  forge decide "text" --why "..." [--alt "..."] Record a decision
  forge next "text"                             Set the next action
  forge stage <stage>                           planning|building|blocked|review|paused|done
  forge ac add "text" | forge ac done <n|text>
  forge block "text" | forge unblock <n|text> --why "..."
  forge complete "summary" [--force]            Mark done (needs all AC items complete unless --force)
  forge remember "text" [--category preference|fact|tip|context]

Setup:
  forge install [--apply] [--uninstall]         Global skill + notes for Claude, Codex, Pi (dry-run by default)

Target: --in <name|path>, else $FORGE_ACTIVE, else the initiative containing the cwd,
else the one set by \`forge use\`. Initiatives live in $FORGE_INITIATIVES_DIR
(default ~/Documents/initiatives).`;

/** Split argv into positionals and flags (--in, --why, --alt, --category, --apply, --uninstall). */
function parseArgs(args) {
  const pos = [];
  const flags = { alt: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--alt") flags.alt.push(args[++i]);
    else if (a === "--apply" || a === "--uninstall" || a === "--force") flags[a.slice(2)] = true;
    else if (a.startsWith("--")) flags[a.slice(2)] = args[++i];
    else pos.push(a);
  }
  return { pos, flags };
}

function target(flags) {
  return resolveInitiative({ explicit: flags.in });
}

function parseNew(args) {
  let name;
  const words = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--name") name = args[++i];
    else words.push(args[i]);
  }
  return { name, description: words.join(" ").trim() };
}

function main(argv) {
  const [cmd, ...args] = argv;

  switch (cmd) {
    case "new": {
      const { name, description } = parseNew(args);
      if (!description) throw new Error('Usage: forge new "description" [--name kebab-name]');
      const finalName = name ? toKebabCase(name) : suggestInitiativeName(description);
      if (!finalName) throw new Error("Could not derive a name; pass --name");
      const { path } = createInitiative(finalName, description);
      console.log(`Created ${finalName}\n${path}\nOpen your agent (claude, codex, pi...) in that directory.`);
      return;
    }
    case "list": {
      const items = listInitiatives();
      if (items.length === 0) {
        console.log(`No initiatives in ${initiativesDir()}`);
        return;
      }
      for (const { metadata: m } of items) {
        console.log(`${m.name}\t${m.stage}\t${m.nextAction}`);
      }
      return;
    }
    case "use": {
      const name = args[0];
      if (!name) throw new Error("Usage: forge use <name>");
      const path = setActive(name);
      console.log(`Active initiative: ${name}\n${path}`);
      return;
    }
    case "show": {
      const { flags } = parseArgs(args);
      console.log(ops.formatShow(loadMetadata(metadataPath(target(flags)))));
      return;
    }
    case "status": {
      const { pos, flags } = parseArgs(args);
      const m = loadMetadata(metadataPath(resolveInitiative({ explicit: flags.in || pos[0] })));
      const done = m.acceptanceCriteria.filter((d) => d.completed).length;
      console.log(
        [
          m.displayName,
          `Stage: ${m.stage}`,
          `Next:  ${m.nextAction}`,
          `AC:   ${done}/${m.acceptanceCriteria.length}`,
          `Blockers: ${m.blockers.filter((b) => b.active).length} active`,
          `Questions: ${m.questions.filter((q) => q.open).length} open`,
        ].join("\n")
      );
      return;
    }
    case "sync": {
      const { pos, flags } = parseArgs(args);
      const root = resolveInitiative({ explicit: flags.in || pos[0] });
      syncInitiative(root);
      console.log(`Synced ${relative(process.cwd(), root) || "."}`);
      return;
    }
    case "check": {
      const { pos, flags } = parseArgs(args);
      loadMetadata(metadataPath(resolveInitiative({ explicit: flags.in || pos[0] }))); // throws when invalid
      console.log("metadata.json is valid");
      return;
    }
    case "path": {
      if (!args[0]) throw new Error("Usage: forge path <name>");
      const hit = listInitiatives().find((i) => i.metadata.name === args[0]);
      if (!hit) throw new Error(`Initiative '${args[0]}' not found`);
      console.log(hit.path);
      return;
    }
    case "log":
    case "complete":
    case "next":
    case "stage":
    case "decide":
    case "remember":
    case "block":
    case "unblock":
    case "ac":
    case "dod": {
      const { pos, flags } = parseArgs(args);
      const path = target(flags);
      let msg;
      if (cmd === "complete") msg = ops.completeInitiative(path, pos.join(" "), { force: !!flags.force });
      else if (cmd === "log") msg = ops.logProgress(path, pos.join(" "));
      else if (cmd === "next") msg = ops.setNext(path, pos.join(" "));
      else if (cmd === "stage") msg = ops.setStage(path, pos[0]);
      else if (cmd === "decide") msg = ops.addDecision(path, pos.join(" "), flags.why, flags.alt);
      else if (cmd === "remember") msg = ops.remember(path, pos.join(" "), flags.category);
      else if (cmd === "block") msg = ops.addBlocker(path, pos.join(" "));
      else if (cmd === "unblock") msg = ops.resolveBlocker(path, pos.join(" "), flags.why);
      else if (pos[0] === "add") msg = ops.addAC(path, pos.slice(1).join(" "));
      else if (pos[0] === "done") msg = ops.completeAC(path, pos.slice(1).join(" "));
      else throw new Error('Usage: forge ac add "text" | forge ac done <n|text>');
      console.log(msg);
      return;
    }
    case "install": {
      const { flags } = parseArgs(args);
      const plan = install({ apply: !!flags.apply, uninstall: !!flags.uninstall });
      for (const { path, action } of plan) console.log(`${action}\t${path}`);
      console.log(flags.apply ? "Done." : "Dry run. Re-run with --apply to write these files.");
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

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(`forge: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
