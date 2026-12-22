// The home analyzer behind `ack-survey signals`: which files and folders in the home folder
// say something about the person (shell, tools, languages, hosts, services, AI agents).
// What it finds comes from the catalog share/signals.yaml.
//
// Safety first. By default it reads no file: it asks for existence, kind, size and date
// (lstat), and a secret entry gets not even size and date. Content is read only for a source
// the caller names (`read`), only from the files that source lists, only the harmless fields
// (host names, command names, project names), and never from a secret entry, a link, a path
// that passes through a link, a file with a second hard link, or anything below AppData or
// Library. Nothing is sent anywhere; no network is touched.
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readlinkSync, readSync, realpathSync, statfsSync, statSync, type Dirent } from "node:fs";
import { availableParallelism, totalmem } from "node:os";
import { delimiter, join } from "node:path";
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
  /** The registry or forge this file is the login of (existence only). */
  registry?: string;
  /** The forge whose command line this is (existence only: set up, not necessarily logged in). */
  cli?: string;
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

/** A hint about the person, never a verdict: what it rests on is named. */
export interface Hint {
  name: "publisher" | "maintainer" | "commercial" | "forge-cli";
  evidence: string[];
}

/** An offer the caller may make; the scan creates nothing. */
export interface Suggestion {
  what: "wrapper" | "note" | "local-wrapper";
  provider: string;
  because: string;
  /** The sentence the output line carries. */
  text: string;
}

/** A file the reader refused for a reason the person may want to know (never a content). */
export interface Refused {
  rel: string;
  why: "no-file-id" | "offloaded" | "moved";
}

export interface Hardware {
  ramGb: number;
  cores: number;
  /** Free space of the home folder's disk; null when the system does not say. */
  freeDiskGb: number | null;
}

/** A visible entry at the top of the surveyed folder: its name, its kind and, for a folder, how many files lie in it and one level further down. */
export interface TopEntry {
  name: string;
  type: "dir" | "file" | "link";
  /** Files in the folder and in its folders; null: not counted (a file, a link, a skipped or mounted folder, the time bound). */
  files: number | null;
  /** The count stopped at its limit: there are more. */
  more: boolean;
  /** A folder: the commonest endings as `ext:count`, at most three; a file: its ending. */
  exts: string[];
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
  hints: Hint[];
  suggestions: Suggestion[];
  /** Files that were listed as readable but not opened, with the reason. */
  refused: Refused[];
  hardware: Hardware;
  /** Local model runtimes: ollama by its folder and by its program on PATH. */
  local: { ollama: { folder: boolean; program: boolean } };
  partial: { seconds: number; reason: "time" | "entries" } | null;
  /** The visible entries at the top, folders first; a project root is not repeated here. */
  entries: TopEntry[];
  /** How many entries are left out past the limit. */
  entriesMore: number;
}

export interface ScanOpts {
  /** The home folder as the file system takes it. */
  home: string;
  /** The home folder as the output names it. */
  shown: string;
  platform: Platform;
  catalog: Catalog;
  now: () => number;
  /** When the whole command started, so one clock bounds the survey and the signals; default: the call of scan. */
  started?: number | undefined;
  waitSec: number;
  /** The environment, for the names (never the values) of provider keys; none: no variable is looked at. */
  env?: Readonly<Record<string, string | undefined>> | undefined;
  /** The PATH the history reader checks a command name against; none: no name is printed. */
  path?: string | undefined;
  /** The sources a yes was given for. */
  read: readonly Source[];
  /** Called with the relative path of every file whose content is about to be read. */
  onRead?: ((rel: string) => void) | undefined;
  /** The local model list of ollama (names only), asked for only after `--read ollama`; null: no answer. */
  ollamaProbe?: (() => string[] | null) | undefined;
  /** Names at the top the user has locked: never entered, counted or named. */
  skip?: readonly string[] | undefined;
  /** Tests: what the file system says about a file is replaced (a Windows file without an id, a macOS placeholder). */
  statOverride?: ((rel: string) => { ino?: bigint; blocks?: bigint } | undefined) | undefined;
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
  "registry-keys": "the registry host names of the logins in .npmrc, .docker/config.json and gh/hosts.yml, never a token, user or password",
  ollama: "the names of the local models Ollama lists at http://127.0.0.1:11434/api/tags (this machine only, no proxy, nothing else)",
  "env-names": "which provider key variables (names such as ZAI_API_KEY, never a value) are set in the environment or the shell start files",
};

/** The only variable names the env-names source ever prints, with the provider of the kit that uses each (null: none). */
const PROVIDER_VARS: Record<string, string | null> = {
  ANTHROPIC_API_KEY: null,
  OPENAI_API_KEY: null, // the kit's openai provider is the proxy way with a ChatGPT login (no key): a note, no wrapper
  ZAI_API_KEY: "zai",
  OPENROUTER_API_KEY: "openrouter",
  GEMINI_API_KEY: null,
  GOOGLE_API_KEY: null,
  MISTRAL_API_KEY: null,
  GROQ_API_KEY: null,
  XAI_API_KEY: null,
  TOGETHER_API_KEY: null,
  COHERE_API_KEY: null,
  DEEPSEEK_API_KEY: "deepseek",
  FIREWORKS_API_KEY: "fireworks",
  HF_TOKEN: "huggingface",
  MOONSHOT_API_KEY: "kimi",
  MINIMAX_API_KEY: "minimax",
  NOVITA_API_KEY: "novita",
  DASHSCOPE_API_KEY: "qwen",
  SYNTHETIC_API_KEY: "synthetic",
  OLLAMA_CLOUD_API_KEY: "ollama",
};

