// `ack repo`: read a directory's git state and evidence, list the accounts, create a repository,
// create a disk remote.
// The port of bin/ack-repo (the header, now REPO_HELP, documents the output). Output is
// collected in `Io`, so a test reads what a run printed; exit codes and the two-line
// errors ("ack-repo: <what>", "ack-repo: <what to do>") are those of the bash script.
import { spawnSync } from "node:child_process";
import { accessSync, constants, existsSync, lstatSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, writeSync } from "node:fs";
import { absDir, gitEnv, gitRefused, kebab, onPath, physDir, sameDir, shown, stripUrl, type Env } from "../lib/index.ts";
import { regOneDrive, syncService } from "../lib/sync.ts";
import { clean, normSkip, safeName, scanDir } from "./evidence.ts";
import { REPO_HELP } from "./repo-help.ts";
import { remoteOwner } from "./signals.ts";

export interface Io {
  out(text: string): void;
  err(text: string): void;
}

/** What a run needs from the outside: the environment and where the script file is (for the usage text). */
export interface RepoContext {
  env: Env;
  /** The path the user typed for the command, quoted in the usage error as bash's $0 was. */
  self?: string;
}

const TAB = "\t";

class Exit extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.code = code;
  }
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isFileAt(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

function lexists(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** The bytes of a name compared, as the C locale sorts a glob. */
const byBytes = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b));

/** What a shell glob `DIR/*` lists: names without a leading dot, sorted. */
function glob(dir: string): string[] {
  try {
    return readdirSync(dir).filter((n) => !n.startsWith(".")).sort(byBytes);
  } catch {
    return [];
  }
}

const chomp = (s: string): string => s.replace(/\n+$/, "");

interface GitResult {
  ok: boolean;
  /** git's exit code; null when it did not exit on its own */
  code: number | null;
  out: string;
  stderr: string;
}

class Run {
  readonly env: Env;
  readonly io: Io;
  readonly self: string;
  /** bash's $HOME: empty when unset, so an empty home names no folder. */
  readonly home: string;
  /** bash's WHERE after _where. */
  where = "";

  constructor(ctx: RepoContext, io: Io) {
    this.env = ctx.env;
    this.io = io;
    this.self = ctx.self ?? "ack-repo";
    this.home = ctx.env["HOME"] ?? (process.platform === "win32" ? (ctx.env["USERPROFILE"] ?? "") : "");
  }

  line(...fields: string[]): void {
    this.io.out(fields.join(TAB) + "\n");
  }

  fail(code: number, what: string, todo: string): never {
    this.io.err(`ack-repo: ${what}\n`);
    this.io.err(`ack-repo: ${todo}\n`);
    throw new Exit(code);
  }

  usageErr(what: string): never {
    return this.fail(2, what, `usage: ack-repo inspect|accounts|evidence|init|disk-remote (see the header of ${this.self}).`);
  }

