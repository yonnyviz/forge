/**
 * Forge core: the global store. Forge only keeps metadata; it creates no work folders.
 *
 *   ~/.forge/                              ($FORGE_HOME)
 *   └── <project>/
 *       ├── project.json                   name, created
 *       └── initiatives/<name>.json        one initiative's state
 *
 * An initiative's project is where its file lives. Names are unique per project.
 */

import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { homedir } from "node:os";
import { createMetadata, isValidKebabCase, loadMetadata, saveMetadata } from "./metadata-store.js";

export const DEFAULT_PROJECT = "general";

/** Root of the store (FORGE_HOME). */
export function forgeHome() {
  const raw = process.env.FORGE_HOME || join(homedir(), ".forge");
  return resolve(raw.replace(/^~(?=$|\/)/, homedir()));
}

const projectDir = (project) => join(forgeHome(), project);
const initiativesPath = (project) => join(projectDir(project), "initiatives");
const initiativeFile = (project, name) => join(initiativesPath(project), `${name}.json`);

function readDirs(path) {
  if (!existsSync(path)) return [];
  return readdirSync(path, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
}

/** Create the project (project.json) if it does not exist yet. */
function ensureProject(project) {
  if (!isValidKebabCase(project)) throw new Error(`Invalid project name: '${project}'. Must be kebab-case.`);
  const file = join(projectDir(project), "project.json");
  if (existsSync(file)) return;
  mkdirSync(initiativesPath(project), { recursive: true });
  writeFileSync(file, JSON.stringify({ name: project, created: new Date().toISOString() }, null, 2), "utf8");
}

export function createInitiative(name, description, project = DEFAULT_PROJECT) {
  if (!isValidKebabCase(name)) throw new Error(`Invalid initiative name: '${name}'. Must be kebab-case.`);
  ensureProject(project);
  const file = initiativeFile(project, name);
  if (existsSync(file)) throw new Error(`Initiative '${project}/${name}' already exists`);
  const metadata = createMetadata(name, description);
  saveMetadata(file, metadata);
  return { file, project, metadata };
}

/** Valid initiatives (optionally of one project), most recently updated first. */
export function listInitiatives({ project } = {}) {
  const result = [];
  for (const p of project ? [project] : readDirs(forgeHome())) {
    const dir = initiativesPath(p);
    if (!existsSync(dir)) continue;
    for (const f of readdirSync(dir)) {
      if (!f.endsWith(".json")) continue;
      try {
        const file = join(dir, f);
        result.push({ project: p, file, metadata: loadMetadata(file) });
      } catch {
        // skip invalid files
      }
    }
  }
  return result.sort((a, b) => new Date(b.metadata.updated) - new Date(a.metadata.updated));
}

/** Projects with their initiative counts. */
export function listProjects() {
  const all = listInitiatives();
  return readDirs(forgeHome())
    .filter((p) => existsSync(join(projectDir(p), "project.json")))
    .map((name) => {
      const mine = all.filter((i) => i.project === name);
      return { name, total: mine.length, active: mine.filter((i) => i.metadata.stage !== "done").length };
    });
}

/** "project/name", or a bare name when it exists in exactly one project. Returns { project, file }. */
export function resolveInitiative(ref) {
  if (!ref) {
    throw new Error("Name the initiative: run `forge list`, then pass it (e.g. `forge resume <name>`, `forge log \"...\" --in <name>`).");
  }
  if (ref.includes("/")) {
    const [project, name] = ref.split("/");
    const file = initiativeFile(project, name);
    if (!existsSync(file)) throw new Error(`Initiative '${ref}' not found in ${forgeHome()}`);
    return { project, file };
  }
  const found = readDirs(forgeHome()).filter((p) => existsSync(initiativeFile(p, ref)));
  if (found.length === 0) throw new Error(`Initiative '${ref}' not found in ${forgeHome()}`);
  if (found.length > 1) throw new Error(`'${ref}' exists in several projects; use ${found.map((p) => `${p}/${ref}`).join(" or ")}`);
  return { project: found[0], file: initiativeFile(found[0], ref) };
}
