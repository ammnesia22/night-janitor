import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Verifier agent: trust, but verify. A fix only counts if the target's own
 * tests still pass. SonarQube results are read (never weakened) so the
 * morning report can quote the quality gate exactly as Sonar sees it.
 */

export function runTests(target, { timeoutMs = 5 * 60 * 1000 } = {}) {
  const npmCli = [
    process.env.npm_execpath,
    join(dirname(process.execPath), "..", "lib", "node_modules", "npm", "bin", "npm-cli.js"),
    join(dirname(process.execPath), "node_modules", "npm", "bin", "npm-cli.js")
  ].find((candidate) => candidate && existsSync(candidate));
  const run = npmCli
    ? spawnSync(process.execPath, [npmCli, "test", "--silent"], {
        cwd: target, encoding: "utf8", timeout: timeoutMs
      })
    : { status: 1, stdout: "", stderr: "npm-cli.js not found next to node" };
  return {
    passed: run.status === 0,
    output: `${run.stdout ?? ""}\n${run.stderr ?? ""}`.trim().slice(-1500)
  };
}

/** Public SonarQube Cloud API. Token optional (public projects read fine). */
export async function sonarGate(projectKey, { token = process.env.SONAR_TOKEN } = {}) {
  if (!projectKey) return { configured: false };
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  try {
    const res = await fetch(
      `https://sonarcloud.io/api/qualitygates/project_status?projectKey=${encodeURIComponent(projectKey)}`,
      { headers, signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) return { configured: true, error: `SonarQube API ${res.status}` };
    const body = await res.json();
    return {
      configured: true,
      status: body.projectStatus?.status ?? "UNKNOWN",
      conditions: (body.projectStatus?.conditions ?? []).map((c) => ({
        metric: c.metricKey, status: c.status, actual: c.actualValue, threshold: c.errorThreshold
      }))
    };
  } catch (err) {
    return { configured: true, error: String(err.message) };
  }
}

export async function sonarIssues(projectKey, { token = process.env.SONAR_TOKEN } = {}) {
  if (!projectKey) return [];
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  try {
    const res = await fetch(
      `https://sonarcloud.io/api/issues/search?componentKeys=${encodeURIComponent(projectKey)}&resolved=false&ps=20`,
      { headers, signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) return [];
    const body = await res.json();
    return (body.issues ?? []).map((i) => ({
      id: `sonar:${i.key}`,
      kind: "sonar-issue",
      severity: ["BLOCKER", "CRITICAL"].includes(i.severity) ? "needs-human" : "tirion",
      detail: `[${i.severity}] ${i.message} (${i.component.split(":").at(-1)}${i.line ? `:${i.line}` : ""})`,
      data: { rule: i.rule }
    }));
  } catch {
    return [];
  }
}
