import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scout, bumpKind } from "../src/scout.mjs";
import { NightState } from "../src/state.mjs";
import { runCycle } from "../src/crew.mjs";

const REGISTRY = { "left-pad-demo": "1.0.3", "big-framework": "3.0.0" };

function freshTarget() {
  const dir = mkdtempSync(join(tmpdir(), "night-janitor-"));
  const target = join(dir, "repo");
  cpSync(new URL("../fixture/sample-repo", import.meta.url).pathname, target, { recursive: true });
  return { dir, target, state: new NightState(join(dir, "state")) };
}

test("bumpKind classifies semver moves", () => {
  assert.equal(bumpKind("^1.0.0", "1.0.3"), "patch");
  assert.equal(bumpKind("1.2.0", "1.3.0"), "minor");
  assert.equal(bumpKind("2.0.0", "3.0.0"), "major");
  assert.equal(bumpKind("1.0.0", "1.0.0"), "none");
});

test("scout finds deps, broken links, undocumented env, todos", () => {
  const { target } = freshTarget();
  const findings = scout(target, { registry: REGISTRY });
  const kinds = findings.map((f) => `${f.kind}:${f.severity}`);
  assert.ok(kinds.includes("outdated-dependency:safe-fix"));
  assert.ok(kinds.includes("outdated-dependency:needs-human")); // major bump
  assert.ok(kinds.includes("broken-doc-link:safe-fix"));
  assert.ok(kinds.includes("undocumented-env:safe-fix")); // SAMPLE_API_KEY
  assert.ok(kinds.includes("todo:report-only"));
});

test("cycle fixes safe chores, leaves majors, tests pass, report written", async () => {
  const { target, state } = freshTarget();
  const r = await runCycle({ target, state, registry: REGISTRY, sonarKey: null, useTirion: false });
  assert.equal(r.tests.passed, true);
  const pkg = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
  assert.equal(pkg.dependencies["left-pad-demo"], "^1.0.3");
  assert.equal(pkg.dependencies["big-framework"], "^2.0.0"); // major untouched
  assert.match(readFileSync(join(target, "README.md"), "utf8"), /docs\/api\.md/);
  assert.match(readFileSync(join(target, ".env.example"), "utf8"), /SAMPLE_API_KEY=/);
  assert.match(r.report, /Morning report/);
  assert.match(r.report, /Needs your eyes/);
});

test("pull-the-plug: restarted state never repeats a completed fix", async () => {
  const { dir, target, state } = freshTarget();
  await runCycle({ target, state, registry: REGISTRY, sonarKey: null, useTirion: false });
  const envAfterFirst = readFileSync(join(target, ".env.example"), "utf8");
  // Simulate kill + restart: brand-new state object over the same directory.
  const revived = new NightState(join(dir, "state"));
  const second = await runCycle({ target, state: revived, registry: REGISTRY, sonarKey: null, useTirion: false });
  assert.equal(readFileSync(join(target, ".env.example"), "utf8"), envAfterFirst); // no duplicate line
  assert.equal(second.actions.filter((a) => a.outcome === "fixed").length, 0);
});
