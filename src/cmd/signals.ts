// The home analyzer behind `ack-survey signals`: which files and folders in the home folder
// say something about the person (shell, tools, languages, hosts, services, AI agents).
// What it finds comes from the catalog share/signals.yaml.
//
// Safety first. By default it reads no file: it asks for existence, kind, size and date
// (lstat), and a secret entry gets not even size and date. Content is read only for a source
// the caller names (`read`), only from the files that source lists, only the harmless fields
// (host names, command names, project names), and never from a secret entry, a link, or
// anything below AppData or Library. Nothing is sent anywhere; no network is touched.
import { closeSync, fstatSync, lstatSync, openSync, readdirSync, readSync, type Dirent } from "node:fs";
import { KINDS, SOURCES, type Catalog, type Entry, type Kind, type Sensitivity, type Source } from "./signals-catalog.ts";

export type Platform = "linux" | "macos" | "windows";

export interface Found {
  kind: Kind;
  tag: string;
  /** Relative to the home folder, forward slashes. */
  rel: string;
  path: string;
  means: string;
  sensitivity: Sensitivity;
  type: "file" | "dir" | "link" | "other";
  /** Bytes of a file; null for anything else and for a secret. */
  size: number | null;
  /** YYYY-MM-DD (UTC); null for a secret. */
  mtime: string | null;
  read?: Source;
}

export interface Root {
  rel: string;
  path: string;
  languages: string[];
  tools: string[];
  git: boolean;
}

export interface ReadValue {
  source: Source;
  value: string;
  count: number;
}

export interface Readable {
  source: Source;
  what: string;
  files: string[];
}

export interface Profile {
  name: string;
  count: number;
}

export interface SignalsResult {
  platform: Platform;
  home: string;
  signals: Found[];
  roots: Root[];
  profiles: Record<string, Profile[]>;
  /** What was read, per source the caller named. */
  read: ReadValue[];
  /** What would be read after a yes, per source not named. */
  readable: Readable[];
  partial: { seconds: number; reason: "time" | "entries" } | null;
}

export interface ScanOpts {
  /** The home folder as the file system takes it. */
  home: string;
  /** The home folder as the output names it. */
  shown: string;
  platform: Platform;
  catalog: Catalog;
  now: () => number;
  waitSec: number;
  /** The sources a yes was given for. */
  read: readonly Source[];
  /** Called with the relative path of every file whose content is about to be read. */
  onRead?: ((rel: string) => void) | undefined;
}

/** The plural names the JSON profile uses. */
export const PROFILE_KEYS: Record<Kind, string> = {
  language: "languages",
  tool: "tools",
  host: "hosts",
  service: "services",
  editor: "editors",
  shell: "shells",
  cloud: "clouds",
  vcs: "vcs",
  "ai-agent": "agents",
};

const WHAT: Record<Source, string> = {
  history: "the command names (the first word of each line, never an argument) with how often each was used",
  "ssh-hosts": "the Host names, never a key, a user or a path",
  "git-remotes": "the host names of the git remotes, never a path or a credential",
  "project-names": "the project names from the project files",
};

const SKIP_DIRS = new Set(["node_modules", "__pycache__", "Library", "AppData", "Pictures", "Music", "Movies", "Videos", "Photos", "snap", "venv", "site-packages", "vendor", "target"]);
const MAX_DIRS = 4000;
const MAX_NAMES = 3000;
const MAX_ROOTS = 500;
const MAX_MATCHES = 300;
const MAX_HISTORY_BYTES = 2 * 1024 * 1024;
const MAX_FILE_BYTES = 256 * 1024;

const byteCmp = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b));

/** A name part with `*` as a regular expression. */
function globRe(part: string): RegExp {
  return new RegExp(`^${part.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}$`);
}

const plainName = (n: string): boolean => !n.includes("\t") && !n.includes("\n") && !n.includes("\r");

function lstatOrNull(p: string) {
  try {
    return lstatSync(p);
  } catch {
    return null;
  }
}

/** What a hard rule never lets a reader open, whatever the catalog says. */
const NEVER_OPEN = /(^|\/)(id_[^/]*|\.env[^/]*|\.secrets?|[^/]*credentials[^/]*|\.netrc|\.pgpass|\.my\.cnf|[^/]*token[^/]*|[^/]*\.(pem|key|p12|pfx|kdbx)|\.gnupg|\.password-store|\.aws|\.azure|\.kube|\.docker|\.npmrc|\.pypirc|\.pause)(\/|$)/i;

