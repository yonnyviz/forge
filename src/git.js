/**
 * Git snapshots for handoff: where the code is and what state it is in.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

/** Repository root containing `path`, or null when it is not in a git repo. */
export function repoRoot(path) {
  try {
    if (!existsSync(path)) return null;
    return git(resolve(path), "rev-parse", "--show-toplevel");
  } catch {
    return null;
  }
}

/** Snapshot of the repo at `path`: { path, branch, head, dirty[], capturedAt } or null. */
export function captureRepo(path) {
  const root = repoRoot(path);
  if (!root) return null;
  let branch;
  let head;
  let dirty = [];
  try {
    branch = git(root, "rev-parse", "--abbrev-ref", "HEAD");
  } catch {
    branch = undefined;
  }
  try {
    head = git(root, "rev-parse", "--short", "HEAD");
  } catch {
    head = undefined; // repo without commits
  }
  try {
    dirty = git(root, "status", "--porcelain")
      .split("\n")
      .filter(Boolean)
      .map((l) => l.trim())
      .slice(0, 30);
  } catch {
    dirty = [];
  }
  return { path: root, branch, head, dirty, capturedAt: new Date().toISOString() };
}

/** Number of commits between two revisions, or null when it cannot be computed. */
export function commitsBetween(root, from, to) {
  try {
    return Number(git(root, "rev-list", "--count", `${from}..${to}`));
  } catch {
    return null;
  }
}