/** Forges anyone may use: a checkout on any other host is likely work for an organisation. */
const PUBLIC_FORGES = new Set(["github.com", "gitlab.com", "bitbucket.org", "codeberg.org", "git.sr.ht", "sourcehut.org", "dev.azure.com", "ssh.dev.azure.com", "gitea.com"]);

const SKIP_DIRS = new Set(["node_modules", "__pycache__", "Library", "AppData", "Pictures", "Music", "Movies", "Videos", "Photos", "snap", "venv", "site-packages", "vendor", "target", "Dropbox", "Google Drive", "GoogleDrive", "Nextcloud", "pCloud Drive", "pCloud", "Box", "Creative Cloud Files", "MEGA", "Proton Drive"]);
/** A folder that is never entered and never read: build output, media, and the placeholders of cloud sync (a read would download). */
export const skipDir = (name: string): boolean => SKIP_DIRS.has(name) || name.startsWith("OneDrive") || name.startsWith("iCloud");
const MAX_DIRS = 4000;
const MAX_NAMES = 3000;
const MAX_ROOTS = 500;
const MAX_MATCHES = 300;
const MAX_HISTORY_BYTES = 2 * 1024 * 1024;
const MAX_FILE_BYTES = 256 * 1024;
const MAX_ENTRIES = 40;
const MAX_COUNTED = 10000;

/** The ending of a file name, lower case, when it looks like one (letters and digits, at most eight). */
function extOf(name: string): string | null {
  const i = name.lastIndexOf(".");
  if (i <= 0) return null;
  const e = name.slice(i + 1).toLowerCase();
  return /^[a-z0-9]{1,8}$/.test(e) ? e : null;
}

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

/** A modification time as YYYY-MM-DD, or null when it lies outside the years 0000 to 9999 or is no number. */
export function dateOf(ms: number): string | null {
  if (!Number.isFinite(ms)) return null;
  try {
    const iso = new Date(ms).toISOString();
    return /^\d{4}-/.test(iso) ? iso.slice(0, 10) : null;
  } catch {
    return null;
  }
}

/** What a hard rule never lets a reader open, whatever the catalog says. */
const NEVER_OPEN = /(^|\/)(id_[^/]*|\.env[^/]*|\.secrets?|[^/]*credentials[^/]*|\.netrc|\.pgpass|\.my\.cnf|[^/]*token[^/]*|[^/]*\.(pem|key|p12|pfx|kdbx)|\.gnupg|\.password-store|\.aws|\.azure|\.kube|\.docker|\.npmrc|\.pypirc|\.pause|\.claude\.json|\.terraformrc|\.dzil|\.thunderbird|auth\.json|gradle\.properties|settings[^/]*\.xml)(\/|$)/i;

/** The only files a source reads. */
const SOURCE_FILES: Record<Source, RegExp> = {
  history: /^(\.bash_history|\.zsh_history|\.zhistory|\.local\/share\/fish\/fish_history)$/,
  "ssh-hosts": /^\.ssh\/config$/,
  "git-remotes": /^(\.gitconfig|\.config\/git\/config|[^/]+\/\.git\/config|[^/]+\/[^/]+\/\.git\/config)$/,
  "project-names": /^([^/]+\/){1,2}(package\.json|Cargo\.toml|go\.mod|pyproject\.toml|composer\.json)$/,
  "registry-keys": /^(\.npmrc|\.docker\/config\.json|\.config\/gh\/hosts\.yml)$/,
  ollama: /^$^/, // no file
  "env-names": /^(\.bashrc|\.bash_profile|\.bash_login|\.bash_aliases|\.profile|\.zshrc|\.zshenv|\.zprofile|\.config\/fish\/config\.fish)$/,
};