/** The only files a source reads. */
const SOURCE_FILES: Record<Source, RegExp> = {
  history: /^(\.bash_history|\.zsh_history|\.zhistory|\.local\/share\/fish\/fish_history)$/,
  "ssh-hosts": /^\.ssh\/config$/,
  "git-remotes": /^(\.gitconfig|[^/]+\/\.git\/config|[^/]+\/[^/]+\/\.git\/config)$/,
  "project-names": /^([^/]+\/){1,2}(package\.json|Cargo\.toml|go\.mod|pyproject\.toml|composer\.json)$/,
};

export function scan(o: ScanOpts): SignalsResult {
  const start = o.now();
  const expired = (): boolean => Math.floor((o.now() - start) / 1000) >= o.waitSec;
  let partial: SignalsResult["partial"] = null;
  let truncated = false;
  const stop = (reason: "time" | "entries"): void => {
    partial ??= { seconds: Math.floor((o.now() - start) / 1000), reason };
  };
  const abs = (rel: string): string => `${o.home}/${rel}`;
  const shownOf = (rel: string): string => `${o.shown}/${rel}`;

  // ---- the catalog's fixed paths and patterns
  interface Hit {
    entry: Entry;
    wild: boolean;
    rel: string;
  }
  const hits = new Map<string, Hit[]>();
  const expand = (pattern: string): string[] => {
    let cur = [""];
    for (const part of pattern.split("/")) {
      const next: string[] = [];
      for (const base of cur) {
        if (!part.includes("*")) {
          const rel = base === "" ? part : `${base}/${part}`;
          if (lstatOrNull(abs(rel))) next.push(rel);
          continue;
        }
        const dir = lstatOrNull(base === "" ? o.home : abs(base));
        if (!dir || !dir.isDirectory()) continue; // a link is not entered
        let names: string[];
        try {
          names = readdirSync(base === "" ? o.home : abs(base));
        } catch {
          continue; // no rights are no error
        }
        if (names.length > MAX_NAMES) truncated = true;
        const re = globRe(part);
        const matched = names.filter((n) => plainName(n) && re.test(n)).sort(byteCmp).slice(0, MAX_MATCHES);
        for (const n of matched) next.push(base === "" ? n : `${base}/${n}`);
      }
      cur = next;
      if (cur.length === 0) break;
    }
    return cur;
  };
  for (const entry of o.catalog.entries) {
    if (expired()) {
      stop("time");
      break;
    }
    const patterns = o.platform === "windows" ? [...entry.paths, ...entry.windows] : entry.paths;
    for (const pat of patterns) {
      for (const rel of expand(pat)) {
        const list = hits.get(rel) ?? [];
        list.push({ entry, wild: pat.includes("*"), rel });
        hits.set(rel, list);
      }
    }
  }

  const rank: Record<Sensitivity, number> = { plain: 0, sensitive: 1, secret: 2 };
  const signals: Found[] = [];
  for (const [rel, list] of hits) {
    // the most specific entry names the signal, the strictest sensitivity rules
    const best = list.reduce((a, b) => (b.wild < a.wild ? b : a));
    let sensitivity = best.entry.sensitivity;
    for (const h of list) if (rank[h.entry.sensitivity] > rank[sensitivity]) sensitivity = h.entry.sensitivity;
    const st = lstatOrNull(abs(rel));
    if (!st) continue;
    const type = st.isSymbolicLink() ? "link" : st.isDirectory() ? "dir" : st.isFile() ? "file" : "other";
    const secret = sensitivity === "secret";
    const tag = best.entry.tag === "{name}" ? rel.slice(rel.lastIndexOf("/") + 1).replace(/^\./, "").toLowerCase() : best.entry.tag;
    const f: Found = {
      kind: best.entry.kind,
      tag,
      rel,
      path: shownOf(rel),
      means: best.entry.means,
      sensitivity,
      type,
      size: !secret && type === "file" ? st.size : null,
      mtime: !secret && Number.isFinite(st.mtimeMs) ? new Date(st.mtimeMs).toISOString().slice(0, 10) : null,
    };
    if (best.entry.read && !secret) f.read = best.entry.read;
    signals.push(f);
  }
  const kindOrder = (k: Kind): number => KINDS.indexOf(k);
  signals.sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind) || byteCmp(a.rel, b.rel));

  // ---- project roots: names only, two levels below home, no link entered
  const roots: Root[] = [];
  const rootFiles = new Map<string, Set<string>>();
  const markerRes = o.catalog.markers.map((m) => ({ m, re: m.file.includes("*") ? globRe(m.file) : null }));
  const homeDev = lstatOrNull(o.home)?.dev;
  let dirs = 0;
  const inspect = (rel: string, depth: number): void => {
    if (partial?.reason === "time") return;
    if (roots.length >= MAX_ROOTS) {
      truncated = true;
      return;
    }
    if (expired()) return stop("time");
    if (++dirs > MAX_DIRS) {
      truncated = true;
      return;
    }
    let ents: Dirent[];
    try {
      ents = readdirSync(rel === "" ? o.home : abs(rel), { withFileTypes: true });
    } catch {
      return; // no rights are no error
    }
    if (ents.length > MAX_NAMES) truncated = true;
    ents = ents.slice(0, MAX_NAMES);
    const names = new Set(ents.map((e) => e.name));
    if (rel !== "") {
      const langs = new Set<string>();
      const tools = new Set<string>();
      let any = false;
      for (const { m, re } of markerRes) {
        const found = re ? ents.some((e) => re.test(e.name)) : names.has(m.file);
        if (!found) continue;
        any = true;
        if (m.kind === "language") langs.add(m.tag);
        else if (m.tag !== "git") tools.add(m.tag);
      }
      if (any) {
        roots.push({ rel, path: shownOf(rel), languages: [...langs].sort(byteCmp), tools: [...tools].sort(byteCmp), git: names.has(".git") });
        rootFiles.set(rel, names);
        return;
      }
    }
    if (depth >= 2) return;
    const kids = ents.filter((e) => e.isDirectory() && plainName(e.name) && !e.name.startsWith(".") && !SKIP_DIRS.has(e.name)).map((e) => e.name).sort(byteCmp);
    for (const n of kids) {
      const child = rel === "" ? n : `${rel}/${n}`;
      const st = lstatOrNull(abs(child));
      if (!st || !st.isDirectory()) continue;
      if (homeDev && st.dev && st.dev !== homeDev) continue; // another file system is a mount
      inspect(child, depth + 1);
    }
  };
  inspect("", 0);
  if (truncated) stop("entries");
  roots.sort((a, b) => byteCmp(a.rel, b.rel));

  // ---- what can be read, and what is
  const fileOf = (rel: string): boolean => lstatOrNull(abs(rel))?.isFile() === true;
  const readableFiles = (source: Source): string[] => {
    const out: string[] = [];
    if (source === "history" || source === "ssh-hosts") {
      for (const s of signals) if (s.read === source && s.type === "file") out.push(s.rel);
    } else if (source === "git-remotes") {
      for (const s of signals) if (s.read === source && s.type === "file") out.push(s.rel);
      for (const r of roots) if (r.git && fileOf(`${r.rel}/.git/config`)) out.push(`${r.rel}/.git/config`);
    } else {
      for (const r of roots) {
        const names = rootFiles.get(r.rel);
        for (const f of ["package.json", "Cargo.toml", "go.mod", "pyproject.toml", "composer.json"]) {
          if (names?.has(f) && fileOf(`${r.rel}/${f}`)) out.push(`${r.rel}/${f}`);
        }
      }
    }
    return out.filter((rel) => SOURCE_FILES[source].test(rel) && !NEVER_OPEN.test(rel));
  };

  const secretRels = new Set(signals.filter((s) => s.sensitivity === "secret").map((s) => s.rel));
  /** The one door to a file's content. null when the rules refuse it or it cannot be read. */
  const readText = (source: Source, rel: string, max: number, tail: boolean): string | null => {
    if (!SOURCE_FILES[source].test(rel) || NEVER_OPEN.test(rel) || secretRels.has(rel)) return null;
    if (/^(AppData|Library)\//.test(rel) || rel.includes("..")) return null;
    const st = lstatOrNull(abs(rel));
    if (!st || !st.isFile()) return null; // a link is not followed
    o.onRead?.(rel);
    let fd: number | undefined;
    try {
      fd = openSync(abs(rel), "r");
      const size = fstatSync(fd).size;
      const len = Math.min(size, max);
      const buf = Buffer.alloc(len);
      const got = readSync(fd, buf, 0, len, tail ? size - len : 0);
      return buf.subarray(0, got).toString("utf8");
    } catch {
      return null;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  };

  const read: ReadValue[] = [];
  const bump = (m: Map<string, number>, k: string): void => void m.set(k, (m.get(k) ?? 0) + 1);
  const emit = (source: Source, m: Map<string, number>, cap: number): void => {
    const sorted = [...m].sort((a, b) => b[1] - a[1] || byteCmp(a[0], b[0])).slice(0, cap);
    for (const [value, count] of sorted) read.push({ source, value, count });
  };
  for (const source of SOURCES) {
    if (!o.read.includes(source)) continue;
    const m = new Map<string, number>();
    const files = readableFiles(source);
    if (source === "history") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_HISTORY_BYTES, true);
        if (text === null) continue;
        for (const w of historyCommands(text, rel.endsWith("fish_history"))) bump(m, w);
      }
      emit(source, m, 40);
    } else if (source === "ssh-hosts") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null) for (const h of sshHosts(text)) bump(m, h);
      }
      emit(source, m, 100);
    } else if (source === "git-remotes") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null) for (const h of new Set(remoteHosts(text))) bump(m, h);
      }
      emit(source, m, 60);
    } else {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        const n = text === null ? null : projectName(rel.slice(rel.lastIndexOf("/") + 1), text);
        if (n) bump(m, n);
      }
      emit(source, m, 200);
    }
  }
  const readable: Readable[] = [];
  for (const source of SOURCES) {
    if (o.read.includes(source)) continue;
    const files = readableFiles(source);
    if (files.length) readable.push({ source, what: WHAT[source], files });
  }

  // ---- the profiles: how often each tag was seen, as a signal or as a project's marker
  const tally = new Map<Kind, Map<string, number>>();
  const add = (kind: Kind, tag: string): void => {
    const m = tally.get(kind) ?? new Map<string, number>();
    bump(m, tag);
    tally.set(kind, m);
  };
  for (const s of signals) add(s.kind, s.tag);
  for (const r of roots) {
    for (const t of r.languages) add("language", t);
    for (const t of r.tools) add(o.catalog.markers.find((m) => m.tag === t && m.kind !== "language")?.kind ?? "tool", t);
    if (r.git) add("vcs", "git");
  }
  for (const r of read) {
    if (r.source === "ssh-hosts" || r.source === "git-remotes") add("host", r.value);
  }
  const profiles: Record<string, Profile[]> = {};
  for (const kind of KINDS) {
    const m = tally.get(kind) ?? new Map<string, number>();
    profiles[PROFILE_KEYS[kind]] = [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || byteCmp(a.name, b.name));
  }
  return { platform: o.platform, home: o.shown, signals, roots, profiles, read, readable, partial };
}

