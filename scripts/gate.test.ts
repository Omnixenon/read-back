import { expect, test } from "bun:test";
import { docsFaults, installFaults, pluginFaults, skillFaults, treeFaults, versionFaults, versions } from "./gate";

const skill = (front: string) => `---\n${front}\n---\n\nBody.\n`;

test("frontmatter: a valid skill passes", () => {
  expect(skillFaults("read-back", skill("name: read-back\ndescription: Read my prompt back to me.\ndisable-model-invocation: true"))).toEqual([]);
  expect(skillFaults("a1", skill('name: "a1"\ndescription: "Quoted."'))).toEqual([]);
});

test("frontmatter: each rule fails on its own", () => {
  const one = (folder: string, front: string, says: string) => expect(skillFaults(folder, skill(front)).join("\n")).toContain(says);
  one("x", "name: y\ndescription: d", "isn't its folder's name");
  one("Bad_Name", "name: Bad_Name\ndescription: d", "lowercase words");
  one("a--b", "name: a--b\ndescription: d", "lowercase words");
  one("a".repeat(65), `name: ${"a".repeat(65)}\ndescription: d`, "≤ 64");
  one("x", "name: x", "description is 0 chars");
  one("x", `name: x\ndescription: ${"d".repeat(1025)}`, "1–1024");
  one("x", "name: x\ndescription: use <tool> here", "no XML tags");
  expect(skillFaults("x", "no frontmatter")[0]).toContain("no frontmatter");
});

test("tree: skills/ holds only SKILL.md and references, assets/ only images; artifacts and unlisted roots fail", () => {
  expect(treeFaults(["skills/a/SKILL.md", "skills/a/references/b.md", "README.md", "assets/a.svg", "assets/a.png"])).toEqual([]);
  const f = treeFaults(["skills/a/run.sh", "skills/a/NOTES.md", "docs/x.md", "stray.txt", "assets/x.jpg"]).join("\n");
  for (const bad of ["skills/a/run.sh", "skills/a/NOTES.md", "docs/x.md: under docs/", "stray.txt: a root entry", "assets/x.jpg: assets/ holds only"]) expect(f).toContain(bad);
});

const SKILL = "## Format\n\n```\n**Intent** — x\n\n**Unclear** — y\n\nGo, correct me, or cancel?\n```\n\n## After\n\n- **Go** → run.\n- **Cancel** (or \"scrap\") → stop.\n";
const README = "- **Go**: runs.\n- **Cancel**: stops.\n\n> **Intent** — a\n>\n> **Unclear** — b\n>\n> Go, correct me, or cancel?\n";

test("docs: a README featuring every reply, section and the closing line passes", () => {
  expect(docsFaults(SKILL, README)).toEqual([]);
});

test("docs: a reply, a section or the closing line the README lacks fails", () => {
  expect(docsFaults(SKILL, README.replace("- **Cancel**: stops.\n", "")).join("\n")).toContain("never names **Cancel**");
  expect(docsFaults(SKILL, README.replace("> **Unclear** — b\n>\n", "")).join("\n")).toContain("no **Unclear** section");
  expect(docsFaults(SKILL, README.replace("Go, correct me, or cancel?", "Go, or correct me?")).join("\n")).toContain("doesn't end on");
  expect(docsFaults("", README).length).toBeGreaterThan(0);
});

test("version: a changed skill without its plugin's version bump fails", () => {
  expect(versionFaults(["a"], { a: "1.0.0", b: "1.0.0" }, { a: "1.0.0", b: "1.0.0" })[0]).toContain('"a" version 1.0.0 unchanged');
  expect(versionFaults(["a"], { a: "1.0.1", b: "1.0.0" }, { a: "1.0.0", b: "1.0.0" })).toEqual([]);
  expect(versionFaults([], { a: "1.0.0" }, { a: "1.0.0" })).toEqual([]);
  expect(versionFaults(["a"], { a: "1.0.0" }, undefined)).toEqual([]);
  expect(versions('{"plugins":[{"name":"a","version":"2.0.0"}]}')).toEqual({ a: "2.0.0" });
  expect(versions("not json")).toBeUndefined();
});

test("plugin: one strict:false entry per skill, shipping only its own skill, and no plugin.json", () => {
  const entry = (n: string, extra = {}) => ({ name: n, source: "./", strict: false, version: "1.0.0", skills: [`./skills/${n}`], ...extra });
  const files = (plugins: unknown[], pluginJson = "") => (f: string) => (f.endsWith("marketplace.json") ? JSON.stringify({ plugins }) : pluginJson);
  expect(pluginFaults(files([entry("a"), entry("b")]), ["a", "b"])).toEqual([]);
  expect(pluginFaults(files([entry("a")], "{}"), ["a"])[0]).toContain("delete it");
  const f = pluginFaults(files([entry("a", { strict: true, skills: ["./skills"] }), entry("x")]), ["a", "b"]).join("\n");
  for (const bad of ['"a" needs source', '"a" must ship only', '"x" has no skills/x', "skills/b has no plugin entry"]) expect(f).toContain(bad);
});

test("install: every skill has its GitHub install lines in the README", () => {
  const readme = "--path skills/a\ngh skill install Omnixenon/read-back a\n";
  expect(installFaults(["a"], readme)).toEqual([]);
  const f = installFaults(["a", "b"], readme).join("\n");
  expect(f).toContain("--path skills/b");
  expect(f).toContain("gh skill install Omnixenon/read-back b");
  expect(f).not.toContain("skills/a\"");
});
