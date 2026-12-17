#!/usr/bin/env bash
# Pull-the-plug demo: start a shift, SIGKILL it mid-run, restart, prove no fix repeats.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf /tmp/night-janitor-demo runs/demo
cp -r fixture/sample-repo /tmp/night-janitor-demo
echo "== starting night shift =="
node src/run.mjs --target /tmp/night-janitor-demo --hours 0.2 --interval-min 1 \
  --registry fixture/registry-snapshot.json --state runs/demo &
PID=$!
sleep 20
echo "== PULL THE PLUG (SIGKILL $PID) =="
kill -9 $PID || true
sleep 1
echo "== restarting with the same state dir =="
timeout 90 node src/run.mjs --target /tmp/night-janitor-demo --hours 0.03 --interval-min 1 \
  --registry fixture/registry-snapshot.json --state runs/demo || true
echo "== morning report =="
cat runs/demo/morning-report.md
echo "== proof: SAMPLE_API_KEY documented exactly once =="
grep -c SAMPLE_API_KEY /tmp/night-janitor-demo/.env.example