export function scan(o: ScanOpts): SignalsResult {
  const start = o.started ?? o.now();
  const expired = (): boolean => Math.floor((o.now() - start) / 1000) >= o.waitSec;
  let partial: SignalsResult["partial"] = null;
  let truncated = false;
  const stop = (reason: "time" | "entries"): void => {
    partial ??= { seconds: Math.floor((o.now() - start) / 1000), reason };
  };
  const abs = (rel: string): string => `${o.home}/${rel}`;
  const shownOf = (rel: string): string => `${o.shown}/${rel}`;

  // A path counts only when it is what it says: every folder on its way and the file itself are
  // no link, so the real path is the real home plus the relative path (a link to a vault, a
  // `.git` that points to `.kube`, a history file moved to another disk all fail here).
  const caseless = process.platform === "win32" || process.platform === "darwin";
  const fold = (p: string): string => {
    const u = p.replace(/^\\\\\?\\/, "").replaceAll("\\", "/");
    return caseless ? u.toLowerCase() : u;
  };
  let homeReal: string | null = null;
  try {
    homeReal = fold(realpathSync.native(o.home)).replace(/\/$/, "");
  } catch {
    homeReal = null;
  }
  /** The path below the real home folder, or null when `rel` leads anywhere else. */
  const realRel = (rel: string): string | null => {
    if (homeReal === null) return null;
    let real: string;
    try {
      real = fold(realpathSync.native(abs(rel)));
    } catch {
      return null;
    }
    const want = fold(`${homeReal}/${rel}`);
    return real === want ? real.slice(homeReal.length + 1) : null;
  };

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
        // c97: a name the entry excepts is no hit of it at all, so an entry of its own for that
        // name (.config/jellyfin beside .config/*) is the only one: its kind, tag and sensitivity
        if (entry.except?.includes(rel.slice(rel.lastIndexOf("/") + 1))) continue;
        const list = hits.get(rel) ?? [];
        list.push({ entry, wild: pat.includes("*"), rel });
        hits.set(rel, list);
      }
    }
  }

  const rank: Record<Sensitivity, number> = { plain: 0, sensitive: 1, secret: 2 };
  const signals: Found[] = [];
  for (const [rel, list] of hits) {
    // the most specific entry names the signal, the strictest sensitivity rules; c99: a name
    // with an exact entry of its own is ruled by its exact entries alone, so a wildcard
    // (.config/* beside .config/fish) does not raise it
    const best = list.reduce((a, b) => (b.wild < a.wild ? b : a));
    let sensitivity = best.entry.sensitivity;
    for (const h of list) if (h.wild === best.wild && rank[h.entry.sensitivity] > rank[sensitivity]) sensitivity = h.entry.sensitivity;
    const st = lstatOrNull(abs(rel));
    if (!st) continue;
    if (list.every((h) => h.entry.only === "dir") && !st.isDirectory()) continue;
    // a link on the way counts as a link: what lies behind it is not this home folder's
    const type = st.isSymbolicLink() || realRel(rel) === null ? "link" : st.isDirectory() ? "dir" : st.isFile() ? "file" : "other";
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
      mtime: !secret && type !== "link" ? dateOf(st.mtimeMs) : null,
    };
    if (best.entry.read && !secret) f.read = best.entry.read;
    const reg = list.find((h) => h.entry.registry)?.entry.registry;
    if (reg) f.registry = reg;
    const cli = list.find((h) => h.entry.cli)?.entry.cli;
    if (cli) f.cli = cli;
    signals.push(f);
  }
  const kindOrder = (k: Kind): number => KINDS.indexOf(k);
  signals.sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind) || byteCmp(a.rel, b.rel));

  // ---- project roots: names only, two levels below home, no link entered
  const skip = new Set(o.skip ?? []);
  const roots: Root[] = [];
  const rootFiles = new Map<string, Set<string>>();
  const markerRes = o.catalog.markers.map((m) => ({ m, re: m.file.includes("*") ? globRe(m.file) : null }));
  const homeDev = lstatOrNull(o.home)?.dev;
  /** `.git` counts only as a real folder: a file or a link of that name points anywhere. */
  const gitDir = (ents: Dirent[]): boolean => ents.some((e) => e.name === ".git" && e.isDirectory());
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
        const found = re ? ents.some((e) => re.test(e.name)) : m.file === ".git" ? gitDir(ents) : names.has(m.file);
        if (!found) continue;
        any = true;
        if (m.kind === "language") langs.add(m.tag);
        else if (m.tag !== "git") tools.add(m.tag);
      }
      if (any) {
        roots.push({ rel, path: shownOf(rel), languages: [...langs].sort(byteCmp), tools: [...tools].sort(byteCmp), git: gitDir(ents) });
        rootFiles.set(rel, names);
        return;
      }
    }
    if (depth >= 2) return;
    const kids = ents.filter((e) => e.isDirectory() && plainName(e.name) && !e.name.startsWith(".") && !skipDir(e.name) && !(rel === "" && skip.has(e.name))).map((e) => e.name).sort(byteCmp);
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

  // ---- the entries at the top: names, kinds and counts of files, never a content
  const kindRank = (e: Dirent): number => (e.isSymbolicLink() ? 2 : e.isDirectory() ? 0 : e.isFile() ? 1 : -1);
  const topRoots = new Set(roots.filter((r) => !r.rel.includes("/")).map((r) => r.rel));
  let top: Dirent[] = [];
  try {
    top = readdirSync(o.home, { withFileTypes: true });
  } catch {
    // no rights are no error
  }
  top = top.filter((e) => !e.name.startsWith(".") && plainName(e.name) && !skip.has(e.name) && !topRoots.has(e.name) && kindRank(e) >= 0).sort((a, b) => kindRank(a) - kindRank(b) || byteCmp(a.name, b.name));
  const visible = (e: Dirent): boolean => !e.name.startsWith(".") && plainName(e.name);
  const countDir = (name: string): TopEntry => {
    const none: TopEntry = { name, type: "dir", files: null, more: false, exts: [] };
    if (skipDir(name) || partial?.reason === "time") return none;
    if (expired()) {
      stop("time");
      return none;
    }
    const st = lstatOrNull(abs(name));
    if (!st || !st.isDirectory() || (homeDev && st.dev && st.dev !== homeDev)) return none;
    const exts = new Map<string, number>();
    let files = 0;
    let more = false;
    const list = (rel: string): Dirent[] => {
      try {
        return readdirSync(abs(rel), { withFileTypes: true }).filter(visible);
      } catch {
        return [];
      }
    };
    const file = (e: Dirent): void => {
      if (files >= MAX_COUNTED) {
        more = true;
        return;
      }
      files++;
      const x = extOf(e.name);
      if (x) exts.set(x, (exts.get(x) ?? 0) + 1);
    };
    for (const e of list(name)) {
      if (e.isFile()) file(e);
      else if (e.isDirectory() && !skipDir(e.name) && !more) {
        const sub = lstatOrNull(abs(`${name}/${e.name}`));
        if (!sub || !sub.isDirectory() || (homeDev && sub.dev && sub.dev !== homeDev)) continue;
        for (const f of list(`${name}/${e.name}`)) if (f.isFile()) file(f);
      }
    }
    const top3 = [...exts].sort((a, b) => b[1] - a[1] || byteCmp(a[0], b[0])).slice(0, 3).map(([x, n]) => `${x}:${n}`);
    return { name, type: "dir", files, more, exts: top3 };
  };
  const entries: TopEntry[] = top.slice(0, MAX_ENTRIES).map((e) => {
    if (e.isSymbolicLink()) return { name: e.name, type: "link", files: null, more: false, exts: [] };
    if (e.isFile()) {
      const x = extOf(e.name);
      return { name: e.name, type: "file", files: null, more: false, exts: x ? [x] : [] };
    }
    return countDir(e.name);
  });
  const entriesMore = Math.max(0, top.length - MAX_ENTRIES);

  // ---- what can be read, and what is
  /** A plain file of this home folder: no link on the way or at the end, no second hard link. */
  const fileOf = (rel: string): boolean => {
    const st = lstatOrNull(abs(rel));
    return st !== null && st.isFile() && st.nlink <= 1 && realRel(rel) !== null;
  };
  const readableFiles = (source: Source): string[] => {
    const out: string[] = [];
    if (source === "history" || source === "ssh-hosts") {
      for (const s of signals) if (s.read === source && s.type === "file") out.push(s.rel);
    } else if (source === "git-remotes") {
      for (const s of signals) if (s.read === source && s.type === "file") out.push(s.rel);
      for (const r of roots) if (r.git) out.push(`${r.rel}/.git/config`);
    } else if (source === "registry-keys") {
      out.push(".npmrc", ".docker/config.json", ".config/gh/hosts.yml");
    } else if (source === "ollama") {
      return [];
    } else if (source === "env-names") {
      out.push(".bashrc", ".bash_profile", ".bash_login", ".bash_aliases", ".profile", ".zshrc", ".zshenv", ".zprofile", ".config/fish/config.fish");
    } else {
      for (const r of roots) {
        const names = rootFiles.get(r.rel);
        for (const f of ["package.json", "Cargo.toml", "go.mod", "pyproject.toml", "composer.json"]) {
          if (names?.has(f)) out.push(`${r.rel}/${f}`);
        }
      }
    }
    // registry-keys is the one source that opens a file the catalog calls secret: only for the key names, after a yes
    return out.filter((rel) => SOURCE_FILES[source].test(rel) && (source === "registry-keys" || !NEVER_OPEN.test(rel)) && fileOf(rel));
  };

  const secretRels = new Set(signals.filter((s) => s.sensitivity === "secret").map((s) => s.rel));
  const sensitiveRels = new Set(signals.filter((s) => s.sensitivity !== "plain").map((s) => s.rel));
  const refused: Refused[] = [];
  const refuse = (rel: string, why: Refused["why"]): null => {
    if (!refused.some((x) => x.rel === rel && x.why === why)) refused.push({ rel, why });
    return null;
  };
  /**
   * The one door to a file's content. null when the rules refuse it or it cannot be read: not
   * a file of this source, a secret, below AppData, Library or a cloud folder, a link anywhere
   * on the way (the real path must be the home folder plus the name), a second hard link, a
   * file that changed between the check and the open (on Linux the opened descriptor must lead
   * to the very path that was checked), a file the system does not name by an id (Windows: a
   * sensitive source is then not read), a macOS file that was moved to the cloud (no blocks on
   * disk: opening it would download it), or a key (`-----BEGIN`).
   */
  const readText = (source: Source, rel: string, max: number, tail: boolean): string | null => {
    const keysOnly = source === "registry-keys"; // see readableFiles
    if (!SOURCE_FILES[source].test(rel) || (!keysOnly && (NEVER_OPEN.test(rel) || secretRels.has(rel)))) return null;
    if (/^(AppData|Library)\//.test(rel) || rel.includes("..") || rel.split("/").some(skipDir)) return null;
    const real = realRel(rel);
    if (real === null || (!keysOnly && NEVER_OPEN.test(real))) return null;
    let st;
    let expected: string;
    try {
      st = lstatSync(abs(rel), { bigint: true });
      expected = realpathSync.native(abs(rel));
    } catch {
      return null;
    }
    if (!st.isFile() || st.nlink > 1n) return null; // a link is not followed, a second name may point at a secret
    const fake = o.statOverride?.(rel);
    const blocks = fake?.blocks ?? st.blocks;
    const ino = fake?.ino ?? st.ino;
    // a file that lives in the cloud and shows only its size (iCloud, a sync client): a read would download it
    if (o.platform === "macos" && blocks === 0n && st.size > 0n) return refuse(rel, "offloaded");
    // without a file id the check "still the same file" cannot be made: a sensitive source stays closed
    if (o.platform === "windows" && ino === 0n && (keysOnly || sensitiveRels.has(rel))) return refuse(rel, "no-file-id");
    o.onRead?.(rel);
    let fd: number | undefined;
    try {
      fd = openSync(abs(rel), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const fs = fstatSync(fd, { bigint: true });
      if (!fs.isFile() || fs.nlink > 1n || fs.dev !== st.dev || (fs.ino !== 0n && fs.ino !== st.ino)) return null;
      // Linux: the descriptor says where it really is; a swap between the check and the open shows here.
      // macOS and Windows have no such call without a native binding (F_GETPATH, GetFinalPathNameByHandle).
      if (process.platform === "linux" && readlinkSync(`/proc/self/fd/${fd}`) !== expected) return refuse(rel, "moved");
      const size = Number(fs.size);
      const len = Math.min(size, max);
      const buf = Buffer.alloc(len);
      const got = readSync(fd, buf, 0, len, tail ? size - len : 0);
      let text = buf.subarray(0, got).toString("utf8");
      if (/^\uFEFF?\s*-----BEGIN/.test(text)) return null;
      if (tail && size > len) {
        const nl = text.indexOf("\n"); // the cut may fall inside a line: that first line is dropped
        text = nl < 0 ? "" : text.slice(nl + 1);
      }
      return text;
    } catch {
      return null;
    } finally {
      if (fd !== undefined) closeSync(fd);
    }
  };

  const driveOf = (p: string | undefined): string[] => (p && /^[A-Za-z]:/.test(p) ? [p[0]!] : []);
  const isCommand = commandCheck(o.path, o.platform, [...driveOf(o.home), ...driveOf(o.env?.["SystemDrive"] ?? o.env?.["SYSTEMDRIVE"])]);
  let selfHosted = 0;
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
        for (const w of historyCommands(text, rel.endsWith("fish_history"), isCommand)) bump(m, w);
      }
      emit(source, m, 40);
    } else if (source === "ssh-hosts") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null) for (const h of sshHosts(text)) bump(m, h);
      }
      emit(source, m, 100);
    } else if (source === "git-remotes") {
      const owners = new Map<string, number>();
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text === null) continue;
        const hosts = new Set(remoteHosts(text));
        for (const h of hosts) bump(m, h);
        if (rel.endsWith(".git/config")) {
          for (const w of new Set(remoteOwners(text))) bump(owners, w);
          if ([...hosts].some((h) => !PUBLIC_FORGES.has(h))) selfHosted++;
        }
      }
      emit(source, m, 60);
      for (const [value, count] of [...owners].sort((a, b) => b[1] - a[1] || byteCmp(a[0], b[0])).slice(0, 40)) read.push({ source, value: `owner:${value}`, count });
    } else if (source === "registry-keys") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null) for (const h of registryKeys(rel, text)) bump(m, h);
      }
      emit(source, m, 40);
    } else if (source === "ollama") {
      for (const name of o.ollamaProbe?.() ?? []) bump(m, name);
      emit(source, m, 100);
    } else if (source === "env-names") {
      for (const n of Object.keys(PROVIDER_VARS)) if (o.env?.[n]) bump(m, n);
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null) for (const n of new Set(rcVarNames(text))) bump(m, n);
      }
      emit(source, m, 40);
    } else {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        const n = text === null ? null : projectName(rel.slice(rel.lastIndexOf("/") + 1), text);
        if (n) bump(m, n);
      }
      emit(source, m, 200);
    }
  }
  const local = { ollama: { folder: signals.some((x) => x.rel === ".ollama"), program: isCommand("ollama") } };
  const readable: Readable[] = [];
  for (const source of SOURCES) {
    if (o.read.includes(source)) continue;
    const files = readableFiles(source);
    if (source === "env-names" && Object.keys(PROVIDER_VARS).some((n) => o.env?.[n])) files.unshift("(environment)");
    if (source === "ollama" && (local.ollama.folder || local.ollama.program)) files.push("http://127.0.0.1:11434/api/tags");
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
    if (r.source === "ssh-hosts" || (r.source === "git-remotes" && !r.value.startsWith("owner:"))) add("host", r.value);
    if (r.source === "registry-keys") add("service", r.value);
  }
  const profiles: Record<string, Profile[]> = {};
  for (const kind of KINDS) {
    const m = tally.get(kind) ?? new Map<string, number>();
    profiles[PROFILE_KEYS[kind]] = [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || byteCmp(a.name, b.name));
  }

  // ---- hints and offers: what the facts above may mean, never a verdict, and nothing is created
  const hints: Hint[] = [];
  // a login: a file that is one by its name (.pypirc, .pause, ...) or a host that registry-keys found in .npmrc or gh's hosts.yml
  const registries = [...new Set([...signals.flatMap((s) => (s.registry ? [s.registry] : [])), ...read.filter((r) => r.source === "registry-keys" && /^(npm|gh):/.test(r.value)).map((r) => r.value)])].sort(byteCmp);
  // the command line of a forge is set up: that is a tool, not yet a login (gh's folder is there before `gh auth login`)
  const loggedIn = (cli: string): boolean => read.some((r) => r.source === "registry-keys" && r.value.startsWith(cli === "github" ? "gh:" : `${cli}:`));
  const clis = [...new Set(signals.flatMap((s) => (s.cli && !loggedIn(s.cli) ? [s.cli] : [])))].sort(byteCmp);
  const checkouts = roots.filter((r) => r.git).length;
  if (registries.length) hints.push({ name: "publisher", evidence: registries });
  if (clis.length) hints.push({ name: "forge-cli", evidence: clis });
  if (registries.length && checkouts >= 5) hints.push({ name: "maintainer", evidence: [...registries, `${checkouts} checkouts`] });
  if (o.read.includes("git-remotes") && selfHosted >= 5) {
    const owners = read.filter((r) => r.source === "git-remotes" && r.value.startsWith("owner:")).length;
    hints.push({ name: "commercial", evidence: [`${selfHosted} checkouts on hosts that are no public forge`, `${owners} remote owners`] });
  }
  const suggestions: Suggestion[] = [];
  for (const r of read) {
    if (r.source !== "env-names") continue;
    const provider = PROVIDER_VARS[r.value];
    if (provider) suggestions.push({ what: "wrapper", provider, because: r.value, text: `create a claude-with wrapper for ${provider}? (${r.value} is set)` });
    else if (r.value === "OPENAI_API_KEY") suggestions.push({ what: "note", provider: "openai", because: r.value, text: "OpenAI: the kit's way is the proxy with a ChatGPT login, not a key; see providers.md" });
  }
  if (read.some((r) => r.source === "ollama")) suggestions.push({ what: "local-wrapper", provider: "ollama", because: "ollama", text: "local models found: create a wrapper?" });
  return { platform: o.platform, home: o.shown, signals, roots, profiles, read, readable, hints, suggestions, refused, hardware: hardware(o.home), local, partial, entries, entriesMore };
}

