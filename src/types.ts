/**
 * Forge Initiative Metadata Types (Schema v2 - Simplified)
 */

export type InitiativeType = "epic" | "initiative";

export type Stage = "planning" | "building" | "blocked" | "review" | "paused" | "done";

export interface AcceptanceCriterion {
  criterion: string;
  completed: boolean;
  completedAt?: string;
}

export interface ProgressEntry {
  timestamp: string;
  entry: string;
  session?: string;
  agent?: string;
}

export interface Decision {
  timestamp: string;
  decision: string;
  rationale: string;
  alternatives?: string[];
  agent?: string;
}

export interface Blocker {
  added: string;
  blocker: string;
  active: boolean;
  resolved?: string;
  resolution?: string;
}

export interface Question {
  added: string;
  question: string;
  open: boolean;
  answered?: string;
  answer?: string;
}

export interface Output {
  path: string;
  added: string;
  description?: string;
}

export interface MemoryEntry {
  timestamp: string;
  entry: string;
  category?: "preference" | "fact" | "tip" | "context";
}

export interface Session {
  start: string;
  end?: string;
  agent?: string; // which agent/harness ran it (claude-code, codex, pi, ...)
  name?: string;
  progressEntries?: number;
  endedWith?: "end" | "handoff" | "abandoned";
}

/** Where the code lives and what state it was in at the last handoff. */
export interface RepoRef {
  path: string;
  branch?: string;
  head?: string;
  dirty?: string[]; // `git status --porcelain` lines (capped)
  capturedAt: string;
}

/** Note left for the next agent: what was in flight, not just what is done. */
export interface Handoff {
  from: string; // agent that wrote it
  at: string;
  summary: string;
  inProgress?: string;
  nextSteps: string[];
  triedAndFailed: string[];
  verifyFirst: string[];
  pickedUpAt?: string;
  pickedUpBy?: string;
}

export interface Completion {
  completedAt: string;
  summary: string;
  keyDecisions: string[];
  artifacts: string[];
}

export interface Metadata {
  // Identity
  name: string;
  displayName: string;

  // Hierarchy: an epic groups initiatives; an initiative may belong to one epic.
  // Children are derived (initiatives whose `parent` is this epic), never stored.
  type?: InitiativeType; // default "initiative"
  parent?: string; // name of the epic (initiatives only)

  // Intent
  outcome: string;
  scope?: string;
  constraints: string[];
  
  // State
  stage: Stage;
  nextAction: string;
  
  // Timestamps
  created: string;
  updated: string;
  
  // Completion criteria
  acceptanceCriteria: AcceptanceCriterion[];
  
  // Work log
  progress: ProgressEntry[];
  decisions: Decision[];
  blockers: Blocker[];
  questions: Question[];
  
  // Deliverables
  outputs: Output[];
  
  // Memory - important context to remember
  memory: MemoryEntry[];
  
  // Sessions and handoff
  sessions: Session[];
  repos?: RepoRef[];
  handoff?: Handoff;
  
  // Completion (only when stage === "done")
  completion?: Completion;
}

export interface MetadataValidationError {
  field: string;
  message: string;
}
