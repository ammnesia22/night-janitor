#!/usr/bin/env node
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NightState } from "./state.mjs";
import { fetchRegistry } from "./scout.mjs";

/**
 * Clock in, then leave it alone:
 *   node src/run.mjs --target ../my-repo --hours 6 --interval-min 30
 * Heartbeats every minute prove the unattended duration in runs/<shift>/run.jsonl.
 * Kill it any time (pull the plug): restart with the same --state dir and it
 * resumes; completed fixes are never repeated.
 */
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, arr) => {
    if (cur.startsWith("--")) acc.push([cur.slice(2), arr[i + 1]?.startsWith("--") ? true : arr[i + 1]]);
    return acc;
  }, [])
);

const target = resolve(args.target ?? "fixture/sample-repo");
const hours = Number(args.hours ?? 6);
const intervalMin = Number(args["interval-min"] ?? 30);
const stateDir = resolve(args.state ?? `runs/shift-${new Date().toISOString().slice(0, 10)}`);
const state = new NightState(stateDir);

let createCrewRunner;
try {
  ({ createCrewRunner } = await import("./omega.mjs"));
} catch (err) {
  console.error("Omega packages not installed. Run: npm install");
  console.error(String(err.message));
  process.exit(2);
}

const pkgPath = `${target}/package.json`;
const depNames = existsSync(pkgPath)
  ? [...Object.keys(JSON.parse(readFileSync(pkgPath, "utf8")).dependencies ?? {}),
     ...Object.keys(JSON.parse(readFileSync(pkgPath, "utf8")).devDependencies ?? {})]
  : [];
const registry = args.registry
  ? JSON.parse(readFileSync(resolve(args.registry), "utf8"))
  : await fetchRegistry(depNames);

const { runner, workflow } = createCrewRunner({
  target, state, registry,
  sonarKey: args["sonar-key"] ?? process.env.SONAR_PROJECT_KEY,
  useTirion: args["no-tirion"] !== true
});

const deadline = Date.now() + hours * 3600 * 1000;
state.log("shift.start", { target, hours, intervalMin, stateDir, resumedCycles: state.data.cycles });

let stopping = false;
process.on("SIGTERM", () => { stopping = true; state.log("shift.sigterm", {}); });
process.on("SIGINT", () => { stopping = true; state.log("shift.sigint", {}); });

while (!stopping && Date.now() < deadline) {
  const result = await runner.run(workflow, { input: { target } });
  state.log("omega.workflow", { status: result.status, output: String(result.output ?? "").slice(0, 200) });
  const nextCycle = Math.min(Date.now() + intervalMin * 60 * 1000, deadline);
  while (!stopping && Date.now() < nextCycle) {
    await new Promise((r) => setTimeout(r, Math.min(60 * 1000, nextCycle - Date.now())));
    state.log("heartbeat", { minutesLeft: Math.round((deadline - Date.now()) / 60000) });
  }
}
state.log("shift.end", { cycles: state.data.cycles, report: `${stateDir}/morning-report.md` });
