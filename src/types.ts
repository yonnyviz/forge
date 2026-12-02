/**
 * Forge metadata: the whole state of an initiative, in <project>/initiatives/<name>.json under $FORGE_HOME (default ~/.forge). Its project is its location.
 * Keep this small. Unknown extra fields in a file are tolerated and preserved.
 */

export type Stage = "planning" | "building" | "blocked" | "review" | "paused" | "done";

export interface AcceptanceCriterion {
  criterion: string;
  completed: boolean;
  completedAt?: string;
}

export interface ProgressEntry {
  timestamp: string;
  entry: string;
}

export interface Decision {
  timestamp: string;
  decision: string;
  rationale: string;
}

export interface Blocker {
  added: string;
  blocker: string;
  active: boolean;
  resolved?: string;
  resolution?: string;
}

/** Where the code lives and what state it was in at the last handoff. */
export interface RepoRef {
  path: string;
  branch?: string;
  head?: string;
  dirty?: string[]; // `git status --porcelain` lines (capped)
  capturedAt: string;
}

/** Note for the next agent: what was in flight, not just what is done. */
export interface Handoff {
  from: string; // agent that wrote it (claude-code, codex, pi, ...)
  at: string;
  summary: string;
  inProgress?: string;
  nextSteps: string[];
  triedAndFailed: string[];
  verifyFirst: string[];
}

export interface Metadata {
  name: string; // kebab-case, equals the file name (<name>.json)
  outcome: string; // what success looks like
  stage: Stage;
  nextAction: string;
  created: string;
  updated: string;
  acceptanceCriteria: AcceptanceCriterion[];
  progress: ProgressEntry[]; // newest first
  decisions: Decision[]; // newest first
  blockers: Blocker[];
  repos?: RepoRef[];
  handoff?: Handoff;
}
