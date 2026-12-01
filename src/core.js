/**
 * Forge core - harness-agnostic initiative operations.
 * Used by the CLI (bin/forge.js) and the Pi extension.
 *
 * Harness integration files written into every initiative:
 *   AGENTS.md                       Codex, Pi, Cursor, Copilot... (the shared standard)
 *   CLAUDE.md                       Claude Code (imports AGENTS.md)
 *   .claude/skills/forge/SKILL.md   Claude Code skill
 *   .agents/skills/forge/SKILL.md   Codex skill
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve, parse } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  createMetadata,
  loadMetadata,
  saveMetadata,
  isValidKebabCase,
} from "./metadata-store.js";
import { generateAgentsMd } from "./agents-template.js";

const SKILL_SOURCE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "skills",
  "forge",
  "SKILL.md"
);

const SKILL_TARGETS = [
  join(".claude", "skills", "forge", "SKILL.md"),
  join(".agents", "skills", "forge", "SKILL.md"),
];

const CLAUDE_MD = "@AGENTS.md\n";

export function metadataPath(initPath) {
  return join(initPath, ".forge", "metadata.json");
}

/** Root directory holding all initiatives (FORGE_INITIATIVES_DIR). */
export function initiativesDir() {
  const raw = process.env.FORGE_INITIATIVES_DIR || join(homedir(), "Documents", "initiatives");
  return resolve(raw.replace(/^~(?=$|\/)/, homedir()));
}

/** Walk up from `start` to the nearest directory containing .forge/metadata.json. */
export function findInitiativeRoot(start = process.cwd()) {
  let dir = resolve(start);
  const { root } = parse(dir);
  while (true) {
    if (existsSync(metadataPath(dir))) return dir;
    if (dir === root) return null;
    dir = dirname(dir);
  }
}

export const isEpic = (m) => m.type === "epic";

/** Epic context for an initiative: its parent epic, siblings and (for epics) children. */
export function relatedContext(initPath, metadata) {
  const all = listInitiatives(dirname(initPath)).map((i) => i.metadata);
  const children = isEpic(metadata) ? all.filter((m) => m.parent === metadata.name) : [];
  const parent = metadata.parent ? all.find((m) => m.name === metadata.parent && isEpic(m)) || null : null;
  const siblings = parent ? all.filter((m) => m.parent === parent.name && m.name !== metadata.name) : [];
  return { parent, siblings, children };
}

/** Write/refresh every harness integration file from the metadata. */
export function writeHarnessFiles(initPath, metadata, { cascade = true } = {}) {
  writeFileSync(
    join(initPath, "AGENTS.md"),
    generateAgentsMd(metadata, relatedContext(initPath, metadata)),
    "utf8"
  );

  // Keep the parent epic's board in sync when a child changes.
  if (cascade && metadata.parent) {
    const parentPath = join(dirname(initPath), metadata.parent);
    if (existsSync(metadataPath(parentPath))) {
      try {
        writeHarnessFiles(parentPath, loadMetadata(metadataPath(parentPath)), { cascade: false });
      } catch {
        // an invalid parent must not block writing the child
      }
    }
  }

  // Never overwrite a CLAUDE.md the user customised.
  const claudeMd = join(initPath, "CLAUDE.md");
  if (!existsSync(claudeMd)) writeFileSync(claudeMd, CLAUDE_MD, "utf8");

  if (existsSync(SKILL_SOURCE)) {
    const skill = readFileSync(SKILL_SOURCE, "utf8");
    for (const target of SKILL_TARGETS) {
      const file = join(initPath, target);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, skill, "utf8");
    }
  }
}

/** Create a new initiative on disk. Returns { path, metadata }. */
export function createInitiative(name, description, baseDir = initiativesDir(), { type = "initiative", parent } = {}) {
  if (!isValidKebabCase(name)) {
    throw new Error(`Invalid initiative name: '${name}'. Must be kebab-case.`);
  }
  const epic = parent ? assertEpic(baseDir, parent) : null;
  const warnings = epic?.stage === "done" ? [`Epic '${parent}' is already done`] : [];
  const initPath = join(baseDir, name);
  if (existsSync(initPath)) {
    throw new Error(`Initiative '${name}' already exists`);
  }

  const metadata = createMetadata(name, description, description, { type, parent });
  mkdirSync(join(initPath, "outputs"), { recursive: true });
  saveMetadata(metadataPath(initPath), metadata);
  writeHarnessFiles(initPath, metadata);
  return { path: initPath, metadata, warnings };
}

/** Throw unless `name` is an existing epic in baseDir. Returns its metadata. */
export function assertEpic(baseDir, name) {
  const file = metadataPath(join(baseDir, name));
  if (!existsSync(file)) throw new Error(`Epic '${name}' not found`);
  const epic = loadMetadata(file);
  if (!isEpic(epic)) throw new Error(`'${name}' is not an epic (create it with --epic)`);
  return epic;
}

/** Regenerate harness files for an existing initiative. */
export function syncInitiative(initPath) {
  const metadata = loadMetadata(metadataPath(initPath));
  writeHarnessFiles(initPath, metadata);
  return metadata;
}

/** List all valid initiatives, most recently updated first. */
export function listInitiatives(baseDir = initiativesDir()) {
  if (!existsSync(baseDir)) return [];
  const result = [];
  for (const entry of readdirSync(baseDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(baseDir, entry.name);
    if (!existsSync(metadataPath(path))) continue;
    try {
      result.push({ path, metadata: loadMetadata(metadataPath(path)) });
    } catch {
      // skip invalid initiatives
    }
  }
  result.sort(
    (a, b) => new Date(b.metadata.updated).getTime() - new Date(a.metadata.updated).getTime()
  );
  return result;
}

// ---------------------------------------------------------------------------
// Global access: resolve which initiative a command targets, from any folder
// ---------------------------------------------------------------------------

function forgeHome() {
  return resolve(process.env.FORGE_HOME || join(homedir(), ".forge"));
}

function activeFile() {
  return join(forgeHome(), "active");
}

/** Find an initiative directory by name (or accept an existing initiative path). */
export function findInitiativePath(nameOrPath) {
  if (existsSync(metadataPath(resolve(nameOrPath)))) return resolve(nameOrPath);
  const hit = listInitiatives().find((i) => i.metadata.name === nameOrPath);
  if (!hit) throw new Error(`Initiative '${nameOrPath}' not found in ${initiativesDir()}`);
  return hit.path;
}

/** Remember the active initiative globally (read by every session). */
export function setActive(name) {
  const path = findInitiativePath(name);
  mkdirSync(forgeHome(), { recursive: true });
  writeFileSync(activeFile(), `${path}\n`, "utf8");
  return path;
}

export function clearActive() {
  if (existsSync(activeFile())) writeFileSync(activeFile(), "", "utf8");
}

/**
 * Which initiative does a command target? Order:
 *   1. explicit --in <name|path>
 *   2. FORGE_ACTIVE env var
 *   3. the initiative containing the cwd
 *   4. the globally active initiative (`forge use`)
 */
export function resolveInitiative({ explicit, cwd = process.cwd() } = {}) {
  if (explicit) return findInitiativePath(explicit);
  if (process.env.FORGE_ACTIVE) return findInitiativePath(process.env.FORGE_ACTIVE);
  const local = findInitiativeRoot(cwd);
  if (local) return local;
  if (existsSync(activeFile())) {
    const path = readFileSync(activeFile(), "utf8").trim();
    if (path && existsSync(metadataPath(path))) return path;
  }
  throw new Error(
    "No active initiative. Run `forge list` then `forge use <name>`, or pass --in <name>."
  );
}
