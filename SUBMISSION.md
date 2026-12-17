# Night Shift submission checklist (deadline 23 Dec 2026 23:59 IST = 24 Dec 01:29 WIB)

Rules verified 17 Dec 2026 at wemakedevs.org/hackathons/nightshift/rules.
Stricter than first summary: BOTH tools mandatory, SonarQube gate must pass,
agents unattended >= 6 hours with log, demo <= 3 min showing Tirion +
agents + pull-the-plug, feedback form required. Faked logs = disqualification.

## Done
- [x] Original project: Night Janitor (Scout/Fixer/Verifier/Reporter crew)
- [x] Omega installed locally (`npm install`, @future-agi/omega-* 1.0.1,
      user approved 17 Dec 2026); workflow runs end-to-end on the fixture:
      checkpoints in runs/demo-check/omega-checkpoints.jsonl, morning
      report written, tests pass. Note Omega warning: no durable tool
      journal, so idempotency is enforced by Night Janitor's own
      checkpoint.json (unit-tested pull-the-plug).
- [x] Tirion CLI installed officially (0.5.0.983, ~/.local/bin/tirion,
      release signature verified by installer, user approved 17 Dec 2026)
- [x] Tirion handoff in Fixer (`tirion --prompt`, TIRION_BIN override),
      SonarQube gate/issues read in Verifier
- [x] Pull-the-plug idempotency + rollback on red tests, unit-tested 4/4
- [x] README, MIT LICENSE, .env.example, sonar-project.properties, demo script
- [x] CI workflow (.github/workflows/ci.yml) and SonarQube scan workflow
      (.github/workflows/sonarqube.yml, official scan action; skips with a
      message until the SONAR_TOKEN secret exists)

## Blocked — needs user/parent action
1. [ ] Tirion model route: `tirion --prompt` currently fails with
       "no provider is configured". Needs ONE of: sign in with GitHub
       Copilot/ChatGPT, an API key stored via `tirion auth set <provider>`
       (secure flow, never chat), or approval to install Ollama + a small
       local model (RAM here is tight, ~2 GiB available). Then Tirion must
       genuinely build/extend the project (rule 3) and be recorded.
       Also: Tirion refuses ~/.tirion while ~ is group-writable; runs so
       far used TIRION_HOME=/tmp/tirion-home. Fix with `chmod go-w ~` or
       keep a dedicated TIRION_HOME.
2. [x] Public repo `ammnesia22/night-janitor` created by user and
       snapshot pushed 17 Dec 2026.
3. [ ] SonarQube Cloud: sign up with GitHub, import repo, add SONAR_TOKEN
       secret, confirm quality gate PASS on main. Vortex status is
       currently "disabled"; connect via `/config vortex` or
       `tirion vortex setup` with a Sonar token (secure flow).
4. [ ] Run real >= 6h unattended shift, keep runs/<shift>/run.jsonl in repo.
5. [ ] Record demo <= 3 min: Tirion building + Sonar checks, agents running,
       pull-the-plug (demo/pull-the-plug.sh), morning report. Upload YouTube.
6. [ ] Optional bonus: star future-agi/omega; X + LinkedIn posts tagging
       Sonar, Future AGI, WeMakeDevs.
7. [ ] Submit on WeMakeDevs project page + feedback form — ONLY after
       explicit user approval.

## Feedback form draft (fill honestly after real use)
- Tirion: headless --prompt is the killer feature for agent crews; wish for
  a documented exit-code/JSON contract for CI-style invocation.
- Omega: cookbook 39/41 map perfectly to crash-safe nightly agents; scripted
  model made keyless testing easy. Wish: clearer npm vs workspace package map.
