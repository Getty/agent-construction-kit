// The catalog of home signals (share/signals.yaml), read with Bun.YAML and checked strictly:
// an unknown key, kind, sensitivity or source, a path that leaves the home folder and a
// duplicate path are errors, since a catalog that is quietly half read would hide a signal.
import { readFileSync } from "node:fs";

export const KINDS = ["tool", "language", "host", "service", "editor", "shell", "cloud", "vcs", "ai-agent"] as const;
export type Kind = (typeof KINDS)[number];
export const SENSITIVITIES = ["plain", "sensitive", "secret"] as const;
export type Sensitivity = (typeof SENSITIVITIES)[number];
/** The sources a yes can open; each has its reader in signals.ts. */
export const SOURCES = ["ssh-hosts", "git-remotes", "project-names", "history", "registry-keys", "env-names", "ollama"] as const;
export type Source = (typeof SOURCES)[number];

export interface Entry {
  /** Relative to the home folder, forward slashes; `*` stands for part of one name. */
  paths: string[];
  /** The same, for Windows only. */
  windows: string[];
  kind: Kind;
  /** `{name}` stands for the matched name of a wildcard segment. */
  tag: string;
  means: string;
  sensitivity: Sensitivity;
  read?: Source;
  /** The package registry or forge this file is the publisher's login for (pypi, crates.io, ...): existence says "publishes there". */
  registry?: string;
  /** The command line of a forge this file belongs to (github, gitlab): that it exists says "the tool is set up", not "logged in". */
  cli?: string;
  /** `dir`: a match that is not a folder is no signal (a wildcard such as `.config/*` also meets files). */
  only?: "dir";
  /** Names (the last part of a matched path) that are no signal: the noise of a wildcard. */
  except?: string[];
}

export interface Marker {
  /** A name in a project folder; `*` stands for part of the name. */
  file: string;
  kind: Kind;
  tag: string;
  means: string;
}

export interface Catalog {
  entries: Entry[];
  markers: Marker[];
}

export class CatalogError extends Error {}

const ENTRY_KEYS = new Set(["paths", "windows", "kind", "tag", "means", "sensitivity", "read", "registry", "cli", "only", "except"]);
const MARKER_KEYS = new Set(["file", "kind", "tag", "means"]);

function obj(v: unknown, where: string): Record<string, unknown> {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new CatalogError(`${where} is not a mapping`);
  return v as Record<string, unknown>;
}

function str(o: Record<string, unknown>, key: string, where: string): string {
  const v = o[key];
  if (typeof v !== "string" || v.trim() === "") throw new CatalogError(`${where}: '${key}' is missing or not text`);
  return v;
}

function oneOf<T extends string>(v: string, list: readonly T[], what: string, where: string): T {
  if (!(list as readonly string[]).includes(v)) throw new CatalogError(`${where}: unknown ${what} '${v}'`);
  return v as T;
}

function means(v: string, where: string): string {
  if (/[\t\n\r]/.test(v) || !v.endsWith(".") || v.length > 160) throw new CatalogError(`${where}: 'means' must be one sentence of at most 160 characters ending in a full stop`);
  return v;
}

/** A path below the home folder: relative, forward slashes, no `..`, no empty part, `*` inside a part only. */
export function checkPath(p: unknown, where: string): string {
  if (typeof p !== "string" || p === "") throw new CatalogError(`${where}: a path is empty or not text`);
  if (p.startsWith("/") || p.endsWith("/") || p.includes("\\") || /[\t\n\r]/.test(p) || /^[A-Za-z]:/.test(p) || p.startsWith("~")) {
    throw new CatalogError(`${where}: path '${p}' must be relative to the home folder, with forward slashes`);
  }
  for (const part of p.split("/")) {
    if (part === "" || part === "." || part === ".." || part.includes("**")) throw new CatalogError(`${where}: path '${p}' has a part that is not allowed`);
  }
  return p;
}

function pathList(v: unknown, key: string, where: string): string[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new CatalogError(`${where}: '${key}' is not a list`);
  return v.map((p) => checkPath(p, where));
}

/**
 * A key twice in one mapping: Bun.YAML takes the last and says nothing, so a copy-and-paste
 * slip would silently change an entry (a `sensitivity` that is not the one written first).
 * The catalog is block YAML with `- ` items and `key: value` lines, which is all this reads:
 * a quoted key counts as the key it spells (`"sensitivity"` is `sensitivity`; an escape in
 * it is refused), and a flow mapping (`{a: 1, a: 2}`), a merge key or an alias, which would
 * hide a repeated key from this line reader, is refused outright.
 */
