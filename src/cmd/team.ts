// `ack team`: the TypeScript port of bin/ack-team. Checks a finished agent team
// (`check [DIR]`) and resolves repository file ownership (`owner [--dir DIR] [--] FILE...`).
// It reads agent frontmatter, skill folders, settings.json and the map files as text and
// changes no file in DIR. Output and exit codes are those of the bash original:
//
//   WHAT<TAB>ok|missing|warn<TAB>FILE-OR-NAME<TAB>TEXT
//
// Exit 0: no line is missing; 1: a line is missing; 2: usage error or unusable DIR
// (two lines on stderr: "ack-team: <what>" and "ack-team: <what to do>").
// The header of bin/ack-team stays the help text; the shim hands its own path over in
// ACK_TEAM_SELF, which is what `$0` was in the bash script.
import { accessSync, constants, existsSync, lstatSync, readdirSync, readFileSync, statSync, writeSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { hostname as osHostname } from "node:os";
import { absDir, driveForm, gitEnv, gitRefused, onPath, physDir, sameDir, trim, type Env } from "../lib/index.ts";
import { Redactor } from "./feedback.ts";

const TAB = "\t";

export interface TeamIo {
  out(text: string): void;
  err(text: string): void;
}

/** What `fail` throws: the two stderr lines and the exit code. */
class Exit extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

// ----------------------------------------------------------------------- small helpers

/** Where the ACK file may lie, the first one there counts; a new one is .ack.md. */
const ACK_FILES = ["ack.md", ".ack.md", ".claude/ack.md"] as const;

/** What ack-feedback hides as a key, a token, a private key, a JWT or a password in a URL. */
const KEY_KINDS = ["private-key", "url-credentials", "token", "jwt"];

/**
 * LINE holds something ack-feedback would hide as a key. A secret's name with a value (KEY=x,
 * password: x) counts only when the value is one word with a digit or of 20 characters or more,
 * so prose about keys ("Passwort-Manager: Bitwarden, ...") is none. Never returns the value.
 */
export function keyOnLine(line: string): boolean {
  const r = new Redactor({ home: "", user: "", hosts: false, hostNames: [] });
  const red = r.text(line);
  if (KEY_KINDS.some((k) => r.counts.has(k))) return true;
  if (!r.counts.has("secret")) return false;
  let a = 0;
  while (a < line.length && a < red.length && line[a] === red[a]) a++;
  let b = 0;
  while (b < line.length - a && b < red.length - a && line[line.length - 1 - b] === red[red.length - 1 - b]) b++;
  const v = line.slice(a, line.length - b).trim().replace(/^["']+|["']+$/g, "");
  return !/\s/.test(v) && (/\d/.test(v) || v.length >= 20);
}

/** The lines `while read -r line || [ -n "$line" ]` sees. */
function lines(text: string): string[] {
  const l = text.split("\n");
  if (l[l.length - 1] === "") l.pop();
  return l;
}

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isLink(p: string): boolean {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function readable(p: string): boolean {
  try {
    accessSync(p, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

/** `_slashes`: Git for Windows may hand over a backslash path. */
function slashes(p: string): string {
  return process.platform === "win32" ? p.replaceAll("\\", "/") : p;
}

/** `_unquote`: trimmed; "x" and 'x' lose their quotes; an unquoted value loses a trailing " # comment". */
function unquote(v: string): string {
  const t = trim(v);
  if (t.startsWith('"')) {
    const r = t.slice(1);
    const i = r.indexOf('"');
    return i < 0 ? r : r.slice(0, i);
  }
  if (t.startsWith("'")) {
    const r = t.slice(1);
    const i = r.indexOf("'");
    return i < 0 ? r : r.slice(0, i);
  }
  const m = /[ \t]#/.exec(t);
  return trim(m ? t.slice(0, m.index) : t);
}

/** `_has_word`: WORD stands in TEXT between non-letters. */
function hasWord(text: string, word: string): boolean {
  return ` ${text.replace(/[^A-Za-z]/g, " ")} `.includes(` ${word} `);
}

/**
 * The entries and presence of the array LIST (`deny` or `ask`) directly inside top-level
 * `"permissions": {…}`, read as text (no JSON parser): strings are skipped whole and brackets
 * counted outside them. An empty list still counts as a list for the `settings_guard=none` check.
 */
function permRules(text: string, list: "deny" | "ask"): { entries: string[]; present: boolean } {
  const entries: string[] = [];
  let present = false;
  let depth = 0;
  let top = "";
  let key = "";
  let inPerm = false;
  let inList = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"') j += text[j] === "\\" ? 2 : 1;
      const s = text.slice(i + 1, j);
      if (inList && depth === 3) entries.push(s);
      else if (depth === 1) top = s;
      else if (inPerm && depth === 2) key = s;
      i = j;
    } else if (c === "{" || c === "[") {
      depth++;
      if (depth === 2 && c === "{" && top === "permissions") {
        inPerm = true;
        key = "";
      } else if (depth === 3 && c === "[" && inPerm && key === list) {
        inList = true;
        present = true;
      }
    } else if (c === "}" || c === "]") {
      depth--;
      if (depth <= 2) inList = false;
      if (depth <= 1) inPerm = false;
      if (depth <= 0) break;
    }
  }
  return { entries, present };
}

/** `_segments`: "." and ".." resolved; null when strict and a ".." has nothing left to remove. */
function segments(path: string, strict: boolean): string | null {
  const out: string[] = [];
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      if (out.length > 0) out.pop();
      else if (strict) return null;
      continue;
    }
    out.push(seg);
  }
  return out.join("/");
}

/** `_collapse_path`: a relative path inside its start; null when absolute or leaving the start. */
function collapsePath(path: string): string | null {
  if (path.startsWith("/")) return null;
  return segments(path, true);
}

const DRIVE = /^[A-Za-z]:/;

// ----------------------------------------------------------------------- shared or own (c107)

/** The ACK file's line `Project: shared, <evidence>`: any case, a leading `-` or `*` optional. */
const SHARED_LINE = /^\s*(?:[-*]\s*)?project\s*:\s*shared\s*(?:,|$)/i;

const OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
/**
 * A whole private IPv4 address: 10.x.x.x, 172.16-31.x.x, 192.168.x.x; no part of a word, so
 * neither v10.1.2.3 nor ip10.0.0.5 is found, on purpose (c108). The letter of an escaped line
 * break or tab (`\n10.0.0.5` in JSON) is no word before it (c132).
 */
const PRIVATE_IP = new RegExp(
  `(?:(?<![A-Za-z\\d.])|(?<=\\\\[nrt]))(?:10(?:\\.${OCTET}){3}|172\\.(?:1[6-9]|2\\d|3[01])(?:\\.${OCTET}){2}|192\\.168(?:\\.${OCTET}){2})(?!\\.?\\d)`,
  "g",
);

/**
 * The first private address on a line. A network range is none (c108): `/<length>` follows it and
 * no bit of the host part is set, as in 192.168.0.0/16; 192.168.1.20/24 and the address before a
 * URL's path stay an address.
 */
function privateIp(line: string): string | null {
  for (const m of line.matchAll(PRIVATE_IP)) {
    const len = /^\/(\d{1,2})(?!\w|\.\w)/.exec(line.slice(m.index + m[0].length))?.[1];
    const addr = m[0].split(".").reduce((a, o) => a * 256 + Number(o), 0);
    if (len === undefined || Number(len) > 31 || addr % 2 ** (32 - Number(len)) !== 0) return m[0];
  }
  return null;
}

/** Public forge hosts: naming one names no machine of the user. */
const FORGES = new Set(["github.com", "gitlab.com", "codeberg.org", "bitbucket.org", "ssh.github.com", "altssh.gitlab.com"]);

function escapeRx(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * A home folder as a regex source: its parts joined by one or more `/` or `\` (so a JSON-escaped
 * `C:\\Users\\x` counts too); a drive `C:` in either case, also as Git Bash (`/c`, c108), WSL (`/mnt/c`)
 * and Cygwin (`/cygdrive/c`) name it; null when unset, empty, `/` or a bare drive.
 */
function homePattern(home: string): string | null {
  const h = home.replace(/[/\\]+$/, "");
  if (h === "" || /^[A-Za-z]:$/.test(h)) return null;
  const parts = h.split(/[/\\]+/).map(escapeRx);
  if (DRIVE.test(h)) {
    const d = `[${h[0]!.toLowerCase()}${h[0]!.toUpperCase()}]`;
    parts[0] = `(?:${d}:|\\/(?:mnt\\/|cygdrive\\/)?${d})`;
  }
  return parts.join("[/\\\\]+");
}

/**
 * A host name that names a machine: with a `.`, `-` or digit (a bare word would match prose), no
 * forge, and no loopback name: localhost or localhost6, alone or with a domain after a `.`.
 */
function machineName(h: string): boolean {
  return /^[a-z0-9._-]+$/.test(h) && /[.\-0-9]/.test(h) && !/^localhost6?(?:\.|$)/.test(h) && !FORGES.has(h);
}

/** The Host and HostName values of HOME/.ssh/config, no patterns; no Include followed; none when unreadable. */
function sshConfigNames(home: string): string[] {
  const text = home === "" ? null : readText(`${home}/.ssh/config`);
  if (text === null) return [];
  const out: string[] = [];
  for (const raw of lines(text)) {
    const m = /^\s*(?:host|hostname)(?:\s*=\s*|\s+)(.*)$/i.exec(raw.replace(/\r$/, ""));
    if (!m) continue;
    for (const v of m[1]!.replace(/(^|\s)#.*$/, "").trim().split(/\s+/)) {
      const h = v.replace(/^["']|["']$/g, "");
      if (h !== "" && !/[*?!%]/.test(h)) out.push(h);
    }
  }
  return out;
}

/**
 * The fixed files of DIR, in C order after CLAUDE.md: CLAUDE.md and the .md and .json files below
 * .claude/, but .local.*, settings.local.json and skilletor.{local,lock}.json, which git does not
 * keep. LISTED is git's list (`ls-files -co --exclude-standard`): tracked files and untracked ones
 * not ignored, so nothing in an ignored folder or a nested checkout (.claude/worktrees/<x>/ of a
 * `git worktree add`) is read. Null (no repository, git missing or failing): the folder is walked,
 * all of .claude/ but .claude/worktrees/, where checkouts of other branches live.
 */
function fixedFiles(dir: string, listed: string[] | null): string[] {
  const skip = new Set(["settings.local.json", "skilletor.local.json", "skilletor.lock.json"]);
  const keeps = (rel: string): boolean => {
    const name = rel.slice(rel.lastIndexOf("/") + 1);
    return /\.(?:md|json)$/.test(name) && !name.startsWith(".local.") && !skip.has(name) && isFile(`${dir}/${rel}`);
  };
  let hits: string[] = [];
  if (listed !== null) hits = listed.filter((r) => r.startsWith(".claude/") && keeps(r));
  else {
    const walk = (rel: string): void => {
      let entries;
      try {
        entries = readdirSync(`${dir}/${rel}`, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const r = `${rel}/${e.name}`;
        if (e.isDirectory()) {
          if (r !== ".claude/worktrees") walk(r);
        } else if (keeps(r)) hits.push(r);
      }
    };
    walk(".claude");
  }
  return ["CLAUDE.md", ...[...new Set(hits)].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))];
}

/** find DIR -name '*.md' with `-type f -o -type l`, in C order of the whole path. */
function findMd(root: string, kinds: "file-or-link" | "file"): string[] {
  const hits: string[] = [];
  const walk = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith(".md") && (e.isFile() || (kinds === "file-or-link" && e.isSymbolicLink()))) hits.push(p);
    }
  };
  walk(root);
  return hits.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

// ----------------------------------------------------------------------- agents

interface Parsed {
  fm: boolean;
  hasName: boolean;
  name: string;
  hasDesc: boolean;
  dis: string;
  skills: string;
  brief: boolean;
}

/** `_add_skills`: the names in TEXT (one, or a comma list with or without brackets and quotes). */
function addSkills(acc: string, text: string): string {
  let t = text;
  if (t.startsWith("[")) t = t.slice(1);
  if (t.endsWith("]")) t = t.slice(0, -1);
  while (t !== "") {
    const c = t.indexOf(",");
    const item = c < 0 ? t : t.slice(0, c);
    t = c < 0 ? "" : t.slice(c + 1);
    const v = unquote(item);
    if (v !== "") acc = `${acc} ${v}`;
  }
  return acc;
}

/** `parse_agent`: only the frontmatter is read, the lines between a first "---" and the next. */
function parseAgent(file: string): Parsed {
  const p: Parsed = { fm: false, hasName: false, name: "", hasDesc: false, dis: "", skills: "", brief: false };
  const text = readText(file);
  if (text === null) return p;
  let first = true;
  let mode: "" | "dis" | "skills" = "";
  for (let raw of lines(text)) {
    let line = raw.replaceAll("\r", "");
    if (first) line = line.replace(/^﻿/, "");
    const t = trim(line);
    if (first) {
      first = false;
      if (t !== "---") return p;
      p.fm = true;
      continue;
    }
    if (t === "---") return p;
    if (t === "" || t.startsWith("#")) continue;
    if (line.startsWith(" ") || line.startsWith(TAB)) {
      if (mode === "dis") p.dis = `${p.dis} ${t}`;
      else if (mode === "skills" && t.startsWith("-")) p.skills = addSkills(p.skills, trim(t.slice(1)));
      continue;
    }
    if (mode === "dis" && t.startsWith("-")) {
      p.dis = `${p.dis} ${t}`;
      continue;
    }
    if (mode === "skills" && t.startsWith("-")) {
      p.skills = addSkills(p.skills, trim(t.slice(1)));
      continue;
    }
    mode = "";
    const colon = t.indexOf(":");
    if (colon < 0) continue;
    const item = trim(t.slice(0, colon));
    const val = trim(t.slice(colon + 1));
    switch (item) {
      case "name":
        p.hasName = true;
        p.name = unquote(val);
        break;
      case "description":
        p.hasDesc = true;
        break;
      case "briefing":
        p.brief = true;
        break;
      case "disallowedTools":
        p.dis = val;
        mode = "dis";
        break;
      case "skills":
        if (val !== "") p.skills = addSkills(p.skills, val);
        else mode = "skills";
        break;
    }
  }
  return p;
}

type AgentState = "ok" | "dangling" | "nofm" | "noname" | "brief" | "nodesc";

// ----------------------------------------------------------------------- the checker

class Team {
  rc = 0;
  dir = "";
  gitTop = "";
  private readonly home: string;
  // scan_agents: AG_* (agents with frontmatter), AF_* (every agent file)
  private agNames: string[] = [];
  private agDis: string[] = [];
  private agFiles: string[] = [];
  private afFiles: string[] = [];
  private afState: AgentState[] = [];
  private afSkills: string[] = [];
  // the OWNERS map
  private ownerAgents: string[] = [];
  private rulePaths: string[] = [];
  private ruleDirs: boolean[] = [];
  private ruleOwners: string[] = [];
  private mapError = "";

  constructor(
    private readonly env: Env,
    private readonly io: TeamIo,
    private readonly self: string,
    /** The kit's share/ folder (share/homelab/index.yaml, for the leaf line of a lab); none: the leaf line knows only its fixed list. */
    private readonly shareDir?: string,
    /** This machine's name for the shared line; none: os.hostname(). Tests set it. */
    private readonly hostname?: string,
  ) {
    this.home = env["HOME"] ?? "";
  }

  // ---- output

  fail(code: number, what: string, todo: string): never {
    this.io.err(`ack-team: ${what}\nack-team: ${todo}\n`);
    throw new Exit(code);
  }

  usageErr(what: string): never {
    return this.fail(2, what, `usage: ack-team check [DIR] | owner [--dir DIR] [--] FILE... (see the header of ${this.self}).`);
  }

  /** One finding; tabs and line ends in TEXT become spaces. */
  emit(what: string, status: string, name: string, text = ""): void {
    const t = text.replaceAll(TAB, " ").replaceAll("\r", "").replaceAll("\n", " ");
    this.io.out(`${what}\t${status}\t${name}\t${t}\n`);
    if (status === "missing") this.rc = 1;
  }

  help(): void {
    const text = readText(this.self) ?? "";
    const out: string[] = [];
    let n = 0;
    for (const line of lines(text)) {
      n++;
      if (n < 2) continue;
      if (!line.startsWith("#")) break;
      let l = line.slice(1);
      if (l.startsWith(" ")) l = l.slice(1);
      out.push(l);
    }
    this.io.out(out.map((l) => `${l}\n`).join(""));
  }

  // ---- git

  git(cwd: string, ...args: string[]): { ok: boolean; out: string } {
    const r = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8", env: gitEnv(this.env) as NodeJS.ProcessEnv });
    if (r.error || r.status !== 0) return { ok: false, out: "" };
    return { ok: true, out: (r.stdout ?? "").replace(/\n+$/, "") };
  }

  hasGit(): boolean {
    return onPath("git", this.env) !== "";
  }

  // ---- agents, skills, settings

  /** `_skill_found` */
  skillFound(n: string): boolean {
    if (/^[^]+:[^]+$/.test(n)) {
      const pl = n.slice(0, n.indexOf(":"));
      const sk = n.slice(n.indexOf(":") + 1);
      const cache = `${this.home}/.claude/plugins/cache`;
      for (const market of globDirs(cache)) {
        for (const version of globDirs(`${cache}/${market}/${pl}`)) {
          if (isFile(`${cache}/${market}/${pl}/${version}/skills/${sk}/SKILL.md`)) return true;
        }
      }
      return false;
    }
    return isFile(`${this.dir}/.claude/skills/${n}/SKILL.md`) || isFile(`${this.home}/.claude/skills/${n}/SKILL.md`);
  }

  /** `scan_agents` */
  scanAgents(): void {
    this.agNames = [];
    this.agDis = [];
    this.agFiles = [];
    this.afFiles = [];
    this.afState = [];
    this.afSkills = [];
    const root = `${this.dir}/.claude/agents`;
    if (!isDir(root)) return;
    for (const f of findMd(root, "file-or-link")) {
      const rel = f.slice(root.length + 1);
      if (!isFile(f)) {
        this.afFiles.push(rel);
        this.afState.push("dangling");
        this.afSkills.push("");
        continue;
      }
      let base = rel.slice(rel.lastIndexOf("/") + 1);
      base = base.slice(0, -3);
      if (base.startsWith(".local.") && base.length > 7) base = base.slice(7);
      const a = parseAgent(f);
      let st: AgentState = "ok";
      if (!a.fm) st = "nofm";
      else if (!a.hasName || a.name === "") st = "noname";
      else if (a.brief) st = "brief";
      else if (!a.hasDesc) st = "nodesc";
      this.afFiles.push(rel);
      this.afState.push(st);
      this.afSkills.push(a.skills);
      if (!a.fm) continue;
      this.agNames.push(base);
      this.agFiles.push(rel);
      this.agDis.push(a.dis);
    }
  }

  checkAgents(): void {
    for (let i = 0; i < this.afFiles.length; i++) {
      const f = this.afFiles[i]!;
      switch (this.afState[i]) {
        case "dangling":
          this.emit("agent", "missing", f, "The link leads nowhere. Point it at an existing agent file or remove it.");
          break;
        case "nofm":
          this.emit("agent", "missing", f, "The file has no frontmatter. Start it with a line --- holding name, description and skills, closed by ---.");
          break;
        case "noname":
          this.emit("agent", "missing", f, "The frontmatter has no name. Add a name: line.");
          break;
        case "brief":
          this.emit("agent", "missing", f, "The frontmatter has a briefing: block. Write the list as a top-level skills: key, which Claude Code loads.");
          break;
        case "nodesc":
          this.emit("agent", "warn", f, "The frontmatter has no description. Add a description: line saying when to use the agent.");
          break;
        default:
          this.emit("agent", "ok", f, "");
      }
    }
    const seen = new Set<string>();
    for (let i = 0; i < this.afFiles.length; i++) {
      for (const n of this.afSkills[i]!.split(/[ \t\n]+/).filter((x) => x !== "")) {
        if (seen.has(n)) continue;
        seen.add(n);
        if (this.skillFound(n)) {
          this.emit("skill", "ok", n, "");
        } else {
          let msg = `${this.afFiles[i]} names this skill, and it is in no skills folder of the project or of HOME`;
          if (/^[^]+:[^]+$/.test(n)) msg = `${this.afFiles[i]} names this skill, and the plugin cache has no plugin and skill of that name`;
          this.emit("skill", "missing", n, `${msg}. Install it (skilletor or claude plugin install) or correct the name; Claude Code skips an unknown skill without a word.`);
        }
      }
    }
  }

  checkSettings(): void {
    for (const rel of [".claude/settings.json", ".claude/settings.local.json"]) {
      const f = `${this.dir}/${rel}`;
      if (!isFile(f)) {
        if (rel === ".claude/settings.json") this.emit("settings", "ok", rel, "");
        continue;
      }
      let text = "";
      try {
        text = readFileSync(f, "latin1");
      } catch {
        text = "";
      }
      if (text.includes('"briefing@')) {
        this.emit("settings", "missing", rel, "enabledPlugins names briefing@. Remove that entry: Claude Code loads the skills of an agent itself.");
      } else {
        this.emit("settings", "ok", rel, "");
      }
    }
  }

  checkReadonly(): void {
    for (let i = 0; i < this.agNames.length; i++) {
      const name = this.agNames[i]!;
      const ro = ["scout", "reviewer", "checker", "coordinator"].some((r) => name.endsWith(`-${r}`));
      if (!ro) continue;
      const dis = this.agDis[i]!;
      if (hasWord(dis, "Edit") && hasWord(dis, "Write")) this.emit("readonly", "ok", this.agFiles[i]!, "");
      else this.emit("readonly", "warn", this.agFiles[i]!, "read-only role without disallowedTools naming Edit and Write");
    }
  }

  /**
   * c97: the agent suffixes of the homelab catalog: every `id` and `agent` of the entries in
   * share/homelab/index.yaml, read as text (the group ids name no agent). A missing or
   * unreadable index gives none, and no error: the fixed list of checkLeaf still holds.
   */
  homelabSuffixes(): string[] {
    if (!this.shareDir) return [];
    let text: string;
    try {
      text = readFileSync(`${this.shareDir}/homelab/index.yaml`, "utf8");
    } catch {
      return [];
    }
    const out: string[] = [];
    let inEntries = false;
    for (const line of text.split(/\r?\n/)) {
      if (/^\S/.test(line) && !line.startsWith("#")) inEntries = /^entries\s*:/.test(line);
      if (!inEntries) continue;
      const id = /^\s*-\s*\{\s*id:\s*([a-z0-9-]+)/.exec(line);
      if (id) out.push(id[1]!);
      const agent = /[{,]\s*agent:\s*([a-z0-9-]+)/.exec(line);
      if (agent) out.push(agent[1]!);
    }
    return out;
  }

  /**
   * c77: a role that starts no agents has Agent in its disallowedTools; c88: so do the homelab
   * system agents; c97: and those of the homelab catalog, c99: these in a lab only, since the
   * catalog has generic words (ci, registry, docker) a software team uses too. A lab has an
   * INDEX.md at its top or an agent of the fixed system list.
   */
  checkLeaf(): void {
    const systems = ["proxmox", "nas", "network", "backup", "containers", "dns", "monitoring", "home"];
    const leaf = ["scout", "researcher", "reviewer", "test-writer", "doc-writer", "adr-auditor", "release-manager", ...systems];
    // the listing, not existsSync: that finds index.md too where the file system ignores case
    const lab = globDirs(this.dir).includes("INDEX.md") || this.agNames.some((n) => systems.some((s) => n.endsWith(`-${s}`)));
    if (lab) leaf.push(...this.homelabSuffixes());
    for (let i = 0; i < this.agNames.length; i++) {
      if (!leaf.some((r) => this.agNames[i]!.endsWith(`-${r}`))) continue;
      if (hasWord(this.agDis[i]!, "Agent")) this.emit("leaf", "ok", this.agFiles[i]!, "");
      else this.emit("leaf", "warn", this.agFiles[i]!, "The role starts no agents, yet Agent is not in its disallowedTools. Add Agent to disallowedTools; a line in the body does not stop it.");
    }
  }

  /** The settings_guard value in the first-line ACK header of a current non-local regular rule. */
  settingsGuard(): "public-push" | "none" | null {
    const root = `${this.dir}/.claude/rules`;
    let rules: string[];
    if (this.gitTop === "") {
      rules = findMd(root, "file").map((path) => path.slice(this.dir.length + 1));
    } else {
      const listed = this.git(this.dir, "ls-files", "-z", "-co", "--exclude-standard", "--", ".claude/rules");
      if (!listed.ok) return null;
      rules = listed.out.split("\0").filter((path) => path !== "");
    }
    for (const rel of rules) {
      const path = `${this.dir}/${rel}`;
      if (!rel.endsWith(".md") || rel.slice(rel.lastIndexOf("/") + 1).startsWith(".local.") || isLink(path) || !isFile(path)) continue;
      const text = readText(path);
      if (text === null || text === "") continue;
      const line = trim(text.split("\n")[0]!.replace(/^﻿/, "").replace(/\r$/, ""));
      if (!(line.startsWith("<!-- ack:") && line.endsWith("-->") && line.length >= 12)) continue;
      const header = line.slice("<!-- ack:".length, -"-->".length);
      const setting = /(?:^|[ \t])settings_guard=(public-push|none)(?=[ \t]|$)/.exec(header)?.[1];
      if (setting === "public-push" || setting === "none") return setting;
    }
    return null;
  }

  /** The one warn-only permission finding selected by the ACK rule header. */
  checkGuard(): void {
    const guard = this.settingsGuard();
    const rel = ".claude/settings.json";
    if (guard === null) {
      this.emit("guard", "warn", rel, "The ACK rule header has no settings_guard value. Add settings_guard=public-push or settings_guard=none to migrate its settings check.");
      return;
    }
    const text = readText(`${this.dir}/${rel}`) ?? "";
    const ask = permRules(text, "ask");
    const deny = permRules(text, "deny");
    if (guard === "public-push") {
      const required = ["Bash(git push *)", "Bash(git * push *)"];
      const missing = required.filter((rule) => !ask.entries.includes(rule));
      if (missing.length === 0) this.emit("guard", "ok", rel, "");
      else this.emit("guard", "warn", rel, `The project's top-level permissions.ask lacks: ${missing.join(", ")}. Add the two public-push forms.`);
      return;
    }
    const lists = [ask.present ? "ask" : "", deny.present ? "deny" : ""].filter((list) => list !== "");
    if (lists.length === 0) this.emit("guard", "ok", rel, "");
    else this.emit("guard", "warn", rel, `The ACK header says settings_guard=none, but committed top-level permissions.${lists.join(" and permissions.")} list${lists.length === 1 ? " is" : "s are"} present. Repair only the kit's former guard entries and preserve user-defined permission entries.`);
  }

  checkRules(): void {
    const root = `${this.dir}/.claude/rules`;
    let hit = false;
    if (isDir(root) && !isLink(root)) hit = findMd(root, "file").length > 0;
    if (hit) this.emit("rules", "ok", ".claude/rules", "");
    else this.emit("rules", "missing", ".claude/rules", "no rule files");
  }

  // ---- board, claude-md, git

  checkBoard(): void {
    if (this.gitTop !== "") {
      const k = this.git(this.dir, "for-each-ref", "--count=1", "refs/karr");
      if (k.out !== "") {
        this.emit("board", "ok", "karr", "");
        return;
      }
    }
    const file = `${this.dir}/BOARD.md`;
    if (!isFile(file)) {
      this.emit("board", "missing", "BOARD.md", "no karr refs and no BOARD.md");
      return;
    }
    const seen = { todo: false, prog: false, rev: false, done: false };
    let fence = false;
    for (const raw of lines(readText(file) ?? "")) {
      const line = raw.replaceAll("\r", "");
      let t = trim(line);
      if (t.startsWith("```") || t.startsWith("~~~")) {
        fence = !fence;
        continue;
      }
      if (fence) continue;
      t = line;
      if (t.startsWith("    ") || t.startsWith(TAB)) continue;
      t = t.replace(/^ +/, "");
      const marks = /^#*/.exec(t)![0];
      if (marks.length < 1 || marks.length > 6) continue;
      t = t.slice(marks.length);
      if (!(t === "" || t.startsWith(" ") || t.startsWith(TAB))) continue;
      t = t.replace(/[*`]/g, "");
      t = trim(t);
      t = t.replace(/#+$/, "");
      t = trim(t);
      t = t.replace(/^_+/, "").replace(/_+$/, "");
      switch (t.replace(/[A-Z]/g, (c) => c.toLowerCase())) {
        case "todo":
          seen.todo = true;
          break;
        case "in progress":
          seen.prog = true;
          break;
        case "review":
          seen.rev = true;
          break;
        case "done":
          seen.done = true;
          break;
      }
    }
    const miss: string[] = [];
    if (!seen.todo) miss.push("Todo");
    if (!seen.prog) miss.push("In progress");
    if (!seen.rev) miss.push("Review");
    if (!seen.done) miss.push("Done");
    if (miss.length === 0) this.emit("board", "ok", "BOARD.md", "");
    else this.emit("board", "warn", "BOARD.md", `no heading for: ${miss.join(", ")}`);
  }

  checkClaudeMd(): void {
    const file = `${this.dir}/CLAUDE.md`;
    if (!isFile(file)) {
      this.emit("claude-md", "warn", "CLAUDE.md", "not found");
      return;
    }
    const text = readText(file) ?? "";
    let bad = false;
    for (const n of this.agNames) {
      const rx = new RegExp(`(^|[^A-Za-z0-9_-])${n.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([^A-Za-z0-9_-]|$)`, "m");
      if (!rx.test(text)) {
        this.emit("claude-md", "warn", "CLAUDE.md", `does not name the agent ${n}`);
        bad = true;
      }
    }
    if (!bad) this.emit("claude-md", "ok", "CLAUDE.md", "");
  }

  /** The ACK files there, in the order of ACK_FILES: the first one counts. */
  ackFiles(): string[] {
    return ACK_FILES.filter((rel) => {
      const p = `${this.dir}/${rel}`;
      try {
        lstatSync(p);
      } catch {
        return false;
      }
      return !isDir(p);
    });
  }

  /**
   * c107: a shared project (the ACK file that counts has the line `Project: shared`) names no
   * machine of the user in its fixed files, CLAUDE.md and the .md and .json files below .claude/
   * (not the ones git does not keep: .local.*, settings.local.json, skilletor.local.json,
   * skilletor.lock.json). One warn per file at its first line naming a home path, a host of this
   * machine or ~/.ssh/config, or a private IPv4 address; none: one ok line. No line at all for
   * any other project.
   */
  checkShared(): void {
    const counts = this.ackFiles()[0];
    if (counts === undefined) return;
    const p = `${this.dir}/${counts}`;
    const text = isFile(p) && readable(p) ? readText(p) : null;
    if (text === null || !lines(text).some((l) => SHARED_LINE.test(l.replace(/\r$/, "")))) return;
    const homes = [this.env["HOME"], this.env["USERPROFILE"]].flatMap((h) => homePattern(h ?? "") ?? []);
    // the whole home: no character that continues a path before it (so /srv/home/jane is
    // another folder) unless that is the start of a file URL (file:///C:/Users/jane) or the
    // letter of an escaped line break or tab (`\n/home/jane` in JSON, c132), none that continues
    // the last name after it
    const home = homes.length === 0 ? null : new RegExp(`(?:(?<![\\p{L}\\p{N}_.\\/\\\\-])|(?<=file:\\/+|\\\\[nrt]))(?:${homes.join("|")})(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}_-])`, process.platform === "win32" ? "iu" : "u");
    const machine = this.hostname ?? osHostname();
    const names = [...new Set([machine, machine.split(".")[0]!, ...sshConfigNames(this.home)].map((h) => h.toLowerCase()))].filter(machineName);
    const hosts = names.map((h) => new RegExp(`(?<![A-Za-z0-9_.-])${escapeRx(h)}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])`, "i"));
    const ls = this.gitTop === "" ? null : this.git(this.dir, "ls-files", "-z", "-co", "--exclude-standard", "--", ".claude");
    const files = fixedFiles(this.dir, ls?.ok ? ls.out.split("\0").filter((r) => r !== "") : null);
    let hit = false;
    for (const rel of files) {
      const f = `${this.dir}/${rel}`;
      const body = isFile(f) && readable(f) ? readText(f) : null;
      if (body === null) continue;
      const all = lines(body);
      for (let i = 0; i < all.length; i++) {
        const line = all[i]!.replace(/\r$/, "");
        let what = "";
        let m: RegExpExecArray | null;
        let ip: string | null;
        if (home?.test(line)) what = "a home path";
        else if ((m = hosts.map((rx) => rx.exec(line)).find((x) => x !== null) ?? null)) what = `the host ${m[0]}`;
        else if ((ip = privateIp(line)) !== null) what = `the address ${ip}`;
        if (what === "") continue;
        this.emit("shared", "warn", rel, `line ${i + 1} names ${what}, and a shared project's fixed files name no machine of yours. Move it to .claude/rules/.local.<name>.md, which git does not keep.`);
        hit = true;
        break;
      }
    }
    if (!hit) this.emit("shared", "ok", counts, "");
  }

  /**
   * The ACK file: the setup's decisions for this project (agents, what was left out and why,
   * locked folders, preferences), read by the kit's commands only. The first of ACK_FILES
   * counts. One line: which one counts, the others there, a line that looks like a key.
   */
  checkAck(): void {
    const there = this.ackFiles();
    if (there.length === 0) {
      this.emit("ack", "warn", ".ack.md", "no ACK file (ack.md, .ack.md or .claude/ack.md): /agent-setup writes .ack.md with this project's decisions.");
      return;
    }
    const counts = there[0]!;
    const notes: string[] = [];
    let status = "ok";
    for (const rel of there) {
      const p = `${this.dir}/${rel}`;
      const text = isFile(p) && readable(p) ? readText(p) : null;
      if (text === null) {
        if (rel === counts) {
          this.emit("ack", "missing", rel, "cannot be read: check its permissions, then run ack-team check again.");
          return;
        }
        continue;
      }
      const n = lines(text).findIndex((l) => keyOnLine(l.replace(/\r$/, "")));
      if (n >= 0 && notes.length === 0) {
        notes.push(`line ${n + 1} of ${rel} looks like a key: take it out of the file; if the file was shared or committed, replace the key at its provider.`);
        status = "warn";
      }
    }
    if (there.length > 1) {
      notes.push(`counts, as the first of ack.md, .ack.md and .claude/ack.md; also there: ${there.slice(1).join(", ")}. Ask the user which one holds the decisions, then merge or remove the others.`);
      status = "warn";
    }
    // "x.; y" reads badly: the key note ends in a full stop, the next one follows after a semicolon
    this.emit("ack", status, counts, notes.map((t, i) => (i < notes.length - 1 ? t.replace(/\.$/, "") : t)).join("; "));
  }

  checkGit(): void {
    if (this.gitTop === "") {
      const refused = this.hasGit() ? gitRefused(this.dir, this.env) : null;
      if (refused) this.emit("git", "missing", ".", `git cannot read the repository: ${refused.reason}`);
      else this.emit("git", "missing", ".", "not a git repository");
    } else if (this.git(this.dir, "remote").out === "") {
      this.emit("git", "warn", ".", "no remote: the history exists only on this machine");
    } else {
      this.emit("git", "ok", ".", "");
    }
  }

  // ---- ownership

  /** `_owner_agents`: declared agent names below the selected directory. */
  loadOwnerAgents(): void {
    this.ownerAgents = [];
    const root = `${this.dir}/.claude/agents`;
    if (!isDir(root)) return;
    for (const f of findMd(root, "file-or-link")) {
      if (!isFile(f)) continue;
      const a = parseAgent(f);
      if (a.fm && a.hasName && a.name !== "") this.ownerAgents.push(a.name);
    }
  }

  ownerKnown(name: string): boolean {
    return name === "main" || this.ownerAgents.includes(name);
  }

  /** `_owner_rule_path`: a rule path as { path, directory }, or null. */
  ruleSpelling(input: string): { path: string; directory: boolean } | null {
    let path = input;
    if (path === "" || path.includes(TAB) || path.includes("\n") || path.includes("\r") || path.startsWith("/") || DRIVE.test(path)) return null;
    let directory = false;
    if (path.endsWith("/")) {
      directory = true;
      path = path.slice(0, -1);
    }
    if (path === "" || path.includes("\\")) return null;
    const c = collapsePath(path);
    if (c === null || c === "" || DRIVE.test(c)) return null;
    return { path: c, directory };
  }

  /** `_owner_input_path`: a requested path below the selected directory, or null. */
  inputPath(input: string): string | null {
    if (input.includes(TAB) || input.includes("\n") || input.includes("\r")) return null;
    const path = slashes(input);
    if (path === "" || path.startsWith("/") || DRIVE.test(path)) return null;
    const c = collapsePath(path);
    if (c === null || c === "" || DRIVE.test(c)) return null;
    return c;
  }

  /** `_owner_read_map`: false (and `mapError`) when the map is missing or invalid. */
  readMap(): boolean {
    const map = `${this.dir}/OWNERS`;
    this.rulePaths = [];
    this.ruleDirs = [];
    this.ruleOwners = [];
    this.mapError = "";
    if (!isFile(map) || !readable(map)) {
      this.mapError = "is missing or unreadable";
      return false;
    }
    this.loadOwnerAgents();
    for (const raw of lines(readText(map) ?? "")) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      const trimmed = trim(line);
      if (trimmed === "" || trimmed.startsWith("#")) continue;
      const tab = line.indexOf(TAB);
      if (tab < 0) {
        this.mapError = "has a malformed row";
        return false;
      }
      const path = line.slice(0, tab);
      const owner = line.slice(tab + 1);
      if (owner === "" || owner.includes(TAB) || owner.includes("\n") || owner.includes("\r")) {
        this.mapError = "has a malformed row";
        return false;
      }
      const rule = this.ruleSpelling(path);
      if (rule === null) {
        this.mapError = "has a path outside the selected directory or not using forward slashes";
        return false;
      }
      if (!this.ownerKnown(owner)) {
        this.mapError = "names an owner that is neither main nor a declared agent";
        return false;
      }
      for (let i = 0; i < this.rulePaths.length; i++) {
        if (this.rulePaths[i] === rule.path && this.ruleDirs[i] === rule.directory) {
          this.mapError = "has a duplicate normalized path";
          return false;
        }
      }
      this.rulePaths.push(rule.path);
      this.ruleDirs.push(rule.directory);
      this.ruleOwners.push(owner);
    }
    return true;
  }

  /** `_owner_for`: exact rules win; otherwise the longest directory prefix wins. */
  ownerFor(path: string): string | null {
    for (let i = 0; i < this.rulePaths.length; i++) {
      if (!this.ruleDirs[i] && this.rulePaths[i] === path) return this.ruleOwners[i]!;
    }
    let found: string | null = null;
    let longest = -1;
    for (let i = 0; i < this.rulePaths.length; i++) {
      if (!this.ruleDirs[i]) continue;
      const rule = this.rulePaths[i]!;
      if (path.length <= rule.length || !path.startsWith(rule) || path[rule.length] !== "/") continue;
      if (rule.length > longest) {
        found = this.ruleOwners[i]!;
        longest = rule.length;
      }
    }
    return found;
  }

  checkOwners(): void {
    const p = `${this.dir}/OWNERS`;
    if (!existsSync(p) && !isLink(p)) {
      this.emit("owners", "warn", "OWNERS", "no OWNERS map: no path has a recorded write owner");
    } else if (this.readMap()) {
      this.emit("owners", "ok", "OWNERS", "");
    } else {
      this.emit("owners", "missing", "OWNERS", `The OWNERS map ${this.mapError}. Correct the map and run ack-team check again.`);
    }
  }

  // ---- areas

  /** `_areas_hub`: a committed rules file starts with an <!-- ack: ... --> header holding shape=hub. */
  areasHub(): boolean {
    if (this.gitTop === "") return false;
    const ls = this.git(this.dir, "-c", "core.quotePath=false", "ls-tree", "-r", "--name-only", "HEAD", "--", ".claude/rules");
    for (const f of lines(ls.out)) {
      if (!f.endsWith(".md")) continue;
      if (f.slice(f.lastIndexOf("/") + 1).startsWith(".local.")) continue;
      const path = `${this.dir}/${f}`;
      if (!isFile(path)) continue;
      const text = readText(path);
      if (text === null) continue;
      let line = text.split("\n")[0]!;
      if (text === "") continue;
      if (line.endsWith("\r")) line = line.slice(0, -1);
      line = trim(line.replace(/^﻿/, ""));
      if (!(line.startsWith("<!-- ack:") && line.endsWith("-->") && line.length >= 12)) continue;
      const inner = line.slice("<!-- ack:".length, -"-->".length);
      if (/[ \t]shape=hub[ \t]/.test(` ${inner} `)) return true;
    }
    return false;
  }

  areasBad(text: string): void {
    this.emit("areas", "missing", "AREAS", `${text} Rows are folder<TAB>kind<TAB>board; correct the table and run ack-team check again.`);
  }

  /**
   * The folder an AREAS field names: `~/...` below HOME, or absolute (a drive form `C:/x` on
   * Windows only, where `/c/x` is read as that), without a trailing slash; null otherwise.
   */
  areaPath(f: string): string | null {
    let path = driveForm(slashes(f));
    if (path.startsWith("~/") && path.length > 2) path = driveForm(`${this.home}/${path.slice(2)}`);
    else if (!((path.startsWith("/") && path.length > 1) || (process.platform === "win32" && /^[A-Za-z]:\/./.test(path)))) return null;
    return path.endsWith("/") ? path.slice(0, -1) : path;
  }

  /**
   * The name two rows of one folder share, however they write it (`..`, a link, the case on
   * macOS and Windows): its physical path; a folder that is not there keeps the path as written.
   */
  areaKey(path: string): string {
    const phys = physDir(path, this.env);
    if (phys === null) return path;
    return process.platform === "darwin" || process.platform === "win32" ? phys.toLowerCase() : phys;
  }

  /**
   * `_areas_read`: rows as { shown, path, board }; null after the one line for a malformed table.
   * `bad` prints that line; another admin's table is read with a silent one.
   */
  areasRead(table: string, bad = (text: string) => this.areasBad(text)): { shown: string; path: string; board: string }[] | null {
    const rows: { shown: string; path: string; board: string }[] = [];
    const keys: string[] = [];
    let n = 0;
    for (const raw of lines(readText(table) ?? "")) {
      n++;
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      const t = trim(line);
      if (t === "" || t.startsWith("#")) continue;
      const fields = line.split(TAB);
      // a tab at the end of a three-field row starts no fourth field
      if (fields.length === 4 && trim(fields[3]!) === "") fields.pop();
      // a fourth field marks an area with customer data: `private`, the only word allowed there
      if (fields.length > 4) {
        bad(`Line ${n} of AREAS has more than four fields (the fourth is private or absent).`);
        return null;
      }
      if (fields.length === 4 && trim(fields[3]!) !== "private") {
        bad(`Line ${n} of AREAS has a fourth field other than private, the only word allowed there.`);
        return null;
      }
      if (fields.length < 3) {
        bad(`Line ${n} of AREAS has fewer than three fields.`);
        return null;
      }
      const f = trim(fields[0]!);
      const kind = trim(fields[1]!);
      const board = trim(fields[2]!);
      const path = this.areaPath(f);
      if (path === null) {
        bad(`Line ${n} of AREAS names a folder that is neither absolute nor below ~/.`);
        return null;
      }
      if (!/^[a-z][a-z-]*$/.test(kind)) {
        bad(`Line ${n} of AREAS has a kind that is not one lowercase word.`);
        return null;
      }
      if (board !== "file" && board !== "karr") {
        bad(`Line ${n} of AREAS names the board '${board}', which is neither file nor karr.`);
        return null;
      }
      const key = this.areaKey(path);
      if (keys.includes(key)) {
        bad(`Line ${n} of AREAS names a folder that an earlier row names already.`);
        return null;
      }
      keys.push(key);
      rows.push({ shown: f, path, board });
    }
    return rows;
  }

  /** `_area_row` */
  areaRow(s: string, p: string, board: string): void {
    const fix = "Build the area's team there, or correct its row in AREAS.";
    if (!isDir(p)) {
      this.emit("areas", "missing", s, `The folder does not exist. ${fix}`);
      return;
    }
    const top = this.git(p, "rev-parse", "--show-toplevel").out;
    if (top === "") {
      this.emit("areas", "missing", s, `The folder is no git repository. ${fix}`);
      return;
    }
    if (!sameDir(top, p, this.env)) {
      this.emit("areas", "missing", s, "The folder lies inside another repository instead of being the top of its own. Give the area a repository of its own, or correct its row in AREAS.");
      return;
    }
    let hit = false;
    try {
      hit = readdirSync(`${p}/.claude/agents`).some((n) => n.endsWith(".md") && n !== ".md" && !n.startsWith(".") && existsSync(`${p}/.claude/agents/${n}`));
    } catch {
      hit = false;
    }
    if (!hit) {
      this.emit("areas", "missing", s, `The folder has no agent file (*.md) in .claude/agents/. ${fix}`);
      return;
    }
    if (board === "file") {
      if (!isFile(`${p}/BOARD.md`)) {
        this.emit("areas", "missing", s, "The row names the board file, but the folder has no BOARD.md. Start the area's board there, or correct the board word in AREAS.");
        return;
      }
    } else if (this.git(p, "for-each-ref", "--count=1", "refs/karr").out === "") {
      this.emit("areas", "missing", s, "The row names the board karr, but the folder has no karr refs (refs/karr/*). Start the area's board there, or correct the board word in AREAS.");
      return;
    }
    const other = this.otherAdmin(p);
    if (other !== "") {
      this.emit("areas", "warn", s, `The area's .local.admin.md names the admin in ${other}, whose AREAS lists the area too; an area has one admin. Remove this row here, or move the area: take its row out of that admin's AREAS and point its .local.admin.md at this admin.`);
      return;
    }
    this.emit("areas", "ok", s, "");
  }

  /**
   * One area, one home admin: the folder the area's .claude/rules/.local.admin.md names (its
   * first `backticked` folder), as written there, when that is another admin whose AREAS lists
   * the area too; "" otherwise. That admin's table is read silently: its faults are its own check's.
   */
  otherAdmin(p: string): string {
    const md = `${p}/.claude/rules/.local.admin.md`;
    if (!isFile(md)) return "";
    const ref = /`([^`\r\n]+)`/.exec(readText(md) ?? "")?.[1] ?? "";
    const y = this.areaPath(ref);
    if (y === null || sameDir(y, this.gitTop || this.dir, this.env) || !isFile(`${y}/AREAS`)) return "";
    const rows = this.areasRead(`${y}/AREAS`, () => {});
    return rows?.some((r) => sameDir(r.path, p, this.env)) ? ref : "";
  }

  checkAreas(): void {
    const table = `${this.gitTop || this.dir}/AREAS`;
    if (!existsSync(table) && !isLink(table)) {
      if (!this.areasHub()) return;
      this.emit("areas", "missing", "AREAS", "The rules say shape=hub, but there is no AREAS file at the top of this folder. Write AREAS with one row per area (folder, kind and board, separated by tabs), or correct the shape in the rules.");
      return;
    }
    if (!isFile(table) || !readable(table)) {
      this.emit("areas", "missing", "AREAS", "AREAS is no readable file. Make it a file with one row per area and run ack-team check again.");
      return;
    }
    const rows = this.areasRead(table);
    if (rows === null) return;
    if (rows.length === 0) {
      this.emit("areas", "warn", "AREAS", "AREAS has no row yet. Add one row per area: its folder, kind and board, separated by tabs.");
      return;
    }
    for (const r of rows) this.areaRow(r.shown, r.path, r.board);
  }

  // ---- commands

  /** `DIR="$(CDPATH= cd -- "$d" && pwd)"`, one trailing slash removed; null when it is no folder. */
  resolveDir(d: string): string | null {
    const abs = absDir(d === "" ? "." : d, this.env);
    if (abs === null) return null;
    try {
      accessSync(abs, constants.X_OK);
    } catch {
      return null;
    }
    const dir = slashes(abs);
    return dir.endsWith("/") ? dir.slice(0, -1) : dir;
  }

  cmdOwner(args: string[]): number {
    let directory = ".";
    let directorySet = false;
    let i = 0;
    while (i < args.length) {
      const a = args[i]!;
      if (a === "--dir") {
        if (directorySet) this.usageErr("owner takes --dir only once.");
        if (args.length - i < 2) this.usageErr("--dir needs a directory.");
        directory = args[i + 1]!;
        directorySet = true;
        i += 2;
      } else if (a === "--") {
        i++;
        break;
      } else if (a === "-h" || a === "--help") {
        this.help();
        return 0;
      } else if (a.startsWith("-")) {
        this.usageErr(`unknown option '${a}'.`);
      } else break;
    }
    const files = args.slice(i);
    if (files.length === 0) this.usageErr("owner needs at least one file.");
    const dir = this.resolveDir(directory);
    if (dir === null || dir === "") this.fail(2, `'${directory}' is not a directory.`, "pass the directory that contains OWNERS.");
    this.dir = dir;
    if (!this.readMap()) {
      this.emit("owner", "missing", "OWNERS", `The OWNERS map ${this.mapError}. Correct the map and run ack-team owner again.`);
      return this.rc;
    }
    for (const file of files) {
      const path = this.inputPath(file);
      if (path === null) {
        const shown = file.replaceAll(TAB, " ").replaceAll("\r", " ").replaceAll("\n", " ");
        this.emit("owner", "missing", shown, "The requested path is outside the selected directory or contains a tab or newline. Use a relative file path below the selected directory.");
        continue;
      }
      const owner = this.ownerFor(path);
      if (owner !== null) this.emit("owner", "ok", path, owner);
      else this.emit("owner", "missing", path, "No owner is mapped for this path. Add an exact or directory rule to OWNERS.");
    }
    return this.rc;
  }

  cmdCheck(args: string[]): number {
    if (args.length > 1) this.usageErr("check takes at most one directory.");
    const arg = args[0] ?? "";
    if (arg.startsWith("-")) this.usageErr(`unknown option '${arg}'.`);
    const dir = this.resolveDir(arg);
    if (dir === null || dir === "") this.fail(2, `'${arg === "" ? "." : arg}' is not a directory.`, "pass the repository that holds the team.");
    this.dir = dir;
    this.gitTop = this.hasGit() ? this.git(dir, "rev-parse", "--show-toplevel").out : "";
    this.scanAgents();
    this.checkAgents();
    this.checkSettings();
    this.checkReadonly();
    this.checkLeaf();
    this.checkGuard();
    this.checkRules();
    this.checkBoard();
    this.checkClaudeMd();
    this.checkAck();
    this.checkShared();
    this.checkGit();
    this.checkOwners();
    this.checkAreas();
    return this.rc;
  }

  main(args: string[]): number {
    if (args.length === 0) this.usageErr("missing subcommand.");
    const sub = args[0]!;
    const rest = args.slice(1);
    switch (sub) {
      case "check":
        return this.cmdCheck(rest);
      case "owner":
        return this.cmdOwner(rest);
      case "-h":
      case "--help":
      case "help":
        this.help();
        return 0;
      default:
        return this.usageErr(`unknown subcommand '${sub}'.`);
    }
  }
}

/** The entries of DIR the shell glob `DIR/*` yields: no dotfiles. */
function globDirs(dir: string): string[] {
  try {
    return readdirSync(dir).filter((n) => !n.startsWith(".")).sort();
  } catch {
    return [];
  }
}

/** `ack team ARGS`: returns the exit code. */
export function runTeam(args: string[], env: Env = process.env, io: TeamIo = stdio(), shareDir?: string, hostname?: string): number {
  const team = new Team(env, io, slashes(env["ACK_TEAM_SELF"] || "ack-team"), shareDir, hostname);
  try {
    return team.main(args);
  } catch (e) {
    if (e instanceof Exit) return e.code;
    throw e;
  }
}

function stdio(): TeamIo {
  const write = (fd: number, text: string): void => {
    const buf = Buffer.from(text);
    let off = 0;
    while (off < buf.length) {
      try {
        off += writeSync(fd, buf, off);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EAGAIN") throw e;
      }
    }
  };
  return { out: (t) => write(1, t), err: (t) => write(2, t) };
}