// ---- the readers: each takes text and returns only harmless values

/** Words every shell has built in, so they are on no PATH. */
const BUILTINS = new Set([
  "alias", "bg", "bind", "break", "builtin", "caller", "cd", "command", "compgen", "complete", "continue", "declare", "dirs", "disown", "echo", "enable", "eval", "exec", "exit", "export", "false", "fc", "fg", "getopts", "hash", "help", "history", "jobs", "kill", "let", "local", "logout", "mapfile", "popd", "printf", "pushd", "pwd", "read", "readarray", "readonly", "return", "set", "shift", "shopt", "source", "suspend", "test", "times", "trap", "true", "type", "typeset", "ulimit", "umask", "unalias", "unset", "wait",
  "autoload", "bindkey", "compdef", "emulate", "functions", "print", "rehash", "setopt", "unsetopt", "vared", "whence", "where", "zle", "zmodload", "zstyle",
  "abbr", "argparse", "begin", "contains", "fish_add_path", "funcsave", "math", "status", "string", "functions",
]);

/** The PATH folders a command check may stat: absolute, local, never a network path or a drive that may be one. */
export function touchableDirs(pathEnv: string | undefined, platform: Platform, localDrives: readonly string[] = []): string[] {
  const win = platform === "windows";
  const drives = new Set(localDrives.map((d) => d.toLowerCase()));
  // A network path (\\server\share, //server/share) is never touched: a stat there may hang or
  // start a login. Of the drive letters only the given local ones count, since a mapped network
  // drive looks like any other (the system drive and the drive of the home folder).
  const local = (d: string): boolean => {
    if (d.startsWith("\\\\") || d.startsWith("//")) return false;
    const m = /^([A-Za-z]):[\\/]/.exec(d);
    if (m) return win ? drives.has(m[1]!.toLowerCase()) : false;
    return d.startsWith("/");
  };
  return (pathEnv ?? "").split(win ? ";" : delimiter === ";" ? ";" : ":").filter((d) => d !== "" && local(d));
}

