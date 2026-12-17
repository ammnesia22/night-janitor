import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";

/**
 * Crash-safe state: every mutation is written to a temp file and renamed over
 * the checkpoint, so a SIGKILL mid-write leaves the previous checkpoint intact.
 * Tasks carry idempotency keys; a completed key is never executed twice, even
 * after the process is killed and restarted (the pull-the-plug guarantee).
 */
export class NightState {
  constructor(dir) {
    this.dir = dir;
    this.file = join(dir, "checkpoint.json");
    this.logFile = join(dir, "run.jsonl");
    mkdirSync(dir, { recursive: true });
    this.data = existsSync(this.file)
      ? JSON.parse(readFileSync(this.file, "utf8"))
      : { startedAt: new Date().toISOString(), cycles: 0, done: {}, findings: [], actions: [] };
  }

  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2));
    renameSync(`${this.file}.tmp`, this.file);
  }

  log(event, detail = {}) {
    const line = { ts: new Date().toISOString(), event, ...detail };
    appendFileSync(this.logFile, `${JSON.stringify(line)}\n`);
    console.log(`[${line.ts}] ${event} ${JSON.stringify(detail)}`);
    return line;
  }

  /** Run fn once per key, ever. Returns {skipped:true} if already done. */
  async once(key, fn) {
    if (this.data.done[key]) {
      this.log("task.skipped", { key, reason: "already completed before restart" });
      return { skipped: true, result: this.data.done[key].result };
    }
    const result = await fn();
    this.data.done[key] = { at: new Date().toISOString(), result: result ?? null };
    this.save();
    this.log("task.done", { key });
    return { skipped: false, result };
  }
}
