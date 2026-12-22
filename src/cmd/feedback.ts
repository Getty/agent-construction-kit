// ack-feedback: put a redacted export of the Claude Code sessions that ran a command of the kit
// into one file in the home folder, for the user to look at and pass on. The header of
// bin/ack-feedback is the contract. Reads only; writes only that file; sends nothing.
import { spawnSync } from "node:child_process";
import { closeSync, fchmodSync, existsSync, openSync, readdirSync, readFileSync, realpathSync, statSync, writeSync } from "node:fs";
import { isIPv6 } from "node:net";
import * as os from "node:os";
import { basename, join } from "node:path";
import { gitEnv, homeOf, stripUrl, type Env } from "../lib/index.ts";
import { doctor } from "./doctor.ts";
import { sshHosts } from "./signals.ts";
import { stdio } from "./sysio.ts";

const USAGE = "usage: ack-feedback list | write [--no-hosts] [--max-kb N] [SESSION...]";
const KIT_COMMANDS = /^(?:agent-construction-kit:)?(agent-setup|agent-machine|agent-tune)$/;
const KIT_NAMES = ["agent-setup", "agent-machine", "agent-tune"];
const DEFAULT_KB = 2048;
const MIN_KB = 16; // the header (versions, ack-doctor lines) always goes in whole, so the limit has a floor

export interface FeedbackIo {
  out(text: string): void;
  err(text: string): void;
}

export interface FeedbackOpts {
  /** The plugin's folder. */
  root: string;
  /** The ack-doctor lines for the header; tests replace the real run. */
  doctorText?: () => Promise<string>;
  /** This machine's name, hidden with the host names. */
  hostname?: string;
  now?: () => Date;
}

// ------------------------------------------------------------------ redaction

