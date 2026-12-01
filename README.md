# 🔨 Forge

Keep a piece of work's state in one file, and hand it off between coding agents (Claude Code, Codex, Pi, anything that reads `AGENTS.md`).

An **initiative** is a folder. Its state lives in `.forge/metadata.json`, not in the conversation, so a different agent (or the same one tomorrow) can pick it up.

## Quick start

```bash
git clone https://github.com/yonnyviz/forge && cd forge && npm link   # provides the `forge` command

forge new "Landing page"          # creates ~/Documents/initiatives/landing-page
cd ~/Documents/initiatives/landing-page
claude                            # or: codex / pi
```

The agent reads `AGENTS.md` (Claude Code reads `CLAUDE.md`, which imports it), runs `forge resume`, works, and ends with `forge handoff`.

To use an initiative from another folder, name it: `forge resume landing-page`, `forge log "..." --in landing-page`. To make agents aware of Forge everywhere, add a line to your global instructions (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`, `~/.pi/agent/AGENTS.md`):

> Long-running work is tracked with the `forge` CLI. When I mention an initiative, run `forge list` then `forge resume <name>`. When you stop, run `forge handoff "summary"`.

## Commands

| Command | What it does |
|---|---|
| `forge new "description" [--name x]` | Create an initiative |
| `forge list` | List initiatives |
| `forge resume [name]` | Briefing for the next agent: handoff note, warnings, repo state. Read-only |
| `forge handoff "summary" [--doing] [--verify] [--tried] [--next] [--repo path]` | Leave a note and snapshot the repo |
| `forge log "text"` | Record progress |
| `forge decide "text" --why "reason"` | Record a decision |
| `forge next "text"` | Set the next action |
| `forge stage <stage>` | `planning` `building` `blocked` `review` `paused` `done` |
| `forge ac add "text"` / `forge ac done <n\|text>` | Acceptance criteria |
| `forge block "text"` / `forge unblock <n\|text> --why "how"` | Blockers (sets the stage) |

Run inside an initiative folder, or add `--in <name>` from anywhere. `--verify`, `--tried` and `--next` can be repeated. Set `FORGE_AGENT=claude-code|codex|pi` (or pass `--agent`) so handoffs say who wrote them.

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

Initiatives live in `$FORGE_INITIATIVES_DIR` (default `~/Documents/initiatives`). The CLI is the supported way to write `metadata.json`; if an agent edits it by hand it must stay valid JSON (check with `forge resume`).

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
src/forge-simplified.ts  Pi extension (optional)
```

MIT
