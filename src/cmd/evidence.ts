// `ack-repo evidence`: what a few fixed files of DIR declare, read after the user's yes to
// "What you read". Line-based reading, no YAML or TOML library; nothing runs, nothing is
// installed, no link is followed (each part of a path below DIR is checked with lstat before
// the open), and nothing at or below a --skip path is opened or named. The git questions
// (identity, authors) and the printing are in repo.ts.
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readSync } from "node:fs";
import { kebab } from "../lib/index.ts";

/** Files larger than this are not read. */
export const MIB = 1024 * 1024;
/** At most this many `run` and `ci` lines per file, together. */
export const CAP = 40;
const MAX_VALUE = 200;

// ---------------------------------------------------------------- values

const TOKEN = /(?<![A-Za-z0-9])(?:github_pat_|gh[pousr]_|glpat-|sk-|xox)[\w-]*/g;
const USERINFO = /\b([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/?#]*@/g;

/** A name for an output field: tabs and control characters become a space, nothing else changes. */
export function safeName(s: string): string {
  return s.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
}

/**
 * A VALUE as printed: control characters (tabs too) become a space, a URL's userinfo goes,
 * a token that starts a word becomes <redacted>, and above 200 characters it is cut to 197
 * and ends in "...".
 */
export function clean(v: string): string {
  const s = safeName(v).replace(USERINFO, "$1").replace(TOKEN, "<redacted>");
  const chars = Array.from(s);
  return chars.length > MAX_VALUE ? chars.slice(0, MAX_VALUE - 3).join("") + "..." : s;
}

// ---------------------------------------------------------------- --skip

export type Skip = { ok: true; path: string } | { ok: false; why: "absolute" | "parent" | "empty" };

/**
 * A --skip PATH, relative to DIR: `\` counts as `/`, `./` and a trailing slash go. Absolute
 * (`/x`, `\x`, and on Windows `C:...`), `..` anywhere, or nothing left is refused.
 */
export function normSkip(raw: string, win: boolean): Skip {
  const p = raw.replaceAll("\\", "/");
  if (p.startsWith("/") || (win && /^[A-Za-z]:/.test(p))) return { ok: false, why: "absolute" };
  const parts = p.split("/").filter((x) => x !== "" && x !== ".");
  if (parts.includes("..")) return { ok: false, why: "parent" };
  if (parts.length === 0) return { ok: false, why: "empty" };
  return { ok: true, path: parts.join("/") };
}

/** REL (with `/`) lies at or below one of SKIPS; case-blind, so a skip never excludes too little. */
export function isExcluded(rel: string, skips: readonly string[]): boolean {
  const r = rel.toLowerCase();
  return skips.some((s) => {
    const k = s.toLowerCase();
    return r === k || r.startsWith(`${k}/`);
  });
}

// ---------------------------------------------------------------- YAML, line by line

export type CiKind = "github" | "gitlab" | "woodpecker";
export interface CiFact {
  key: "run" | "ci";
  line: number;
  value: string;
}

/** The keys whose value is a command or a list of commands. */
const COMMANDS: Record<CiKind, ReadonlySet<string>> = {
  github: new Set(["run"]),
  gitlab: new Set(["script", "before_script", "after_script"]),
  woodpecker: new Set(["commands"]),
};

/** A YAML scalar as written: the quotes taken off, a trailing comment cut. */
export function scalar(v: string): string {
  const s = v.trim();
  const q = s[0];
  if (q === '"' || q === "'") {
    const end = s.indexOf(q, 1);
    return end < 0 ? s.slice(1) : s.slice(1, end);
  }
  return s.replace(/(?:^|\s)#.*$/, "").trim();
}

/** The items of a flow list `[a, "b"]`; null when V is no flow list. */
export function flowList(v: string): string[] | null {
  const s = v.trim();
  if (!s.startsWith("[")) return null;
  const end = s.lastIndexOf("]");
  const inner = s.slice(1, end < 1 ? undefined : end);
  const items: string[] = [];
  let cur = "";
  let q = "";
  for (const c of inner) {
    if (q !== "") {
      if (c === q) q = "";
    } else if (c === '"' || c === "'") {
      q = c;
    } else if (c === ",") {
      items.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  items.push(cur);
  return items.map(scalar).filter((x) => x !== "");
}

const VERSION_KEY = /^[A-Za-z0-9_.]+(?:-[A-Za-z0-9_.]+)*-version$/;
const BLOCK = /^[|>]/;
/** An item that is a mapping (`- name: x`), not a value. */
const MAPPING = /^[A-Za-z0-9_.-]+\s*:(?:\s|$)/;

/**
 * The `run` and `ci` facts of a CI file, in line order. run: GitHub `run:`, GitLab
 * `script`/`before_script`/`after_script`, Woodpecker `commands` (a one-line value, a flow
 * list, a block list, or each non-empty, non-comment line of a `|`/`>` block). ci: GitHub
 * `runs-on` scalars and `os` below a `matrix`, every key ending in `-version`, and GitLab
 * and Woodpecker `image` scalars; never a value with `${{`.
 */
export function scanCi(text: string, kind: CiKind): CiFact[] {
  const out: CiFact[] = [];
  const cmds = COMMANDS[kind];
  const stack: { indent: number; key: string }[] = [];
  let block: number | null = null; // the indent its content lines lie deeper than
  let list: { indent: number; key: string; ci: boolean } | null = null;
  const run = (line: number, v: string): void => {
    if (v !== "") out.push({ key: "run", line, value: v });
  };
  const ci = (line: number, key: string, v: string): void => {
    if (v !== "" && !v.includes("${{") && !MAPPING.test(v)) out.push({ key: "ci", line, value: `${key}=${v}` });
  };
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const n = i + 1;
    const l = lines[i]!.replace(/\r$/, "");
    const indent = /^ */.exec(l)![0].length;
    const t = l.trim();
    if (block !== null) {
      if (t === "") continue;
      if (indent > block) {
        if (!t.startsWith("#")) run(n, t);
        continue;
      }
      block = null;
    }
    if (t === "" || t.startsWith("#")) continue;
    if (list !== null) {
      if ((t === "-" || t.startsWith("- ")) && indent >= list.indent) {
        const item = t.slice(1).trim();
        if (list.ci) ci(n, list.key, MAPPING.test(item) ? "" : scalar(item));
        else if (BLOCK.test(item)) block = indent;
        else if (!MAPPING.test(item)) run(n, scalar(item));
        continue;
      }
      list = null;
    }
    // a key, perhaps after the dash of a list item
    let rest = t;
    let at = indent;
    const dash = /^-\s+/.exec(rest);
    if (dash) {
      at += dash[0].length;
      rest = rest.slice(dash[0].length);
    }
    const m = /^([A-Za-z0-9_.-]+)\s*:(?:\s+(.*))?$/.exec(rest);
    if (!m) continue;
    const key = m[1]!;
    const raw = (m[2] ?? "").trim();
    while (stack.length > 0 && stack[stack.length - 1]!.indent >= at) stack.pop();
    const inMatrix = stack.some((s) => s.key === "matrix");
    stack.push({ indent: at, key });
    const isEmpty = raw === "" || raw.startsWith("#");
    if (cmds.has(key)) {
      if (BLOCK.test(raw)) block = at;
      else if (isEmpty) list = { indent: at, key, ci: false };
      else for (const v of flowList(raw) ?? [scalar(raw)]) run(n, v);
    } else if (VERSION_KEY.test(key) || (kind === "github" && key === "os" && inMatrix)) {
      if (isEmpty) list = { indent: at, key, ci: true };
      else for (const v of flowList(raw) ?? [scalar(raw)]) ci(n, key, v);
    } else if ((kind === "github" && key === "runs-on") || (kind !== "github" && key === "image")) {
      if (!isEmpty && !/^[[{|>]/.test(raw)) ci(n, key, scalar(raw));
    }
  }
  return out;
}

// ---------------------------------------------------------------- Makefile, manifests

export interface Found {
  line: number;
  value: string;
}

/** `make test` / `make check` for the first rule line that names the target (not `:=`, not `::=`). */
export function makeChecks(text: string): Found[] {
  const out: Found[] = [];
  const seen = new Set<string>();
  text.split("\n").forEach((raw, i) => {
    const m = /^([^\s#=:][^#=:]*?)\s*(?:::(?!=)|:(?![:=]))/.exec(raw.replace(/\r$/, ""));
    if (!m) return;
    for (const target of m[1]!.split(/\s+/)) {
      if ((target === "test" || target === "check") && !seen.has(target)) {
        seen.add(target);
        out.push({ line: i + 1, value: `make ${target}` });
      }
    }
  });
  return out;
}

/**
 * The first `name = VALUE` in one of SECTIONS of an INI or TOML file ("" = before the first
 * section), quotes off. null when there is none.
 */
export function sectionName(text: string, sections: readonly string[]): Found | null {
  let sec = "";
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i]!.replace(/\r$/, "").trim();
    if (t.startsWith("[")) {
      const s = /^\[\s*([^[\]]*?)\s*\]/.exec(t);
      sec = s && !t.startsWith("[[") ? s[1]! : "[[";
      continue;
    }
    if (!sections.includes(sec)) continue;
    const m = /^name\s*=\s*(.*)$/.exec(t);
    if (m) {
      const v = scalar(m[1]!);
      return v === "" ? null : { line: i + 1, value: v };
    }
  }
  return null;
}

/** go.mod's `module` path: its last element, a trailing major version (`/v2`) dropped. */
export function goModule(text: string): Found | null {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const m = /^module\s+(.+)$/.exec(lines[i]!.replace(/\r$/, "").trim());
    if (!m) continue;
    const path = m[1]!.replace(/\/\/.*$/, "").trim().replace(/^"(.*)"$/, "$1");
    const parts = path.split("/").filter((x) => x !== "");
    let last = parts.pop() ?? "";
    if (/^v\d+$/.test(last) && parts.length > 0) last = parts.pop()!;
    return last === "" ? null : { line: i + 1, value: last };
  }
  return null;
}

/**
 * The line of every object key of a JSON text, by its path (keys joined by "\n"; an array
 * on the way is "[]"). The text must already be valid JSON; a repeated key keeps its last line.
 */
export function jsonKeyLines(text: string): Map<string, number> {
  const lines = new Map<string, number>();
  const stack: { obj: boolean; expectKey: boolean; key: string }[] = [];
  let line = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (c === "\n") line++;
    else if (c === "{") stack.push({ obj: true, expectKey: true, key: "" });
    else if (c === "[") stack.push({ obj: false, expectKey: false, key: "" });
    else if (c === "}" || c === "]") stack.pop();
    else if (c === ":" && stack.length > 0) stack[stack.length - 1]!.expectKey = false;
    else if (c === "," && stack.length > 0 && stack[stack.length - 1]!.obj) stack[stack.length - 1]!.expectKey = true;
    else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      const top = stack[stack.length - 1];
      if (top?.obj && top.expectKey) {
        top.key = JSON.parse(text.slice(i, j + 1)) as string;
        const path = stack.map((e) => (e.obj ? e.key : "[]")).join("\n");
        lines.set(path, line);
      }
      i = j;
    }
  }
  return lines;
}

/** package.json's facts: the `test` and `check` scripts and the name (npm scope dropped). */
export function packageFacts(text: string, parsed: unknown): { check: Found[]; name: Found | null } {
  const check: Found[] = [];
  let name: Found | null = null;
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return { check, name };
  const keys = jsonKeyLines(text);
  const o = parsed as Record<string, unknown>;
  const scripts = o["scripts"];
  if (scripts !== null && typeof scripts === "object" && !Array.isArray(scripts)) {
    for (const k of ["test", "check"]) {
      const v = (scripts as Record<string, unknown>)[k];
      if (typeof v === "string" && v.trim() !== "") check.push({ line: keys.get(`scripts\n${k}`) ?? 1, value: v });
    }
  }
  const n = o["name"];
  if (typeof n === "string") {
    const bare = n.replace(/^@[^/]*\//, "");
    if (bare !== "") name = { line: keys.get("name") ?? 1, value: bare };
  }
  return { check, name };
}

// ---------------------------------------------------------------- the files of DIR

export interface Fact {
  file: string;
  line: number;
  value: string;
}

export interface Scan {
  check: Fact[];
  run: Fact[];
  ci: Fact[];
  prefix: Fact[];
  contributing: string[];
  license: string[];
  read: string[];
  skipped: [string, string][];
  partial: [string, number][];
}

type Probe = { kind: "absent" | "dir" | "other" } | { kind: "file"; dev: number; ino: number } | { kind: "link" | "unreadable"; at: string };

const byBytes = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b));

class Reader {
  readonly scan: Scan = { check: [], run: [], ci: [], prefix: [], contributing: [], license: [], read: [], skipped: [], partial: [] };
  private readonly named = new Set<string>();

  constructor(
    private readonly base: string,
    private readonly skips: readonly string[],
  ) {}

  excluded(rel: string): boolean {
    return isExcluded(rel, this.skips);
  }

  skip(rel: string, why: string): null {
    if (!this.named.has(rel)) {
      this.named.add(rel);
      this.scan.skipped.push([rel, why]);
    }
    return null;
  }

  /** What lies at REL, every part of the way checked with lstat: a link is never passed. */
  probe(rel: string): Probe {
    const parts = rel.split("/");
    for (let i = 0; i < parts.length; i++) {
      const at = parts.slice(0, i + 1).join("/");
      let st;
      try {
        st = lstatSync(`${this.base}/${at}`);
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        return code === "ENOENT" || code === "ENOTDIR" ? { kind: "absent" } : { kind: "unreadable", at };
      }
      if (st.isSymbolicLink()) return { kind: "link", at };
      if (i < parts.length - 1) {
        if (!st.isDirectory()) return { kind: "absent" };
        continue;
      }
      if (st.isFile()) return { kind: "file", dev: st.dev, ino: st.ino };
      return { kind: st.isDirectory() ? "dir" : "other" };
    }
    return { kind: "absent" };
  }

  /** REL exists (a link counts): an excluded name does not. */
  has(rel: string): boolean {
    return !this.excluded(rel) && this.probe(rel).kind !== "absent";
  }

  /** The text of the file REL; null (with a `skipped` line where one is due) when it is not read. */
  text(rel: string): string | null {
    if (this.excluded(rel)) return null;
    const p = this.probe(rel);
    if (p.kind === "absent" || p.kind === "dir") return null;
    if (p.kind === "link" || p.kind === "unreadable") return this.skip(p.at, p.kind);
    if (p.kind !== "file") return this.skip(rel, "unreadable");
    let fd: number | undefined;
    try {
      fd = openSync(`${this.base}/${rel}`, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const st = fstatSync(fd);
      // the file that was checked, not one put in its place since
      if (!st.isFile() || st.dev !== p.dev || (st.ino !== 0 && st.ino !== p.ino)) return this.skip(rel, "link");
      if (st.size > MIB) return this.skip(rel, "too large");
      const buf = Buffer.alloc(MIB + 1);
      let got = 0;
      while (got <= MIB) {
        const k = readSync(fd, buf, got, buf.length - got, null);
        if (k <= 0) break;
        got += k;
      }
      if (got > MIB) return this.skip(rel, "too large");
      return buf.subarray(0, got).toString("utf8").replace(/^﻿/, "");
    } catch (e) {
      return this.skip(rel, (e as NodeJS.ErrnoException).code === "ELOOP" ? "link" : "unreadable");
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  }

  /** The names in the folder REL ("" = DIR), sorted; [] when it is absent, excluded or a link. */
  names(rel: string): string[] {
    if (rel !== "") {
      if (this.excluded(rel)) return [];
      const p = this.probe(rel);
      if (p.kind === "link" || p.kind === "unreadable") return this.skip(p.at, p.kind) ?? [];
      if (p.kind !== "dir") return [];
    }
    try {
      return readdirSync(rel === "" ? this.base : `${this.base}/${rel}`).sort(byBytes);
    } catch {
      return rel === "" ? [] : (this.skip(rel, "unreadable") ?? []);
    }
  }

  /**
   * The names in REL that pass TEST, never one that is excluded. A link is named as skipped and
   * still counts by its name (c126): a name is all this gives, and text() follows no link.
   */
  found(rel: string, test: (name: string) => boolean): string[] {
    const out: string[] = [];
    for (const n of this.names(rel)) {
      const r = rel === "" ? n : `${rel}/${n}`;
      if (!test(n) || this.excluded(r)) continue;
      if (this.probe(r).kind === "link") this.skip(r, "link");
      out.push(r);
    }
    return out;
  }

  ci(rel: string, kind: CiKind): void {
    const text = this.text(rel);
    if (text === null) return;
    this.scan.read.push(rel);
    const facts = scanCi(text, kind);
    for (const f of facts.slice(0, CAP)) this.scan[f.key].push({ file: rel, line: f.line, value: f.value });
    if (facts.length > CAP) this.scan.partial.push([rel, facts.length - CAP]);
  }

  manifest(rel: string, take: (text: string) => Found | null): void {
    const text = this.text(rel);
    if (text === null) return;
    this.scan.read.push(rel);
    const f = take(text);
    if (f !== null) this.prefix(rel, f);
  }

  prefix(rel: string, f: Found): void {
    const name = kebab(f.value);
    if (name !== "") this.scan.prefix.push({ file: rel, line: f.line, value: name });
  }
}

const isYaml = (n: string): boolean => !n.startsWith(".") && (n.endsWith(".yml") || n.endsWith(".yaml"));

/** Reads the fixed files of BASE (an absolute folder) and names the contributing and license files. */
export function scanDir(base: string, skips: readonly string[]): Scan {
  const r = new Reader(base, skips);
  const s = r.scan;

  const pkg = r.text("package.json");
  if (pkg !== null) {
    let parsed: unknown;
    let valid = true;
    try {
      parsed = JSON.parse(pkg);
    } catch {
      valid = false;
    }
    if (!valid) {
      r.skip("package.json", "not valid JSON");
    } else {
      s.read.push("package.json");
      const f = packageFacts(pkg, parsed);
      for (const c of f.check) s.check.push({ file: "package.json", ...c });
      if (f.name !== null) r.prefix("package.json", f.name);
    }
  }
  // one make file only, the first there is (on a case-blind disk Makefile also answers to makefile)
  const make = ["Makefile", "GNUmakefile"].find((f) => r.has(f));
  if (make !== undefined) {
    const text = r.text(make);
    if (text !== null) {
      s.read.push(make);
      for (const c of makeChecks(text)) s.check.push({ file: make, ...c });
    }
  }
  r.manifest("pyproject.toml", (t) => sectionName(t, ["project", "tool.poetry"]));
  r.manifest("Cargo.toml", (t) => sectionName(t, ["package"]));
  r.manifest("go.mod", goModule);
  r.manifest("dist.ini", (t) => sectionName(t, [""]));

  for (const f of r.found(".github/workflows", isYaml)) r.ci(f, "github");
  r.ci(".gitlab-ci.yml", "gitlab");
  r.ci(".woodpecker.yml", "woodpecker");
  for (const f of r.found(".woodpecker", isYaml)) r.ci(f, "woodpecker");

  for (const d of ["", ".github", "docs"]) s.contributing.push(...r.found(d, (n) => n.startsWith("CONTRIBUTING")));
  s.license.push(...r.found("", (n) => /^(?:LICENSE|LICENCE|COPYING)/.test(n)));
  return s;
}
