/**
 * Operations behind the CLI write commands. Each one loads the metadata,
 * changes one thing, validates and saves it, and refreshes AGENTS.md.
 */

import { resolve } from "node:path";
import { detectAgent } from "./agent.js";
import { metadataPath, writeHarnessFiles } from "./core.js";
import { captureRepo } from "./git.js";
import { loadMetadata, saveMetadata } from "./metadata-store.js";

const STAGES = ["planning", "building", "blocked", "review", "paused", "done"];
const now = () => new Date().toISOString();

function update(initPath, mutate) {
  const file = metadataPath(initPath);
  const metadata = loadMetadata(file);
  const message = mutate(metadata);
  saveMetadata(file, metadata);
  writeHarnessFiles(initPath, metadata);
  return message;
}

function requireText(value, what) {
  if (!value || !String(value).trim()) throw new Error(`${what} is required`);
  return String(value).trim();
}

/** Find one item by 1-based number or unique case-insensitive text fragment. */
function pick(items, key, ref, what) {
  if (/^\d+$/.test(ref)) {
    const item = items[Number(ref) - 1];
    if (!item) throw new Error(`No ${what} number ${ref}`);
    return item;
  }
  const matches = items.filter((i) => String(i[key]).toLowerCase().includes(ref.toLowerCase()));
  if (matches.length !== 1) {
    throw new Error(
      matches.length === 0 ? `No ${what} matches '${ref}'` : `'${ref}' matches ${matches.length} ${what}s; use its number`
    );
  }
  return matches[0];
}

export function logProgress(path, text) {
  return update(path, (m) => {
    m.progress.unshift({ timestamp: now(), entry: requireText(text, "Entry") });
    return "Progress logged";
  });
}

export function addDecision(path, decision, rationale) {
  return update(path, (m) => {
    m.decisions.unshift({
      timestamp: now(),
      decision: requireText(decision, "Decision"),
      rationale: requireText(rationale, "--why (rationale)"),
    });
    return "Decision recorded";
  });
}

export function setNext(path, text) {
  return update(path, (m) => {
    m.nextAction = requireText(text, "Next action");
    return "Next action updated";
  });
}

export function setStage(path, stage) {
  return update(path, (m) => {
    if (!STAGES.includes(stage)) throw new Error(`Stage must be one of: ${STAGES.join(", ")}`);
    m.stage = stage;
    if (stage === "done") m.nextAction = "None (completed)";
    return `Stage: ${stage}`;
  });
}

export function addAC(path, criterion) {
  return update(path, (m) => {
    m.acceptanceCriteria.push({ criterion: requireText(criterion, "Criterion"), completed: false });
    return "Acceptance criterion added";
  });
}

export function completeAC(path, ref) {
  return update(path, (m) => {
    const item = pick(m.acceptanceCriteria, "criterion", requireText(ref, "Criterion"), "criterion");
    item.completed = true;
    item.completedAt = now();
    const left = m.acceptanceCriteria.filter((a) => !a.completed).length;
    return left === 0
      ? `Met: ${item.criterion}\nAll acceptance criteria are met. Ask the user whether to run \`forge stage done\`.`
      : `Met: ${item.criterion} (${left} left)`;
  });
}

export function addBlocker(path, text) {
  return update(path, (m) => {
    m.blockers.push({ added: now(), blocker: requireText(text, "Blocker"), active: true });
    m.stage = "blocked";
    return "Blocker added; stage: blocked";
  });
}

export function resolveBlocker(path, ref, resolution) {
  return update(path, (m) => {
    const item = pick(m.blockers.filter((b) => b.active), "blocker", requireText(ref, "Blocker"), "active blocker");
    item.active = false;
    item.resolved = now();
    item.resolution = requireText(resolution, "--why (resolution)");
    if (!m.blockers.some((b) => b.active) && m.stage === "blocked") m.stage = "building";
    return `Blocker resolved; stage: ${m.stage}`;
  });
}

// ---------------------------------------------------------------------------
// Handoff
// ---------------------------------------------------------------------------

function upsertRepo(m, snap) {
  m.repos = m.repos || [];
  const i = m.repos.findIndex((r) => r.path === snap.path);
  if (i === -1) m.repos.push(snap);
  else m.repos[i] = snap;
}

/**
 * Leave a note for the next agent and snapshot where the code is.
 * Repos snapshotted: the ones already registered, `repoPath` if given, or the cwd's repo when none is known.
 */
export function writeHandoff(path, input, { cwd = process.cwd(), repoPath } = {}) {
  return update(path, (m) => {
    const lines = (a) => (a || []).map((x) => String(x).trim()).filter(Boolean);
    const notes = [];

    for (const r of m.repos || []) {
      const snap = captureRepo(r.path);
      if (snap) upsertRepo(m, snap);
      else notes.push(`repo no longer reachable: ${r.path}`);
    }
    if (repoPath) {
      const snap = captureRepo(resolve(repoPath));
      if (!snap) throw new Error(`Not inside a git repository: ${resolve(repoPath)}`);
      upsertRepo(m, snap);
    } else if (!m.repos?.length) {
      const snap = captureRepo(cwd);
      if (snap) {
        upsertRepo(m, snap);
        notes.push(`saved the repo in the current folder: ${snap.path}`);
      }
    }

    const at = now();
    const from = detectAgent();
    m.handoff = {
      from,
      at,
      summary: requireText(input.summary, "Summary"),
      ...(input.inProgress?.trim() ? { inProgress: input.inProgress.trim() } : {}),
      nextSteps: lines(input.nextSteps),
      triedAndFailed: lines(input.triedAndFailed),
      verifyFirst: lines(input.verifyFirst),
    };
    m.progress.unshift({ timestamp: at, entry: `Handoff: ${m.handoff.summary}` });
    if (m.handoff.nextSteps.length) m.nextAction = m.handoff.nextSteps[0];

    return [
      `Handoff written by ${from}`,
      m.repos?.length ? `${m.repos.length} repo snapshot(s) saved` : "no git repository saved: pass --repo <path> so the next agent can find the code",
      ...notes,
    ].join("\n");
  });
}
