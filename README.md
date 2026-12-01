# 🔨 Forge Extension

Manage initiatives inside Pi with a single structured metadata file and an auto-loaded agent guide.

## 📑 Contents

- [Quick Start](#-quick-start)
- [`/forge` Command](#-forge-command)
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
| `.forge/metadata.json` | **All initiative data**: outcome, stage, next action, definition of done, progress, decisions, blockers, questions, outputs, memory |
| `AGENTS.md` | Pi context file: workspace map, working protocol and current state (generated from the metadata) |
| `outputs/` | Deliverables and artifacts |

`AGENTS.md` is loaded automatically by Pi from the current directory, so any agent launched inside an initiative gets the protocol without running `/forge`.

---

## 🏷️ Metadata Fields

| Field | Values / Type |
|---|---|
| `stage` | `planning` \| `building` \| `blocked` \| `review` \| `paused` \| `done` |
| `nextAction` | Immediate next step |
| `definitionOfDone[]` | Completion criteria with `completed` flag |
| `progress[]`, `decisions[]`, `blockers[]`, `questions[]` | Work log |
| `outputs[]`, `memory[]`, `sessions[]` | Deliverables, context to remember, session index |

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
│   ├── metadata-store.ts/.js # Create, load, save, validate metadata
│   ├── agents-template.js    # AGENTS.md generator
│   └── types.ts              # Metadata schema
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
