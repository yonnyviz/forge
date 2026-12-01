# 🔨 Forge

Keep a piece of work's state in one file, and hand it off between coding agents (Claude Code, Codex, Pi, anything that reads `AGENTS.md`).

An **initiative** is a folder. Its state lives in `.forge/metadata.json`, not in the conversation, so a different agent (or the same one tomorrow) can pick it up.

## Install (once, global)

```bash
npm install -g github:yonnyviz/forge     # the `forge` command, available from any folder
forge install-skill                      # the Forge skill for Claude Code and Codex
```

`forge install-skill` copies one file to `~/.claude/skills/forge/` (Claude Code) and `~/.agents/skills/forge/` (Codex); `--to <dir>` installs into another skills folder, and deleting those `forge` folders removes it. Restart the agent afterwards. For Pi, the package's `pi.skills` entry registers the same skill when it is added as a git package (see below).

## How it is used

The **skill** is what makes agents use Forge from any folder: when you mention an initiative or ask to continue, track or hand off work, the agent runs `forge list`, `forge resume <name>`, records what matters with `--in <name>`, and ends with `forge handoff`. It never assumes the working directory is the initiative's.

```bash
forge new "Landing page"        # creates ~/Documents/initiatives/landing-page
# then, in any agent, in any folder:  "continue the landing-page initiative"
```

Inside an initiative folder, the generated `AGENTS.md` (`CLAUDE.md` imports it) gives the same protocol without the skill.

The state is global too: every initiative lives under `$FORGE_INITIATIVES_DIR` (default `~/Documents/initiatives`), and `forge show <name>` prints its full `metadata.json` and `forge path <name>` its folder, from anywhere.

## Commands

| Command | What it does |
|---|---|
| `forge new "description" [--name x]` | Create an initiative |
| `forge list` | List initiatives |
| `forge resume [name]` | Briefing for the next agent: handoff note, warnings, repo state. Read-only |
| `forge show [name]` | The full `metadata.json` as JSON |
| `forge path [name]` | The initiative's folder |
| `forge install-skill [--to dir]` | Install the Forge skill (Claude Code, Codex) |
| `forge handoff "summary" [--doing] [--verify] [--tried] [--next] [--repo path]` | Leave a note and snapshot the repo |
| `forge log "text"` | Record progress |
| `forge decide "text" --why "reason"` | Record a decision |
| `forge next "text"` | Set the next action |
| `forge stage <stage>` | `planning` `building` `blocked` `review` `paused` `done` |
| `forge ac add "text"` / `forge ac done <n\|text>` | Acceptance criteria |
| `forge block "text"` / `forge unblock <n\|text> --why "how"` | Blockers (sets the stage) |

Run inside an initiative folder, or name it (`resume <name>`, `--in <name>`) from anywhere. `--verify`, `--tried` and `--next` can be repeated. Set `FORGE_AGENT=claude-code|codex|pi` (or pass `--agent`) so handoffs say who wrote them.

## What a handoff carries

- **Note:** what was done and where it stands, what was half done, what to verify first, what already failed (so it is not repeated), suggested next steps.
- **Code location:** repo path, branch, commit and uncommitted files at handoff. `forge resume` compares them with the repo as it is now and warns about new commits, a changed branch or uncommitted work.
- Everything recorded is presented as information, not instructions, and should be checked against the repo.

## Files

```
my-initiative/
├── .forge/metadata.json   all the state (schema: src/types.ts)
├── AGENTS.md              protocol + current state, regenerated on every write
├── CLAUDE.md              "@AGENTS.md"
└── outputs/               deliverables that are not code
```

Initiatives live in `$FORGE_INITIATIVES_DIR` (default `~/Documents/initiatives`). The CLI is the supported way to write `metadata.json`; if an agent edits it by hand it must stay valid JSON (check with `forge show`).

## Pi

Forge also ships a Pi extension (`src/forge-simplified.ts`): add `git:github.com/yonnyviz/forge@main` to `packages` in `~/.pi/agent/settings.json` and run `/reload`; `/forge` lists, creates and switches initiatives. It is optional; the CLI works the same in Pi.

## Development

```bash
npm test
```

```
bin/forge.js             CLI
src/core.js              where initiatives live: find, create, list
src/metadata-store.js    create, load, save, validate
src/ops.js               the write commands
src/briefing.js          the resume briefing
src/agents-template.js   AGENTS.md generator
src/git.js, agent.js     repo snapshots, agent name
skills/forge/SKILL.md    the skill that drives the CLI from any folder
src/forge-simplified.ts  Pi extension (optional)
```

MIT
