/**
 * Identify which agent/harness is running a command, for attribution.
 * Best effort: set FORGE_AGENT (or pass --agent) for a reliable value.
 */
export function detectAgent(explicit) {
  if (explicit) return String(explicit);
  if (process.env.FORGE_AGENT) return process.env.FORGE_AGENT;
  if (process.env.CLAUDECODE) return "claude-code";
  if (Object.keys(process.env).some((k) => k.startsWith("CODEX_"))) return "codex";
  return "unknown";
}
