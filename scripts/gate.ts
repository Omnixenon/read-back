// `bun run gate`: tests → tree → skills → plugin → docs → version → caps, stopping at the first red stage.
// `bun scripts/gate.ts --staged` (pre-commit): the same audits, read from the index being committed.
import { spawnSync } from "bun";
import { existsSync, lstatSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

/** Every root entry. A new one is a decision made in a diff, not a file that arrives. */
export const ROOT_ALLOWED = new Set(["README.md", "LICENSE", "AGENTS.md", "CLAUDE.md", "package.json", ".gitignore", ".githooks", ".claude", ".claude-plugin", "assets", "scripts", "skills"]);
/** Under skills/: a skill's SKILL.md, and optional reference pages. Nothing else. */
const SKILL_FILE = /^skills\/[^/]+\/(SKILL\.md|references\/[^/]+\.md)$/;
/** Under assets/: the README's images. */
const ASSET_FILE = /^assets\/.+\.(svg|png)$/;

/** A file whose name says it's a working note, not the product. Notes, research and plans live outside the repo. */
export const PROCESS_ARTIFACTS: RegExp[] = [
  /^(.*-)?notes?\.(md|txt)$/i,
  /^notes?-.*\.(md|txt)$/i,
  /^(.*-)?summary\.(md|txt)$/i,
  /^(.*-)?plans?\.(md|txt)$/i,
  /^todos?(\..*)?$/i,
  /^scratch([-.].*)?$/i,
  /^(tmp|temp)([-.].*)?$/i,
  /\.(bak|orig|rej)$/i,
  /^\d{4}-\d{2}-\d{2}/, // dated: a snapshot of a session
  /^\.DS_Store$/,
];
/** Folders that are process by definition, anywhere in the tree. */
export const BANNED_DIRS = new Set(["docs", "research", "memory", "notes", "plans", "scratch", "tmp"]);

export function treeFaults(files: string[]): string[] {
  const out: string[] = [];
  for (const top of new Set(files.map((f) => f.split("/")[0]!))) if (!ROOT_ALLOWED.has(top)) out.push(`${top}: a root entry ROOT_ALLOWED (scripts/gate.ts) doesn't list`);
  for (const f of files) {
    const parts = f.split("/");
    const dir = parts.slice(0, -1).find((p) => BANNED_DIRS.has(p));
    if (dir) out.push(`${f}: under ${dir}/, which is process, not product; it lives outside the repo`);
    else if (PROCESS_ARTIFACTS.some((p) => p.test(parts.at(-1)!))) out.push(`${f}: a process artifact by its name; fold it into what owns the subject or delete it`);
    if (f.startsWith("skills/") && !SKILL_FILE.test(f)) out.push(`${f}: skills/ holds only <name>/SKILL.md and <name>/references/*.md`);
    if (f.startsWith("assets/") && !ASSET_FILE.test(f)) out.push(`${f}: assets/ holds only *.svg and *.png`);
    if (f.startsWith(".github/workflows/")) out.push(`${f}: no hosted CI; the gate is local (.githooks)`);
  }
  return out;
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const XML = /<\/?[A-Za-z][^>]*>/;

/** A SKILL.md's frontmatter against the Agent Skills spec: `folder` is its directory's name. */
// ponytail: single-line `key: value` frontmatter only; a YAML block scalar (`description: >`) reads as its marker and fails loud.
export function skillFaults(folder: string, text: string): string[] {
  const where = `skills/${folder}/SKILL.md`;
  const front = /^---\n([\s\S]*?)\n---(\n|$)/.exec(text)?.[1];
  if (front === undefined) return [`${where}: no frontmatter (--- name/description ---)`];
  const field = (k: string) => new RegExp(`^${k}:[ \\t]*(.*)$`, "m").exec(front)?.[1]?.trim().replace(/^(["'])(.*)\1$/, "$2") ?? "";
  const name = field("name");
  const description = field("description");
  const out: string[] = [];
  if (name !== folder) out.push(`${where}: name "${name}" isn't its folder's name "${folder}"`);
  if (!NAME.test(name) || name.length > 64) out.push(`${where}: name "${name}" must be lowercase words joined by single hyphens, ≤ 64 chars`);
  if (description.length < 1 || description.length > 1024) out.push(`${where}: description is ${description.length} chars; it must be 1–1024`);
  if (XML.test(name) || XML.test(description)) out.push(`${where}: name and description hold no XML tags`);
  return out;
}

/**
 * .claude-plugin/marketplace.json is the one manifest: one plugin per skill, each `source: "./"`, `strict: false`, versioned, shipping
 * only `./skills/<its name>`. A plugin.json would clash with those entries and stop both plugins loading.
 */
export function pluginFaults(read: (f: string) => string, skills: string[]): string[] {
  const where = ".claude-plugin/marketplace.json";
  if (read(".claude-plugin/plugin.json")) return [".claude-plugin/plugin.json: clashes with the marketplace entries (strict: false); delete it"];
  let market: { plugins?: { name?: unknown; source?: unknown; strict?: unknown; version?: unknown; skills?: unknown }[] };
  try {
    market = JSON.parse(read(where));
  } catch (e) {
    return [`${where}: missing or not JSON (${e instanceof Error ? e.message : e})`];
  }
  const plugins = Array.isArray(market.plugins) ? market.plugins : [];
  if (!plugins.length) return [`${where}: no plugins`];
  const out: string[] = [];
  for (const p of plugins) {
    const n = String(p?.name);
    if (!skills.includes(n)) out.push(`${where}: plugin "${n}" has no skills/${n}/SKILL.md`);
    if (p.source !== "./" || p.strict !== false) out.push(`${where}: plugin "${n}" needs source "./" and strict: false`);
    if (typeof p.version !== "string") out.push(`${where}: plugin "${n}" has no version`);
    if (JSON.stringify(p.skills) !== JSON.stringify([`./skills/${n}`])) out.push(`${where}: plugin "${n}" must ship only ["./skills/${n}"]`);
  }
  for (const k of skills) if (!plugins.some((p) => p?.name === k)) out.push(`${where}: skills/${k} has no plugin entry`);
  return out;
}

/**
 * The README features the skill as it ships: every reply SKILL.md's ## After takes (its `- **…**` terms) is named in bold in the README,
 * and the README's example read-back carries each section of SKILL.md's format block and ends on its closing line.
 */
export function docsFaults(skill: string, readme: string): string[] {
  const out: string[] = [];
  const after = /^## After\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(skill)?.[1] ?? "";
  const replies = [...after.matchAll(/^- \*\*(.+?)\*\*/gm)].map((m) => m[1]!.replace(/\*\*/g, ""));
  if (!replies.length) out.push("skills/read-back/SKILL.md: no `- **reply**` lines under ## After");
  const lower = readme.toLowerCase();
  for (const r of replies) if (!lower.includes(`${r.toLowerCase()}**`)) out.push(`README.md: never names **${r}** in bold, a reply SKILL.md's ## After takes`);
  const block = /^## Format[\s\S]*?^```\n([\s\S]*?)^```/m.exec(skill)?.[1] ?? "";
  const sections = [...block.matchAll(/^\*\*(.+?)\*\*/gm)].map((m) => m[1]!);
  const closing = block.trimEnd().split("\n").at(-1)?.trim() ?? "";
  if (!closing) out.push("skills/read-back/SKILL.md: no format block under ## Format");
  const example = readme.split("\n").filter((l) => l.startsWith(">")).map((l) => l.replace(/^>\s?/, "")).join("\n");
  for (const h of sections) if (!example.includes(`**${h}**`)) out.push(`README.md: the example read-back has no **${h}** section, which SKILL.md's format has`);
  if (closing && example.trimEnd().split("\n").at(-1)?.trim() !== closing) out.push(`README.md: the example read-back doesn't end on "${closing}", SKILL.md's closing line`);
  return out;
}

/** Every skill under skills/ installs from GitHub by name: the README gives its Gemini `--path` and its `gh skill install` line. */
export function installFaults(names: string[], readme: string): string[] {
  return names.flatMap((n) => [`--path skills/${n}`, `gh skill install Omnixenon/read-back ${n}`].filter((l) => !readme.includes(l)).map((l) => `README.md: no "${l}" install line for skills/${n}`));
}

/** A commit that changes a skill bumps that skill's plugin version in marketplace.json, or installed plugins never see the change. */
export function versionFaults(changed: string[], now: Record<string, string>, was: Record<string, string> | undefined): string[] {
  return changed.filter((k) => was?.[k] !== undefined && now[k] === was[k]).map((k) => `.claude-plugin/marketplace.json: "${k}" version ${now[k]} unchanged though skills/${k} changed; bump it`);
}

/** Plugin name → version, from a marketplace.json's text; undefined when it doesn't parse. */
export function versions(text: string | undefined): Record<string, string> | undefined {
  try {
    const m = JSON.parse(text ?? "");
    return Object.fromEntries((m.plugins ?? []).filter((p: { version?: unknown }) => typeof p.version === "string").map((p: { name: string; version: string }) => [p.name, p.version]));
  } catch {}
}

export type Caps = Record<string, number>;
/** Lines per capped file (by cap key); a cap missing is a fault, and (against `was`, HEAD's caps) one raised is too. */
export function capFaults(caps: Caps, was: Caps | undefined, capped: Record<string, string[]>, read: (f: string) => string): string[] {
  return Object.entries(capped).flatMap(([key, files]) => {
    const cap = caps[key];
    if (typeof cap !== "number") return [`scripts/caps.json: "${key}" is missing; a cap only goes down, never away`];
    if (was && typeof was[key] === "number" && cap > was[key]) return [`scripts/caps.json: "${key}" raised ${was[key]} → ${cap}; caps only go down`];
    return files.flatMap((f) => {
      const n = read(f).trimEnd().split("\n").length;
      return n > cap ? [`${f}: ${n} lines, over its cap of ${cap} (scripts/caps.json "${key}")`] : [];
    });
  });
}

const git = (...args: string[]) => {
  const r = spawnSync(["git", ...args], { cwd: ROOT, stderr: "ignore" });
  return r.exitCode === 0 ? r.stdout.toString() : undefined;
};
const lines = (s = "") => s.split("\n").filter(Boolean);

/** The tree: the index (`staged`); else git's tracked and untracked files, ignored ones left out; with no repo, the disk minus what .gitignore drops. */
function files(staged: boolean): string[] {
  if (staged) return lines(git("ls-files", "--cached"));
  const tracked = git("ls-files", "--cached", "--others", "--exclude-standard");
  if (tracked !== undefined) return lines(tracked).filter((f) => existsSync(join(ROOT, f)));
  // ponytail: no repo yet, so .gitignore is mirrored by hand here; drop this branch once `git init` has run.
  return [...new Bun.Glob("**").scanSync({ cwd: ROOT, dot: true })].filter((f) => !/(^|\/)(node_modules|\.git)\/|(^|\/)\.DS_Store$/.test(f) && !f.startsWith(".claude/")).sort();
}

export function audit(staged: boolean): [string, string[]][] {
  const tree = files(staged);
  const read = (f: string) => (staged ? (git("show", `:${f}`) ?? "") : existsSync(join(ROOT, f)) ? readFileSync(join(ROOT, f), "utf8") : "");
  const skills = tree.filter((f) => /^skills\/[^/]+\/SKILL\.md$/.test(f));
  const treeOut = treeFaults(tree);
  if (existsSync(join(ROOT, ".github/workflows"))) treeOut.push(".github/workflows: no hosted CI; the gate is local (.githooks)");
  if (!staged && !(lstatSync(join(ROOT, "CLAUDE.md"), { throwIfNoEntry: false })?.isSymbolicLink() && readlinkSync(join(ROOT, "CLAUDE.md")) === "AGENTS.md")) treeOut.push("CLAUDE.md: must be a symlink to AGENTS.md");
  const parse = (s: string | undefined, key?: string) => {
    try {
      return s ? (key ? JSON.parse(s)[key] : (JSON.parse(s) as Caps)) : undefined;
    } catch {}
  };
  const caps = parse(read("scripts/caps.json"));
  const capped = { "agents-md-lines": ["AGENTS.md"], "readme-lines": ["README.md"], "skill-md-lines": skills };
  return [
    ["tree", treeOut],
    ["skills", skills.length ? skills.flatMap((f) => skillFaults(f.split("/")[1]!, read(f))) : ["skills/: no <name>/SKILL.md"]],
    ["plugin", pluginFaults(read, skills.map((f) => f.split("/")[1]!))],
    ["docs", [...docsFaults(read("skills/read-back/SKILL.md"), read("README.md")), ...installFaults(skills.map((f) => f.split("/")[1]!), read("README.md"))]],
    ["version", versionFaults(
      [...new Set(lines(git("diff", ...(staged ? ["--cached"] : ["HEAD"]), "--name-only", "--", "skills/")).map((f) => f.split("/")[1]!))],
      versions(read(".claude-plugin/marketplace.json")),
      versions(git("show", "HEAD:.claude-plugin/marketplace.json")),
    )],
    ["caps", caps ? capFaults(caps, parse(git("show", "HEAD:scripts/caps.json")), capped, read) : ["scripts/caps.json: missing or not JSON"]],
  ];
}

if (import.meta.main) {
  const staged = process.argv.includes("--staged");
  if (!staged) {
    const r = spawnSync(["bun", "test", "scripts/"], { cwd: ROOT, stdout: "inherit", stderr: "inherit" });
    console.log(`${r.exitCode === 0 ? "✓" : "✖"} tests`);
    if (r.exitCode !== 0) process.exit(1);
  }
  for (const [name, faults] of audit(staged)) {
    for (const f of faults) console.error(`  ${f}`);
    console.log(`${faults.length ? "✖" : "✓"} ${name}${staged ? " [staged]" : ""}${faults.length ? `: ${faults.length} fault(s)` : ""}`);
    if (faults.length) process.exit(1);
  }
}