// ---- the readers: each takes text and returns only harmless values

/** The first word of every line, never an argument. */
export function historyCommands(text: string, fish: boolean): string[] {
  const out: string[] = [];
  for (let line of text.split("\n")) {
    line = line.replace(/\r$/, "");
    if (fish) {
      if (!line.startsWith("- cmd: ")) continue;
      line = line.slice(7);
    } else {
      if (/^#\d+$/.test(line)) continue;
      line = line.replace(/^: \d+:\d+;/, "");
    }
    for (const tok of line.trim().split(/\s+/)) {
      if (tok === "") break;
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) continue; // an assignment is no command, and its value stays unread
      const w = commandName(tok);
      if (w) out.push(w);
      break;
    }
  }
  return out;
}

/** A command name that is safe to print, or null: a path loses its folders, anything that looks like a key is dropped. */
export function commandName(tok: string): string | null {
  const base = tok.replace(/^\\/, "").split(/[\\/]/).filter(Boolean).pop() ?? "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,31}$/.test(base)) return null;
  if (/^(sk|pk|ghp|gho|ghs|ghu|github_pat|xox[a-z]|AKIA|AIza|eyJ|glpat)/.test(base)) return null;
  if (base.length >= 20 && /[0-9]/.test(base) && /[A-Za-z]/.test(base) && !/[-_.]/.test(base)) return null;
  return base;
}

