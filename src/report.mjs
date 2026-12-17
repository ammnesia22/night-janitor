/** Morning report: short, honest, admits what went wrong. */
export function morningReport({ startedAt, endedAt, cycles, findings, actions, gate, tests }) {
  const fixed = actions.filter((a) => a.outcome === "fixed");
  const handed = actions.filter((a) => a.outcome === "tirion");
  const left = actions.filter((a) => a.outcome === "left-for-human");
  const lines = [
    "# ☀️ Morning report — Night Janitor",
    "",
    `Shift: ${startedAt} → ${endedAt} · ${cycles} cycle(s) · nobody was watching.`,
    "",
    `## Fixed while you slept (${fixed.length})`,
    ...(fixed.length ? fixed.map((a) => `- ✅ ${a.detail}`) : ["- Nothing needed fixing. Suspiciously tidy repo."]),
    "",
    `## Handed to Tirion (${handed.length})`,
    ...(handed.length ? handed.map((a) => `- 🤖 ${a.detail}`) : ["- No judgement calls tonight."]),
    "",
    `## Needs your eyes (${left.length})`,
    ...(left.length ? left.map((a) => `- 👀 ${a.detail}`) : ["- Nothing. Coffee first."]),
    "",
    "## Verification",
    `- Target tests: ${tests ? (tests.passed ? "PASS" : "FAIL — fixes are NOT merge-ready") : "not run"}`,
    gate?.configured
      ? `- SonarQube quality gate: **${gate.status ?? gate.error}** (read-only; gate untouched)`
      : "- SonarQube: not configured (set SONAR_PROJECT_KEY)",
    "",
    `Findings seen: ${findings.length}. Nothing was committed or merged — every change is waiting in the working tree for your review.`,
    ""
  ];
  return lines.join("\n");
}
