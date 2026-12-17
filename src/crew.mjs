import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scout } from "./scout.mjs";
import { applySafeFix, handToTirion } from "./fixer.mjs";
import { runTests, sonarGate, sonarIssues } from "./verifier.mjs";
import { morningReport } from "./report.mjs";

/**
 * One night-shift cycle, shared by the Omega workflow tools and the tests.
 * Scout (read-only) -> Fixer (safe fixes + Tirion handoffs) -> Verifier
 * (tests + SonarQube gate). If tests fail after fixes, the pre-cycle backup
 * is restored: the janitor leaves the repo no worse than it found it.
 */
export async function runCycle({ target, state, registry = {}, sonarKey = process.env.SONAR_PROJECT_KEY, useTirion = true }) {
  state.data.cycles += 1;
  const cycle = state.data.cycles;
  state.log("cycle.start", { cycle, target });

  const findings = [...scout(target, { registry }), ...(await sonarIssues(sonarKey))];
  state.data.findings = findings;
  state.log("scout.done", { cycle, findings: findings.length });

  const backupDir = join(state.dir, `backup-cycle-${cycle}`);
  rmSync(backupDir, { recursive: true, force: true });
  mkdirSync(backupDir, { recursive: true });
  cpSync(target, backupDir, {
    recursive: true,
    filter: (src) => !/(node_modules|\.git|runs)/.test(src.slice(target.length))
  });

  const actions = [];
  for (const finding of findings) {
    if (finding.severity === "report-only") continue;
    const { skipped, result } = await state.once(`fix:${finding.id}`, async () => {
      if (finding.severity === "safe-fix") {
        const done = applySafeFix(target, finding);
        return done
          ? { outcome: "fixed", detail: done }
          : { outcome: "left-for-human", detail: `${finding.detail} (no safe automatic fix)` };
      }
      if (finding.severity === "tirion" && useTirion) {
        const handoff = handToTirion(target, finding);
        return handoff.ran
          ? { outcome: "tirion", detail: `${finding.detail} — Tirion ran, review its diff` }
          : { outcome: "left-for-human", detail: `${finding.detail} (Tirion unavailable: ${handoff.output})` };
      }
      return { outcome: "left-for-human", detail: finding.detail };
    });
    if (!skipped && result) actions.push(result);
  }
  state.data.actions.push(...actions);
  state.save();

  const tests = existsSync(join(target, "package.json")) ? runTests(target) : null;
  if (tests && !tests.passed && actions.some((a) => a.outcome === "fixed" || a.outcome === "tirion")) {
    cpSync(backupDir, target, { recursive: true, force: true });
    state.log("verifier.rollback", { cycle, reason: "tests failed after fixes; backup restored" });
    for (const a of actions) if (a.outcome !== "left-for-human") a.outcome = "left-for-human";
  }
  const gate = await sonarGate(sonarKey);
  state.log("cycle.done", {
    cycle,
    fixed: actions.filter((a) => a.outcome === "fixed").length,
    tirion: actions.filter((a) => a.outcome === "tirion").length,
    leftForHuman: actions.filter((a) => a.outcome === "left-for-human").length,
    tests: tests ? (tests.passed ? "pass" : "fail") : "n/a",
    sonarGate: gate.configured ? gate.status ?? gate.error : "not-configured"
  });

  const report = morningReport({
    startedAt: state.data.startedAt,
    endedAt: new Date().toISOString(),
    cycles: cycle,
    findings,
    actions: state.data.actions,
    gate,
    tests
  });
  writeFileSync(join(state.dir, "morning-report.md"), report);
  state.save();
  return { cycle, findings, actions, tests, gate, report };
}