/**
 * Whether a word names a program: a shell built-in or an executable file in a PATH folder
 * (only `stat`, never a content). A word that is on no PATH is a typo, an alias, or a secret
 * that was pasted, and is not printed. Without a PATH nothing but a built-in passes.
 */
export function commandCheck(pathEnv: string | undefined, platform: Platform, localDrives: readonly string[] = []): (name: string) => boolean {
  const win = platform === "windows";
  const dirs = touchableDirs(pathEnv, platform, localDrives);
  const exts = win ? ["", ".exe", ".cmd", ".bat", ".com", ".ps1"] : [""];
  const cache = new Map<string, boolean>();
  return (name) => {
    if (BUILTINS.has(name)) return true;
    const hit = cache.get(name);
    if (hit !== undefined) return hit;
    let ok = false;
    outer: for (const d of dirs) {
      for (const e of exts) {
        try {
          const st = statSync(join(d, name + e));
          if (st.isFile() && (win || (st.mode & 0o111) !== 0)) {
            ok = true;
            break outer;
          }
        } catch {
          // not in this folder
        }
      }
    }
    cache.set(name, ok);
    return ok;
  };
}

/**
 * The first word of every command, never an argument, and only a word `isCommand` knows.
 * Lines that continue the one before (a trailing `\`, which also covers the multi-line
 * entries of zsh) and the body of a here-document are skipped: they may hold anything.
 */
