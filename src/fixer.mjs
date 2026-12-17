import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { spawnSync } from "node:child_process";

/**
 * Fixer agent: applies only safe, mechanical fixes itself. Anything that
 * needs judgement is handed to Tirion headlessly (`tirion --prompt`), and
 * the result is accepted only if the verifier passes afterwards.
 * The fixer never commits, never merges, never touches secrets.
 */

function findFileByBasename(dir, name) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "runs"].includes(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const hit = findFileByBasename(path, name);
      if (hit) return hit;
    } else if (entry.name === name) return path;
  }
  return null;
}

export function applySafeFix(target, finding) {
  const { kind, data } = finding;
  if (kind === "outdated-dependency" && data.bump !== "major") {
    const pkgPath = join(target, "package.json");
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    const prefix = String(data.from).startsWith("^") ? "^" : String(data.from).startsWith("~") ? "~" : "";
    pkg[data.section][data.name] = `${prefix}${data.to}`;
    writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);
    return `bumped ${data.name} to ${prefix}${data.to} in package.json (lockfile refresh left for CI)`;
  }
  if (kind === "broken-doc-link") {
    const found = findFileByBasename(target, basename(data.href));
    if (!found) return null; // target truly gone: report, don't guess
    const filePath = join(target, data.file);
    const rel = found.slice(target.length + 1).split("\\").join("/");
    const fromDir = data.file.includes("/") ? data.file.split("/").slice(0, -1) : [];
    const relFromDoc = fromDir.length && rel.startsWith(`${fromDir.join("/")}/`)
      ? rel.slice(fromDir.join("/").length + 1)
      : rel;
    writeFileSync(filePath, readFileSync(filePath, "utf8").split(`(${data.href})`).join(`(${relFromDoc})`));
    return `repointed ${data.file} link ${data.href} -> ${relFromDoc}`;
  }
  if (kind === "undocumented-env") {
    const examplePath = join(target, ".env.example");
    const header = existsSync(examplePath) ? "" : "# Copy to .env and fill in. Never commit real values.\n";
    appendFileSync(examplePath, `${header}${data.name}=\n`);
    return `documented ${data.name} in .env.example`;
  }
  return null;
}

/**
 * Hand a judgement call to Tirion. Returns {ran, output}. If Tirion is not
 * installed or no model is configured, ran=false and the finding is left
 * for the morning report instead of being faked.
 */
export function handToTirion(target, finding, { timeoutMs = 10 * 60 * 1000 } = {}) {
  const prompt =
    `Night-shift chore, fix only this and nothing else: ${finding.detail}. ` +
    `Keep the change minimal, run the tests, and stop if unsure. Do not commit.`;
  const run = spawnSync(process.env.TIRION_BIN || "tirion", ["--prompt", prompt], {
    cwd: target, encoding: "utf8", timeout: timeoutMs
  });
  if (run.error) return { ran: false, output: String(run.error.message) };
  return { ran: run.status === 0, output: `${run.stdout ?? ""}\n${run.stderr ?? ""}`.trim().slice(-2000) };
}
