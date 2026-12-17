# 🧹 Night Janitor — the repo crew that works while you sleep

Built for the **WeMakeDevs Night Shift hackathon** (Dec 17–23, 2026):
running on **Omega** (Future AGI's open-source agent framework), handing
judgement calls to **Tirion** (Sonar's coding agent), verified by
**SonarQube** and the target repo's own tests.

Every repo has chores nobody wants: stale dependencies, docs links that
rotted, env vars used in code but documented nowhere, SonarQube issues
piling up. Night Janitor is a small crew that does them overnight —
and is built so you can trust what it did in the morning.

## The crew

| Agent | Job | Trust rule |
|---|---|---|
| **Scout** | Read-only scan: outdated deps, broken doc links, undocumented env vars, TODO inventory, open SonarQube issues | Never writes |
| **Fixer** | Applies safe mechanical fixes (patch/minor bumps, link repoints, `.env.example` docs); hands judgement calls to **Tirion** headlessly (`tirion --prompt`) | Never commits, never merges, never touches secrets; major bumps go to a human |
| **Verifier** | Runs the target's own tests; reads the SonarQube quality gate (never weakens it) | If tests fail after fixes, the pre-cycle backup is restored |
| **Morning reporter** | Writes `morning-report.md`: fixed / handed to Tirion / needs your eyes | Admits failures plainly |

The crew runs as a durable **Omega workflow** (`src/omega.mjs`): checkpoints
hit disk after every superstep, and every fix carries an idempotency key in
`checkpoint.json`. Kill the process mid-job — the pull-the-plug test — and a
restart resumes without repeating finished work.

## Run it

```bash
npm install            # @future-agi/omega-core / -sdk / -memory
npm test               # crew unit tests incl. pull-the-plug resume

# A real night shift (6+ hours unattended, heartbeat log every minute):
node src/run.mjs --target ../my-repo --hours 6 --interval-min 30

# Try it on the bundled fixture (deterministic registry snapshot):
cp -r fixture/sample-repo /tmp/sample-repo
node src/run.mjs --target /tmp/sample-repo --hours 0.1 --interval-min 1 \
  --registry fixture/registry-snapshot.json --state runs/demo
cat runs/demo/morning-report.md
```

Optional: `SONAR_PROJECT_KEY=<key>` (and `SONAR_TOKEN` for private projects)
makes the Scout read open SonarQube issues and the Verifier quote the
quality gate in the morning report. `OMEGA_LIVE_MODEL=<vendor>:<model>`
swaps the scripted reporter for a live model; keyless nights still work.

## What you wake up to

- `runs/<shift>/run.jsonl` — timestamped log of every cycle and heartbeat
- `runs/<shift>/omega-checkpoints.jsonl` — Omega superstep checkpoints
- `runs/<shift>/morning-report.md` — the handover
- Fixes sitting in the target's working tree, **uncommitted**, for your review

## Safety

- No secrets read, written, or committed. `.env.example` gets names, never values.
- Major-version dependency bumps and blocker/critical Sonar issues are
  reported, not auto-fixed.
- Rollback on red tests. Idempotent tasks. Atomic checkpoints.

## License

MIT