/** The Host aliases of an SSH client config: no pattern, no user, no key, no path. */
export function sshHosts(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    const m = /^\s*Host\s+(.*)$/i.exec(raw.replace(/\r$/, ""));
    if (!m) continue;
    for (const h of m[1]!.replace(/#.*$/, "").trim().split(/\s+/)) {
      if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(h)) out.push(h);
    }
  }
  return out;
}

/** The host of a git remote URL, without user, password, port or path; null for a local path. */
export function remoteHost(url: string): string | null {
  const u = url.trim().replace(/^"|"$/g, "");
  let m = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^/:?#]+)/.exec(u);
  if (!m) m = /^(?:[^@/\s]*@)?([^:/\s]{2,}):(?!\/\/)/.exec(u); // scp form, not a drive letter
  const h = m?.[1]?.toLowerCase();
  return h && /^[a-z0-9][a-z0-9.-]{0,99}$/.test(h) ? h : null;
}

/** The hosts of the remotes in a git config: `url =` lines and `[url "BASE"]` headers. */
export function remoteHosts(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/\r$/, "").trim();
    const u = /^\[url\s+"([^"]*)"\]/i.exec(line) ?? /^url\s*=\s*(.*)$/i.exec(line);
    const h = u ? remoteHost(u[1]!) : null;
    if (h) out.push(h);
  }
  return out;
}

