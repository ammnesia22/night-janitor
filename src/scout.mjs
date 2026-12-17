import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";

/** Scout agent: read-only. Finds boring, recurring repo chores. Never writes. */

const SKIP = new Set(["node_modules", ".git", "runs", "dist", "coverage"]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

const parseVer = (v) => String(v).replace(/^[^0-9]*/, "").split(".").map((n) => Number.parseInt(n, 10) || 0);
export function bumpKind(current, latest) {
  const [a, b, c] = parseVer(current);
  const [x, y, z] = parseVer(latest);
  if (x !== a) return "major";
  if (y !== b) return "minor";
  if (z !== c) return "patch";
  return "none";
}


/** Linear scan for Markdown link targets (no backtracking regex). */
function markdownHrefs(text) {
  const hrefs = [];
  let i = 0;
  while ((i = text.indexOf("](", i)) !== -1) {
    const start = i + 2;
    let end = start;
    while (end < text.length && text[end] !== ")" && !/\s/.test(text[end])) end++;
    if (end > start && text[end] === ")") hrefs.push(text.slice(start, end));
    i = end + 1;
  }
  return hrefs;
}

/**
 * @param {string} target repo directory
 * @param {{registry?: Record<string,string>}} opts latest-version snapshot
 *   (injected so tests are deterministic; live mode fills it from npm).
 */
export function scout(target, { registry = {} } = {}) {
  const findings = [];
  const files = walk(target);

  // 1. Outdated dependencies pinned in package.json
  const pkgPath = join(target, "package.json");
  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    for (const section of ["dependencies", "devDependencies"]) {
      for (const [name, range] of Object.entries(pkg[section] ?? {})) {
        const latest = registry[name];
        if (!latest) continue;
        const kind = bumpKind(range, latest);
        if (kind !== "none") {
          findings.push({
            id: `dep:${name}:${latest}`,
            kind: "outdated-dependency",
            severity: kind === "major" ? "needs-human" : "safe-fix",
            detail: `${name} ${range} -> ${latest} (${kind})`,
            data: { name, section, from: range, to: latest, bump: kind }
          });
        }
      }
    }
  }

  // 2. Broken relative links in Markdown docs (docs drift)
  for (const file of files.filter((f) => f.endsWith(".md"))) {
    const text = readFileSync(file, "utf8");
    for (const href of markdownHrefs(text)) {
      if (/^(https?:|mailto:|#)/.test(href)) continue;
      const dest = resolve(dirname(file), href.split("#")[0]);
      if (!existsSync(dest)) {
        findings.push({
          id: `link:${relative(target, file)}:${href}`,
          kind: "broken-doc-link",
          severity: "safe-fix",
          detail: `${relative(target, file)} links to missing ${href}`,
          data: { file: relative(target, file), href }
        });
      }
    }
  }

  // 3. Env vars used in code but missing from .env.example
  const used = new Set();
  for (const file of files.filter((f) => /\.(mjs|cjs|js|ts)$/.test(f))) {
    for (const m of readFileSync(file, "utf8").matchAll(/process\.env\.([A-Z][A-Z0-9_]*)/g)) used.add(m[1]);
  }
  const examplePath = join(target, ".env.example");
  const documented = existsSync(examplePath)
    ? new Set([...readFileSync(examplePath, "utf8").matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]))
    : new Set();
  for (const name of [...used].sort((a, b) => a.localeCompare(b))) {
    if (!documented.has(name)) {
      findings.push({
        id: `env:${name}`,
        kind: "undocumented-env",
        severity: "safe-fix",
        detail: `${name} is read in code but missing from .env.example`,
        data: { name }
      });
    }
  }

  // 4. TODO/FIXME inventory (reported, never auto-fixed)
  for (const file of files.filter((f) => /\.(mjs|cjs|js|ts|md)$/.test(f))) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, i) => {
      if (/\b(TODO|FIXME)\b/.test(line)) {
        findings.push({
          id: `todo:${relative(target, file)}:${i + 1}`,
          kind: "todo",
          severity: "report-only",
          detail: `${relative(target, file)}:${i + 1} ${line.trim().slice(0, 100)}`,
          data: {}
        });
      }
    });
  }

  return findings;
}

/** Live registry lookup (npm). Failures degrade to "unknown", never crash the shift. */
export async function fetchRegistry(names) {
  const registry = {};
  for (const name of names) {
    try {
      const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(name)}/latest`, {
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) registry[name] = (await res.json()).version;
    } catch { /* offline night: scout still reports docs/env/todo findings */ }
  }
  return registry;
}