export interface RedactorOpts {
  home: string;
  user: string;
  /** Also hide host names and IP addresses. */
  hosts: boolean;
  hostNames: string[];
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The kinds of hidden pieces. While the Redactor works, each piece is one private-use character (a mark),
 * so a later rule sees no letters in it and a <hidden:x> already in a session is told apart; finish()
 * writes the marks out and counts them, after the text was cut to its length.
 */
const KINDS = ["private-key", "url-credentials", "token", "jwt", "secret", "email", "home", "user", "host", "ip"] as const;
type Kind = (typeof KINDS)[number];
const MARK_BASE = 0xe100;
const mark = (k: Kind): string => String.fromCharCode(MARK_BASE + KINDS.indexOf(k));
const MARKS = /[-]/g;
const HAS_MARK = /[-]/;

/**
 * The words that make a name a secret's name, in any case and anywhere in it: OPENAI_API_KEY_2, xAuthToken,
 * DB_PWD, psk (wpa_supplicant), rocommunity (snmpd). session only in part (see secretName).
 */
const WORDS = "key|token|secret|pass|pwd|auth|credential|cookie|session|private|psk|community";
const SECRET_WORD = new RegExp(WORDS, "i");
const OTHER_WORD = new RegExp(WORDS.replace("|session", ""), "i");
/** A name with a SECRET_WORD in it, for the rules that read NAME VALUE: the name is found first, so no word before it eats it. */
const NAME_WITH_WORD = String.raw`[\w.-]*?(?:${WORDS})[\w.-]*`;
/**
 * Words that only contain one of them (author, keyboard, bypass, passed, the hooks SessionStart and
 * SessionEnd), PWD, OLDPWD (the working folder), the program wpa_passphrase (its next word is the network).
 */
const BENIGN_WORD =
  /author(?!i[sz]ation)|key(?:board|stroke|word|frame|binding|map|pad|note)|hotkey|monkey|donkey|turkey|whiskey|jockey|hockey|passthrough|passive|compass|bypass|passage|passenger|pass(?:ed|es|ing|iert|end|en|t)(?![a-z])|session(?:start|end)|tokeniz[a-z]*|^(?:old)?pwd$|^wpa_passphrase$/gi;
/** A file name (session.rs:42: in compiler output) is no variable. */
const FILE_EXT = /\.(?:rs|ts|tsx|js|jsx|mjs|cjs|py|go|rb|pl|pm|t|md|json|ya?ml|toml|sh|c|h|cc|cpp|hpp|java|kt|swift|cs|php|txt|log|lock|html|css)$/i;

/**
 * A name of a variable, field, header or flag whose value is hidden: one with a SECRET_WORD in it. A name
 * whose only such word is session counts as a session id's name (session_id, JSESSIONID, x-session-id), not
 * as the word itself (the hub session: x), another compound (session-start) or inside a camelCase name
 * (sessionId, originSessionId, totalSessions).
 */
export function secretName(name: string): boolean {
  const n = name.replace(/^-+/, "").replace(BENIGN_WORD, "");
  if (FILE_EXT.test(name) || !SECRET_WORD.test(n)) return false;
  if (OTHER_WORD.test(n.replace(/session/gi, ""))) return true;
  return /(?:^|[^A-Za-z]|j)session[_-]?id$/i.test(n) && !/[a-z0-9]Session|session[A-Z]/.test(n);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A value next to a secret's name that is no secret all the same: a placeholder (placeholderValue), a UUID
 * after a name of a session only (a session id), a message after the shell test helper pass ("pass "it
 * works""). Python's key= with a function (key=len, key=lambda ...) is a rule of pairs.
 */
function keepValue(name: string, v: string): boolean {
  if (placeholderValue(v)) return true;
  const n = name.replace(/^-+/, "").replace(/^\\?["']|\\?["']$/g, "");
  const u = v.trim().replace(/[,;]$/, "").replace(/^\\?["'`]|\\?["'`]$/g, "");
  if (!OTHER_WORD.test(n.replace(/session/gi, "").replace(BENIGN_WORD, "")) && UUID.test(u)) return true;
  return /^pass$/i.test(n) && /\s/.test(u.trim());
}

/** A flag whose next word is a secret (--password X, --api-key X); not one that names a file, a mode or nothing. */
function flagSecret(flag: string): boolean {
  if (!/^--?[A-Za-z]/.test(flag) || /^--?no-/i.test(flag)) return false;
  return secretName(flag) && !/(?:stdin|file|path|dir|env|var|type|mode|cmd|command|helper|url|name|method|id|private|public)$/i.test(flag);
}

/** Headers with a rule of their own, which keeps the scheme word (Bearer, Basic). */
const HEADER_NAME = /^(?:Proxy-)?Authorization$|^(?:Set-)?Cookie$/i;

/**
 * A value that is no secret: a reference to a variable ($X, ${X}, $(...), %X%, {{x}}, process.env.X, or the
 * bare name of another secret's variable, KEY_VAR=DEEPSEEK_API_KEY), a placeholder (<...>), a mask, a flag
 * word (true, 0, 1). In single quotes $ and % are literal, so '$x' is a value (shell, YAML, SQL).
 */
function placeholderValue(raw: string): boolean {
  const v = raw.trim().replace(/[,;]$/, "");
  if (v.includes("<hidden:") || HAS_MARK.test(v)) return true;
  const single = /^\\?'/.test(v);
  const u = v.replace(/^\\?["'`]|\\?["'`]$/g, "").trim();
  if (u === "" || /^<[^<>\n]*>$/.test(u) || /^\*+$/.test(u) || /^(?:value|\.\.\.|…)$/i.test(u)) return true;
  if (/^(?:true|false|null|nil|none|undefined|yes|no|on|off|0|1)$/i.test(u)) return true;
  // a type, not a value (key: string, token?: string | null)
  if (/^(?:string|number|boolean|unknown|any|object|never|void|bigint|symbol)(?:\[\])?(?:[ \t]*\|[ \t]*[A-Za-z]+(?:\[\])?)*$/.test(u)) return true;
  if (single) return false;
  return (
    /^\$(?:\{|\(|[A-Za-z_])/.test(u) ||
    /^%[A-Za-z_][\w]*%/.test(u) ||
    /^\{\{[\s\S]*\}\}$/.test(u) ||
    /^(?:process\.env\b|import\.meta\.env\b|os\.environ\b|os\.getenv\(|getenv\(|System\.getenv\(|Deno\.env\b|ENV\[|env\()/.test(u) ||
    (/^[A-Z][A-Z0-9_]*$/.test(u) && /_|^[A-Z]+$/.test(u) && secretName(u) && u.length >= 5)
  );
}

// NAME = / NAME: / "NAME": / NAME => / NAME := / NAME ?= / NAME += ; the value is read on its own
// (valueEnd), so a pair with a harmless name never swallows the pair after it (note: SOME_TOKEN=x).
const PAIR = /(?<![A-Za-z0-9_.])(\\?["']|)([A-Za-z_][A-Za-z0-9_.-]*)\1([ \t]*(?:=>|:=|\?=|\+=|==?|:(?![:/]))[ \t]*)/g;
const QUOTED = /\\"[^"\n]*?\\"|"(?:[^"\\\n]|\\.)*"?|'[^'\n]*'?|`[^`\n]*`?/y;
const SHELL_VALUE = /(?:[^\s"'`&\\]|\\(?![nrt"']))+/y;
const KEY_BLOCK = "(?:[A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?|OpenVPN Static key V\\d)";
const PRIVATE_KEY_END = `-----END ${KEY_BLOCK}-----`;
const QV = String.raw`"(?:[^"\\\n]|\\.)*"|'[^'\n]*'`;

/**
 * Programs and their flag whose next word is a password, PIN or community string. In a text the value may
 * also be glued to the flag (-pX); 7z and rar take it glued only (7z -p alone asks for it).
 */
const PASSWORD_FLAGS: [prog: string, flag: string][] = [
  ["sshpass|docker[ \\t]+login|podman[ \\t]+login|mongo(?:sh|dump|restore|export|import)?|rdesktop", "-p"],
  ["redis-cli", "-a"],
  ["mosquitto_(?:pub|sub|rr)|ipmitool|zip|unzip", "-P"],
  ["snmp(?!d\\b)\\w*", "-[cAX]"],
];
/** The same for argv arrays in tool inputs, by the program's file name; with no program known, a -p that is no port. */
const ARGV_PASSWORD: [prog: RegExp, flag: RegExp][] = [
  [/^(?:mysql\w*|mariadb\w*|sshpass|docker|podman|mongo\w*|rdesktop)$/, /^-p$/],
  [/^redis-cli$/, /^-a$/],
  [/^(?:mosquitto_\w+|ipmitool|zip|unzip)$/, /^-P$/],
  [/^snmp(?!d$)\w*$/, /^-[cAX]$/],
];
const SHORT_PASSWORD = (prog: string, flag: string, v: string): boolean =>
  ARGV_PASSWORD.some(([p, f]) => p.test(prog) && f.test(flag)) || (flag === "-p" && (prog === "" || prog.startsWith("-")) && !/^\d+$/.test(v));

/** The password of htpasswd -b FILE USER PW (htpasswd -nb USER PW), mosquitto_passwd -b FILE USER PW. */
function batchPassword(args: string): string | null {
  const tok = args.split(/([ \t]+)/);
  const flags = tok.filter((t) => /^-[A-Za-z]+$/.test(t)).join("");
  if (!flags.includes("b")) return null;
  const at = flags.includes("n") ? 1 : 2;
  let n = 0;
  for (let i = 0; i < tok.length; i++) {
    const t = tok[i]!;
    if (t === "" || /^[ \t]+$/.test(t) || /^-[A-Za-z]+$/.test(t)) continue;
    if (/^[<>]/.test(t)) return null;
    if (n++ === at) {
      if (placeholderValue(t)) return null;
      tok[i] = mark("secret");
      return tok.join("");
    }
  }
  return null;
}

/** A token hidden without a name next to it (see keyLike); a path, URL or dotted name is looked at part by part. */
const TOKENISH = /(?:(?<=\\[nrt])|(?<![A-Za-z0-9_.+/\\-]))[A-Za-z0-9_.+/-]{24,}={0,2}(?![A-Za-z0-9_.+/=-])/g; // also after \n in JSON text
/**
 * Ids and public data that look like keys: Claude's tool, message and request ids, OpenAI call ids,
 * claude.ai session links, GitHub node ids, the body of an ssh public key, a package lock's integrity hash.
 */
const NOT_A_KEY = /^(?:(?:srv)?toolu_|msg_|req_|call_|session_01|MDEw|[A-Z]{1,3}_kw|AAAA[BCE][0-9A-Za-z]NzaC1|sha(?:1|256|384|512)-)/;

/** A line break, also as JSON writes it (\\n, \\r\\n). */
const NL = String.raw`(?:\\r)?(?:\\n|\r?\n)`;
const PGP_BEGIN = "-----BEGIN PGP PUBLIC KEY BLOCK-----";
/**
 * Public data the catch-all leaves alone: the base64 lines of an armored PGP public key (BEGIN line, armor
 * headers, base64 lines, checksum, END line; also with JSON's \\n), an ssh public key line, a data: URI of
 * an image or a font. The armor headers (group 1) are looked at all the same, and so is a line that is no
 * base64, with or without an END line after it. Private key blocks are hidden before, by their own rule.
 */
const PUBLIC_DATA = new RegExp(
  [
    `${PGP_BEGIN}((?:${NL}[A-Za-z][A-Za-z-]*:[^\\r\\n\\\\]*)*)(?:${NL})?(?:${NL}[ \\t]*[A-Za-z0-9+/]+={0,2}(?=[ \\t]*(?:\\\\[rn]|[\\r\\n]|$)))+` +
      `(?:${NL}[ \\t]*=[A-Za-z0-9+/]{4})?(?:${NL}[ \\t]*-----END PGP PUBLIC KEY BLOCK-----)?`,
    String.raw`\b(?:ssh-(?:ed25519|rsa|dss)|ecdsa-sha2-nistp(?:256|384|521)|sk-(?:ssh-ed25519|ecdsa-sha2-nistp256)@openssh\.com)[ \t]+AAAA[A-Za-z0-9+/]+={0,3}`,
    String.raw`\bdata:(?:image|font)\/[\w.+%-]+(?:;[\w.+%-]+=[\w.+%-]+)*;base64,[A-Za-z0-9+/=%]+`,
  ].join("|"),
  "g",
);

/** Mostly words: camelCase names and glued prose (cacheCreationInputTokens), not a random key. */
const wordy = (t: string): boolean => (t.match(/[a-z]{4,}/g) ?? []).join("").length >= 0.7 * t.length;
const mixed = (t: string): boolean => /[A-Z]/.test(t) && /[a-z]/.test(t) && /\d/.test(t);

/**
 * A key without a name: 24 or more characters mixing upper case, lower case and digits. Not hex
 * (commit ids, hashes), not an id of NOT_A_KEY, not words; joined by - or _, not when every piece is
 * short, plain or hex (rollout-2026-11-25T17-04-12-01a2..., fixtures-Linux-X64-<hash>).
 */
function keyLike(t: string): boolean {
  if (t.length < 24 || !mixed(t)) return false;
  if (/^[0-9a-fA-F_-]+$/.test(t) || NOT_A_KEY.test(t)) return false;
  const pieces = t.split(/[-_]+/).filter(Boolean);
  if (pieces.length > 1 && pieces.every((x) => x.length <= 8 || !mixed(x) || /^[0-9a-f]+$/i.test(x) || wordy(x))) return false;
  return !wordy(t);
}

interface LineCtx {
  flow: boolean;
  dq: boolean;
  sq: boolean;
  /** The name stands in a sentence (the hub session: x), not at the start of a line or after { , " */
  prose: boolean;
}

/** Where the line before position at stands: inside brackets, inside a quoted string, in a sentence. */
function lineContext(s: string, at: number): LineCtx {
  const pre = s.slice(s.lastIndexOf("\n", at - 1) + 1, at);
  let depth = 0;
  let dq = false;
  let sq = false;
  for (let i = 0; i < pre.length; i++) {
    const c = pre[i]!;
    if (c === "\\") i++;
    else if (c === '"' && !sq) dq = !dq;
    else if (c === "'" && !dq && !(/[A-Za-z]/.test(pre[i - 1] ?? "") && /[A-Za-z]/.test(pre[i + 1] ?? ""))) sq = !sq;
    else if (!dq && !sq && "{[(".includes(c)) depth++;
    else if (!dq && !sq && "}])".includes(c)) depth = Math.max(0, depth - 1);
  }
  return { flow: depth > 0, dq, sq, prose: /[A-Za-z0-9)][ \t]+$/.test(pre) };
}

/**
 * The end of a value that runs to the end of the line (YAML, INI, headers, Make): within its quotes or
 * brackets; in a sentence, to the end of the sentence.
 */
function lineValueEnd(s: string, from: number, ctx: LineCtx): number {
  let e = from;
  for (; e < s.length; e++) {
    const c = s[e]!;
    if (c === "\n" || c === "\r" || c === "`") break;
    if (ctx.dq && (c === '"' || (c === "\\" && (s[e + 1] === '"' || s[e + 1] === "n")))) break;
    if (ctx.sq && c === "'") break;
    if (ctx.flow && ",}])".includes(c)) break;
    if (ctx.prose && /[.;,]/.test(c) && /\s/.test(s[e + 1] ?? " ")) break;
    if (c === ";" && /[ \t]/.test(s[e + 1] ?? "")) break; // the next statement (key: string; next: number)
  }
  while (e > from && /[\s,;]/.test(s[e - 1]!)) e--;
  return e;
}

/** The end of a YAML block scalar (key: | or key: >-): the lines indented deeper than its key's line. */
function blockEnd(s: string, nameAt: number, end: number): number {
  const lineStart = s.lastIndexOf("\n", nameAt - 1) + 1;
  const indent = /^[ \t]*/.exec(s.slice(lineStart))![0].length;
  let e = end;
  let at = s.indexOf("\n", end);
  while (at >= 0) {
    const next = s.indexOf("\n", at + 1);
    const line = s.slice(at + 1, next < 0 ? s.length : next);
    if (line.trim() !== "" && /^[ \t]*/.exec(line)![0].length <= indent) break;
    if (line.trim() !== "") e = at + 1 + line.replace(/\s+$/, "").length;
    if (next < 0) break;
    at = next;
  }
  return e;
}

const SKIP_USERS = new Set(["root", "admin", "user", "users", "home", "hidden", "host", "ip", "test", "runner", "ubuntu", "debian"]);
/** Logins before a hidden host that name no person (git@, root@, pi@): they stay. */
const GENERIC_LOGINS = new Set([...SKIP_USERS, "git", "pi", "administrator", "guest", "postgres", "www-data"]);

/** Replaces every secret with <hidden:KIND> (the home folder with ~) and counts each kind that is written. */
export class Redactor {
  counts = new Map<string, number>();
  private readonly homeRes: RegExp[];
  private readonly userRe: RegExp | null;
  private hostRe: RegExp | null = null;

  constructor(private readonly o: RedactorOpts) {
    // Windows: any case, and the forms C:/x, C:\x, C:\\x (JSON-escaped), /c/x (Git Bash)
    const win = process.platform === "win32" || /^[A-Za-z]:[\\/]/.test(o.home);
    const forms = new Set<string>();
    const add = (h: string) => {
      if (h.length < 2) return;
      const slash = h.replaceAll("\\", "/");
      forms.add(h);
      forms.add(slash);
      forms.add(slash.replaceAll("/", "\\"));
      forms.add(slash.replaceAll("/", "\\\\"));
      const drive = /^([A-Za-z]):\//.exec(slash);
      if (drive) forms.add(`/${drive[1]!.toLowerCase()}/${slash.slice(3)}`);
    };
    add(o.home);
    try {
      add(realpathSync(o.home));
    } catch {
      // the home folder as given
    }
    const flags = win ? "gi" : "g";
    this.homeRes = [...forms].sort((a, b) => b.length - a.length).map((h) => new RegExp(`${esc(h)}(?![A-Za-z0-9_.-])`, flags));
    // the 8.3 short name Windows puts into TEMP when the user's folder name is long or has a space
    this.homeRes.push(/(?<![A-Za-z0-9])[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/)[^\\/\s~"'<>]{1,6}~\d(?![A-Za-z0-9])/gi);
    const u = o.user;
    this.userRe = u.length >= 3 && !SKIP_USERS.has(u.toLowerCase()) ? new RegExp(`(?:(?<=\\\\[nrt])|(?<![A-Za-z0-9_]))${esc(u)}(?![A-Za-z0-9_])`, flags) : null;
    this.setHosts(o.hostNames);
  }

  setHosts(names: string[]): void {
    // whole names only (not in nas-backup or replace_nas); never a common word or a service
    const list = [...new Set(names.filter((n) => n.length >= 2 && !publicHostName(n)))].sort((a, b) => b.length - a.length);
    this.hostRe = list.length ? new RegExp(`(?:(?<=\\\\[nrt])|(?<![A-Za-z0-9_.-]))(?:${list.map(esc).join("|")})(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`, "gi") : null;
  }

  snapshot(): Map<string, number> {
    return new Map(this.counts);
  }

  restore(m: Map<string, number>): void {
    this.counts = new Map(m);
  }

  /**
   * The final text of raw() or rawInput(), cut or not: each mark as <hidden:KIND> (the home folder as ~),
   * counted unless count is false; so the counts hold what is written, not what a cut left out.
   */
  finish(s: string, count = true): string {
    return s.replace(MARKS, (c) => {
      const k = KINDS[c.charCodeAt(0) - MARK_BASE];
      if (k === undefined) return "�";
      if (count) this.counts.set(k, (this.counts.get(k) ?? 0) + 1);
      return k === "home" ? "~" : `<hidden:${k}>`;
    });
  }

  /** A text redacted and finished: what the file gets when nothing of it is cut. */
  text(input: string): string {
    return this.finish(this.raw(input));
  }

  /** A tool input redacted and finished (see rawInput). */
  input(v: unknown): string {
    return this.finish(this.rawInput(v));
  }

  /**
   * A tool input as JSON, with marks: each string is redacted on its own and a field with a secret
   * name is hidden whole, with everything below it, before JSON.stringify; a secret inside a JSON
   * string stays visible to the rules. {name: SECRET_NAME, value: x} hides x; in an argv array the
   * word after --password (and a program's flag of PASSWORD_FLAGS) is hidden.
   */
  rawInput(v: unknown): string {
    return JSON.stringify(this.walk(v ?? {}, "", false, ""));
  }

  private walk(v: unknown, key: string, under: boolean, prog: string): unknown {
    const own = key !== "" && secretName(key); // Authorization, Cookie as well: the whole value goes
    const secret = under || own;
    const count = /tokens$/i.test(key); // max_tokens: 8192 is a number of tokens
    if (typeof v === "string") {
      if (secret && !(own ? keepValue(key, v) : placeholderValue(v)) && !(count && /^\d+$/.test(v))) return mark("secret");
      return this.raw(v);
    }
    if (typeof v === "number" && secret && !count) return mark("secret");
    if (Array.isArray(v)) {
      const p = prog || (typeof v[0] === "string" ? programOf(v[0]) : "");
      return v.map((x, i) => {
        const prev = v[i - 1];
        if (typeof x === "string" && typeof prev === "string" && (flagSecret(prev) || SHORT_PASSWORD(p, prev, x)) && !keepValue(prev, x)) return mark("secret");
        return this.walk(x, key, secret, p);
      });
    }
    if (v !== null && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const label = ["name", "key", "Name", "Key"].map((k) => o[k]).find((x) => typeof x === "string") as string | undefined;
      const named = label !== undefined && secretName(label);
      const cmd = ["command", "cmd", "program", "executable"].map((k) => o[k]).find((x) => typeof x === "string") as string | undefined;
      const p = cmd !== undefined ? programOf(cmd) : prog;
      const out: Record<string, unknown> = {};
      for (const [k, x] of Object.entries(o)) out[this.raw(k)] = this.walk(x, k, secret || (named && /^value$/i.test(k)), p);
      return out;
    }
    return v;
  }

  /** Where the value after a NAME and its separator ends, or null when there is none to hide. */
  private valueEnd(s: string, from: number, shell: boolean, nameAt: number): number | null {
    const c = s[from];
    if (c === undefined || c === "\n" || c === "\r" || c === "=" || c === ">") return null;
    QUOTED.lastIndex = from;
    const q = QUOTED.exec(s);
    if (q) return from + q[0].length;
    if ("{[(<".includes(c)) return null;
    if (shell) {
      SHELL_VALUE.lastIndex = from;
      const v = SHELL_VALUE.exec(s);
      if (!v) return null;
      const e = from + v[0].length - (v[0].endsWith(",") ? 1 : 0); // a comma after it ends it ({token: x, page: 2})
      return e > from ? e : null;
    }
    let e = lineValueEnd(s, from, lineContext(s, nameAt));
    if (e <= from) return null;
    if (/^[|>][+-]?\d*$/.test(s.slice(from, e))) e = blockEnd(s, nameAt, e);
    return e;
  }

  /**
   * NAME=VALUE pairs whose name holds a secret, whatever joins them (see PAIR). A value in quotes is
   * hidden with its quotes; a bare one after = with nothing around it (shell, .env, URL query) ends at
   * the next blank; after :, =>, :=, ?=, += or a spaced = (YAML, INI, Perl, Go, Make) at the end of
   * the line, or of the quoted string or the brackets the pair stands in.
   */
  private pairs(s: string): string {
    let out = "";
    let at = 0;
    PAIR.lastIndex = 0;
    for (let m = PAIR.exec(s); m; m = PAIR.exec(s)) {
      const name = m[2]!;
      if (!secretName(name) || HEADER_NAME.test(name)) continue;
      const from = m.index + m[0].length;
      const end = this.valueEnd(s, from, m[3] === "=", m.index);
      if (end === null) continue;
      const v = s.slice(from, end);
      if (keepValue(name, v) || (/tokens$/i.test(name) && /^\d+(?![\w.])/.test(v))) continue; // max_tokens: 8192
      // Python's key= with a function inside brackets: sorted(xs, key=len), key=lambda p: p.name, key=str.lower
      if (name === "key" && m[3]!.trim() === "=" && /^(?:lambda|[A-Za-z_][A-Za-z_.]*(?:\(.*)?)\)*,?$/.test(v) && lineContext(s, m.index).flow) continue;
      out += `${s.slice(at, from)}${mark("secret")}`;
      at = end;
      PAIR.lastIndex = end;
    }
    return out + s.slice(at);
  }

  /**
   * Long tokens without a name (a key pasted into the chat). A path, URL or dotted name is looked at
   * part by part (src/Foo.ts, repos/org/x/runs/1, System.Text.Encoding), base64 (with + or =) whole.
   */
  private tokens(s: string): string {
    let out = "";
    let at = 0;
    for (const m of s.matchAll(PUBLIC_DATA)) {
      // a PGP block's armor headers (Comment: ...) are text like any other
      const pub = m[1] ? `${PGP_BEGIN}${this.tokensIn(m[1])}${m[0].slice(PGP_BEGIN.length + m[1].length)}` : m[0];
      out += this.tokensIn(s.slice(at, m.index)) + pub;
      at = m.index + m[0].length;
    }
    return out + this.tokensIn(s.slice(at));
  }

  private tokensIn(s: string): string {
    return s.replace(TOKENISH, (m) => {
      if (NOT_A_KEY.test(m)) return m;
      // base64 (with + or a closing =) is one token, and so is a long run of the base64 letters with / in
      // it that is no path, none of its parts a plain word or number (an AWS secret key); anything else is
      // looked at part by part
      const b64 = /^[A-Za-z0-9+/]{32,}$/.test(m) && !m.split("/").some((p) => /^(?:[a-z]*|\d+)$/.test(p)) && keyLike(m);
      const whole = (/[+]|=$/.test(m) || b64) && !/^(?:\/|~|\.{1,2}\/)/.test(m);
      return (whole ? [m] : m.split(/([/.])/)).map((p) => (keyLike(p) ? mark("token") : p)).join("");
    });
  }

  /** A text redacted, each hidden piece a mark (see KINDS); finish() makes it the final text. */
  raw(input: string): string {
    let s = input.replace(MARKS, "\uFFFD"); // a private-use character of the text itself is no mark
    const sub = (re: RegExp, rep: (m: string, ...g: string[]) => string | null) => {
      s = s.replace(re, (m: string, ...g: unknown[]) => rep(m, ...(g as string[])) ?? m);
    };
    const hide = (kind: Kind) => (_m: string, pre: string) => `${pre}${mark(kind)}`;
    const whole = (kind: Kind) => () => mark(kind);
    const SECRET = mark("secret");
    const quotedOr = (rest: string) => `("[^"\\n]*"|'[^'\\n]*'|${rest})`;
    const named = (_m: string, pre: string, name: string, v: string) => (secretName(name) && !keepValue(name, v) ? `${pre}${SECRET}` : null);

    // private keys: whole blocks (an unterminated one to the end), a tail without its BEGIN line
    // (a result that starts inside the key: from the start of the text), base64 of a PEM block,
    // the private lines of a PuTTY key file
    sub(new RegExp(`-----BEGIN ${KEY_BLOCK}-----[\\s\\S]*?(?:${PRIVATE_KEY_END}|$)`, "g"), whole("private-key"));
    sub(new RegExp(`^[\\s\\S]*${PRIVATE_KEY_END}`), whole("private-key"));
    sub(/LS0tLS1CRUdJTi[A-Za-z0-9+/=]*/g, whole("private-key"));
    sub(/Private-Lines:[ \t]*\d+[\s\S]*?(?:Private-(?:MAC|Hash):[^\n]*|$)/g, whole("private-key"));
    // credentials in a URL: stripUrl keeps scheme and host, the user and password go
    sub(/\b([A-Za-z][A-Za-z0-9+.-]*):\/\/([^\s/?#"'<>`]*@[^\s/?#"'<>`]*)/g, (_m, scheme, auth) =>
      `${scheme}://${mark("url-credentials")}@${stripUrl(`${scheme}://${auth}`).slice(scheme!.length + 3)}`,
    );
    sub(/(hooks\.slack\.com\/services\/)[A-Za-z0-9/_-]+/g, hide("token"));
    sub(/(discord(?:app)?\.com\/api\/webhooks\/\d+\/)[A-Za-z0-9_-]+/g, hide("token"));
    sub(/\b(bot)\d{5,}:[A-Za-z0-9_-]{30,}/g, hide("token"));
    sub(/([?&](?:sig|signature|key|X-Amz-(?:Signature|Credential|Security-Token))=)[^&\s"'#<>`]+/gi, hide("secret"));
    sub(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, whole("jwt"));
    // HTTP headers (also as a PowerShell hashtable, Authorization = "x"): the rest of the line or of
    // the quoted string; the scheme word stays
    sub(/\b((?:Proxy-)?Authorization|(?:Set-)?Cookie)(\\?["']?)([ \t]*[:=][ \t]*)(?:(\\?["'])((?:(?!\4)[^\n])*)|([^\r\n"'`\;}]+))/gi, (_m, name, q, sep, open, quoted, bare) => {
      const v = (quoted ?? bare ?? "").replace(/\s+$/, "");
      const scheme = /^(?:Bearer|Basic|Token|Digest|Bot|Negotiate)[ \t]+/i.exec(v)?.[0] ?? "";
      const rest = v.slice(scheme.length);
      if (placeholderValue(rest.split(/[ \t]/)[0]!)) return null;
      return `${name}${q}${sep}${open ?? ""}${scheme}${mark("token")}${(quoted ?? bare ?? "").slice(v.length)}`;
    });
    sub(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, hide("token"));
    sub(
      /\b(?:sk-[A-Za-z0-9_-]{16,}|[sr]k_(?:live|test)_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{20,}|xox[a-z]-[A-Za-z0-9-]{10,}|xapp-[A-Za-z0-9-]{10,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|ya29\.[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{36}|(?:fw|gsk|dckr_pat|glsa|shpat|whsec|r8|lsv2_(?:pt|sk))_[A-Za-z0-9_-]{12,}|(?:xai|pplx|nvapi|pypi)-[A-Za-z0-9_-]{16,}|tskey-[A-Za-z0-9-]{10,}|AGE-SECRET-KEY-1[0-9A-Z]{20,}|[0-9a-f]{32}\.[A-Za-z0-9]{8,})/g,
      whole("token"),
    );
    // passwords as arguments of known programs (PASSWORD_FLAGS and the forms of their own), in .netrc
    // and .pgpass, in SQL, piped into chpasswd
    sub(new RegExp(`\\b(mysql(?:dump|admin|sh)?\\b[^\\n;&|]*?[ \\t]-p)${quotedOr(`[^\\s"'-][^\\s"']*`)}`, "g"), hide("secret"));
    for (const [prog, flag] of PASSWORD_FLAGS) {
      const value = new RegExp(`([ \\t]${flag}[ \\t]*)${quotedOr(`[^\\s"'-][^\\s"']*`)}`, "g");
      sub(new RegExp(`\\b(${prog})\\b([^\\n;&|]*)`, "g"), (_m, p, args) => {
        const r = args!.replace(value, (v: string, pre: string, pw: string) => (placeholderValue(pw) ? v : `${pre}${SECRET}`));
        return r === args ? null : `${p}${r}`;
      });
    }
    sub(new RegExp(`\\b((?:7z[az]?|7zz|rar|unrar)\\b[^\\n;&|]*?[ \\t]-p)${quotedOr(`[^\\s"'-][^\\s"']*`)}`, "g"), hide("secret"));
    sub(/\b(htpasswd|mosquitto_passwd)\b([^\n;&|]*)/g, (_m, prog, args) => {
      const r = batchPassword(args!);
      return r === null ? null : `${prog}${r}`;
    });
    sub(new RegExp(`\\b(wpa_passphrase[ \\t]+(?:"[^"\\n]*"|'[^'\\n]*'|[^\\s"']+)[ \\t]+)${quotedOr(`[^\\s"'|;&<>]+`)}`, "g"), hide("secret"));
    sub(/((?<![\w-])(?:-U[ \t]*|--user(?:name)?[ \t=]+)["']?[^\s%"']+%)[^\s"']+/g, hide("secret")); // smbclient -U user%pw
    sub(/\b(lftp\b[^\n;&|]*?[ \t]-u[ \t]+["']?[^\s,"']+,)[^\s"']+/g, hide("secret"));
    sub(/\b([\w-]*freerdp\d?\b[^\n;&|]*?[ \t]\/p:)("[^"\n]*"|'[^'\n]*'|[^\s"']+)/g, hide("secret"));
    sub(/\b((?:echo|printf)[ \t]+(?:-[A-Za-z]+[ \t]+)*["']?[^\s:"'|]+:)([^\s"'|]+)(?=["']?[ \t]*\|[ \t]*(?:sudo[ \t]+)?chpasswd\b)/g, hide("secret"));
    sub(/\b(chpasswd\b[^\n;&|]*?<<<[ \t]*["']?[^\s:"']+:)[^\s"']+/g, hide("secret"));
    sub(new RegExp(`\\b(gh[ \\t]+secret[ \\t]+set\\b[^\\n;&|]*?[ \\t](?:--body|-b)(?:[ \\t]+|=))${quotedOr(`[^\\s"']+`)}`, "g"), hide("secret"));
    sub(/\b(ConvertTo-SecureString\b(?:[ \t]+-String)?[ \t]+)("[^"\n]*"|'[^'\n]*'|[^\s"'$(-][^\s"']*)/gi, hide("secret"));
    sub(/\b(curl\b[^\n;&|]*?[ \t](?:-u[ \t]*|--user[ \t=]+)["']?[^\s:"']*:)[^\s"']+/g, hide("secret"));
    sub(/\b((?:machine|login|account|default)\b[^\n]*?\bpassword[ \t]+)\S+/g, hide("secret"));
    sub(/(?<!\S)([A-Za-z0-9.*_-]+:(?:\d{2,5}|\*):[^:\s]+:[^:\s]+:)([^:\s]+)(?!\S)/g, hide("secret"));
    sub(new RegExp(`\\b(IDENTIFIED[ \\t]+(?:WITH[ \\t]+\\w+[ \\t]+)?(?:BY|AS)[ \\t]+(?:PASSWORD[ \\t]*\\(?[ \\t]*)?)(${QV})`, "gi"), hide("secret"));
    // --password X, --api-key X; --password=X is a pair below
    sub(new RegExp(`(?<![\\w-])(--?[A-Za-z][\\w-]*)([ \\t]+)(?!-)${quotedOr(`[^\\s"'\`;&|]+`)}`, "g"), (_m, flag, sp, v) =>
      flagSecret(flag!) && !keepValue(flag!, v!) ? `${flag}${sp}${SECRET}` : null,
    );
    // a secret's name and its value, joined other than by = or : (Windows, code, Kubernetes, config files)
    sub(/\b(setx(?:\.exe)?[ \t]+(?:\/[mM][ \t]+)?["']?([A-Za-z_][\w.-]*)["']?[ \t]+)("[^"\n]*"?|'[^'\n]*'?|[^\s"']+)/gi, named);
    sub(/\b(Env:[\\/]?([A-Za-z_][\w.-]*)["']?(?:[ \t]+-Value)?[ \t]+)(?![=:-])("[^"\n]*"?|'[^'\n]*'?|[^\s"';|)]+)/gi, named);
    sub(new RegExp(`(\\(\\s*["']([A-Za-z_][\\w.-]*)["']\\s*,\\s*)(${QV})`, "g"), named);
    sub(new RegExp(`((["'])(--?[A-Za-z][\\w-]*)\\2\\s*,\\s*)(${QV})`, "g"), (_m, pre, _q, flag, v) =>
      flagSecret(flag!) && !keepValue(flag!, v!) ? `${pre}${SECRET}` : null,
    );
    sub(
      new RegExp(`((["']?)\\b(?:name|key)\\2[ \\t]*[:=][ \\t]*(["']?)([A-Za-z_][\\w.-]*)\\3[ \\t]*,?[ \\t]*(?:\\r?\\n[ \\t]*-?[ \\t]*)?(["']?)value\\5[ \\t]*[:=][ \\t]*)(${QV}|[^\\s,}\\]"'][^\\n,}\\]"']*)`, "gi"),
      (_m, pre, _q1, _q2, name, _q3, v) => {
        const val = v!.replace(/\s+$/, "");
        return secretName(name!) && !keepValue(name!, val) ? `${pre}${SECRET}${v!.slice(val.length)}` : null;
      },
    );
    sub(new RegExp(`(?<![\\w.$-])((${NAME_WITH_WORD})[ \\t]+)(${QV})`, "gi"), (_m, pre, name, v) =>
      secretName(name!) && !HEADER_NAME.test(name!) && !keepValue(name!, v!) ? `${pre}${SECRET}` : null,
    );
    // NAME VALUE: a config line (requirepass x), or anywhere when the value looks like a key, not a word;
    // also in a sentence that names it (the password is x, das Passwort ist x)
    sub(/^([ \t]*([a-z][a-z0-9_]*) +)([^\s#-]\S*)(?=[ \t]*$)/gm, named);
    sub(new RegExp(`(?<![\\w.$=:/-])((${NAME_WITH_WORD})[ \\t]+(?:(?:is|was|ist|war|lautet)[ \\t]+)?)([A-Za-z0-9_+][A-Za-z0-9_.+/~-]{3,}={0,2})(?![^\\s,;)])`, "gi"), (_m, pre, name, v) =>
      secretName(name!) && !HEADER_NAME.test(name!) && !/^(?:[a-z]+|[A-Z][a-z]+|[A-Z]+)[.,;:!?]?$/.test(v!) && !/-$/.test(v!) && !/^\d{1,3}$/.test(v!) && !keepValue(name!, v!) ? `${pre}${SECRET}` : null,
    );
    s = this.pairs(s);
    sub(/(?<![\w.%+-])([A-Za-z0-9][A-Za-z0-9._%+-]*)@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![\w-])/g, (_m, local) => (local === "git" ? null : mark("email")));
    for (const re of this.homeRes) sub(re, whole("home"));
    s = this.tokens(s);
    if (this.o.hosts) {
      const HOST = mark("host");
      const IP = mark("ip");
      if (this.hostRe) sub(this.hostRe, () => HOST);
      sub(/(?<![\w.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w]|\.\d)/g, (m, a, b, c, d) => {
        if ([a, b, c, d].some((x) => Number(x) > 255)) return null;
        if (a === "127" || m === "0.0.0.0") return null;
        return IP;
      });
      sub(/(?<![\w:.])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![\w:.])/g, (m) => (isIPv6(m) && m !== "::" && m !== "::1" ? IP : null));
      // the user in user@host once the host is hidden: a login names a person; git, root and the like stay
      sub(new RegExp(`(?<![\\w.%+-])([A-Za-z_][\\w.-]*)@(?=[${HOST}${IP}])`, "g"), (_m, u) => (GENERIC_LOGINS.has(u!.toLowerCase()) ? null : `${mark("user")}@`));
    }
    if (this.userRe) sub(this.userRe, whole("user"));
    return s;
  }
}

/** The program a command line or argv starts with: mysql for /usr/bin/mysql -u x. */
function programOf(cmd: string): string {
  return basename(cmd.trim().split(/\s+/)[0] ?? "").replace(/\.exe$/i, "");
}

// ------------------------------------------------------------------ transcripts

type Rec = Record<string, unknown>;

interface Session {
  id: string;
  file: string;
  projectDir: string;
  cwd: string;
  first: string;
  last: string;
  commands: string[];
  firstText: string;
  records: Rec[];
}

function readJsonl(file: string): Rec[] {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return [];
  }
  return parseJsonl(text);
}

function parseJsonl(text: string): Rec[] {
  const out: Rec[] = [];
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue;
    try {
      const r = JSON.parse(line) as unknown;
      if (r !== null && typeof r === "object" && !Array.isArray(r)) out.push(r as Rec);
    } catch {
      // a broken line: left out
    }
  }
  return out;
}

const message = (r: Rec): Rec => (r["message"] !== null && typeof r["message"] === "object" ? (r["message"] as Rec) : {});
const blocks = (r: Rec): Rec[] => {
  const c = message(r)["content"];
  return Array.isArray(c) ? (c.filter((b) => b !== null && typeof b === "object") as Rec[]) : [];
};

/** The text a user record carries: its string, or its text blocks; no tool results. */
function userText(r: Rec): string {
  const c = message(r)["content"];
  if (typeof c === "string") return c;
  return blocks(r)
    .filter((b) => b["type"] === "text" && typeof b["text"] === "string")
    .map((b) => b["text"] as string)
    .join("\n");
}

/** A user's words as they typed them: no system reminders; a slash command as /name args. */
function cleanUserText(t: string): string {
  let s = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "");
  const name = /<command-name>([\s\S]*?)<\/command-name>/.exec(s);
  if (name) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(s);
    s = `${name[1]!.trim()}${args && args[1]!.trim() ? ` ${args[1]!.trim()}` : ""}`;
  }
  return s.trim();
}

/** The kit's command a record runs (agent-setup, agent-machine, agent-tune), or null. */
function kitCommand(r: Rec): string | null {
  if (r["type"] === "user" && r["isMeta"] !== true) {
    const t = userText(r);
    const tag = /<command-name>\/?([^<\s]+)<\/command-name>/.exec(t);
    const typed = /^\s*\/(\S+)/.exec(t);
    for (const m of [tag, typed]) {
      const k = m ? KIT_COMMANDS.exec(m[1]!) : null;
      if (k) return k[1]!;
    }
  }
  if (r["type"] === "assistant") {
    for (const b of blocks(r)) {
      if (b["type"] !== "tool_use" || b["name"] !== "Skill") continue;
      const skill = (b["input"] as Rec | undefined)?.["skill"];
      const k = typeof skill === "string" ? KIT_COMMANDS.exec(skill) : null;
      if (k) return k[1]!;
    }
  }
  return null;
}

const tsOf = (r: Rec): string => (typeof r["timestamp"] === "string" ? (r["timestamp"] as string) : "");

/** Every session file below <config>/projects that ran a command of the kit, newest first. */
function findSessions(projects: string): Session[] {
  const out: Session[] = [];
  let dirs: string[] = [];
  try {
    dirs = readdirSync(projects);
  } catch {
    return out;
  }
  for (const d of dirs) {
    const pd = join(projects, d);
    let files: string[] = [];
    try {
      files = readdirSync(pd).filter((f) => f.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const f of files) {
      const file = join(pd, f);
      // the bytes are searched first: most files of a long history are never decoded or parsed
      let raw: Buffer;
      try {
        raw = readFileSync(file);
      } catch {
        continue;
      }
      if (!KIT_NAMES.some((n) => raw.includes(n))) continue;
      const records = parseJsonl(raw.toString("utf8"));
      const commands: string[] = [];
      let cwd = "";
      let first = "";
      let last = "";
      let firstText = "";
      for (const r of records) {
        const k = kitCommand(r);
        if (k && !commands.includes(k)) commands.push(k);
        if (cwd === "" && typeof r["cwd"] === "string") cwd = r["cwd"] as string;
        const ts = tsOf(r);
        if (ts !== "" && (r["type"] === "user" || r["type"] === "assistant")) {
          if (first === "" || ts < first) first = ts;
          if (ts > last) last = ts;
        }
        if (firstText === "" && r["type"] === "user" && r["isMeta"] !== true) firstText = cleanUserText(userText(r));
      }
      if (commands.length === 0) continue;
      out.push({ id: f.slice(0, -".jsonl".length), file, projectDir: pd, cwd, first, last, commands, firstText, records });
    }
  }
  return out.sort((a, b) => (a.last < b.last ? 1 : a.last > b.last ? -1 : a.id.localeCompare(b.id)));
}

interface Subagent {
  id: string;
  type: string;
  records: Rec[];
}

function subagentsOf(s: Session): Subagent[] {
  const dir = join(s.projectDir, s.id, "subagents");
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".jsonl")).sort();
  } catch {
    return [];
  }
  return files.map((f) => {
    const id = f.replace(/^agent-/, "").replace(/\.jsonl$/, "");
    let type = "subagent";
    try {
      const meta = JSON.parse(readFileSync(join(dir, f.replace(/\.jsonl$/, ".meta.json")), "utf8")) as Rec;
      if (typeof meta["agentType"] === "string") type = meta["agentType"] as string;
    } catch {
      // no meta file
    }
    const records = readJsonl(join(dir, f)).sort((a, b) => (tsOf(a) < tsOf(b) ? -1 : tsOf(a) > tsOf(b) ? 1 : 0));
    return { id, type, records };
  });
}

// ------------------------------------------------------------------ host names

const ARG_FLAGS = new Set(["-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-p", "-Q", "-R", "-S", "-W", "-w", "-P"]);
const HOSTISH = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;
/** Dynamic DNS, tailnet and tunnel domains: a name under one is somebody's own machine (box.myfritz.net, nas.tail1a2b.ts.net). */
const DDNS =
  "myfritz\\.net|duckdns\\.org|ts\\.net|dyndns\\.(?:org|info|biz|tv)|dynalias\\.(?:com|net|org)|homeip\\.net|no-ip\\.(?:org|biz|info|com)|" +
  "ddns\\.net|hopto\\.org|zapto\\.org|sytes\\.net|dynv6\\.net|dedyn\\.io|ddnss\\.de|spdns\\.(?:de|eu|org)|selfhost\\.(?:de|eu)|" +
  "dynu\\.(?:net|com)|freeddns\\.org|mooo\\.com|nabu\\.casa|ngrok(?:-free)?\\.(?:io|app|dev)|trycloudflare\\.com";
const LOCAL_SUFFIX = `(?:local|lan|home|internal|corp|intranet|localdomain|home\\.arpa|fritz\\.box|${DDNS})`;
const PRIVATE_SUFFIX = new RegExp(`\\.${LOCAL_SUFFIX}$`, "i");
/** A dotted name with a local suffix in any text: nas-b.lan, printer.local. */
const LOCAL_NAME = new RegExp(`(?:(?<=\\\\[nrt])|(?<![A-Za-z0-9_.\\\\-]))((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\\.)+${LOCAL_SUFFIX})(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`, "gi");
/** File endings that are no top-level domain, for a dotted ssh target. */
const NOT_TLD = /^(?:json|txt|md|sh|py|ts|js|yaml|yml|toml|conf|cfg|ini|log|git|tar|gz|zip|pem|pub|key|lock)$/i;

/** Service names that are no private host: github, gitlab.com, ssh.dev.azure.com. */
const SERVICES = new Set(
  ("localhost github gitlab bitbucket codeberg gitea forgejo sourcehut sr launchpad googlesource google amazon amazonaws aws azure " +
    "visualstudio microsoft docker cloudflare heroku vercel netlify npm npmjs pypi anthropic openai claude huggingface digitalocean hetzner").split(" "),
);
/** Common English and German words (and generic machine words) never hidden as a host, even as an ssh alias. */
const COMMON_WORDS = new Set(
  (
    "a about after again all also am an and any are as at back be been before big both but by call can come could day did do does done down " +
    "each end even every few find first for from get give go good got great had has have he help her here him his how i if in into is it its " +
    "just keep know last left let like line little long look made make man many may me more most much must my name need new next no not now " +
    "number of off old on once one only open or other our out over own part people place put read right run same say see set she should show " +
    "side small so some start still such take than that the their them then there these they thing think this those time to too try two under " +
    "up us use used very want was way we well went were what when where which while who why will with word work would write yes you your " +
    "server servers host hosts home office box main master backup media web www mail test tests dev prod production stage staging build " +
    "builder ci jump gateway router desktop laptop cloud storage data files file git docs shell remote local origin default config user users " +
    "admin root client service app api db database cache proxy vpn node nodes worker runner agent linux windows mac macos ubuntu debian " +
    "fedora arch alpine centos raspberry pi " +
    "der die das und ist nicht ein eine zu mit auf für von im den dem des es sich auch als so wie wir ich sie er du bei nach noch nur oder " +
    "aber wenn dann schon hier da was wer wo alles mehr kein keine jetzt gut neu alt haus heim arbeit büro buero kiste rechner hallo ja nein " +
    "doch mal um aus vor über ueber unter durch bis ohne gegen zum zur vom beim ins"
  ).split(" "),
);

/** A name that is never a private host: a common word, a well-known service (or a name under its domain), an address. */
export function publicHostName(name: string): boolean {
  const n = name.toLowerCase();
  if (/^\d+(?:\.\d+)*$/.test(n) || n.includes(":")) return true;
  // github-work, gitlab_2: an alias for a service, not a private host
  if (!n.includes(".")) return COMMON_WORDS.has(n) || SERVICES.has(n) || SERVICES.has(n.split(/[-_]/)[0]!);
  if (PRIVATE_SUFFIX.test(n)) return false;
  const labels = n.split(".");
  // the names kept for examples and tests (RFC 2606): example.com, host.example, x.test
  if (/^(?:example|test|invalid|localhost)$/.test(labels[labels.length - 1]!) || /(?:^|\.)example\.(?:com|org|net)$/.test(n)) return true;
  return SERVICES.has(labels[labels.length - 2]!);
}

/** Code that reads like a .home or .local name: self.home, sb.home, process.env.HOME, src.local. */
const RECEIVERS = new Set("self this that ctx env src opts options args cfg config conf settings paths path process user dirs info state props params result data".split(" "));
function codeLike(name: string): boolean {
  const m = /^(?:.*\.)?([^.]+)\.(home|local)$/i.exec(name);
  if (!m) return false;
  return m[2] !== m[2]!.toLowerCase() || m[1]!.length < 3 || RECEIVERS.has(m[1]!.toLowerCase());
}

/** Where a host name was found: ~/.ssh/config or this machine, a target of ssh/scp/rsync/git@, a URL or any text. */
type HostSource = "config" | "target" | "url" | "text";

/**
 * Whether a name found in a session enters the host list. ssh config names and this machine always
 * (but no common word or service); in a session only what looks like a host: a dotted name with a
 * local suffix, a dotted ssh target with a top-level domain, or an ssh target or URL host of one label
 * that holds a digit or a dash (pve-d, nas01). A plain word (bob, windows, by) from a session never enters.
 */
export function hostCandidate(name: string, from: HostSource): boolean {
  if (!HOSTISH.test(name) || publicHostName(name)) return false;
  if (from === "config") return true;
  if (name.includes(".")) {
    if (PRIVATE_SUFFIX.test(name)) return from === "target" || !codeLike(name);
    const tld = name.slice(name.lastIndexOf(".") + 1);
    return from === "target" && /^[A-Za-z]{2,24}$/.test(tld) && !NOT_TLD.test(tld);
  }
  return (from === "target" || from === "url") && /[0-9-]/.test(name) && /[A-Za-z]/.test(name);
}

/** The hosts ssh, scp, sftp, rsync and mosh are pointed at in a shell command (as written, not yet filtered); also the jump hosts of ssh -J and ProxyJump. */
export function shellHosts(cmd: string): string[] {
  const out: string[] = [];
  const host = (t: string): void => {
    const h = t.replace(/^["']|["']$/g, "").replace(/^[^@]*@/, "").replace(/:.*$/, "");
    if (HOSTISH.test(h) && !/^\d+(?:\.\d+)*$/.test(h)) out.push(h);
  };
  const jumps = (list: string): void => {
    for (const h of list.replace(/^["']|["']$/g, "").split(",")) host(h);
  };
  for (const seg of cmd.split(/[;&|\n()]+/)) {
    const tok = seg.trim().split(/\s+/);
    for (let i = 0; i < tok.length; i++) {
      const prog = basename(tok[i]!);
      if (prog === "ssh" || prog === "mosh") {
        for (let j = i + 1; j < tok.length; j++) {
          const t = tok[j]!;
          if (t.startsWith("-")) {
            const pj = /^-o["']?ProxyJump=(.+)$/i.exec(t) ?? (t === "-o" ? /^["']?ProxyJump=(.+)$/i.exec(tok[j + 1] ?? "") : null);
            if (t === "-J") jumps(tok[++j] ?? "");
            else if (t.startsWith("-J")) jumps(t.slice(2));
            else if (pj) {
              jumps(pj[1]!);
              if (t === "-o") j++;
            } else if (ARG_FLAGS.has(t)) j++;
            continue;
          }
          host(t);
          break;
        }
      } else if (prog === "scp" || prog === "sftp" || prog === "rsync") {
        for (const t of tok.slice(i + 1)) if (!t.startsWith("-") && !t.includes("://") && /^[^/]+:/.test(t)) host(t);
        if (prog === "sftp") {
          const t = tok.slice(i + 1).find((x) => !x.startsWith("-"));
          if (t) host(t);
        }
      }
    }
  }
  return out;
}

/** Host names in any text of a session: URL hosts, git@ targets, dotted names with a local suffix. */
export function textHosts(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/\b([A-Za-z][A-Za-z0-9+.-]*):\/\/(?:[^\s/@]*@)?([A-Za-z0-9][A-Za-z0-9.-]*)/g)) {
    const h = m[2]!.replace(/\.$/, "");
    if (hostCandidate(h, /^(?:ssh|sftp|scp|rsync|git\+ssh|ssh\+git)$/i.test(m[1]!) ? "target" : "url")) out.push(h);
  }
  for (const m of text.matchAll(/(?:(?<=\\[nrt])|(?<![\w.\\-]))git@([A-Za-z0-9][A-Za-z0-9.-]*[A-Za-z0-9])[:/]/g)) if (hostCandidate(m[1]!, "target")) out.push(m[1]!);
  for (const m of text.matchAll(LOCAL_NAME)) if (hostCandidate(m[1]!, "text")) out.push(m[1]!);
  return [...new Set(out)];
}

/**
 * Host names in the ack-doctor lines: what textHosts finds, and the host of every git remote on the repo
 * line, which is a target over https as well (origin https://git.corp.de/x.git, backup sam@nas:x.git).
 */
export function doctorHosts(text: string): string[] {
  const out = textHosts(text);
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("repo\t")) continue;
    for (const remote of (line.split("\t")[2] ?? "").split(", ")) {
      const url = remote.slice(remote.indexOf(" ") + 1).trim();
      const h = /^[A-Za-z][\w+.-]*:\/\/(?:[^/@\s]*@)?([^/:?#\s]+)/.exec(url)?.[1] ?? /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)/.exec(url)?.[1];
      if (h && hostCandidate(h, "target")) out.push(h);
    }
  }
  return out;
}

/** Host names of ~/.ssh/config: the Host names (no patterns) and the HostName values. */
function sshConfigHosts(home: string): string[] {
  let text = "";
  try {
    const p = join(home, ".ssh", "config");
    if (!statSync(p).isFile()) return [];
    text = readFileSync(p, "utf8");
  } catch {
    return [];
  }
  // a Host block whose HostName is a service (Host github-work, HostName github.com) names no private host
  const out: string[] = [];
  for (const block of text.split(/^(?=[ \t]*(?:Host|Match)\b)/im)) {
    const real = /^[ \t]*HostName[ \t]+(\S+)/im.exec(block)?.[1];
    if (real && !/^[0-9a-fA-F.:]+$/.test(real) && publicHostName(real)) continue;
    out.push(...sshHosts(block.split(/\r?\n/)[0]!));
    if (real) out.push(real);
  }
  return out.filter((h) => hostCandidate(h, "config"));
}

/** Every string in a message's content, unescaped (a tool input's fields, a result's text). */
function stringsOf(v: unknown, out: string[] = []): string[] {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) for (const x of v) stringsOf(x, out);
  else if (v && typeof v === "object") for (const x of Object.values(v)) stringsOf(x, out);
  return out;
}

// ------------------------------------------------------------------ rendering

const TEXT_MAX = 6000;
const INPUT_MAX = 600;
const RESULT_LINES = 15;
const RESULT_MAX = 1500;

/** The start of a text, max characters of it, and a note on what was cut (rest: the part left out). */
function clip(s: string, max: number, note: (rest: string) => string): string {
  return s.length > max ? `${s.slice(0, max)}\n${note(s.slice(max))}` : s;
}

function clipResult(s: string, note: (rest: string) => string): string {
  const lines = s.split("\n");
  let out = s;
  if (lines.length > RESULT_LINES) out = `${lines.slice(0, RESULT_LINES).join("\n")}\n[... ${lines.length - RESULT_LINES} more lines cut]`;
  return clip(out, RESULT_MAX, note);
}

function fenced(text: string): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const f = "`".repeat(longest + 1);
  return `${f}text\n${text}\n${f}\n`;
}

const when = (ts: string): string => (ts ? ts.replace("T", " ").replace(/\.\d+/, "").replace(/Z$/, "") : "(no time)");

function resultText(b: Rec): string {
  const c = b["content"];
  if (typeof c === "string") return c;
  if (Array.isArray(c))
    return (c as Rec[])
      .map((x) => (x && x["type"] === "text" && typeof x["text"] === "string" ? (x["text"] as string) : `[${String(x?.["type"] ?? "part")}]`))
      .join("\n");
  return "";
}

/**
 * One chunk of Markdown per message, tool call and tool result, in the records' order; each is
 * redacted only when it is made. Redaction comes before shortening, so a cut never leaves half a
 * secret; the hidden pieces are counted after it (Redactor.finish), so the counts hold what the
 * file holds.
 */
function entries(records: Rec[], red: Redactor, level: string): (() => string)[] {
  const out: (() => string)[] = [];
  // a note counts the characters cut as the file would have shown them
  const chars = (rest: string) => `[... ${red.finish(rest, false).length} more characters cut]`;
  const shown = (t: string, max: number) => red.finish(clip(red.raw(t), max, chars));
  let metaSaid = false;
  let speaker = ""; // the last heading: a tool call without text of its own goes under the assistant's
  for (const r of records) {
    const ts = when(tsOf(r));
    if (r["type"] === "user") {
      if (r["isMeta"] === true) {
        if (!metaSaid) out.push(() => `${level} ${ts} user\n\n(the text of a skill was loaded; left out)\n`);
        if (!metaSaid) speaker = "user";
        metaSaid = true;
        continue;
      }
      const t = cleanUserText(userText(r));
      if (t !== "") {
        out.push(() => `${level} ${ts} user\n\n${shown(t, TEXT_MAX)}\n`);
        speaker = "user";
      }
      for (const b of blocks(r)) {
        if (b["type"] !== "tool_result") continue;
        const err = b["is_error"] === true ? " (error)" : "";
        out.push(() => `${level}# result${err}\n\n${fenced(red.finish(clipResult(red.raw(resultText(b)), chars)))}`);
      }
    } else if (r["type"] === "assistant") {
      const model = typeof message(r)["model"] === "string" ? ` (${message(r)["model"] as string})` : "";
      const heading = `${level} ${ts} assistant${model}\n\n`;
      for (const b of blocks(r)) {
        if (b["type"] === "text" && typeof b["text"] === "string" && (b["text"] as string).trim() !== "") {
          const text = b["text"] as string;
          out.push(() => `${heading}${shown(text.trim(), TEXT_MAX)}\n`);
          speaker = "assistant";
        } else if (b["type"] === "tool_use") {
          const input = b["input"];
          const name = String(b["name"] ?? "?");
          const head = speaker === "assistant" ? "" : heading;
          speaker = "assistant";
          out.push(() => {
            const json = red.rawInput(input);
            return `${head}${level}# tool: ${name}\n\n${fenced(red.finish(json.length > INPUT_MAX ? `${json.slice(0, INPUT_MAX)}\n[... input cut]` : json))}`;
          });
        }
      }
    }
  }
  return out;
}

function kitVersion(root: string, env: Env): string {
  const b = basename(root);
  if (/^\d+\.\d+/.test(b)) return b;
  if (existsSync(join(root, ".git"))) {
    const r = spawnSync("git", ["-C", root, "describe", "--tags", "--always", "--dirty"], { env: gitEnv(env) as NodeJS.ProcessEnv, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    if (r.status === 0 && r.stdout.trim() !== "") return `${r.stdout.trim()} (git)`;
  }
  return "unknown";
}

function systemName(): string {
  let pretty = "";
  if (process.platform === "linux") {
    try {
      const m = /^PRETTY_NAME=(.*)$/m.exec(readFileSync("/etc/os-release", "utf8").replaceAll("\r", ""));
      if (m) pretty = ` (${m[1]!.replace(/^["']|["']$/g, "")})`;
    } catch {
      // no os-release
    }
  }
  return `${os.type()} ${os.release()} ${os.arch()}${pretty}`;
}

// ------------------------------------------------------------------ the command

class Usage extends Error {}

export async function feedback(args: string[], env: Env, io: FeedbackIo, opts: FeedbackOpts): Promise<number> {
  const home = homeOf(env);
  const config = env["CLAUDE_CONFIG_DIR"] || join(home, ".claude");
  const projects = join(config, "projects");
  const user = env["USER"] || env["LOGNAME"] || env["USERNAME"] || basename(home);
  const usage = (): number => {
    io.err(`${USAGE}\n`);
    return 2;
  };
  const [cmd, ...rest] = args;
  if (cmd === "-h" || cmd === "--help") {
    io.out(`${USAGE}\n`);
    return 0;
  }
  if (cmd !== "list" && cmd !== "write") return usage();
  let hosts = true;
  let kb = DEFAULT_KB;
  const wanted: string[] = [];
  try {
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i]!;
      if (cmd === "write" && a === "--no-hosts") hosts = false;
      else if (cmd === "write" && a === "--max-kb") {
        const v = rest[++i];
        if (v === undefined || !/^[1-9]\d{0,6}$/.test(v) || Number(v) < MIN_KB) throw new Usage();
        kb = Number(v);
      } else if (cmd === "write" && !a.startsWith("-")) wanted.push(a);
      else throw new Usage();
    }
  } catch {
    return usage();
  }

  const sessions = findSessions(projects);
  const plain = new Redactor({ home, user, hosts: false, hostNames: [] });
  const oneLine = (s: string): string => s.replace(/[\t\r\n]+/g, " ");
  if (sessions.length === 0) {
    io.out(`none\t${oneLine(plain.text(projects))}\n`);
    return 1;
  }
  if (cmd === "list") {
    for (const s of sessions) {
      const first = oneLine(plain.text(s.firstText.split("\n")[0]!)).slice(0, 80);
      io.out(`session\t${s.id}\t${when(s.last).slice(0, 16)}\t${oneLine(plain.text(s.cwd))}\t${s.commands.join(",")}\t${first}\n`);
    }
    return 0;
  }

  // write: the sessions asked for, by id or unique prefix; else the newest
  const chosen: Session[] = [];
  for (const w of wanted) {
    const hit = sessions.filter((s) => s.id === w || s.id.startsWith(w));
    const exact = hit.find((s) => s.id === w);
    if (!exact && hit.length !== 1) {
      io.err(
        hit.length === 0
          ? `ack-feedback: no session of the kit starts with ${w}.\nack-feedback: run ack-feedback list and take an id from it.\n`
          : `ack-feedback: more than one session starts with ${w}.\nack-feedback: give more of its id (ack-feedback list shows them).\n`,
      );
      return 2;
    }
    const s = exact ?? hit[0]!;
    if (!chosen.includes(s)) chosen.push(s);
  }
  if (chosen.length === 0) chosen.push(sessions[0]!);
  chosen.sort((a, b) => (a.last < b.last ? -1 : a.last > b.last ? 1 : 0));
  const subs = new Map(chosen.map((s) => [s.id, subagentsOf(s)]));

  let doctorOut = "";
  try {
    doctorOut = opts.doctorText ? await opts.doctorText() : await runDoctorText(env, opts.root);
  } catch {
    doctorOut = "(ack-doctor could not run)";
  }

  // the host names to hide: ~/.ssh/config, this machine, the git remotes and hosts of the ack-doctor
  // lines; in the sessions the targets of ssh (with its jump hosts), scp and rsync in any text (a
  // command, a result, the user's words) and private URL hosts
  const machine = opts.hostname ?? os.hostname();
  const names = [...sshConfigHosts(home), ...[machine, machine.split(".")[0]!].filter((h) => hostCandidate(h, "config")), ...doctorHosts(doctorOut)];
  const allRecords = chosen.flatMap((s) => [...s.records, ...subs.get(s.id)!.flatMap((a) => a.records)]);
  for (const r of allRecords) {
    for (const t of stringsOf(message(r)["content"])) names.push(...textHosts(t), ...shellHosts(t).filter((h) => hostCandidate(h, "target")));
  }
  const red = new Redactor({ home, user, hosts, hostNames: names });

  const versions = [...new Set(allRecords.map((r) => r["version"]).filter((v): v is string => typeof v === "string"))].sort();
  const models = [...new Set(allRecords.filter((r) => r["type"] === "assistant").map((r) => message(r)["model"]).filter((m): m is string => typeof m === "string" && m !== "<synthetic>"))].sort();
  const now = (opts.now ?? (() => new Date()))();
  const stamp = now.toISOString().replace("T", " ").slice(0, 16);
  const hostsSaid = hosts
    ? "Host names and IP addresses are hidden as well, with the user name before them (sam@): the names of ~/.ssh/config and " +
      "this machine, the git remotes ack-doctor names, and in the sessions the targets of ssh (also its jump hosts), scp, rsync " +
      "and git@ and names such as nas.lan or a dynamic DNS name such as box.myfritz.net; a plain word or a service such as github stays."
    : "Host names and IP addresses are not hidden (the user chose so).";
  // the header's fixed text is not redacted (its own words would read as pairs); the values in it are
  const head =
    `# agent-construction-kit feedback export\n\n<!-- ack-feedback: schema=1 -->\n\n` +
    `Written by ack-feedback on ${stamp} UTC. It holds ${chosen.length} Claude Code session(s) in which a command of ` +
    `agent-construction-kit ran, so that its author can see what happened. Nothing was sent: whoever has this file ` +
    `decides whether to pass it on. Keys, tokens, passwords, e-mail addresses, the home folder (shown as ~) and the user ` +
    `name are hidden. ${hostsSaid} Every hidden piece reads <hidden:KIND>; long tool inputs and results are shortened, ` +
    `with a note where; the counts at the end are of what this file holds. Hiding works on patterns: the value next to ` +
    `any name with key, token, secret, pass, pwd, auth, credential, cookie, private, psk or community in it goes (with ` +
    `session only as a whole name such as session_id, and not when it is a UUID), the password after a password flag of ` +
    `programs such as sshpass, mysql, ipmitool or htpasswd, and any long mix of upper and lower case letters and digits ` +
    `(as token), which may take an id or a name with it. A password in prose that does not name it, a customer or project ` +
    `name stays, and so do real names of people (an author line of git log, git config user.name): look for them ` +
    `before you pass the file on. The names of tools and subagents stay, since they show what ran; an MCP tool's name ` +
    `carries the name its server was given. A user name shorter than three letters, or a common one such as root or ` +
    `admin, stays as a word; paths in the home folder are hidden all the same.\n\n` +
    `## Machine\n\n` +
    `- kit: ${red.text(kitVersion(opts.root, env))}\n- Claude Code: ${red.text(versions.join(", ")) || "unknown"}\n- system: ${red.text(systemName())}\n` +
    `- models: ${red.text(models.join(", ")) || "none named"}\n- sessions: ${chosen.map((s) => s.id).join(", ")}\n\n` +
    `### ack-doctor\n\n${fenced(red.text(doctorOut.replace(/\n+$/, "")))}\n`;

  const max = kb * 1024;
  const RESERVE = 1024; // the cut note and the Hidden section
  const parts: (() => string)[] = [];
  for (const s of chosen) {
    parts.push(() => `## Session ${s.id}\n\n- folder: ${s.cwd ? red.text(s.cwd) : "unknown"}\n- from ${when(s.first)} to ${when(s.last)} UTC\n- commands: ${s.commands.join(", ")}\n`);
    parts.push(...entries(s.records, red, "###"));
    for (const a of subs.get(s.id)!) {
      parts.push(() => `### Subagent ${a.type} (${a.id})\n`);
      parts.push(...entries(a.records, red, "####"));
    }
  }
  let body = "";
  let used = Buffer.byteLength(head);
  let kept = 0;
  for (; kept < parts.length; kept++) {
    const before = red.snapshot();
    const c = `${parts[kept]!()}\n`;
    const n = Buffer.byteLength(c);
    if (used + n + RESERVE > max) {
      red.restore(before);
      break;
    }
    body += c;
    used += n;
  }
  const cut = parts.length - kept;
  if (cut > 0) body += `[cut: the export reached its limit of ${kb} KB; ${cut} more entries left out]\n\n`;
  const tally = new Map([...red.counts].sort((a, b) => a[0].localeCompare(b[0])));
  const foot = `## Hidden\n\n${tally.size ? [...tally].map(([k, n]) => `- ${k}: ${n}`).join("\n") : "- nothing"}\n`;
  const text = head + body + foot;

  // the file: ~/ack-feedback-<UTC date>-<short id>.md, never over another one, mode 600
  const short = chosen[chosen.length - 1]!.id.slice(0, 8);
  const day = now.toISOString().slice(0, 10);
  let path = "";
  let fd = -1;
  for (let n = 1; n < 100 && fd < 0; n++) {
    path = join(home, `ack-feedback-${day}-${short}${n > 1 ? `-${n}` : ""}.md`);
    try {
      fd = openSync(path, "wx", 0o600);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") {
        io.err(`ack-feedback: cannot write ${path}.\nack-feedback: check that the home folder is writable, then run this again.\n`);
        return 1;
      }
    }
  }
  if (fd < 0) {
    io.err(`ack-feedback: there are 99 exports of this session for today in ${home} already.\nack-feedback: remove the ones not needed, then run this again.\n`);
    return 1;
  }
  try {
    try {
      fchmodSync(fd, 0o600); // the open mode is masked by umask; this is not (Windows: no modes)
    } catch {
      // the home folder's ACL holds on Windows
    }
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
  io.out(`file\t${path}\t${Buffer.byteLength(text)}\n`);
  for (const s of chosen) io.out(`session\t${s.id}\n`);
  for (const [k, n] of tally) io.out(`hidden\t${k}\t${n}\n`);
  if (cut > 0) io.out(`cut\t${cut}\n`);
  return 0;
}

async function runDoctorText(env: Env, root: string): Promise<string> {
  let out = "";
  await doctor(env, { out: (t) => (out += t), err: (t) => (out += t) }, { root });
  return out;
}

/** The entry `ack feedback`: ROOT is the plugin's folder. */
export function runFeedback(args: string[], root: string): Promise<number> {
  return feedback(args, process.env, stdio, { root });
}
