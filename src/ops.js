/**
 * Metadata mutations used by the CLI write commands.
 * Each op loads, validates, changes one thing, saves and refreshes AGENTS.md.
 */

import { loadMetadata, saveMetadata } from "./metadata-store.js";
import { dirname } from "node:path";
import { assertEpic, isEpic, metadataPath, relatedContext, writeHarnessFiles } from "./core.js";

const STAGES = ["planning", "building", "blocked", "review", "paused", "done"];

function update(initPath, mutate) {
  const file = metadataPath(initPath);
  const metadata = loadMetadata(file);
  const message = mutate(metadata);
  saveMetadata(file, metadata);
  writeHarnessFiles(initPath, metadata);
  return message;
}

const now = () => new Date().toISOString();

function requireText(value, what) {
  if (!value || !String(value).trim()) throw new Error(`${what} is required`);
  return String(value).trim();
}

/** Find a unique item by 1-based number or case-insensitive text fragment. */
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

export function addDecision(path, decision, rationale, alternatives = []) {
  return update(path, (m) => {
    const entry = {
      timestamp: now(),
      decision: requireText(decision, "Decision"),
      rationale: requireText(rationale, "--why (rationale)"),
    };
    if (alternatives.length) entry.alternatives = alternatives;
    m.decisions.unshift(entry);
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
    return `Stage: ${stage}`;
  });
}

export function addAC(path, criterion) {
  return update(path, (m) => {
    m.acceptanceCriteria.push({ criterion: requireText(criterion, "Criterion"), completed: false });
    return "Acceptance-criteria item added";
  });
}

export function completeAC(path, ref) {
  return update(path, (m) => {
    const item = pick(m.acceptanceCriteria, "criterion", requireText(ref, "Item"), "AC item");
    item.completed = true;
    item.completedAt = now();
    const left = m.acceptanceCriteria.filter((d) => !d.completed).length;
    return left === 0
      ? `Completed: ${item.criterion}\nAll Acceptance Criteria items are complete. Ask the user whether to mark the initiative done.`
      : `Completed: ${item.criterion} (${left} left)`;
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
    const item = pick(
      m.blockers.filter((b) => b.active),
      "blocker",
      requireText(ref, "Blocker"),
      "active blocker"
    );
    item.active = false;
    item.resolved = now();
    item.resolution = requireText(resolution, "--why (resolution)");
    if (!m.blockers.some((b) => b.active) && m.stage === "blocked") m.stage = "building";
    return `Blocker resolved; stage: ${m.stage}`;
  });
}

export function completeInitiative(path, summary, { force = false } = {}) {
  return update(path, (m) => {
    const text = requireText(summary, "Summary");
    const pending = m.acceptanceCriteria.filter((d) => !d.completed);
    if (pending.length && !force) {
      throw new Error(
        `${pending.length} Acceptance Criteria item(s) pending: ${pending.map((d) => d.criterion).join("; ")}. Complete them or pass --force.`
      );
    }
    if (isEpic(m) && !force) {
      const open = relatedContext(path, m).children.filter((c) => c.stage !== "done");
      if (open.length) {
        throw new Error(
          `${open.length} child initiative(s) not done: ${open.map((c) => c.name).join(", ")}. Finish them or pass --force.`
        );
      }
    }
    m.stage = "done";
    m.nextAction = "None (completed)";
    m.completion = {
      completedAt: now(),
      summary: text,
      keyDecisions: m.decisions.slice(0, 5).map((d) => d.decision),
      artifacts: m.outputs.map((o) => o.path),
    };
    return `Initiative completed: ${m.displayName}`;
  });
}

/** Attach an initiative to an epic, or detach it with parent = null. */
export function setParent(path, parent) {
  return update(path, (m) => {
    if (isEpic(m)) throw new Error("An epic cannot belong to another epic");
    if (parent) {
      const epic = assertEpic(dirname(path), parent);
      m.parent = parent;
      return epic.stage === "done"
        ? `Moved into epic '${parent}'. Warning: that epic is already done.`
        : `Moved into epic '${parent}'`;
    }
    delete m.parent;
    return "Detached from its epic";
  });
}

export function remember(path, text, category) {
  return update(path, (m) => {
    const entry = { timestamp: now(), entry: requireText(text, "Entry") };
    if (category) entry.category = category;
    m.memory.unshift(entry);
    return "Remembered";
  });
}

export function formatShow(m, { parent, children = [] } = {}) {
  const list = (items, fmt) => (items.length ? items.map(fmt).join("\n") : "  (none)");
  return [
    `# ${m.displayName}  [${m.stage}]${isEpic(m) ? "  (epic)" : ""}`,
    parent ? `Part of epic: ${parent.displayName} (${parent.name}) — ${parent.outcome}` : m.parent ? `Part of epic: ${m.parent} (not found)` : "",
    isEpic(m)
      ? `\nChildren (${children.filter((c) => c.stage === "done").length}/${children.length} done):\n${list(children, (c) => `  - ${c.name} [${c.stage}] ${c.nextAction}`)}`
      : "",
    `Outcome: ${m.outcome}`,
    `Next: ${m.nextAction}`,
    m.constraints.length ? `Constraints:\n${m.constraints.map((c) => `  - ${c}`).join("\n")}` : "",
    `\nAcceptance Criteria:\n${list(m.acceptanceCriteria, (d, i) => `  ${i + 1}. [${d.completed ? "x" : " "}] ${d.criterion}`)}`,
    `\nActive blockers:\n${list(m.blockers.filter((b) => b.active), (b) => `  - ${b.blocker}`)}`,
    `\nOpen questions:\n${list(m.questions.filter((q) => q.open), (q) => `  - ${q.question}`)}`,
    `\nDecisions (recent):\n${list(m.decisions.slice(0, 5), (d) => `  - ${d.decision} — ${d.rationale}`)}`,
    `\nProgress (recent):\n${list(m.progress.slice(0, 5), (p) => `  - ${p.timestamp.slice(0, 10)} ${p.entry}`)}`,
    `\nMemory:\n${list(m.memory.slice(0, 5), (e) => `  - ${e.category ? `${e.category}: ` : ""}${e.entry}`)}`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}