export function historyCommands(text: string, fish: boolean, isCommand: (name: string) => boolean): string[] {
  const out: string[] = [];
  let continued = false;
  let heredoc: string | null = null;
  for (let line of text.split("\n")) {
    line = line.replace(/\r$/, "");
    if (heredoc !== null) {
      if (line.trim() === heredoc) heredoc = null;
      continue;
    }
    const wasContinued = continued;
    continued = !fish && /\\$/.test(line);
    if (wasContinued) continue;
    if (fish) {
      if (!line.startsWith("- cmd: ")) continue;
      line = line.slice(7);
    } else {
      if (/^#\d+$/.test(line)) continue;
      line = line.replace(/^: \d+:\d+;/, "");
    }
    const doc = /(?<!<)<<-?\s*(?:"([^"]+)"|'([^']+)'|\\?([A-Za-z0-9_.-]+))/.exec(line);
    if (doc) heredoc = doc[1] ?? doc[2] ?? doc[3] ?? null;
    for (const tok of line.trim().split(/\s+/)) {
      if (tok === "") break;
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) continue; // an assignment is no command, and its value stays unread
      const w = commandName(tok);
      if (w && isCommand(w)) out.push(w);
      break;
    }
  }
  return out;
}

/** A command name that is safe to print, or null: a path loses its folders, anything that looks like a key is dropped. */
export function commandName(tok: string): string | null {
  // a word with a slash is a path only when it starts as one; `a/b` is an argument or a key
  if (/[\\/]/.test(tok.replace(/^\\(?=[^\\/])/, "")) && !/^(\/|\.\/|~\/|[A-Za-z]:[\\/]|\\\\)/.test(tok)) return null;
  const base = tok.replace(/^\\/, "").split(/[\\/]/).filter(Boolean).pop() ?? "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,31}$/.test(base)) return null;
  if (/^(sk|pk|rk)[-_]|^(ghp|gho|ghs|ghu|ghr|npm|hf|rp|dop)_|^github_pat_|^xox[a-z]-|^AKIA[0-9A-Z]{8}|^AIza[0-9A-Za-z_-]{10}|^eyJ|^glpat-|^pypi-/.test(base)) return null;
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

/**
 * The host of a git remote URL, without user, password, port or path; null for a local path.
 * Credentials end at the last `@` before the first `/`; an `@` after that slash means the
 * credentials hold a raw `/` and cannot be told from the path, so no host is named.
 */
export function remoteHost(url: string): string | null {
  const u = url.trim().replace(/^"|"$/g, "");
  let rest: string;
  const scheme = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/(.*)$/.exec(u);
  if (scheme) {
    rest = scheme[1]!;
  } else {
    if (/^[/.~]/.test(u)) return null; // a local path
    rest = u;
  }
  const slash = rest.indexOf("/");
  if (slash >= 0 && rest.indexOf("@", slash) >= 0) return null;
  let m: RegExpExecArray | null;
  if (scheme) {
    m = /^(?:[^/]*@)?(\[[^\]]+\]|[^/:?#]+)/.exec(rest);
  } else {
    m = /^(?:[^/]*@)?([^:/\s]{2,}):(?!\/\/)/.exec(rest); // scp form, not a drive letter
  }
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

/** The registry host names of a login file: the keys only, every value is dropped unread. Never throws with a content in its message. */
export function registryKeys(rel: string, text: string): string[] {
  const out = new Set<string>();
  const host = (h: string): string | null => {
    const x = h.toLowerCase();
    return /^[a-z0-9][a-z0-9.-]{0,99}$/.test(x) ? x : null;
  };
  if (rel === ".npmrc") {
    for (const raw of text.split("\n")) {
      const key = raw.trim().split("=")[0] ?? ""; // the part after = is never looked at
      const m = /^\/\/([A-Za-z0-9.-]+)(?::\d+)?\/[^:\s]*:(?:_authToken|_auth|_password|username|always-auth)$/.exec(key.trim());
      const h = m ? host(m[1]!) : null;
      if (h) out.add(`npm:${h}`);
    }
  } else if (rel === ".docker/config.json") {
    try {
      const auths = (JSON.parse(text) as { auths?: unknown }).auths;
      if (typeof auths === "object" && auths !== null) {
        for (const k of Object.keys(auths)) {
          const h = /^(?:[a-z]+:\/\/)?([A-Za-z0-9.-]+)(?::\d+)?(?:\/|$)/.exec(k);
          const x = h ? host(h[1]!) : null;
          if (x) out.add(`docker:${x}`);
        }
      }
    } catch {
      // not JSON: no names, and no word of what it said
    }
  } else if (rel === ".config/gh/hosts.yml") {
    for (const raw of text.split("\n")) {
      const m = /^([A-Za-z0-9][A-Za-z0-9.-]{0,99}):\s*$/.exec(raw.replace(/\r$/, ""));
      const h = m ? host(m[1]!) : null;
      if (h) out.add(`gh:${h}`);
    }
  }
  return [...out];
}

/** The provider key variables a shell start file sets: the names of PROVIDER_VARS only, the value is never looked at. */
export function rcVarNames(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    const m = /^\s*(?:export\s+|declare\s+-x\s+|set\s+(?:-[A-Za-z]+\s+)+)?([A-Z][A-Z0-9_]{2,40})(?==|\s|$)/.exec(raw);
    if (m && Object.hasOwn(PROVIDER_VARS, m[1]!)) out.push(m[1]!);
  }
  return out;
}

/** Host and owner of a git remote URL, `github.com/Owner`; null for a local path, a bad owner or credentials with a raw slash. */
export function remoteOwner(url: string): string | null {
  const host = remoteHost(url);
  if (!host) return null;
  const u = url.trim().replace(/^"|"$/g, "");
  const m = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/]*\/([^/]+)\//.exec(u) ?? /^[^/]*@[^:/]+:\/?([^/]+)\//.exec(u) ?? /^[^@/\s]+:\/?([^/]+)\//.exec(u);
  const owner = m?.[1];
  return owner && /^[A-Za-z0-9][A-Za-z0-9._-]{0,38}$/.test(owner) ? `${host}/${owner}` : null;
}

/** The owners of the `url =` lines of a git config (a `[url "BASE"]` header names no checkout). */
export function remoteOwners(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split("\n")) {
    const u = /^url\s*=\s*(.*)$/i.exec(raw.replace(/\r$/, "").trim());
    const o = u ? remoteOwner(u[1]!) : null;
    if (o) out.push(o);
  }
  return out;
}