export function checkDuplicateKeys(text: string): void {
  const open: { indent: number; keys: Set<string> }[] = [];
  text.split("\n").forEach((raw, i) => {
    const line = raw.replace(/\r$/, "");
    if (/^\s*(#|$)/.test(line)) return;
    const m = /^( *)((?:- +)*)(?:([A-Za-z_][\w.-]*|"[^"]*"|'[^']*') *:(?: |$))?/.exec(line);
    if (!m) return;
    const body = line.slice(m[0].length).trimStart();
    const after = m[3] ? body : line.slice(m[1]!.length + m[2]!.length);
    if (/^\{/.test(after.trimStart()) || /^\?(\s|$)/.test(after.trimStart()) || /^<<\s*:/.test(after.trimStart()) || /^[&*][^\s]/.test(after.trimStart())) {
      throw new CatalogError(`line ${i + 1}: a flow mapping, a complex key, a merge key, an anchor or an alias is not allowed in the catalog`);
    }
    const indent = m[1]!.length + m[2]!.length;
    // a new list item opens a new mapping at its key column; a plain key closes the deeper ones
    while (open.length && open[open.length - 1]!.indent >= (m[2] ? indent : indent + 1)) open.pop();
    let key = m[3];
    if (!key) return;
    if (key.startsWith('"') || key.startsWith("'")) {
      key = key.slice(1, -1);
      if (!/^[A-Za-z_][\w.-]*$/.test(key)) throw new CatalogError(`line ${i + 1}: a quoted key must spell a plain key`);
    }
    let top = open[open.length - 1];
    if (!top || top.indent !== indent) {
      top = { indent, keys: new Set() };
      open.push(top);
    }
    if (top.keys.has(key)) throw new CatalogError(`line ${i + 1}: the key ${key} stands twice in one entry`);
    top.keys.add(key);
  });
}

/** Parse and check the catalog text. */
export function parseCatalog(text: string): Catalog {
  checkDuplicateKeys(text);
  let doc: unknown;
  try {
    doc = Bun.YAML.parse(text);
  } catch (e) {
    throw new CatalogError(`not valid YAML (${(e as Error).message.split("\n")[0]})`);
  }
  const top = obj(doc, "the catalog");
  for (const k of Object.keys(top)) if (k !== "signals" && k !== "projects") throw new CatalogError(`unknown top-level key '${k}'`);
  const sigs = top["signals"];
  const projs = top["projects"];
  if (!Array.isArray(sigs) || !Array.isArray(projs)) throw new CatalogError("'signals' and 'projects' must both be lists");

  const entries: Entry[] = [];
  const seen = new Map<string, string>();
  sigs.forEach((raw, i) => {
    const where = `signals[${i}]`;
    const o = obj(raw, where);
    for (const k of Object.keys(o)) if (!ENTRY_KEYS.has(k)) throw new CatalogError(`${where}: unknown key '${k}'`);
    const paths = pathList(o["paths"], "paths", where);
    const windows = pathList(o["windows"], "windows", where);
    if (paths.length + windows.length === 0) throw new CatalogError(`${where}: no path`);
    const kind = oneOf(str(o, "kind", where), KINDS, "kind", where);
    const sensitivity = oneOf(str(o, "sensitivity", where), SENSITIVITIES, "sensitivity", where);
    const tag = str(o, "tag", where);
    if (tag !== tag.toLowerCase()) throw new CatalogError(`${where}: 'tag' must be lower case`);
    const entry: Entry = { paths, windows, kind, tag, means: means(str(o, "means", where), where), sensitivity };
    if (o["read"] !== undefined) {
      entry.read = oneOf(str(o, "read", where), SOURCES, "source", where);
      if (sensitivity === "secret") throw new CatalogError(`${where}: a secret entry has no read source`);
    }
    if (o["registry"] !== undefined) {
      const reg = str(o, "registry", where);
      if (!/^[a-z0-9][a-z0-9.-]*$/.test(reg)) throw new CatalogError(`${where}: 'registry' is a lower case name`);
      entry.registry = reg;
    }
    if (o["cli"] !== undefined) {
      const cli = str(o, "cli", where);
      if (!/^[a-z0-9][a-z0-9.-]*$/.test(cli)) throw new CatalogError(`${where}: 'cli' is a lower case name`);
      entry.cli = cli;
    }
    if (o["only"] !== undefined) {
      if (o["only"] !== "dir") throw new CatalogError(`${where}: 'only' can only be 'dir'`);
      entry.only = "dir";
    }
    if (o["except"] !== undefined) {
      const ex = o["except"];
      if (!Array.isArray(ex) || ex.some((x) => typeof x !== "string" || x === "" || x.includes("/"))) throw new CatalogError(`${where}: 'except' is a list of names`);
      entry.except = ex as string[];
    }
    if (tag.includes("{") && tag !== "{name}") throw new CatalogError(`${where}: only {name} may stand in a tag`);
    for (const [group, list] of [["paths", paths], ["windows", windows]] as const) {
      for (const p of list) {
        if (tag === "{name}" && !p.includes("*")) throw new CatalogError(`${where}: {name} needs a path with *`);
        const key = `${group}:${p}`;
        const prior = seen.get(key);
        if (prior) throw new CatalogError(`${where}: path '${p}' is already in ${prior}`);
        seen.set(key, where);
      }
    }
    entries.push(entry);
  });

  const markers: Marker[] = [];
  const files = new Set<string>();
  projs.forEach((raw, i) => {
    const where = `projects[${i}]`;
    const o = obj(raw, where);
    for (const k of Object.keys(o)) if (!MARKER_KEYS.has(k)) throw new CatalogError(`${where}: unknown key '${k}'`);
    const file = str(o, "file", where);
    if (file.includes("/") || file.includes("\\") || file === ".." || file === ".") throw new CatalogError(`${where}: 'file' is a name, not a path`);
    if (files.has(file)) throw new CatalogError(`${where}: '${file}' is listed twice`);
    files.add(file);
    markers.push({ file, kind: oneOf(str(o, "kind", where), KINDS, "kind", where), tag: str(o, "tag", where), means: means(str(o, "means", where), where) });
  });
  return { entries, markers };
}

export function loadCatalog(file: string): Catalog {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    throw new CatalogError(`cannot read ${file}`);
  }
  return parseCatalog(text);
}