  /** `git ARGS`, the stdout without trailing newlines; `cd` is a working directory with its logical PWD. */
  git(args: string[], cd?: string): GitResult {
    const env: Env = gitEnv(cd === undefined ? this.env : { ...this.env, PWD: cd });
    const r = spawnSync("git", args, { env: env as NodeJS.ProcessEnv, ...(cd === undefined ? {} : { cwd: cd }), encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { ok: r.status === 0, code: r.status, out: chomp(r.stdout ?? ""), stderr: r.stderr ?? "" };
  }

  /** _toplevel: the repository's top directory; null outside a repository. */
  toplevel(dir: string): string | null {
    if (!isDir(dir)) return null;
    const r = this.git(["rev-parse", "--show-toplevel"], dir);
    return r.ok && r.out !== "" ? r.out : null;
  }

  /** _where: the top folder, and in this.where "ok" (DIR is it), "home" or "inside". Null outside a work tree. */
  whereIs(dir: string): string | null {
    const top = this.toplevel(dir);
    if (top === null) return null;
    this.where = "ok";
    if (sameDir(top, this.home, this.env)) {
      this.where = "home";
    } else {
      const pre = isDir(dir) ? this.git(["rev-parse", "--show-prefix"], dir) : { ok: false, out: "" };
      if ((pre.ok ? pre.out : "") !== "") this.where = "inside";
    }
    return top;
  }

  /** _remote_is: the URL of TOP's remote NAME names the folder DIR, however it is spelled. */
  remoteIs(top: string, name: string, dir: string): boolean {
    const g = this.git(["-C", top, "config", "--get", `remote.${name}.url`]);
    if (!g.ok || g.out === "") return false;
    let u = process.platform === "win32" ? g.out.replaceAll("\\", "/") : g.out;
    if (!(u.startsWith("/") || /^[A-Za-z]:\//.test(u))) u = `${top}/${u}`;
    return sameDir(u, dir, this.env);
  }
}

/** _host: the host part of a remote URL (empty for a local path). */
function hostOf(url: string): string {
  let u = url;
  if (u.includes("://")) {
    u = u.slice(u.indexOf("://") + 3);
    u = u.slice(u.lastIndexOf("@") + 1);
    return u.replace(/[/:][\s\S]*$/, "");
  }
  if (u.startsWith("/") || u.startsWith("./") || u.startsWith("../") || /^[A-Za-z]:[\\/]/.test(u) || u === "") return "";
  if (u.includes(":")) {
    u = u.slice(0, u.indexOf(":"));
    return u.slice(u.lastIndexOf("@") + 1);
  }
  return "";
}

/** _kind: github|codeberg|gitlab|forge|disk|other, URL already without credentials. */
function kindOf(url: string): string {
  if (url.startsWith("file://") || url.startsWith("/") || url.startsWith("./") || url.startsWith("../") || /^[A-Za-z]:[\\/]/.test(url)) return "disk";
  const h = hostOf(url).replace(/[A-Z]/g, (c) => c.toLowerCase());
  if (h === "") return "disk";
  if (h.includes("github.com")) return "github";
  if (h.includes("codeberg.org")) return "codeberg";
  if (h.includes("gitlab")) return "gitlab";
  if (h.includes("gitea") || h.includes("forgejo") || h.startsWith("git.") || h.includes(".git.")) return "forge";
  return "other";
}

/** The owner segment of a remote URL already without credentials; "-" for a disk copy or a URL that names none. */
function ownerOf(url: string): string {
  const o = kindOf(url) === "disk" ? null : remoteOwner(url); // file://server/share has no owner
  return o === null ? "-" : o.slice(o.indexOf("/") + 1);
}

// ---------------------------------------------------------------- inspect

/** The folders `find` would not count as tests, or descend into. */
const HELPER_DIRS = new Set(["fake", "fakes", "fixture", "fixtures", "testdata", "data", "__snapshots__", "__mocks__"]);
const PRUNED = new Set(["__pycache__", "node_modules", ".git"]);

/** The file count of a tests folder and whether any file lies below a subdirectory: the `find | awk` of the script. */
function countTests(dir: string): { n: number; nested: boolean } {
  let n = 0;
  let nested = false;
  try {
    if (lstatSync(dir).isSymbolicLink()) return { n, nested }; // find does not enter a link given as the start
  } catch {
    return { n, nested };
  }
  const walk = (d: string, depth: number): void => {
    let entries;
    try {
      entries = readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (PRUNED.has(e.name)) continue;
      if (e.isDirectory()) {
        if (HELPER_DIRS.has(e.name)) continue;
        walk(`${d}/${e.name}`, depth + 1);
      } else if (e.isFile() && !e.name.endsWith(".pyc")) {
        n++;
        if (depth > 0) nested = true;
      }
    }
  };
  walk(dir, 0);
  return { n, nested };
}

function ciWorkflows(base: string, ext: string): string[] {
  const dir = `${base}/.github/workflows`;
  return glob(dir).filter((n) => n.endsWith(ext) && isFileAt(`${dir}/${n}`));
}

function cmdInspect(r: Run, args: string[]): void {
  const dir = args[0] === undefined || args[0] === "" ? "." : args[0];
  if (args.length > 1) r.usageErr("inspect takes at most one directory.");
  if (dir.startsWith("-") && !isDir(dir)) r.usageErr(`unknown option '${dir}'.`);
  if (!isDir(dir)) r.fail(2, `'${dir}' is not a directory.`, "pass an existing directory.");
  let base = absDir(dir, r.env);
  if (base === null) r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  const asked = base;
  let top = "";
  const found = r.whereIs(base);
  if (found === null) r.where = "";
  if (r.where === "home") {
    r.line("git", "home", found!);
  } else if (r.where === "inside") {
    r.line("git", "inside", found!);
  } else if (r.where === "ok") {
    top = found!;
    base = top;
    r.line("git", "ok", top);
    const head = r.git(["-C", top, "rev-parse", "--verify", "-q", "HEAD"]);
    let commits = "0";
    if (head.ok) commits = r.git(["-C", top, "rev-list", "--count", "HEAD"]).out.replace(/\s/g, "") || "0";
    r.line("commits", commits);
    const br = r.git(["-C", top, "symbolic-ref", "--short", "-q", "HEAD"]);
    r.line("branch", (br.ok ? br.out : "") || "detached");
    // before the read consent: core.fsmonitor and a filter name commands the repository's own
    // config may set, so both are switched off, and status stays out of a submodule, which it
    // would read with that submodule's config; nothing is written (c126: without
    // --no-optional-locks status refreshes the index). The limit: a git before 2.31 still runs
    // a filter whose name holds `=` (filtersOff)
    const off = filtersOff(r, top);
    const st = spawnSync("git", ["--no-optional-locks", "-C", top, "-c", "core.fsmonitor=false", ...off.args, "status", "--porcelain", "-uall", "--ignore-submodules=dirty"], { env: off.env as NodeJS.ProcessEnv, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    r.line("dirty", String((st.stdout ?? "").split("\n").length - 1));
    for (const [name, raw] of localRemotes(r, top)) {
      const url = stripUrl(raw);
      r.line("remote", name, kindOf(url), url, ownerOf(url));
    }
  } else {
    const refused = gitRefused(base, r.env);
    if (refused !== null) r.line("git", "refused", shown(refused.at), refused.reason);
    else r.line("git", "missing", shown(base));
  }
  // the home folder itself: no signal, test, team or sibling read
  if (sameDir(base, r.home, r.env)) {
    r.line("home", shown(base));
    return;
  }
  // the folder as asked for, not its repository's top: is it kept in sync with a cloud copy?
  const service = syncService(asked, { env: r.env, platform: process.platform, home: r.home, ...(process.platform === "win32" ? { reg: () => regOneDrive(r.env) } : {}) });
  if (service !== null) r.line("sync", service);

  // build and test signals: top level and .github/workflows only
  const has = (f: string): boolean => existsSync(`${base}/${f}`);
  for (const f of ["Makefile.PL", "Build.PL", "dist.ini", "cpanfile"]) if (has(f)) r.line("signal", "perl", f);
  if (has("package.json")) r.line("signal", "node", "package.json");
  for (const f of ["pyproject.toml", "setup.py", "setup.cfg", "requirements.txt"]) if (has(f)) r.line("signal", "python", f);
  if (has("go.mod")) r.line("signal", "go", "go.mod");
  if (has("Cargo.toml")) r.line("signal", "rust", "Cargo.toml");
  // one line only: on a case-insensitive disk Makefile also answers to makefile
  for (const f of ["Makefile", "GNUmakefile"]) {
    if (has(f)) {
      r.line("signal", "make", f);
      break;
    }
  }
  for (const f of [".gitlab-ci.yml", ".woodpecker.yml"]) if (has(f)) r.line("signal", "ci", f);
  for (const ext of [".yml", ".yaml"]) for (const n of ciWorkflows(base, ext)) r.line("signal", "ci", `.github/workflows/${n}`);

  // tests
  for (const d of ["t", "tests", "test", "spec", "__tests__"]) {
    if (!isDir(`${base}/${d}`)) continue;
    const { n, nested } = countTests(`${base}/${d}`);
    r.line("tests", d, String(n), nested ? "nested" : "flat");
  }

  // the team
  for (const d of ["agents", "rules"]) {
    const dd = `${base}/.claude/${d}`;
    r.line("team", d, String(glob(dd).filter((n) => n.endsWith(".md") && isFileAt(`${dd}/${n}`)).length));
  }
  r.line("team", "skills", String(glob(`${base}/.claude/skills`).length));
  const sk = has(".claude/skilletor.json") || has(".claude/skilletor.local.json") || has("skilletor.json");
  r.line("team", "skilletor", sk ? "yes" : "no");
  if (top !== "" && r.git(["-C", top, "for-each-ref", "--count=1", "refs/karr"]).out !== "") r.line("team", "board", "karr");
  else if (isFileAt(`${base}/BOARD.md`)) r.line("team", "board", "file");
  else r.line("team", "board", "none");

  // neighbours with git and the same prefix, then the suggested name
  const name = base.slice(base.lastIndexOf("/") + 1);
  const n = kebab(name);
  const mine = n.split("-")[0]!;
  let parent = base.includes("/") ? base.slice(0, base.lastIndexOf("/")) : base;
  if (parent === "") parent = "/";
  if (mine !== "") {
    // a case-blind glob for the prefix: each small letter matches itself and its capital
    const pat = [...mine].map((c) => (/[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c.replace(/[^a-z0-9]/g, "\\$&"))).join("");
    const re = new RegExp(`^(?:|[Pp]5[-_.]|[Nn][Oo][Dd][Ee][-_.]|[Pp][Yy][-_.])${pat}`);
    let more = 0;
    for (const e of glob(parent)) {
      const s = `${parent}/${e}`;
      if (s === base) continue;
      if (!re.test(e)) continue;
      if (!isDir(s) || !existsSync(`${s}/.git`)) continue;
      if (kebab(e).split("-")[0] !== mine) continue;
      if (more++ < MAX_SIBLINGS) r.line("sibling", shown(s));
    }
    if (more > MAX_SIBLINGS) r.line("sibling-more", String(more - MAX_SIBLINGS));
  }
  r.line("prefix", n);
}

/** At most this many `sibling` lines; the rest is counted in `sibling-more`. */
const MAX_SIBLINGS = 10;

/**
 * The settings that switch off every content filter the config names (c126): on a tracked file
 * whose stat data changed, git status runs the filter's clean or process command. `required`
 * goes too, since git fails on a required filter that has no command. They are `-c` arguments,
 * except for a name that holds `=`: git splits `-c` at the first `=`, so such a name goes into
 * GIT_CONFIG_COUNT and its KEY/VALUE pairs of the environment, after the pairs the caller's
 * environment already carries. Two limits: a git before 2.31 does not read those pairs, so such a
 * filter still runs; and a filter the user set up globally (git-lfs) is off too, so a stat-dirty
 * file of it may count as dirty.
 */
function filtersOff(r: Run, top: string): { args: string[]; env: Env } {
  const g = r.git(["-C", top, "config", "-z", "--name-only", "--get-regexp", "^filter\\..*\\.(clean|process)$"]);
  const names = new Set<string>();
  for (const key of g.ok ? g.out.split("\0") : []) {
    // the name may be empty: `[filter ""]` gives the key filter..clean, and git runs it (c137)
    if (key.startsWith("filter.")) names.add(key.slice("filter.".length, key.lastIndexOf(".")));
  }
  const args: string[] = [];
  const env = gitEnv(r.env);
  const had = /^\d+$/.test(env.GIT_CONFIG_COUNT ?? "") ? Number(env.GIT_CONFIG_COUNT) : 0;
  let count = had;
  for (const n of names) {
    for (const [key, value] of [["clean", ""], ["process", ""], ["required", "false"]] as const) {
      if (n.includes("=")) {
        env[`GIT_CONFIG_KEY_${count}`] = `filter.${n}.${key}`;
        env[`GIT_CONFIG_VALUE_${count}`] = value;
        count++;
      } else {
        args.push("-c", `filter.${n}.${key}=${value}`);
      }
    }
  }
  if (count > had) env.GIT_CONFIG_COUNT = String(count);
  return { args, env };
}

/**
 * The remotes of the repository's own config file, in its order, each with its first URL as
 * written there: no global or system remote, no url.<x>.insteadOf rewrite.
 */
function localRemotes(r: Run, top: string): [string, string][] {
  const g = r.git(["-C", top, "config", "--local", "-z", "--get-regexp", "^remote\\..+\\.url$"]);
  const seen = new Map<string, string>();
  for (const entry of g.ok ? g.out.split("\0") : []) {
    const nl = entry.indexOf("\n");
    const key = nl < 0 ? entry : entry.slice(0, nl);
    if (!key.startsWith("remote.") || !key.endsWith(".url")) continue;
    const name = key.slice("remote.".length, -".url".length);
    if (name !== "" && !seen.has(name)) seen.set(name, nl < 0 ? "" : entry.slice(nl + 1));
  }
  return [...seen];
}

/**
 * _yaml_user: the "user:" value at the first indent level below HOST's entry in a gh/glab
 * hosts file. null when there is none; "" when the value cannot be a user name (a token).
 */
function yamlUser(file: string, host: string): string | null {
  if (!isFileAt(file)) return null;
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  let inb = false;
  let hind = 0;
  let cind = -1;
  let v = "";
  for (const raw of text.split("\n")) {
    const l = raw.replace(/\r$/, "");
    const ind = /^[ \t]*/.exec(l)![0].length;
    const t = l.slice(ind);
    if (t === "" || t.startsWith("#")) continue;
    if (inb && ind <= hind) inb = false;
    if (!inb && t === `${host}:`) {
      inb = true;
      hind = ind;
      cind = -1;
      continue;
    }
    if (inb) {
      if (cind < 0) cind = ind;
      if (ind === cind && t.startsWith("user:")) {
        v = t.slice(5).replace(/[ \t]+#[\s\S]*$/, "").replace(/^[ \t"']+|[ \t"']+$/g, "");
        break;
      }
    }
  }
  if (v === "") return null;
  if (/^(?:gh[pousr]_|github_pat_|glpat-)/.test(v) || /[^A-Za-z0-9._-]/.test(v)) return "";
  if (v.length > 39) return "";
  return v;
}

const lower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const fields = (l: string): string[] => l.replace(/\r$/, "").split(/[ \t]+/).filter((f) => f !== "");

/** _ssh_knows: HOST appears in ~/.ssh/config (Host/HostName) or un-hashed in known_hosts. */
function sshKnows(r: Run, host: string): boolean {
  const read = (p: string): string | null => {
    if (!isFileAt(p)) return null;
    try {
      return readFileSync(p, "utf8");
    } catch {
      return null;
    }
  };
  const cfg = read(`${r.home}/.ssh/config`);
  if (cfg !== null) {
    for (const l of cfg.split("\n")) {
      const f = fields(l);
      const k = lower(f[0] ?? "");
      if ((k === "host" || k === "hostname") && f.slice(1).some((x) => lower(x) === host)) return true;
    }
  }
  const kh = read(`${r.home}/.ssh/known_hosts`);
  if (kh === null) return false;
  for (const l of kh.split("\n")) {
    const first = fields(l)[0] ?? "";
    if (first.startsWith("|")) continue;
    for (const a of lower(first).split(",")) if (first !== "" && (a === host || a.startsWith(`[${host}]:`))) return true;
  }
  return false;
}

/** _accounts: one "account" line per hosting service; the first source that matches wins. */
function accounts(r: Run): void {
  const g = r.git(["config", "--global", "--get-regexp", "^url\\.|^credential\\."]);
  const gitcfg = g.ok ? g.out : "";
  const env = r.env;
  for (const svc of ["github", "gitlab", "codeberg"]) {
    let src = "";
    let name = "";
    let host = "";
    if (svc === "github") {
      host = "github.com";
      if (onPath("gh", env) !== "") {
        const xdg = env["XDG_CONFIG_HOME"] || `${r.home}/.config`;
        const dir = env["GH_CONFIG_DIR"] || `${xdg}/gh`;
        const appdata = env["APPDATA"];
        for (const cfg of [`${dir}/hosts.yml`, appdata ? `${appdata}/GitHub CLI/hosts.yml` : ""]) {
          if (cfg === "") continue;
          const u = yamlUser(cfg, "github.com");
          if (u !== null) {
            src = "gh";
            name = u;
            break;
          }
        }
      }
    } else if (svc === "gitlab") {
      host = "gitlab.com";
      if (onPath("glab", env) !== "") {
        const u = yamlUser(`${env["XDG_CONFIG_HOME"] || `${r.home}/.config`}/glab-cli/config.yml`, "gitlab.com");
        if (u !== null) {
          src = "glab";
          name = u;
        }
      }
    } else {
      host = "codeberg.org";
    }
    if (src === "") {
      if (sshKnows(r, host)) {
        src = "ssh";
      } else if ([`//${host}/`, `//${host}:`, `@${host}:`, `@${host}/`, `//${host}.helper`, `//${host}.username`, `//${host}.usehttppath`].some((p) => gitcfg.includes(p))) {
        src = "gitconfig";
      }
    }
    if (src !== "") r.line("account", svc, src, name);
  }
}

function cmdAccounts(r: Run, args: string[]): void {
  if (args.length > 0) r.usageErr("accounts takes no argument.");
  accounts(r);
}

// ---------------------------------------------------------------- evidence

function cmdEvidence(r: Run, args: string[]): void {
  let dir = "";
  const skips: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--skip") {
      if (i + 1 >= args.length) r.usageErr("--skip needs a value.");
      const raw = args[++i]!;
      const s = normSkip(raw, process.platform === "win32");
      if (!s.ok) {
        const what = s.why === "absolute" ? "is an absolute path" : s.why === "parent" ? "climbs out with '..'" : "names no path below DIR";
        r.fail(2, `--skip '${raw}' ${what}.`, "pass a path inside DIR, relative to it, such as --skip docs.");
      }
      skips.push(s.path);
      continue;
    }
    if (a.startsWith("-") && !isDir(a)) r.usageErr(`unknown option '${a}'.`);
    if (dir !== "") r.usageErr("evidence takes at most one directory.");
    dir = a;
  }
  if (dir === "") dir = ".";
  if (!isDir(dir)) r.fail(2, `'${dir}' is not a directory.`, "pass an existing directory.");
  const base = absDir(dir, r.env);
  if (base === null) r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  if (sameDir(base, r.home, r.env)) {
    r.fail(2, `'${shown(base)}' is your home folder, which is no project.`, "run ack-repo evidence in the project's folder.");
  }
  const s = scanDir(base, skips);
  // git answers about the identity and the authors; their values stay here, never printed
  // exit 1 is git's "no such key"; any other failure (an unreadable config) leaves it unknown
  const identity = (key: string): string[] => {
    const g = r.git(["config", "--get", key], base);
    if (g.ok) return ["observed", key, g.out.trim() !== "" ? "set" : "missing"];
    return g.code === 1 ? ["observed", key, "missing"] : ["unknown", key, "-"];
  };
  let authors: string[] = ["unknown", "-", "-"];
  if (r.toplevel(base) !== null) {
    let n = 0;
    let known = true;
    if (r.git(["rev-parse", "--verify", "-q", "HEAD"], base).ok) {
      const g = r.git(["shortlog", "-s", "HEAD"], base);
      known = g.ok;
      n = g.out.split("\n").filter((l) => l.trim() !== "").length;
    }
    if (known) authors = ["observed", "git", String(n)];
  }
  const at = (f: { file: string; line: number }): string => `${safeName(f.file)}:${f.line}`;
  r.line("evidence", shown(base));
  for (const f of s.check) r.line("check", "declared", at(f), clean(f.value));
  if (s.check.length === 0) r.line("check", "unknown", "-", "-");
  for (const f of s.run) r.line("run", "declared", at(f), clean(f.value));
  r.line("identity", ...identity("user.name"));
  r.line("identity", ...identity("user.email"));
  r.line("authors", ...authors);
  for (const f of s.contributing) r.line("contributing", "observed", safeName(f), "yes");
  if (s.contributing.length === 0) r.line("contributing", "observed", "-", "no");
  for (const f of s.license) r.line("license", "observed", safeName(f), "yes");
  if (s.license.length === 0) r.line("license", "observed", "-", "no");
  for (const f of s.ci) r.line("ci", "declared", at(f), clean(f.value));
  if (s.ci.length === 0) r.line("ci", "unknown", "-", "-");
  for (const f of s.prefix) r.line("prefix", "declared", at(f), clean(f.value));
  if (s.prefix.length === 0) r.line("prefix", "unknown", "-", "-");
  for (const f of s.read) r.line("read", safeName(f));
  for (const p of skips) r.line("skipped", clean(p), "excluded");
  for (const [f, why] of s.skipped) r.line("skipped", safeName(f), why);
  for (const [f, n] of s.partial) r.line("partial", safeName(f), String(n));
}

// ---------------------------------------------------------------- init

function cmdInit(r: Run, args: string[]): void {
  let dir = "";
  let own = false;
  for (const a of args) {
    if (a === "--own") {
      own = true;
      continue;
    }
    if (a.startsWith("-") && !isDir(a)) r.usageErr(`unknown option '${a}'.`);
    if (dir !== "") r.usageErr("init takes at most one directory.");
    dir = a;
  }
  dir = dir === "" ? "." : dir;
  if (!isDir(dir)) r.fail(2, `'${dir}' is not a directory.`, "create it or pass an existing directory.");
  const abs = absDir(dir, r.env);
  if (abs === null) r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  dir = abs;
  const sh = shown(dir);
  const refused = gitRefused(dir, r.env);
  if (refused !== null) {
    r.fail(3, `git refuses to read the repository at '${shown(refused.at)}': ${refused.reason}.`, "tell the user; the fix is theirs. Nothing was changed.");
  }
  if (sameDir(dir, r.home, r.env)) {
    r.fail(2, `'${sh}' is your home folder, which is no project.`, "create a folder for the project and run ack-repo init there.");
  }
  const top = r.whereIs(dir);
  if (top !== null) {
    if (r.where === "ok") {
      r.line("git", "ok", top);
      return;
    }
    if (!own) {
      r.line("git", r.where, top);
      return;
    }
    // --own: a repository of its own inside the other one, unless that one tracks files here
    // core.fsmonitor of the other repository's config is a command: not run for this question
    if (r.git(["-c", "core.fsmonitor=false", "ls-files"], dir).out.split("\n")[0] !== "") {
      r.fail(3, `the repository at '${top}' already tracks files in '${sh}'.`, "a repository of its own would split them off: ask the user where they belong; nothing was changed.");
    }
  } else if (r.git(["-C", dir, "rev-parse", "--git-dir"]).ok) {
    // a bare repository or a .git directory has no work tree but is a repository all the same
    r.line("git", "ok", sh);
    return;
  }
  if (!(r.git(["init", "-q", dir]).ok && r.git(["-C", dir, "symbolic-ref", "HEAD", "refs/heads/main"]).ok)) {
    r.fail(1, `git init failed in '${sh}'.`, "check that the directory is writable.");
  }
  if (!lexists(`${dir}/.gitignore`)) {
    try {
      writeFileSync(`${dir}/.gitignore`, ".claude/settings.local.json\n.env\n*.key\n");
    } catch {
      r.fail(1, `cannot write '${sh}/.gitignore'.`, "check that the directory is writable.");
    }
  }
  r.line("git", "created", sh);
}

// ---------------------------------------------------------------- disk-remote

function writable(p: string): boolean {
  try {
    accessSync(p, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function cmdDiskRemote(r: Run, args: string[]): void {
  let target = "";
  let name = "";
  let dir = ".";
  let explicit = false;
  for (let i = 0; i < args.length; ) {
    const a = args[i]!;
    if (a === "--name") {
      if (args.length - i < 2) r.usageErr("--name needs a value.");
      name = args[i + 1]!;
      explicit = true;
      i += 2;
    } else if (a === "--dir") {
      if (args.length - i < 2) r.usageErr("--dir needs a value.");
      dir = args[i + 1]!;
      i += 2;
    } else if (a.startsWith("-")) {
      r.usageErr(`unknown option '${a}'.`);
    } else {
      if (target !== "") r.usageErr("disk-remote takes one target directory.");
      target = a;
      i++;
    }
  }
  if (target === "") r.usageErr("disk-remote needs a target directory.");
  if (!isDir(dir)) r.fail(2, `'${dir}' is not a directory.`, "pass the repository with --dir.");
  const abs = absDir(dir, r.env);
  if (abs === null) r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  dir = abs;
  const sh = shown(dir);
  if (sameDir(dir, r.home, r.env)) {
    r.fail(2, `'${sh}' is your home folder, which is no project.`, "create a folder for the project, run ack-repo init there, then disk-remote.");
  }
  const top = r.whereIs(dir);
  if (top === null) r.fail(2, `'${sh}' is not a git repository.`, "run ack-repo init first.");
  // a copy of the repository above, and a remote in its config, would be the wrong one
  if (r.where !== "ok") {
    r.fail(2, `'${sh}' has no repository of its own; it lies in the one at '${top}'.`, `run ack-repo init --own '${sh}' first (after the user's yes), then disk-remote.`);
  }
  if (!isDir(target)) r.fail(2, `the target '${target}' does not exist.`, "mount or create it, then run ack-repo again.");
  if (!writable(target)) r.fail(2, `the target '${target}' is not writable.`, "check the permissions or the mount.");
  const ptop = physDir(top, r.env) ?? top;
  const ptarget = physDir(target, r.env);
  if (ptarget === null) r.fail(2, `cannot enter '${target}'.`, "check its permissions.");
  if (`${ptarget}/`.startsWith(`${ptop}/`)) r.fail(2, `the target '${target}' lies inside the repository.`, `pick a directory outside '${top}'.`);
  target = absDir(target, r.env) ?? target;
  const repo = top.slice(top.lastIndexOf("/") + 1);
  const bare = `${target}/${repo}.git`;
  const sbare = `${shown(target)}/${repo}.git`;
  const remotes = (): string[] => r.git(["-C", top, "remote"]).out.split("\n");
  if (!explicit) {
    name = "origin";
    if (remotes().includes("origin")) {
      name = "backup";
      // run again for a copy made as origin
      if (r.remoteIs(top, "origin", bare)) name = "origin";
    }
  }
  const nameOk = name === "" || name.startsWith("-") ? false : spawnSync("git", ["check-ref-format", `refs/remotes/${name}/x`], { env: gitEnv(r.env) as NodeJS.ProcessEnv, stdio: "ignore" }).status === 0;
  if (!nameOk) r.fail(2, `'${name}' cannot be the name of a remote.`, "pass a name of letters, digits and dashes with --name, such as --name usb.");
  let state: string;
  if (remotes().includes(name)) {
    // the same copy again (a team made before the push lines): complete them, push
    if (!r.remoteIs(top, name, bare)) {
      r.fail(3, `the remote '${name}' already exists and is not the copy at '${sbare}'.`, "pick another name with --name; nothing was changed.");
    }
    state = "updated";
  } else if (lexists(bare)) {
    r.fail(3, `'${sbare}' already exists.`, "pick another target or remove it yourself; nothing was changed.");
  } else {
    if (!r.git(["init", "-q", "--bare", bare]).ok) r.fail(1, `cannot create '${sbare}'.`, "check that the target is writable.");
    const branch = r.git(["-C", top, "symbolic-ref", "-q", "HEAD"]);
    if (branch.ok && branch.out !== "") r.git([`--git-dir=${bare}`, "symbolic-ref", "HEAD", branch.out]);
    if (!r.git(["-C", top, "remote", "add", name, bare]).ok) {
      rmSync(bare, { recursive: true, force: true });
      r.fail(1, `cannot add the remote '${name}'.`, "check the repository's config.");
    }
    state = "created";
  }
  // what a plain `git push NAME` carries from now on: branches and tags, never forced (a
  // moved tag is refused); karr's cards forced, since karr writes each card as a new
  // commit without parent, but not to origin, which karr itself keeps in sync
  const push = ["refs/heads/*:refs/heads/*", "refs/tags/*:refs/tags/*"];
  if (name !== "origin") push.push("+refs/karr/*:refs/karr/*");
  const have = r.git(["-C", top, "config", "--get-all", `remote.${name}.push`]).out.split("\n");
  for (const spec of push) {
    if (have.includes(spec)) continue;
    if (!r.git(["-C", top, "config", "--add", `remote.${name}.push`, spec]).ok) {
      r.fail(1, `cannot write the push lines of the remote '${name}'.`, "check the repository's config, then run ack-repo disk-remote again.");
    }
  }
  r.line("remote", state, name, sbare);
  if (!r.git(["-C", top, "rev-parse", "--verify", "-q", "HEAD"]).ok) {
    r.line("push", "skipped", "no commit yet");
    return;
  }
  // branches always, tags and karr's cards (refs/karr/*) when there are any. Into the new,
  // empty repository every ref is a new one, so nothing needs force, and origin gets the
  // cards once; a copy made before is updated with the push lines, as later pushes are.
  let what = "all branches";
  const specs: string[] = [];
  if (state === "created") specs.push("refs/heads/*:refs/heads/*");
  if (r.git(["-C", top, "for-each-ref", "--count=1", "refs/tags"]).out !== "") {
    if (state === "created") specs.push("refs/tags/*:refs/tags/*");
    what += ", tags";
  }
  if (r.git(["-C", top, "for-each-ref", "--count=1", "refs/karr"]).out !== "" && (state === "created" || name !== "origin")) {
    if (state === "created") specs.push("refs/karr/*:refs/karr/*");
    what += ", refs/karr";
  }
  if (r.git(["-C", top, "push", "-q", name, ...specs]).ok) {
    r.line("push", "ok", what);
  } else {
    r.fail(1, `the push to '${sbare}' failed.`, `run: git -C '${top}' push ${name}${specs.map((s) => ` '${s}'`).join("")}`);
  }
}

/** `ack repo ARGS`: returns the exit code. */
export function runRepo(args: string[], ctx: RepoContext, io: Io): number {
  const r = new Run(ctx, io);
  try {
    if (onPath("git", ctx.env) === "") r.fail(2, "git is not installed.", "install git and run ack-repo again.");
    const [sub, ...rest] = args;
    if (sub === undefined) r.usageErr("missing subcommand.");
    switch (sub) {
      case "inspect":
        cmdInspect(r, rest);
        break;
      case "accounts":
        cmdAccounts(r, rest);
        break;
      case "evidence":
        cmdEvidence(r, rest);
        break;
      case "init":
        cmdInit(r, rest);
        break;
      case "disk-remote":
        cmdDiskRemote(r, rest);
        break;
      case "-h":
      case "--help":
      case "help":
        io.out(REPO_HELP.join("\n") + "\n");
        break;
      default:
        r.usageErr(`unknown subcommand '${sub}'.`);
    }
    return 0;
  } catch (e) {
    if (e instanceof Exit) return e.code;
    throw e;
  }
}

/** The entry's call: the real environment, the script path from ACK_SELF, output written at the end. */
export function repoMain(args: string[]): number {
  const out: string[] = [];
  const err: string[] = [];
  const self = process.env["ACK_SELF"];
  const code = runRepo(args, { env: process.env, ...(self ? { self } : {}) }, { out: (s) => out.push(s), err: (s) => err.push(s) });
  writeAll(1, out.join(""));
  writeAll(2, err.join(""));
  return code;
}

function writeAll(fd: number, text: string): void {
  const buf = Buffer.from(text);
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync(fd, buf, off);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EAGAIN") return; // a closed pipe: nothing to tell
    }
  }
}
