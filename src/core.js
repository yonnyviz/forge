/**
 * Forge core: where initiatives live and how to find, create and list them.
 * Shared by the CLI and the Pi extension.
 *
 * Each initiative is a folder:
 *   .forge/metadata.json   all the state
 *   AGENTS.md              protocol + current state (Codex, Pi and others read it)
 *   CLAUDE.md              "@AGENTS.md" (Claude Code imports it)
 *   outputs/               deliverables that are not code
 */

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, parse, resolve } from "node:path";
import { homedir } from "node:os";
import { createMetadata, isValidKebabCase, loadMetadata, saveMetadata } from "./metadata-store.js";
import { generateAgentsMd } from "./agents-template.js";

export const metadataPath = (initPath) => join(initPath, ".forge", "metadata.json");

/** Root directory holding all initiatives (FORGE_INITIATIVES_DIR). */
export function initiativesDir() {
  const raw = process.env.FORGE_INITIATIVES_DIR || join(homedir(), "Documents", "initiatives");
  return resolve(raw.replace(/^~(?=$|\/)/, homedir()));
}

/** Walk up from `start` to the nearest directory containing .forge/metadata.json. */
export function findInitiativeRoot(start = process.cwd()) {
  let dir = resolve(start);
  const { root } = parse(dir);
  for (;;) {
    if (existsSync(metadataPath(dir))) return dir;
    if (dir === root) return null;
    dir = dirname(dir);
  }
}

/** Rewrite AGENTS.md from the metadata; create CLAUDE.md if missing (never overwrite it). */
export function writeHarnessFiles(initPath, metadata) {
  writeFileSync(join(initPath, "AGENTS.md"), generateAgentsMd(metadata), "utf8");
  const claudeMd = join(initPath, "CLAUDE.md");
  if (!existsSync(claudeMd)) writeFileSync(claudeMd, "@AGENTS.md\n", "utf8");
}

export function createInitiative(name, description, baseDir = initiativesDir()) {
  if (!isValidKebabCase(name)) throw new Error(`Invalid initiative name: '${name}'. Must be kebab-case.`);
  const initPath = join(baseDir, name);
  if (existsSync(initPath)) throw new Error(`Initiative '${name}' already exists`);

  const metadata = createMetadata(name, description, description);
  mkdirSync(join(initPath, "outputs"), { recursive: true });
  saveMetadata(metadataPath(initPath), metadata);
  writeHarnessFiles(initPath, metadata);
  return { path: initPath, metadata };
}

/** All valid initiatives, most recently updated first. */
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
  return result.sort((a, b) => new Date(b.metadata.updated) - new Date(a.metadata.updated));
}

/** Initiative directory from a name (or an existing path). */
export function findInitiativePath(nameOrPath) {
  if (existsSync(metadataPath(resolve(nameOrPath)))) return resolve(nameOrPath);
  const direct = join(initiativesDir(), nameOrPath); // folder name == initiative name
  if (existsSync(metadataPath(direct))) return direct;
  throw new Error(`Initiative '${nameOrPath}' not found in ${initiativesDir()}`);
}

/** Which initiative does a command target: an explicit name, else the one containing the cwd. */
export function resolveInitiative({ explicit, cwd = process.cwd() } = {}) {
  if (explicit) return findInitiativePath(explicit);
  const local = findInitiativeRoot(cwd);
  if (local) return local;
  throw new Error("No initiative here. Run `forge list`, then pass the name (e.g. `forge resume <name>`, `forge log \"...\" --in <name>`).");
}
