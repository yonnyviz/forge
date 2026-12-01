# 🔨 Forge Extension

Manage initiatives with a single structured metadata file and an auto-loaded agent guide. Works with any coding agent: **Claude Code, Codex, Pi** and anything that reads `AGENTS.md`.

## 📑 Contents

- [Quick Start](#-quick-start)
- [Use with any harness](#-use-with-any-harness)
- [`/forge` Command (Pi)](#-forge-command)
- [Installation](#-installation)
- [How It Works](#-how-it-works)
- [Configuration](#-configuration)
- [File Structure](#-file-structure)
- [Metadata Fields](#-metadata-fields)
- [State Management](#-state-management)
- [Development](#-development)

---

## ⚡ Quick Start

```bash
# 1. Add the git package to Pi settings (~/.pi/agent/settings.json)
{ "packages": ["git:github.com/yonnyviz/forge@main"] }

# 2. Reload Pi
/reload

# 3. Run Forge
/forge
```

---

## 🔌 Use with any harness

Forge state is plain files, so any agent can use it. The core is a CLI plus generated files; Pi additionally gets a `/forge` command.

```bash
git clone https://github.com/yonnyviz/forge && cd forge && npm link   # provides `forge`
forge new "Build a landing page"        # creates the initiative
cd ~/Documents/initiatives/build-a-landing-page
claude        # or: codex   /   pi
```

Every initiative contains the files each harness reads:

| File | Read by |
|---|---|
| `AGENTS.md` | Codex, Pi, Cursor, Copilot and other `AGENTS.md` harnesses |
| `CLAUDE.md` (`@AGENTS.md`) | Claude Code |
| `.claude/skills/forge/SKILL.md` | Claude Code skill (checkpoint protocol) |
| `.agents/skills/forge/SKILL.md` | Codex skill |

### Epics and initiatives

An **epic** groups smaller initiatives (one level: epic → initiatives). Folders stay flat; the link is the child's `parent` field, and an epic's children are derived, never stored.

```bash
forge new "Launch website" --epic                 # create an epic
forge new "Landing page" --parent launch-website  # create a child
forge epic <initiative> <epic> | --none           # move / detach
forge list --tree                                 # epics with their children
forge show --in launch-website                    # board of children
```

A child's `AGENTS.md` includes its epic's outcome, constraints, recent decisions and sibling initiatives, so an agent working on one piece keeps the big picture. The epic's `AGENTS.md` shows the children's stages and updates whenever one changes. `forge complete` on an epic requires all children done (or `--force`).

### Handoff between agents

Forge doubles as a handoff: an agent leaves what was *in flight*, not just what is done, and the next agent (same or different harness) gets a prioritised briefing.

```bash
forge start my-initiative      # begin a session + print the briefing
forge handoff "Endpoint wired, tests missing" \
  --doing "writing retry tests" --verify "run npm test" \
  --tried "mocking fetch globally broke other suites" --next "finish retry tests"
forge resume [--json]          # the briefing again, without starting a session
forge repo add [path]          # register the git repo where the code lives
forge end                      # end a session (reminds you if no handoff was left)
```

- **Handoff note** (`handoff`): summary, what was in progress, what to verify first, what already failed, suggested next steps.
- **Code location** (`repos[]`): path, branch, commit and uncommitted files, snapshotted at handoff. The briefing compares them with the repo as it is now (commits since, branch changes, uncommitted work).
- **Attribution**: sessions, progress and decisions record the agent (`claude-code`, `codex`, ...). Detected from the environment, best effort; set `FORGE_AGENT` or `--agent` for a reliable value.
- **Abandoned sessions**: a session that never ended is flagged to the next agent as "may have stopped mid-task".
- Recorded text is presented as information, not instructions, and should be checked against the repo.

### Global access (any folder, any session)

```bash
forge install            # dry run: shows what it would write
forge install --apply    # global skill + marked note for Claude, Codex, Pi
forge use my-initiative  # set the active initiative from anywhere
forge show               # load its state
forge log "..."  ·  forge decide "..." --why "..."  ·  forge next "..."  ·  forge stage building
forge ac add|done  ·  forge block / unblock  ·  forge remember "..."  ·  forge complete "summary"
```

Which initiative a command targets: `--in <name>` > `$FORGE_ACTIVE` > the initiative containing the cwd > the one set by `forge use`. Note that `forge use` is stored globally, so two sessions share it; use `--in` or `$FORGE_ACTIVE` to pin one per session.

---

## 🚀 `/forge` Command

| Invocation | Description |
|---|---|
| `/forge` | Outside an initiative: list initiatives (stage shown) to switch to one, or create a new one. Inside one: show its stage and next action |
| `/forge new "description"` | Create an initiative from a description |

### 📝 Create an initiative
1. `/forge` → **➕ Create new initiative** (or `/forge new "..."`)
2. Describe the goal → confirm the suggested kebab-case name
3. Optionally start a fresh Pi session inside it

Creates: `.forge/metadata.json`, `AGENTS.md`, `outputs/`

---

## 📦 Installation

Pi discovers this extension automatically via the git package system — no manual copying required.

### 1. Add the git package

Edit `~/.pi/agent/settings.json` (create it if missing):

```json
{
  "packages": [
    "git:github.com/yonnyviz/forge@main"
  ]
}
```

### 2. Reload Pi

```
/reload
```

Pi will fetch the repo, read `package.json`, auto-load `src/forge-simplified.ts`, and register `/forge`.

### 3. (Optional) Set initiatives directory

Default location: `~/Documents/initiatives`

```bash
export FORGE_INITIATIVES_DIR="$HOME/Documents/initiatives"   # add to ~/.zshrc or ~/.bashrc
# or inline:
FORGE_INITIATIVES_DIR=$HOME/my-initiatives pi
```

### 4. Verify

Run `/forge` — you should see the initiative selection prompt.

---

## ⚙️ How It Works

Pi discovers extensions from:
- **Auto-discovery:** `~/.pi/agent/extensions/` (global), `.pi/extensions/` (project-local)
- **Git packages:** `git:` prefix in `settings.json`
- **NPM packages:** `npm:` prefix

Forge uses the **git package** approach:
1. `package.json` declares `pi.extensions` → `./src/forge-simplified.ts`
2. Pi clones the repo and reads `package.json`
3. The TypeScript extension auto-loads via jiti (no build step)
4. Changes are picked up on the next `/reload`

---

## 🔧 Configuration

| Variable | Default | Purpose |
|---|---|---|
| `FORGE_INITIATIVES_DIR` | `~/Documents/initiatives` | Root directory for all initiatives |

```bash
/forge                                          # default location
export FORGE_INITIATIVES_DIR="$HOME/Projects/work" && pi   # custom location
FORGE_INITIATIVES_DIR="$HOME/initiatives" pi     # inline
```

---

## 🗂️ File Structure

| Path | Purpose |
|---|---|
| `.forge/metadata.json` | **All initiative data**: outcome, stage, next action, acceptance criteria, progress, decisions, blockers, questions, outputs, memory |
| `AGENTS.md` | Agent context file: workspace map, working protocol and current state (generated from the metadata) |
| `CLAUDE.md`, `.claude/skills/`, `.agents/skills/` | Claude Code / Codex integration (generated) |
| `outputs/` | Deliverables and artifacts |

`AGENTS.md` is loaded automatically by the harness from the current directory, so any agent launched inside an initiative gets the protocol without running a command.

---

## 🏷️ Metadata Fields

| Field | Values / Type |
|---|---|
| `type`, `parent` | `epic` or `initiative` (default); `parent` = the epic's name (initiatives only) |
| `stage` | `planning` \| `building` \| `blocked` \| `review` \| `paused` \| `done` |
| `nextAction` | Immediate next step |
| `acceptanceCriteria[]` | Completion criteria with `completed` flag |
| `progress[]`, `decisions[]`, `blockers[]`, `questions[]` | Work log |
| `outputs[]`, `memory[]` | Deliverables, context to remember |
| `handoff`, `repos[]`, `sessions[]` | Note for the next agent, where the code is and its state, who worked when |

Full schema: [`src/types.ts`](src/types.ts).

---

## 🔄 State Management

The active initiative is derived from Pi's current working directory:

- A running Pi process cannot switch to another initiative root in place.
- Selecting another initiative in `/forge` starts a fresh Pi session in its directory.

---

## 🛠️ Development

```bash
npm test
```

```
forge/
├── src/
│   ├── forge-simplified.ts   # Pi extension entry point (/forge)
│   ├── core.js               # Harness-agnostic create/sync/list
│   ├── metadata-store.js # Create, load, save, validate metadata
│   ├── agents-template.js    # AGENTS.md generator
│   └── types.ts              # Metadata schema
├── bin/forge.js              # CLI
├── skills/forge/SKILL.md     # Agent skill: checkpoint protocol
├── test/metadata-store.test.js
└── package.json              # Extension manifest
```

## 🤝 Contributing

1. Fork and clone the repository
2. Edit `src/forge-simplified.ts` or the metadata modules
3. Run `npm test`
4. Point your `settings.json` to your fork and run `/reload` in Pi

---

## 📄 License

MIT
