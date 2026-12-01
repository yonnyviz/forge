/**
 * Metadata store: create, load, save and validate .forge/metadata.json.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const STAGES = ["planning", "building", "blocked", "review", "paused", "done"];
const ARRAYS = ["acceptanceCriteria", "progress", "decisions", "blockers"];

export function createMetadata(name, displayName, outcome) {
  if (!isValidKebabCase(name)) {
    throw new Error(`Invalid initiative name: '${name}'. Must be kebab-case.`);
  }
  const now = new Date().toISOString();
  return {
    name,
    displayName,
    outcome: outcome || displayName,
    stage: "planning",
    nextAction: "Define the outcome and acceptance criteria",
    created: now,
    updated: now,
    acceptanceCriteria: [],
    progress: [{ timestamp: now, entry: "Initiative created" }],
    decisions: [],
    blockers: [],
  };
}

export function loadMetadata(path) {
  if (!existsSync(path)) throw new Error(`Metadata file not found: ${path}`);

  let data;
  try {
    data = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Corrupted metadata file (invalid JSON): ${path}`);
    throw error;
  }

  // Files written when this field was called definitionOfDone
  if ("definitionOfDone" in data && !("acceptanceCriteria" in data)) {
    data.acceptanceCriteria = data.definitionOfDone;
    delete data.definitionOfDone;
  }

  const errors = validateMetadata(data);
  if (errors.length > 0) {
    throw new Error(`Invalid metadata: ${errors.map((e) => `${e.field}: ${e.message}`).join(", ")}`);
  }
  return data;
}

/** Validate, stamp `updated` and write atomically (temp file + rename). */
export function saveMetadata(path, metadata) {
  const errors = validateMetadata(metadata);
  if (errors.length > 0) {
    throw new Error(`Cannot save invalid metadata: ${errors.map((e) => `${e.field}: ${e.message}`).join(", ")}`);
  }
  metadata.updated = new Date().toISOString();

  const dir = dirname(path);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

  const tempPath = `${path}.${process.pid}.tmp`;
  try {
    writeFileSync(tempPath, JSON.stringify(metadata, null, 2), "utf8");
    renameSync(tempPath, path);
  } catch (error) {
    try {
      unlinkSync(tempPath);
    } catch {
      // nothing to clean up
    }
    throw error;
  }
}

export function validateMetadata(m) {
  const errors = [];
  const bad = (field, message) => errors.push({ field, message });
  const needString = (field, value) => {
    if (!value || typeof value !== "string") bad(field, "Required string field missing or invalid");
  };
  const needTime = (field, value) => {
    if (!value || !isValidISO8601(value)) bad(field, "Must be a valid ISO 8601 timestamp");
  };

  for (const f of ["name", "displayName", "outcome", "stage", "nextAction", "created", "updated"]) {
    needString(f, m[f]);
  }
  if (m.name && !isValidKebabCase(m.name)) bad("name", "Must be kebab-case (lowercase, hyphens only)");
  if (m.stage && !STAGES.includes(m.stage)) bad("stage", `Must be one of: ${STAGES.join(", ")}`);
  if (m.created) needTime("created", m.created);
  if (m.updated) needTime("updated", m.updated);

  for (const f of ARRAYS) {
    if (!Array.isArray(m[f])) bad(f, "Must be an array");
  }

  if (Array.isArray(m.acceptanceCriteria)) {
    m.acceptanceCriteria.forEach((item, i) => {
      needString(`acceptanceCriteria[${i}].criterion`, item.criterion);
      if (typeof item.completed !== "boolean") bad(`acceptanceCriteria[${i}].completed`, "Must be a boolean");
    });
  }
  if (Array.isArray(m.progress)) {
    m.progress.forEach((item, i) => {
      needTime(`progress[${i}].timestamp`, item.timestamp);
      needString(`progress[${i}].entry`, item.entry);
    });
  }
  if (Array.isArray(m.decisions)) {
    m.decisions.forEach((item, i) => {
      needTime(`decisions[${i}].timestamp`, item.timestamp);
      needString(`decisions[${i}].decision`, item.decision);
      needString(`decisions[${i}].rationale`, item.rationale);
    });
  }

  if (m.repos !== undefined) {
    if (!Array.isArray(m.repos)) bad("repos", "Must be an array");
    else m.repos.forEach((r, i) => needString(`repos[${i}].path`, r.path));
  }

  if (m.handoff !== undefined) {
    const h = m.handoff;
    if (!h || typeof h !== "object") {
      bad("handoff", "Must be an object");
    } else {
      needString("handoff.from", h.from);
      needTime("handoff.at", h.at);
      needString("handoff.summary", h.summary);
      for (const f of ["nextSteps", "triedAndFailed", "verifyFirst"]) {
        if (!Array.isArray(h[f]) || h[f].some((x) => typeof x !== "string")) {
          bad(`handoff.${f}`, "Must be an array of strings");
        }
      }
    }
  }

  return errors;
}

export function isValidKebabCase(name) {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(name);
}

export function toKebabCase(str) {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

function isValidISO8601(timestamp) {
  const date = new Date(timestamp);
  return !isNaN(date.getTime()) && date.toISOString() === timestamp;
}

export function suggestInitiativeName(description, goal) {
  return toKebabCase(goal ? `${description} ${goal}` : description);
}
