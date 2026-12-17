import { appendFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry,
  agentStep, defineWorkflow, inputStep, outputStep, tool, toolStep
} from "@future-agi/omega-core";
import { liveOrScripted } from "@future-agi/omega-core/testing";
import { runCycle } from "./crew.mjs";

/**
 * The crew runs on Omega (Future AGI): a durable workflow whose checkpoints
 * are written to disk after every superstep, so killing the process mid-job
 * and restarting resumes instead of repeating finished work. The reporter
 * agent narrates the cycle; keyless nights use Omega's scripted model, and
 * OMEGA_LIVE_MODEL=<vendor>:<model> swaps in a real one.
 */

const REPORTER_TURNS = [
  (request) => {
    const facts = request.messages.findLast((m) => m.role === "user")?.content ?? "";
    return { content: `Night shift summary: ${facts}` };
  }
];

export function createCrewRunner({ target, state, registry, sonarKey, useTirion }) {
  const cycleTool = tool({
    name: "run_night_cycle",
    description: "Scout the repo, apply safe fixes, hand judgement calls to Tirion, verify with tests and SonarQube.",
    inputSchema: { target: "string" },
    execute: async () => {
      const r = await runCycle({ target, state, registry, sonarKey, useTirion });
      return {
        cycle: r.cycle,
        findings: r.findings.length,
        fixed: r.actions.filter((a) => a.outcome === "fixed").length,
        leftForHuman: r.actions.filter((a) => a.outcome === "left-for-human").length,
        tests: r.tests ? (r.tests.passed ? "pass" : "fail") : "n/a"
      };
    }
  });

  const tools = new ToolRegistry();
  tools.register(cycleTool);

  const model = liveOrScripted({
    scripted: { id: "scripted-morning-reporter", turns: REPORTER_TURNS },
    maxCalls: 1000
  });
  const reporter = {
    id: "morning-reporter",
    name: "Morning reporter",
    instructions: "Summarise the night shift in two honest sentences. Mention failures plainly.",
    model: model.id,
    tools: []
  };

  const checkpointFile = join(state.dir, "omega-checkpoint.json");
  const onEvent = (event) => {
    if (event.kind !== "workflow.checkpointed") return;
    writeFileSync(`${checkpointFile}.tmp`, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    renameSync(`${checkpointFile}.tmp`, checkpointFile);
    appendFileSync(join(state.dir, "omega-checkpoints.jsonl"),
      `${JSON.stringify({ ts: new Date().toISOString(), phase: event.checkpoint.phase, superstep: event.checkpoint.superstep, next: event.checkpoint.nextNodeIds })}\n`);
    state.log("omega.checkpoint", { superstep: event.checkpoint.superstep, next: event.checkpoint.nextNodeIds });
  };

  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry().register(model) });
  const runner = new AgentWorkflowRunner({ runtime, agents: [reporter], onEvent });

  const workflow = defineWorkflow({
    id: "night-janitor-shift",
    name: "Night Janitor shift",
    steps: [
      inputStep(),
      toolStep("cycle", "run_night_cycle", { arguments: { target: "{{input.target}}" } }),
      agentStep("report", reporter, {
        input: "Cycle {{nodes.cycle.content.cycle}}: {{nodes.cycle.content.findings}} findings, " +
          "{{nodes.cycle.content.fixed}} fixed, {{nodes.cycle.content.leftForHuman}} left for a human, " +
          "tests {{nodes.cycle.content.tests}}."
      }),
      outputStep("final", { inputFrom: "nodes.report.content" })
    ]
  }).workflow;

  return { runner, workflow };
}