/** Numbers only: memory, cores, free space in the home folder's disk, to tell whether local models make sense. */
export function hardware(home: string): Hardware {
  let free: number | null = null;
  try {
    const st = statfsSync(home);
    free = Math.floor((Number(st.bavail) * Number(st.bsize)) / 1024 ** 3);
  } catch {
    free = null;
  }
  return { ramGb: Math.round(totalmem() / 1024 ** 3), cores: availableParallelism(), freeDiskGb: free };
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
const REFUSED_TEXT: Record<Refused["why"], string> = {
  "no-file-id": "not read: this file system gives no file id, so the check that it is still the same file cannot be made",
  offloaded: "not read: the file is kept in the cloud (no blocks on disk), a read would download it",
  moved: "not read: the file was swapped between the check and the open",
};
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
  if (always) out.push(...entryLines(r.entries, r.entriesMore));
  for (const kind of KINDS) for (const p of r.profiles[PROFILE_KEYS[kind]] ?? []) out.push(["profile", kind, clean(p.name), String(p.count)].join(TAB));
  for (const v of r.read) out.push(["read", v.source, clean(v.value), String(v.count)].join(TAB));
  for (const v of r.readable) out.push(["readable", v.source, String(v.files.length), v.what, v.files.slice(0, 8).map(clean).join(", ")].join(TAB));
  for (const h of r.hints) out.push(["hint", h.name, h.evidence.map(clean).join(", ")].join(TAB));
  for (const g of r.suggestions) out.push(["suggest", g.what, g.provider, g.text].join(TAB));
  if (r.local.ollama.folder || r.local.ollama.program) out.push(["local", "ollama", [r.local.ollama.folder ? "folder" : "", r.local.ollama.program ? "program" : ""].filter(Boolean).join(",")].join(TAB));
  for (const f of r.refused) out.push(["refused", clean(f.rel), f.why, REFUSED_TEXT[f.why]].join(TAB));
  if (always) out.push(["hardware", String(r.hardware.ramGb), String(r.hardware.cores), r.hardware.freeDiskGb === null ? "-" : String(r.hardware.freeDiskGb)].join(TAB));
  if (r.partial) out.push(["signals-partial", String(r.partial.seconds), r.partial.reason].join(TAB));
  return out;
}

/** The entry lines: one per entry at the top, then how many are left out. */
export function entryLines(entries: readonly TopEntry[], more: number): string[] {
  const out = entries.map((e) => ["entry", e.name, e.type, e.files === null ? "-" : `${e.files}${e.more ? "+" : ""}`, e.exts.join(",") || "-"].join(TAB));
  if (more > 0) out.push(`entries-more${TAB}${more}`);
  return out;
}

export function signalJson(r: SignalsResult): string {
  return `${JSON.stringify(r, null, 2)}\n`;
}
