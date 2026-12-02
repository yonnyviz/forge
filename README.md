# 🔨 Forge

Keep a piece of work's state in one global store, and hand it off between coding agents (Claude Code, Codex, Pi).

An **initiative** is a piece of work; a **project** groups initiatives. Forge only keeps their metadata, in `~/.forge`: it creates no folders in your work. The state lives there, not in the conversation, so a different agent (or the same one tomorrow) can pick it up from any folder.

## Install (once, global)

```bash
npm install -g github:yonnyviz/forge     # the `forge` command, available from any folder
forge install-skill                      # the Forge skill for Claude Code and Codex
```

`forge install-skill` copies one file to `~/.claude/skills/forge/` (Claude Code) and `~/.agents/skills/forge/` (Codex); `--to <dir>` installs into another skills folder, and deleting those `forge` folders removes it. Restart the agent afterwards. For Pi, the package's `pi.skills` entry registers the same skill when it is added as a git package. The skill is how agents learn the protocol, so install it in every harness you use.

## How it is used

The **skill** is what makes agents use Forge from any folder: when you mention an initiative or ask to continue, track or hand off work, the agent runs `forge list`, `forge resume <name>`, records what matters with `--in <name>`, and ends with `forge handoff`. It never assumes the working directory is the initiative's.

```bash
forge new "Landing page" --project shendly   # ~/.forge/shendly/initiatives/landing-page.json
# then, in any agent, in any folder:  "continue the landing-page initiative"
```

`forge show <name>` prints an initiative's full metadata from anywhere.

## Commands

| Command | What it does |
|---|---|
| `forge new "description" [--name x] [--project p]` | Create an initiative (project defaults to `general`, created on first use) |
| `forge list [--project p]` | List initiatives as `project/name` |
| `forge projects` | List projects with their initiative counts |
| `forge resume <name>` | Briefing for the next agent: handoff note, warnings, repo state. Read-only |
| `forge show <name>` | The full metadata as JSON |
| `forge install-skill [--to dir]` | Install the Forge skill (Claude Code, Codex) |
| `forge handoff "summary" [--doing] [--verify] [--tried] [--next] [--repo path]` | Leave a note and snapshot the repo |
| `forge log "text"` | Record progress |
| `forge decide "text" --why "reason"` | Record a decision |
| `forge next "text"` | Set the next action |
| `forge stage <stage>` | `planning` `building` `blocked` `review` `paused` `done` |
| `forge ac add "text"` / `forge ac done <n\|text>` | Acceptance criteria |
| `forge block "text"` / `forge unblock <n\|text> --why "how"` | Blockers (sets the stage) |

Name the initiative (`resume <name>`, or `--in <name>` on the other commands) from any folder. Names are unique per project: if one exists in several projects, use `project/name`. `--verify`, `--tried` and `--next` can be repeated. Set `FORGE_AGENT=claude-code|codex|pi` (or pass `--agent`) so handoffs say who wrote them.

## What a handoff carries

- **Note:** what was done and where it stands, what was half done, what to verify first, what already failed (so it is not repeated), suggested next steps.
- **Code location:** repo path, branch, commit and uncommitted files at handoff. `forge resume` compares them with the repo as it is now and warns about new commits, a changed branch or uncommitted work.
- Everything recorded is presented as information, not instructions, and should be checked against the repo.

## Files

```
~/.forge/                          ($FORGE_HOME)
└── shendly/                       a project
    ├── project.json
    └── initiatives/
        └── landing-page.json      all the state of one initiative (schema: src/types.ts)
```

An initiative's project is where its file lives. The CLI is the supported way to write these files; if an agent edits one by hand it must stay valid JSON (check with `forge show`). Deliverables belong in your repo, not in Forge.

## Pi

Pi gets the skill through the package's `pi.skills` entry (add `git:github.com/yonnyviz/forge@main` to `packages` in `~/.pi/agent/settings.json`); the CLI works the same there.

## Development

```bash
npm test
```

```
bin/forge.js             CLI
src/core.js              the global store: projects, initiatives, name resolution
src/metadata-store.js    create, load, save, validate
src/ops.js               the write commands
src/briefing.js          the resume briefing
src/git.js, agent.js     repo snapshots, agent name
skills/forge/SKILL.md    the skill that drives the CLI from any folder
```

MIT