const NAME_OK = /^[@A-Za-z0-9._/-]{1,80}$/;

/** The name a project file gives its project, or null. */
export function projectName(file: string, text: string): string | null {
  let name: string | undefined;
  if (file === "package.json" || file === "composer.json") {
    try {
      const v = JSON.parse(text) as { name?: unknown };
      if (typeof v.name === "string") name = v.name;
    } catch {
      // not JSON: no name
    }
  } else if (file === "go.mod") {
    name = /^module\s+(\S+)/m.exec(text)?.[1];
  } else {
    // Cargo.toml [package], pyproject.toml [project] or [tool.poetry]
    let section = "";
    for (const raw of text.split("\n")) {
      const line = raw.replace(/\r$/, "").trim();
      const h = /^\[([^\]]+)\]$/.exec(line);
      if (h) section = h[1]!.trim();
      else if (["package", "project", "tool.poetry"].includes(section)) {
        const m = /^name\s*=\s*"([^"]*)"/.exec(line);
        if (m) {
          name = m[1];
          break;
        }
      }
    }
  }
  return name && NAME_OK.test(name) ? name : null;
}

// ---- the output

const TAB = "\t";
const clean = (s: string): string => s.replace(/[\t\r\n]/g, " ");

/** One fact per line, tab separated. `always`: the header line also when nothing was found. */
export function signalLines(r: SignalsResult, always: boolean): string[] {
  const out: string[] = [];
  if (!always && r.signals.length === 0 && r.roots.length === 0 && !r.partial) return out;
  out.push(`signals${TAB}${r.signals.length}${TAB}${r.roots.length}`);
  for (const s of r.signals) {
    out.push(["found", s.kind, clean(s.path), s.sensitivity, s.type, s.size === null ? "-" : String(s.size), s.mtime ?? "-", s.tag, s.means].join(TAB));
  }
  for (const root of r.roots) out.push(["root", clean(root.path), root.languages.join(",") || "-", root.git ? "git" : "none"].join(TAB));
  for (const kind of KINDS) for (const p of r.profiles[PROFILE_KEYS[kind]] ?? []) out.push(["profile", kind, clean(p.name), String(p.count)].join(TAB));
  for (const v of r.read) out.push(["read", v.source, clean(v.value), String(v.count)].join(TAB));
  for (const v of r.readable) out.push(["readable", v.source, String(v.files.length), v.what, v.files.slice(0, 8).map(clean).join(", ")].join(TAB));
  if (r.partial) out.push(["signals-partial", String(r.partial.seconds), r.partial.reason].join(TAB));
  return out;
}

export function signalJson(r: SignalsResult): string {
  return `${JSON.stringify(r, null, 2)}\n`;
}
