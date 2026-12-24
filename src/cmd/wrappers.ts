// ack-wrappers: install and manage the claude_with_<provider> wrappers. Port of bin/ack-wrappers.
//   ack-wrappers list [--dir DIR]
//   ack-wrappers install <provider> [--permissions ask|allow|skip] [--dir DIR] [--replace]
//   ack-wrappers uninstall <provider|danger> [--dir DIR]
//   ack-wrappers path-fix [--dir DIR]
//   ack-wrappers dir [--dir DIR]
//   ack-wrappers key-template <provider>      ack-wrappers key-edit <provider>
//   ack-wrappers set <provider> KEY=VALUE...
//   ack-wrappers test <provider> [--tools] [--dir DIR]
//   ack-wrappers probe-local
//   ack-wrappers new-provider <name> --url URL --model MODEL [--key-var VAR] ...
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  accessSync,
  chmodSync,
  closeSync,
  constants,
  cpSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { isatty } from "node:tty";
import {
  ACK_KNOWN_KEYS,
  ackPaths,
  absDir,
  findClaude,
  homeOf,
  isWord,
  keyRead,
  kitSum,
  loadProvider,
  onPath,
  providerNames,
  stripUrl,
  trim,
  validPort,
  type Env,
  type Provider,
} from "../lib/index.ts";
import { launchable } from "../lib/winexec.ts";
import { guarded, Quit, type Ctx } from "./console-io.ts";

const MARK = "agent-construction-kit wrapper v1";
/** Line 2 of the starter SETUP-PROVIDER.md has the AI write before the kit is installed. */
const SETUP_MARK = "agent-construction-kit setup-provider v1";
const PROMPT = "Reply with the single word OK";
/** test --tools: the file with the random token, alone in the child's folder, so its bare name is enough. */
const NOTE = "note.txt";
const TOOLS_PROMPT = `Read the file ${NOTE} in the current folder with the Read tool and reply with exactly the text it contains.`;
/**
 * The Read tool and nothing else. --tools limits only the built-in tools and --strict-mcp-config only drops the user's own MCP
 * servers; those of a starter's --mcp-config stay, so --disallowedTools takes their tools away. The options take several values, so they follow the prompt.
 */
const TOOLS_ARGS = ["--strict-mcp-config", "--tools", "Read", "--allowedTools", "Read", "--disallowedTools", "mcp__*"];
/** The variables that may hold a relative path the kit or Claude Code reads. */
const PATH_VARS = new Set(["ACK_CLAUDE_BIN", "ACK_PROXY_BIN", "ACK_CONFIG_DIR", "ACK_DATA_DIR", "ACK_STATE_DIR", "XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_STATE_HOME", "CLAUDE_CONFIG_DIR", "TMPDIR"]);
/** What list says of a claude_with_danger the kit made before it stopped offering one. */
const DANGER_DESC = "an earlier starter without a provider, no longer offered";
const WIN = process.platform === "win32";
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ small file helpers

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};
const isFile = (p: string): boolean => {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
};
/** `-e` or `-L`: something is there, a dangling link included. */
const present = (p: string): boolean => {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
};
const isLink = (p: string): boolean => {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};
const writable = (p: string): boolean => {
  try {
    accessSync(p, constants.W_OK);
    return true;
  } catch {
    return false;
  }
};
const slashes = (p: string): string => (WIN ? p.replaceAll("\\", "/") : p);
const lines = (text: string): string[] => {
  const l = text.split("\n");
  if (l.at(-1) === "") l.pop();
  return l;
};
/** The first bytes of a file as text: enough for the first two lines of a starter, never a whole binary. */
function head(p: string, max = 65536): string {
  const fd = openSync(p, "r");
  try {
    const buf = Buffer.alloc(Math.min(max, Math.max(fstatSync(fd).size, 0)));
    const n = readSync(fd, buf, 0, buf.length, 0);
    return buf.subarray(0, n).toString("utf8");
  } finally {
    closeSync(fd);
  }
}

// ------------------------------------------------------------------ options

interface Opts {
  perm: string;
  dir: string;
  replace: boolean;
  tools: boolean;
  url: string;
  model: string;
  context: string;
  thinking: string;
  keyVar: string;
  small: string;
  maxOut: string;
  desc: string;
  args: string[];
}

export async function runWrappers(argv: string[], ctx: Ctx): Promise<number> {
  const w = new Wrappers(ctx);
  return guarded(ctx.io, () => w.run(argv)).finally(() => w.dispose());
}

class Wrappers {
  private readonly io;
  private readonly env: Env;
  private readonly share: string;
  private readonly root: string;
  private readonly home: string;
  private tmp = "";
  private lock = "";
  private child: ChildProcess | null = null;
  private opts!: Opts;
  private allowed = "";
  private removeHandlers: () => void = () => {};
  private cfg: string;
  private state: string;
  private dataDir: string;

  constructor(private readonly ctx: Ctx) {
    this.io = ctx.io;
    this.env = ctx.env;
    this.share = ctx.share;
    this.root = ctx.root;
    this.home = homeOf(ctx.env);
    const p = ackPaths(ctx.env);
    this.cfg = p.configDir;
    this.state = p.stateDir;
    this.dataDir = p.dataDir;
  }

  // ---- process-level cleanup (the traps of the shell script) ----

  private cleanup(): void {
    if (this.tmp !== "") {
      try {
        rmSync(this.tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        // Windows keeps the folder a process still works in; the lock below has to go all the same
      }
      this.tmp = "";
    }
    if (this.lock !== "") {
      rmSync(`${this.lock}/pid`, { force: true });
      try {
        rmdirSync(this.lock);
      } catch {
        // not empty or gone
      }
      this.lock = "";
    }
  }

  private installSignalHandlers(): void {
    const onSignal = (code: number) => () => {
      try {
        this.child?.kill("SIGTERM");
      } catch {
        // gone
      }
      this.cleanup();
      process.exit(code);
    };
    const hs: [NodeJS.Signals, () => void][] = [
      ["SIGINT", onSignal(130)],
      ["SIGTERM", onSignal(143)],
      ["SIGHUP", onSignal(129)],
    ];
    for (const [s, h] of hs) process.on(s, h);
    const onExit = () => this.cleanup();
    process.on("exit", onExit);
    this.removeHandlers = () => {
      for (const [s, h] of hs) process.off(s, h);
      process.off("exit", onExit);
    };
  }

  dispose(): void {
    this.removeHandlers();
    this.cleanup();
  }

  // ---- helpers ----

  private out(s: string): void {
    this.io.out(`${s}\n`);
  }
  private err(s: string): void {
    this.io.err(`${s}\n`);
  }
  private usageErr(msg: string): never {
    this.err(`ack-wrappers: ${msg}`);
    this.err(`ack-wrappers: usage: ack-wrappers list|install|uninstall|path-fix|dir|key-template|key-edit|set|test|probe-local|new-provider (see the header of ${join(this.root, "bin", "ack-wrappers")}).`);
    throw new Quit(2);
  }

  private ostype(): string {
    const o = this.env["OSTYPE"];
    if (o !== undefined && o !== "") return o;
    return ({ linux: "linux-gnu", darwin: "darwin", win32: "msys" } as Record<string, string>)[process.platform] ?? "linux-gnu";
  }
  private get isWindows(): boolean {
    return WIN || /^(msys|cygwin)/.test(this.ostype());
  }

  /** The folder the script runs in as the shell names it ($PWD). */
  private pwd(): string {
    const p = this.env["PWD"];
    if (p && isDir(p)) return slashes(p);
    return slashes(process.cwd());
  }
  /** _absdir: logical absolute path of an existing directory a user can enter, else "". */
  private absdir(d: string): string {
    const a = absDir(d, this.env);
    if (a === null) return "";
    try {
      if (!WIN) accessSync(a, constants.X_OK);
    } catch {
      return "";
    }
    return slashes(a);
  }
  /** _abspath: also for directories that do not exist yet. */
  private abspath(path: string): string {
    let p = path;
    while (p.endsWith("/") && p.slice(0, -1) !== "") p = p.slice(0, -1);
    if (isDir(p)) {
      const a = this.absdir(p);
      if (a !== "") return a;
    }
    return p.startsWith("/") || /^[A-Za-z]:/.test(p) ? p : `${this.pwd()}/${p}`;
  }
  private physical(d: string): string | null {
    try {
      return slashes(realpathSync(d));
    } catch {
      return null;
    }
  }
  /** _norm: the form for comparing PATH entries. */
  private norm(dir: string): string {
    let d = slashes(dir);
    while (d.endsWith("/") && d.slice(0, -1) !== "") d = d.slice(0, -1);
    if (isDir(d)) d = this.physical(d) ?? d;
    return this.isWindows ? d.toLowerCase() : d;
  }
  private pathEntries(): string[] {
    return (this.env["PATH"] ?? "").split(delimiter);
  }
  private dirOnPath(dir: string): boolean {
    const want = this.norm(dir);
    for (const e of this.pathEntries()) {
      if (e === "") continue;
      if (this.norm(e) === want) return true;
    }
    return false;
  }
  private static dq(s: string): string {
    return s.replace(/[\\"$`]/g, "\\$&");
  }
  private checkHash(key: string, value: string): void {
    if (/[ \t\n\v\f\r]#/.test(value)) this.usageErr(`the value of ${key} contains whitespace followed by '#', where the loader cuts the line.`);
  }

  private parse(args: string[], allowed: string): void {
    this.allowed = allowed;
    const o: Opts = { perm: "", dir: "", replace: false, tools: false, url: "", model: "", context: "", thinking: "", keyVar: "", small: "", maxOut: "", desc: "", args: [] };
    let i = 0;
    while (i < args.length) {
      const a = args[i]!;
      if (a === "--") {
        o.args.push(...args.slice(i + 1));
        break;
      }
      if (a.startsWith("--")) {
        const eq = a.indexOf("=");
        const opt = eq < 0 ? a : a.slice(0, eq);
        if (!` ${allowed} `.includes(` ${opt} `)) this.usageErr(`unknown option '${opt}' for this subcommand.`);
        if (opt === "--replace") {
          o.replace = true;
          i++;
          continue;
        }
        if (opt === "--tools") {
          o.tools = true;
          i++;
          continue;
        }
        let val: string;
        if (eq >= 0) {
          val = a.slice(eq + 1);
          i++;
        } else {
          if (args.length - i < 2) this.usageErr(`${opt} needs a value.`);
          val = args[i + 1]!;
          i += 2;
        }
        if (val === "") this.usageErr(`${opt} needs a non-empty value.`);
        switch (opt) {
          case "--dir": o.dir = val; break;
          case "--url": o.url = val; break;
          case "--model": o.model = val; break;
          case "--context": o.context = val; break;
          case "--thinking": o.thinking = val; break;
          case "--key-var": o.keyVar = val; break;
          case "--small-model": o.small = val; break;
          case "--max-output": o.maxOut = val; break;
          case "--description": o.desc = val; break;
          default: o.perm = val;
        }
        continue;
      }
      o.args.push(a);
      i++;
    }
    this.opts = o;
  }
  private needNames(min: number): void {
    if (this.opts.args.length < min) this.usageErr("missing argument (a provider name).");
  }
  private validName(n: string): void {
    if (n === "" || /[^a-z0-9_-]/.test(n) || n.startsWith("-")) this.usageErr(`'${n}' is not a valid provider name (a-z, 0-9, - and _).`);
  }

  private perm = "";
  private prov: Provider | null = null;
  private desc = "";
  /** _select: loads the provider; sets perm, prov, desc. */
  private select(name: string): void {
    this.prov = loadProvider(name, this.share, this.env);
    this.perm = this.opts.perm || "ask";
    this.desc = this.prov.get("DESCRIPTION");
    if (!["ask", "allow", "skip"].includes(this.perm)) this.usageErr(`'${this.perm}' is not a permission mode (ask, allow or skip).`);
  }

  // ---- where wrappers live ----

  private static vmDir(d: string): boolean {
    return /\/\.(nvm|volta|asdf|fnm)\/|\/node_modules\/|\/versions\//.test(`${slashes(d)}/`);
  }
  private firstWrapperDir(): string | null {
    for (const d of this.pathEntries()) {
      if (d === "" || !isDir(d) || !writable(d)) continue;
      if (Wrappers.vmDir(d)) continue;
      let names: string[];
      try {
        names = readdirSync(d);
      } catch {
        continue;
      }
      for (const n of names) {
        if (!n.startsWith("claude_with_") || n.includes(".")) continue;
        const a = this.absdir(d);
        if (a !== "") return a;
        return null;
      }
    }
    return null;
  }
  private scanPathFor(file: string): string | null {
    for (const d of this.pathEntries()) {
      if (d === "" || !isDir(d)) continue;
      if (present(join(d, file))) {
        const a = this.absdir(d);
        return a === "" ? null : a;
      }
    }
    return null;
  }
  /** _target_dir: --dir, dir of the first claude_with_* on PATH, dir of claude when that is ~/bin, else $HOME/.local/bin. */
  private targetDir(): string {
    if (this.opts.dir !== "") return this.abspath(this.opts.dir);
    const first = this.firstWrapperDir();
    if (first !== null) return first;
    const claude = findClaude(this.env);
    if (claude !== null && claude.includes("/")) {
      let cdir = claude.slice(0, claude.lastIndexOf("/"));
      if (cdir !== "" && isDir(cdir) && writable(cdir)) {
        cdir = this.absdir(cdir);
        const cphys = this.physical(cdir);
        for (const h of [`${this.home}/.local/bin`, `${this.home}/bin`]) {
          if (!isDir(h)) continue;
          const a = this.absdir(h);
          if (cdir === a || (cphys !== null && cphys === this.physical(h))) return cdir;
        }
      }
    }
    return `${this.home}/.local/bin`;
  }
  /** _find_wrapper_dir: --dir, else PATH, else the default target. */
  private findWrapperDir(name: string): string {
    if (this.opts.dir === "") {
      const d = this.scanPathFor(`claude_with_${name}`);
      if (d !== null) return d;
    }
    return this.targetDir();
  }
  private static squeeze(p: string): string {
    return p.replace(/\/{2,}/g, "/");
  }
  /** _data_abs: the data directory, absolute; refuses ".." components. */
  private dataAbs(): string {
    const d = slashes(this.dataDir);
    if (`/${d}/`.includes("/../")) {
      this.err(`ack-wrappers: ACK_DATA_DIR (${this.dataDir}) contains a '..' component.`);
      this.err("ack-wrappers: give an absolute path without '..', or unset ACK_DATA_DIR.");
      throw new Quit(2);
    }
    return Wrappers.squeeze(this.abspath(d));
  }

  // ---- state of a wrapper file ----

  private fileState(f: string): { state: "absent" | "installed" | "setup" | "foreign"; perm: string } {
    if (isLink(f)) return { state: "foreign", perm: "-" };
    if (!present(f)) return { state: "absent", perm: "-" };
    if (!isFile(f)) return { state: "foreign", perm: "-" };
    let text = "";
    try {
      text = head(f);
    } catch {
      // unreadable: foreign
    }
    const l2 = (text.split("\n")[1] ?? "").replaceAll("\r", "");
    if (l2.startsWith(`# ${MARK}`) || l2.startsWith(`rem ${MARK}`)) {
      const k = l2.indexOf("permissions=");
      let perm = k >= 0 ? l2.slice(k + "permissions=".length) : l2;
      const sp = perm.indexOf(" ");
      if (sp >= 0) perm = perm.slice(0, sp);
      return { state: "installed", perm };
    }
    // the starter of SETUP-PROVIDER.md: the kit replaces it, keeping a backup in case a key went in after all
    if (l2.startsWith(`# ${SETUP_MARK}`) || l2.startsWith(`rem ${SETUP_MARK}`)) return { state: "setup", perm: "-" };
    return { state: "foreign", perm: "-" };
  }

  /** The state of a starter: the bash file's, but `setup` when a setup .cmd sits beside it on Windows, since cmd and PowerShell run that one. */
  private starterState(file: string): { state: "absent" | "installed" | "setup" | "foreign"; perm: string } {
    const st = this.fileState(file);
    if (st.state !== "foreign" && this.isWindows && this.fileState(`${file}.cmd`).state === "setup") return { state: "setup", perm: "-" };
    return st;
  }

  private wrapperText(name: string, perm: string, data: string): string {
    return `#!/usr/bin/env bash\n# ${MARK} provider=${name} permissions=${perm}\nexec "${Wrappers.dq(this.bashPath(data))}/claude-with" --provider ${name} --permissions ${perm} -- "$@"\n`;
  }
  /** A path as bash reads it: C:/x becomes /c/x on Windows. */
  private bashPath(p: string): string {
    if (!WIN) return p;
    const m = /^([A-Za-z]):\/?(.*)$/.exec(slashes(p));
    return m ? `/${m[1]!.toLowerCase()}/${m[2]}` : slashes(p);
  }
  private bashWindows(): string | null {
    const b = onPath("bash", this.env);
    if (b === "") return null;
    let w = b.replaceAll("/", "\\");
    const m = /^(.*)\\usr\\bin\\bash\.exe$/i.exec(w);
    if (m && isFile(`${m[1]}\\bin\\bash.exe`)) w = `${m[1]}\\bin\\bash.exe`;
    return w;
  }
  private cmdText(name: string, perm: string, bashW: string): string {
    return `@"${bashW}" "%~dp0claude_with_${name}" %*\r\nrem ${MARK} provider=${name} permissions=${perm}\r\n`;
  }

  /** _foreign_note: the path with its kind, size and date. Never its content: a hand-written starter often carries a key. */
  private foreignNote(p: string): string {
    if (isLink(p)) return `${p} (a symbolic link)`;
    if (!isFile(p)) return `${p} (not a regular file)`;
    let st;
    try {
      st = statSync(p);
    } catch {
      return p;
    }
    const d = new Date(st.mtimeMs);
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]!;
    const now = Date.now();
    const recent = st.mtimeMs >= now - 15778476000 && st.mtimeMs <= now;
    const tm = recent ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : String(d.getFullYear());
    return `${p} (${st.size} bytes, last changed ${mon} ${d.getDate()} ${tm})`;
  }
  private showForeign(p: string): void {
    this.out(`foreign\t${p}`);
    if (isLink(p)) this.out(`symlink\t${p}\t${readlinkSync(p)}`);
    this.err(`ack-wrappers: ${this.foreignNote(p)} was not created by agent-construction-kit, so it was left alone.`);
  }
  private foreignMsg(what: string, hint: string): void {
    this.err(`ack-wrappers: ${what} was not created by agent-construction-kit, so it was left alone.`);
    this.err(`ack-wrappers: ${hint}`);
  }
  /** _backup: moves PATH to PATH.bak-YYYY-MM-DD[-N]; the "backup" line is returned. */
  private backup(p: string): string | null {
    const t = new Date();
    const day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    let b = `${p}.bak-${day}`;
    let n = 1;
    while (present(b)) {
      n++;
      b = `${p}.bak-${day}-${n}`;
    }
    try {
      renameSync(p, b);
    } catch {
      return null;
    }
    return `backup\t${p}\t${b}`;
  }

  /** _resolve: the physical absolute form of PATH, also when its end does not exist yet. */
  private resolve(path: string): string {
    let p = Wrappers.squeeze(this.abspath(slashes(path)));
    while (p.endsWith("/") && p.slice(0, -1) !== "") p = p.slice(0, -1);
    let d = p;
    while (!isDir(d) && d !== "/") {
      d = d.slice(0, d.lastIndexOf("/"));
      if (d === "") d = "/";
    }
    let out = this.physical(d) ?? d;
    let rest = p.slice(d.length);
    if (rest.startsWith("/")) rest = rest.slice(1);
    for (const c of rest.split("/")) {
      if (c === "" || c === ".") continue;
      if (c === "..") {
        out = out.slice(0, out.lastIndexOf("/"));
        if (out === "") out = "/";
      } else out = `${out.replace(/\/$/, "")}/${c}`;
    }
    return Wrappers.squeeze(out);
  }
  private static within(a: string, b: string): boolean {
    return `${a.replace(/\/$/, "")}/`.startsWith(`${b.replace(/\/$/, "")}/`);
  }

  /** _check_data: the data dir must be ours (marker), new or empty; never /, $HOME or above it, and apart from the config and state directories. */
  private checkData(data: string, unlocked: boolean): void {
    const r = this.resolve(data);
    const h = this.resolve(this.home);
    if (Wrappers.within(h, r)) {
      this.err(`ack-wrappers: ${data} is your home directory or contains it, so it cannot be the data directory.`);
      this.err("ack-wrappers: unset ACK_DATA_DIR or point it at an empty folder of its own.");
      throw new Quit(2);
    }
    for (const which of ["config", "state"] as const) {
      const dir = which === "config" ? this.cfg : this.state;
      const o = this.resolve(dir);
      if (Wrappers.within(r, o) || Wrappers.within(o, r)) {
        this.err(`ack-wrappers: ${data} is, contains or lies inside the kit's ${which} directory ${dir}, so it cannot be the data directory.`);
        this.err("ack-wrappers: set ACK_DATA_DIR to a folder apart from ACK_CONFIG_DIR and ACK_STATE_DIR (or XDG_DATA_HOME apart from XDG_CONFIG_HOME and XDG_STATE_HOME).");
        throw new Quit(2);
      }
    }
    if (existsSync(data)) {
      let ok = isDir(data);
      if (ok) {
        try {
          accessSync(data, constants.R_OK | (WIN ? 0 : constants.X_OK));
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        this.err(`ack-wrappers: ${data} is not a readable directory, so it cannot be the data directory.`);
        this.err("ack-wrappers: point ACK_DATA_DIR at an empty or new folder, or fix its permissions.");
        throw new Quit(2);
      }
      // before the lock is held another install may be half-way through making it
      if (!unlocked && !isFile(`${data}/.ack-data`) && readdirSync(data).length > 0) {
        this.err(`ack-wrappers: ${data} exists, is not empty and was not made by agent-construction-kit.`);
        this.err("ack-wrappers: point ACK_DATA_DIR at an empty or new folder, or empty this one.");
        throw new Quit(2);
      }
    }
  }

  private static alive(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }
  private readPid(l: string): string {
    try {
      return (readFileSync(`${l}/pid`, "utf8").split("\n")[0] ?? "").replace(/\r$/, "");
    } catch {
      return "";
    }
  }
  /** _lock_take: remove the lock of PID, a holder that no longer runs; of two runs taking it only one gets it. */
  private lockTake(l: string, pid: string): boolean {
    const aside = `${l}/pid.${process.pid}`;
    try {
      renameSync(`${l}/pid`, aside);
    } catch {
      return false;
    }
    let got = "";
    try {
      got = (readFileSync(aside, "utf8").split("\n")[0] ?? "").replace(/\r$/, "");
    } catch {
      // gone
    }
    if (got !== pid) {
      try {
        renameSync(aside, `${l}/pid`);
      } catch {
        // gone
      }
      return false;
    }
    rmSync(aside, { force: true });
    try {
      rmdirSync(l);
    } catch {
      // not empty
    }
    return true;
  }
  /** _lock_data: one install at a time per data directory; the lock is the directory DATA.lock, its file "pid" the holder's PID. */
  private async lockData(data: string): Promise<void> {
    const l = `${data.replace(/\/$/, "")}.lock`;
    let wait = Number(this.env["ACK_LOCK_WAIT"] ?? "60");
    if (!/^[0-9]+$/.test(this.env["ACK_LOCK_WAIT"] ?? "60")) wait = 60;
    let n = 0;
    try {
      mkdirSync(dirname(l), { recursive: true });
    } catch {
      // the mkdir below says it
    }
    for (;;) {
      try {
        mkdirSync(l);
        this.lock = l;
        // gone before its PID was in it: another run took it for an empty one
        try {
          writeFileSync(`${l}/pid`, `${process.pid}\n`);
        } catch {
          if (!isDir(l)) {
            this.lock = "";
            continue;
          }
        }
        return;
      } catch {
        // held
      }
      const pid = /^[0-9]*$/.test(this.readPid(l)) ? this.readPid(l) : "";
      // our own PID there is an earlier run's: this one holds no lock yet
      if (pid !== "" && (pid === String(process.pid) || !Wrappers.alive(Number(pid))) && this.lockTake(l, pid)) continue;
      n++;
      if (n >= wait) {
        if (pid === "") {
          try {
            rmdirSync(l);
            n = 0;
            continue;
          } catch {
            // not empty
          }
        }
        this.err(`ack-wrappers: another install holds the lock ${l}${pid !== "" ? ` (process ${pid})` : ""} and did not finish within ${wait} seconds.`);
        this.err(`ack-wrappers: run install again once it is done; if no install is running, remove ${l}.`);
        throw new Quit(1);
      }
      await sleep(1000);
    }
  }

  /** The files of the data copy besides share/: the starter and the bundle the copied claude-with runs on. */
  private extraCopies(): [string, string][] {
    return [
      [join(this.root, "bootstrap"), "bootstrap"],
      [join(this.root, "dist", "ack.js"), "dist/ack.js"],
    ];
  }
  /** Copy share/ (and the starter and bundle) to the data dir; drop providers/*.conf and *.mcp.json that no longer ship. */
  private syncShare(data: string): void {
    try {
      mkdirSync(data, { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${data}.`);
      this.err("ack-wrappers: check its permissions or set ACK_DATA_DIR.");
      throw new Quit(1);
    }
    if (this.physical(this.share) === this.physical(data)) return;
    writeFileSync(`${data}/.ack-data`, "agent-construction-kit data directory; the kit overwrites its files here\n");
    if (isDir(`${data}/providers`)) {
      for (const n of readdirSync(`${data}/providers`)) {
        if (!(n.endsWith(".conf") || n.endsWith(".mcp.json"))) continue;
        const f = `${data}/providers/${n}`;
        if (isFile(f) && !existsSync(`${this.share}/providers/${n}`)) rmSync(f, { force: true });
      }
    }
    try {
      cpSync(this.share, data, { recursive: true, force: true });
      for (const [src, rel] of this.extraCopies()) {
        if (!present(src)) continue;
        mkdirSync(dirname(`${data}/${rel}`), { recursive: true });
        if (!WIN) chmodSync(dirname(`${data}/${rel}`), 0o755);
        cpSync(src, `${data}/${rel}`, { recursive: true, force: true });
      }
    } catch {
      this.err(`ack-wrappers: copying the shared files to ${data} failed.`);
      this.err("ack-wrappers: check free space and permissions there.");
      throw new Quit(1);
    }
    const fix = (srcBase: string, dstBase: string): void => {
      const walk = (rel: string): void => {
        const dir = rel === "" ? srcBase : `${srcBase}/${rel}`;
        chmodSync(rel === "" ? dstBase : `${dstBase}/${rel}`, 0o755);
        for (const e of readdirSync(dir, { withFileTypes: true })) {
          const r = rel === "" ? e.name : `${rel}/${e.name}`;
          if (e.isDirectory()) walk(r);
          else if (e.isFile()) chmodSync(`${dstBase}/${r}`, head(`${dstBase}/${r}`, 2).startsWith("#!") ? 0o755 : 0o644);
        }
      };
      walk("");
    };
    if (!WIN) {
      fix(this.share, data);
      for (const [src, rel] of this.extraCopies()) {
        if (!present(src)) continue;
        if (isDir(src)) fix(src, `${data}/${rel}`);
        else chmodSync(`${data}/${rel}`, head(`${data}/${rel}`, 2).startsWith("#!") ? 0o755 : 0o644);
      }
    }
    // ack-doctor compares this with the plugin's files (share/, bootstrap/, dist/) to tell that a refresh is due
    rmSync(`${data}/.ack-sum`, { force: true });
    const sum = kitSum(this.root);
    if (sum !== null) writeFileSync(`${data}/.ack-sum`, `${sum}\n`);
  }

  // ---- entry ----

  async run(argv: string[]): Promise<number> {
    this.installSignalHandlers();
    if (argv.length < 1) this.usageErr("missing subcommand.");
    const [sub, ...rest] = argv as [string, ...string[]];
    switch (sub) {
      case "list": return this.cmdList(rest);
      case "install": return this.cmdInstall(rest);
      case "uninstall": return this.cmdUninstall(rest);
      case "path-fix": return this.cmdPathFix(rest);
      case "dir": return this.cmdDir(rest);
      case "key-template": return this.cmdKeyTemplate(rest);
      case "key-edit": return this.cmdKeyEdit(rest);
      case "set": return this.cmdSet(rest);
      case "test": return this.cmdTest(rest);
      case "probe-local": return this.cmdProbeLocal(rest);
      case "new-provider": return this.cmdNewProvider(rest);
      case "-h":
      case "--help":
      case "help": return this.help();
      default: return this.usageErr(`unknown subcommand '${sub}'.`);
    }
  }

  /** _help: the header comment of bin/ack-wrappers (line 2 up to the first line that is not a comment). */
  private help(): number {
    let text: string;
    try {
      text = readFileSync(join(this.root, "bin", "ack-wrappers"), "utf8");
    } catch {
      return 0;
    }
    const ls = text.split("\n");
    for (let n = 1; n < ls.length; n++) {
      const l = ls[n]!;
      if (!l.startsWith("#")) break;
      const t = l.slice(1);
      this.out(t.startsWith(" ") ? t.slice(1) : t);
    }
    return 0;
  }

  // ---- subcommands ----

  private cmdList(args: string[]): number {
    this.parse(args, "--dir");
    const names = providerNames(this.share, this.env);
    for (const n of names) {
      let desc = "(definition error)";
      try {
        desc = loadProvider(n, this.share, this.env).get("DESCRIPTION");
      } catch {
        // keeps "(definition error)"
      }
      const file = `${this.findWrapperDir(n)}/claude_with_${n}`;
      const st = this.starterState(file);
      this.out(`${n}\t${st.state}\t${st.perm}\t${file}\t${desc}`);
    }
    // claude_with_danger is not offered any more; one the kit made earlier shows, so uninstall can take it
    if (!names.includes("danger")) {
      const file = `${this.findWrapperDir("danger")}/claude_with_danger`;
      const st = this.starterState(file);
      if (st.state === "installed") this.out(`danger\t${st.state}\t${st.perm}\t${file}\t${DANGER_DESC}`);
    }
    return 0;
  }

  private async cmdInstall(args: string[]): Promise<number> {
    this.parse(args, "--permissions --dir --replace");
    this.needNames(1);
    const name = this.opts.args[0]!;
    this.validName(name);
    if (name === "danger") {
      this.err("ack-wrappers: 'danger' is not offered any more.");
      this.err("ack-wrappers: install a provider by its name from ack-wrappers list; ack-wrappers uninstall danger removes an old one.");
      throw new Quit(2);
    }
    this.select(name);
    let dir = this.targetDir();
    let file = `${dir}/claude_with_${name}`;
    let cmdf = `${file}.cmd`;
    const data = this.dataAbs();
    this.checkData(data, true);
    await this.lockData(data);
    this.checkData(data, false); // the path first, whose it is only under the lock
    let bashW = "";
    if (this.isWindows) {
      const b = this.bashWindows();
      if (b === null) {
        this.err("ack-wrappers: cannot determine the path of this bash (cygpath failed).");
        this.err("ack-wrappers: run it from Git Bash.");
        return 1;
      }
      bashW = b;
    }
    this.tmp = mkdtempSync(join(this.env["TMPDIR"] || tmpdir(), "tmp."));
    const newWrapper = this.wrapperText(name, this.perm, data);
    const newCmd = this.isWindows ? this.cmdText(name, this.perm, bashW) : "";
    if (!this.opts.replace) {
      let rc = 0;
      if (this.fileState(file).state === "foreign") {
        this.showForeign(file);
        rc = 3;
      }
      if (this.isWindows && this.fileState(cmdf).state === "foreign") {
        this.showForeign(cmdf);
        rc = 3;
      }
      if (rc === 3) {
        this.err("ack-wrappers: re-run with --replace to keep a .bak-YYYY-MM-DD copy and install over it, or pick another --dir.");
        return 3;
      }
    }
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${dir}.`);
      this.err("ack-wrappers: pass --dir with a writable directory.");
      return 1;
    }
    const abs = this.absdir(dir);
    if (abs !== "") dir = abs;
    file = `${dir}/claude_with_${name}`;
    cmdf = `${file}.cmd`;
    if (!writable(dir)) {
      this.err(`ack-wrappers: ${dir} is not writable.`);
      this.err("ack-wrappers: pass --dir with a folder you can write to.");
      return 1;
    }
    this.syncShare(data);
    for (const kind of ["wrapper", "cmd"] as const) {
      let p = file;
      let text = newWrapper;
      if (kind === "cmd") {
        if (!this.isWindows) continue;
        p = cmdf;
        text = newCmd;
      }
      const s = this.fileState(p);
      let st = "installed";
      if (s.state === "setup") {
        const b = this.backup(p);
        if (b === null) return 1;
        this.out(b);
      } else if (s.state === "foreign") {
        if (this.opts.replace) {
          const b = this.backup(p);
          if (b === null) return 1;
          this.out(b);
        } else return 3;
      } else if (s.state === "installed") st = "updated";
      try {
        writeFileSync(p, text);
      } catch {
        this.err(`ack-wrappers: cannot write ${p}.`);
        this.err(`ack-wrappers: check the permissions of ${dir}.`);
        return 1;
      }
      if (kind === "wrapper" && !WIN) chmodSync(p, 0o755);
      this.out(`${kind}\t${st}\t${name}\t${p}`);
    }
    if (!this.dirOnPath(dir)) {
      if (this.pathPending(dir)) this.out(`path\tpending\t${dir}`);
      else this.out(`path\tmissing\t${dir}`);
    }
    if (this.prov!.get("UNTESTED") === "1") {
      this.out(`note\tuntested\t${name}`);
      this.err(`ack-wrappers: ${name} is set up the way its provider documents it, but nobody has tried it with this kit yet; it may still need a change.`);
    }
    return 0;
  }

  private cmdUninstall(args: string[]): number {
    this.parse(args, "--dir");
    this.needNames(1);
    const name = this.opts.args[0]!;
    this.validName(name);
    const dir = this.findWrapperDir(name);
    const file = `${dir}/claude_with_${name}`;
    const cmdf = `${file}.cmd`;
    const files = [file];
    if (this.isWindows) files.push(cmdf);
    let rc = 0;
    let bad = "";
    for (const p of files) {
      if (this.fileState(p).state === "foreign") {
        this.out(`foreign\t${p}`);
        rc = 3;
        bad = `${bad !== "" ? `${bad} and ` : ""}${p}`;
      }
    }
    if (rc === 3) {
      this.foreignMsg(bad, "If your wrapper lives elsewhere, pass its folder with --dir; otherwise remove the file by hand.");
      return 3;
    }
    for (const p of files) {
      const kind = p === cmdf ? "cmd" : "wrapper";
      const s = this.fileState(p).state;
      if (s === "setup") {
        const b = this.backup(p);
        if (b === null) return 1;
        this.out(b);
        this.out(`${kind}\tremoved\t${name}\t${p}`);
      } else if (s === "installed") {
        rmSync(p, { force: true });
        this.out(`${kind}\tremoved\t${name}\t${p}`);
      } else if (s === "absent" && kind === "wrapper") this.out(`wrapper\tabsent\t${name}\t${p}`);
    }
    return 0;
  }

  private cmdDir(args: string[]): number {
    this.parse(args, "--dir");
    if (this.opts.args.length !== 0) this.usageErr("dir takes no argument.");
    const t = this.targetDir();
    if (this.dirOnPath(t)) this.out(`dir\tok\t${t}`);
    else this.out(`dir\tmissing\t${t}`);
    return 0;
  }

  /** _path_profile: the startup file path-fix writes to (empty for a shell other than bash or zsh), the marked line for DIR, the shell's name. */
  private pathProfile(dir: string): { files: string; line: string; shell: string } {
    let shell = (this.env["SHELL"] ?? "").replace(/^.*\//, "");
    let files = "";
    if (shell === "zsh") files = `${this.home}/.zshrc`;
    else if (shell === "bash" || shell === "") {
      shell = "bash";
      files = `${this.home}/.bashrc`;
      if (this.ostype().startsWith("darwin")) {
        files = `${this.home}/.bash_profile`;
        for (const f of [".bash_profile", ".bash_login", ".profile"]) {
          if (isFile(`${this.home}/${f}`)) {
            files = `${this.home}/${f}`;
            break;
          }
        }
      }
    }
    const h = this.home.replace(/\/+$/, "");
    const line = dir.startsWith(`${h}/`)
      ? `export PATH="$HOME/${Wrappers.dq(dir.slice(h.length + 1))}:$PATH" # agent-construction-kit`
      : `export PATH="${Wrappers.dq(dir)}:$PATH" # agent-construction-kit`;
    return { files, line, shell };
  }
  /** _path_pending: the startup file already carries the marked line for DIR. Never on Windows. */
  private pathPending(dir: string): boolean {
    if (this.isWindows) return false;
    if (!this.home.startsWith("/")) return false;
    const p = this.pathProfile(dir);
    if (p.files === "" || !isFile(p.files)) return false;
    return lines(readFileSync(p.files, "utf8")).includes(p.line);
  }

  private cmdPathFix(args: string[]): number {
    this.parse(args, "--dir");
    const dir = this.targetDir();
    if (this.dirOnPath(dir)) {
      this.out(`path\tok\t${dir}`);
      return 0;
    }
    if (this.isWindows) {
      const shown = dir.replaceAll("/", "\\");
      this.out(`path\tmanual\t${shown}`);
      this.out("ack-wrappers: Windows keeps PATH in the user environment, which this script does not change.");
      this.out(`ack-wrappers: in PowerShell run: [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path','User') + ';${shown.replaceAll("'", "''")}', 'User') -- then open a new terminal.`);
      return 0;
    }
    if (!this.home.startsWith("/")) this.usageErr("HOME is not set to an absolute path.");
    const { files: f, line, shell } = this.pathProfile(dir);
    if (f === "") {
      this.out(`path\tmanual\t${line}`);
      this.err(`ack-wrappers: path-fix writes the startup files of bash and zsh only, and the login shell here is ${shell}.`);
      this.err(`ack-wrappers: add the line above to the startup file of ${shell} (in its own syntax if it has another), then open a new terminal.`);
      return 0;
    }
    if (isFile(f)) {
      const have = lines(readFileSync(f, "utf8")).find((l) => /^export PATH=.*# agent-construction-kit$/.test(l));
      if (have !== undefined) {
        if (have === line) this.out(`path\tunchanged\t${f}`);
        else this.out(`path\texists\t${f}\t${have}`);
        return 0;
      }
    }
    try {
      let prefix = "";
      if (isFile(f)) {
        const b = readFileSync(f);
        if (b.length > 0 && b[b.length - 1] !== 0x0a) prefix = "\n";
      }
      const fd = openSync(f, "a");
      try {
        writeFileSync(fd, `${prefix}${line}\n`);
      } finally {
        closeSync(fd);
      }
    } catch {
      this.err(`ack-wrappers: cannot write ${f}.`);
      this.err(`ack-wrappers: add the line yourself: ${line}`);
      return 1;
    }
    this.out(`path\tfixed\t${f}`);
    return 0;
  }

  /** _key_template: the key file of a provider, created with mode 600 if missing. */
  private keyTemplate(name: string): string {
    this.validName(name);
    const prov = loadProvider(name, this.share, this.env);
    const v = prov.get("KEY_FILE_VAR");
    const f = prov.get("KEY_FILE");
    if (prov.get("KEY_REQUIRED") === "0" || v === "") {
      this.err(`ack-wrappers: provider '${name}' needs no key file.`);
      this.err(`ack-wrappers: run 'ack-wrappers test ${name}' to check that it works.`);
      throw new Quit(2);
    }
    if (isLink(f) && !existsSync(f)) {
      this.err(`ack-wrappers: ${f} is a symlink to nothing.`);
      this.err("ack-wrappers: remove the link or create what it points to.");
      throw new Quit(2);
    }
    if (!existsSync(f)) {
      const kd = f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : ".";
      try {
        mkdirSync(kd, { recursive: true });
      } catch {
        this.err(`ack-wrappers: cannot create the folder of ${f}.`);
        this.err("ack-wrappers: check its permissions.");
        throw new Quit(1);
      }
      try {
        writeFileSync(f, `${v}=\n`, { mode: 0o600 });
      } catch {
        this.err(`ack-wrappers: cannot write ${f}.`);
        this.err("ack-wrappers: check its permissions.");
        throw new Quit(1);
      }
      try {
        chmodSync(f, 0o600);
      } catch {
        // not everywhere
      }
    }
    return f;
  }
  private cmdKeyTemplate(args: string[]): number {
    this.parse(args, "");
    this.needNames(1);
    this.out(this.keyTemplate(this.opts.args[0]!));
    return 0;
  }
  /** _open_editor: 0 when an editor ran. */
  private openEditor(f: string): boolean {
    const editor = this.env["EDITOR"] ?? "";
    const run = (cmd: string, args: string[], inherit: boolean): boolean => {
      const l = launchable(cmd, args, this.env);
      const r = spawnSync(l.cmd, l.args, { stdio: inherit ? "inherit" : "ignore", env: this.env as NodeJS.ProcessEnv });
      return r.status === 0;
    };
    // a terminal editor needs the real terminal
    if (editor !== "" && isatty(0)) {
      const words = editor.split(/[ \t\n]+/).filter((w) => w !== "");
      const bin = words[0] !== undefined ? onPath(words[0], this.env) : "";
      if (bin !== "" && run(words[0]!, [...words.slice(1), f], true)) return true;
    }
    if (this.isWindows) {
      const n = onPath("notepad", this.env);
      return n !== "" && run(n, [f.replaceAll("/", "\\")], false);
    }
    if (this.ostype().startsWith("darwin")) {
      return onPath("open", this.env) !== "" && run("open", ["-t", f], false);
    }
    // without a display xdg-open may report success and open nothing
    if ((this.env["DISPLAY"] ?? "") === "" && (this.env["WAYLAND_DISPLAY"] ?? "") === "") return false;
    return onPath("xdg-open", this.env) !== "" && run("xdg-open", [f], false);
  }
  private cmdKeyEdit(args: string[]): number {
    this.parse(args, "");
    this.needNames(1);
    const f = this.keyTemplate(this.opts.args[0]!);
    this.out(f);
    if (!this.openEditor(f)) {
      this.err("ack-wrappers: no editor could be started.");
      this.err(`ack-wrappers: open ${f} yourself and put the key after the '='.`);
    }
    return 0;
  }

  /** _conf_put: replace the key in place (drop repeats) or append it. */
  private static confPut(text: string, k: string, v: string): string {
    const out: string[] = [];
    let done = false;
    for (const line of lines(text)) {
      const t = trim(line);
      let key = "";
      if (t.includes("=") && !t.startsWith("#")) key = trim(t.slice(0, t.indexOf("=")));
      if (key === k) {
        if (!done) out.push(`${k}=${v}`);
        done = true;
      } else out.push(line);
    }
    if (!done) out.push(`${k}=${v}`);
    return `${out.join("\n")}\n`;
  }
  /** _conf_write: DEST gets the text; a symlinked DEST is written through, so the link keeps pointing at the user's file. */
  private static confWrite(dest: string, text: string): void {
    if (isLink(dest)) writeFileSync(dest, text);
    else {
      const tmp = `${dest}.new.${process.pid}`;
      writeFileSync(tmp, text, { mode: 0o600 });
      renameSync(tmp, dest);
    }
  }

  private cmdSet(args: string[]): number {
    this.parse(args, "");
    this.needNames(2);
    const name = this.opts.args[0]!;
    this.validName(name);
    let prov = loadProvider(name, this.share, this.env);
    const keyvar = prov.get("KEY_VAR");
    const ks: string[] = [];
    const vs: string[] = [];
    for (const kv of this.opts.args.slice(1)) {
      if (!kv.includes("=")) this.usageErr(`'${kv}' is not KEY=VALUE.`);
      const k = kv.slice(0, kv.indexOf("="));
      const v = trim(kv.slice(kv.indexOf("=") + 1));
      if (kv.includes("\n") || kv.includes("\r")) this.usageErr(`the value of ${k} must be a single line.`);
      if (k === "" || /[^A-Z_]/.test(k)) this.usageErr(`'${k}' is not a definition key (only A-Z and _).`);
      if (k.includes("API_KEY") || k.includes("SECRET") || k === keyvar) {
        this.err(`ack-wrappers: ${k} looks like an API key, and keys never go into a definition.`);
        this.err(`ack-wrappers: run 'ack-wrappers key-edit ${name}' and put the key into the key file.`);
        throw new Quit(2);
      }
      if (k === "AUTH_TOKEN" && v !== "" && !isWord(v)) {
        this.err("ack-wrappers: AUTH_TOKEN takes only a short word such as local or proxy (small letters only, at most 16), and keys never go into a definition.");
        this.err(`ack-wrappers: put a key into the key file with 'ack-wrappers key-edit ${name}'; for a local model without one, run new-provider again with --key-var and --replace.`);
        throw new Quit(2);
      }
      // a typo would be stored and silently ignored; a key the definition brings itself (for a ${...} reference) is fine
      if (k !== "PREFIX" && !ACK_KNOWN_KEYS.includes(k) && !prov.keys.includes(k)) {
        this.err(`ack-wrappers: ${k} is not a key that a definition knows, so nothing was changed.`);
        this.err("ack-wrappers: check its spelling against the keys in the providers reference of /agent-machine.");
        throw new Quit(2);
      }
      if (k === "PROXY_PORT" && !validPort(v)) {
        this.err("ack-wrappers: PROXY_PORT takes a port number from 1 to 65535, so nothing was changed.");
        this.err("ack-wrappers: give digits only, e.g. PROXY_PORT=18765.");
        throw new Quit(2);
      }
      this.checkHash(k, v);
      ks.push(k);
      vs.push(v);
    }
    // the file is the user's own: only they read it, and a symlink keeps pointing where it did
    const f = `${this.cfg}/providers/${name}.conf`;
    if (isLink(f) && !existsSync(f)) {
      this.err(`ack-wrappers: ${f} is a symlink to nothing.`);
      this.err("ack-wrappers: remove the link or create what it points to.");
      return 2;
    }
    try {
      mkdirSync(dirname(f), { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${dirname(f)}.`);
      this.err("ack-wrappers: check its permissions.");
      return 1;
    }
    let prev: string | null = null;
    let text = "";
    if (isFile(f)) {
      try {
        prev = readFileSync(f, "utf8");
      } catch {
        return 1;
      }
      text = prev;
    }
    ks.forEach((k, i) => {
      text = Wrappers.confPut(text, k, vs[i]!);
    });
    try {
      Wrappers.confWrite(f, text);
    } catch {
      this.err(`ack-wrappers: cannot write ${f}.`);
      this.err("ack-wrappers: check its permissions.");
      return 1;
    }
    try {
      chmodSync(f, 0o600);
    } catch {
      // not everywhere
    }
    // the starter must still load it, MCP file included
    try {
      prov = loadProvider(name, this.share, this.env);
      prov.mcpPath();
    } catch (e) {
      if (e instanceof Error && "lines" in e) for (const l of (e as { lines: string[] }).lines) this.err(l);
      if (prev !== null) Wrappers.confWrite(f, prev);
      else rmSync(f, { force: true });
      this.err(`ack-wrappers: those values break the definition of '${name}', so nothing was changed.`);
      this.err("ack-wrappers: fix the value the message above names (a ${KEY} reference, a file name) and run set again.");
      return 2;
    }
    ks.forEach((k, i) => {
      const v = k === "BASE_URL" ? stripUrl(vs[i]!) : vs[i]!;
      this.out(`set\t${k}\t${v}`);
    });
    return 0;
  }

  /** _host_of: host[:port] of the loaded provider's BASE_URL. */
  private hostOf(): string {
    let u = this.prov?.get("BASE_URL") ?? "";
    const i = u.indexOf("://");
    if (i >= 0) u = u.slice(i + 3);
    u = u.split("/")[0]!;
    u = u.slice(u.lastIndexOf("@") + 1);
    return u || "the provider";
  }
  /** _mask_key: LINE with every run of 8 or more consecutive characters of KEY (the whole key too, also a shorter one) replaced by ***. */
  static maskKey(line: string, key: string): string {
    if (key === "") return line;
    let r = line.replaceAll(key, "***");
    const n = key.length;
    let i = 0;
    while (i + 8 <= n) {
      let sub = key.slice(i, i + 8);
      if (r.includes(sub)) {
        // the longest piece from here on that the line holds
        let l = n - i;
        while (l > 8) {
          if (r.includes(key.slice(i, i + l))) break;
          l--;
        }
        sub = key.slice(i, i + l);
        r = r.replaceAll(sub, "***");
        i += l;
      } else i++;
    }
    return r;
  }

  /** The environment for a child that starts in another folder: relative paths made absolute from the user's folder. */
  private envFromHere(): Env {
    const here = this.pwd();
    const abs = (p: string): string => (p === "" || isAbsolute(p) ? p : resolve(here, p));
    const out: Env = {};
    for (const [k, v] of Object.entries(this.env)) {
      // Windows reads a variable's name in any case
      const name = WIN ? k.toUpperCase() : k;
      if (v !== undefined && PATH_VARS.has(name)) out[k] = abs(v);
      else if (v !== undefined && name === "PATH") out[k] = v.split(delimiter).map(abs).join(delimiter);
      else out[k] = v;
    }
    // a relative KEY_FILE may come from the definition itself; the variable goes before it
    const keyFile = this.prov!.get("KEY_FILE");
    if (!isAbsolute(keyFile)) out[`${this.prov!.get("PREFIX")}_KEY_FILE`] = abs(keyFile);
    return out;
  }

  private async cmdTest(args: string[]): Promise<number> {
    this.parse(args, "--dir --tools");
    this.needNames(1);
    const name = this.opts.args[0]!;
    this.validName(name);
    const timeoutText = this.env["ACK_TEST_TIMEOUT"] ?? "120";
    if (!/^[1-9][0-9]*$/.test(timeoutText)) this.usageErr("ACK_TEST_TIMEOUT must be a positive whole number of seconds.");
    this.opts.perm = "";
    this.select(name);
    const file = `${this.findWrapperDir(name)}/claude_with_${name}`;
    const st = this.starterState(file).state;
    if (st === "setup") {
      this.out(`test\tmissing\tthe setup starter at ${file} is not the kit's yet — run: ack-wrappers install ${name}`);
      return 1;
    }
    if (st !== "installed") {
      this.out(`test\tmissing\tno wrapper installed at ${file} — run: ack-wrappers install ${name}`);
      return 1;
    }
    this.tmp = mkdtempSync(join(this.env["TMPDIR"] || tmpdir(), "tmp."));
    const outFile = `${this.tmp}/out`;
    const fd = openSync(outFile, "w");
    const bash = onPath("bash", this.env);
    const tools = this.opts.tools;
    let token = "";
    let cwd: string | undefined;
    if (tools) {
      token = randomBytes(8).toString("hex");
      cwd = resolve(this.pwd(), this.tmp, "files");
      mkdirSync(cwd);
      writeFileSync(join(cwd, NOTE), `${token}\n`);
    }
    const ask = tools ? ["-p", TOOLS_PROMPT, ...TOOLS_ARGS] : ["-p", PROMPT];
    const [cmd, cargs] = bash !== "" ? [tools ? resolve(this.pwd(), bash) : bash, [file, ...ask]] : [file, ask];
    const child = spawn(cmd, cargs, { stdio: ["ignore", fd, fd], env: (tools ? this.envFromHere() : this.env) as NodeJS.ProcessEnv, cwd });
    closeSync(fd);
    this.child = child;
    let exited = false;
    let wst = 0;
    const done = new Promise<void>((resolve) => {
      child.on("exit", (code, sig) => {
        exited = true;
        wst = code ?? 128 + ({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15, SIGKILL: 9 } as Record<string, number>)[sig ?? ""]!;
        resolve();
      });
      child.on("error", () => {
        exited = true;
        wst = 127;
        resolve();
      });
    });
    const limitMs = Number(timeoutText) * 1000;
    let rc = 0;
    let timerHandle: ReturnType<typeof setTimeout> | undefined;
    const timer = new Promise<"timeout">((r) => {
      timerHandle = setTimeout(() => r("timeout"), limitMs);
    });
    const first = await Promise.race([done.then(() => "done" as const), timer]);
    clearTimeout(timerHandle);
    if (first === "timeout") {
      child.kill("SIGTERM");
      rc = 124;
      // one that ignores TERM gets KILL after a two-second grace, so the wait below ends
      for (let t = 0; t < 10 && !exited; t++) await sleep(200);
      if (!exited) child.kill("SIGKILL");
      await done;
    }
    this.child = null;
    if (rc !== 124) rc = wst;
    const ans = this.hostOf();
    const body = readFileSync(outFile, "utf8");
    const ls = lines(body);
    let line = "";
    for (const l of ls) {
      const t = trim(l);
      if (t !== "") {
        line = t;
        break;
      }
    }
    // A successful run shows the answer, not a notice Claude Code printed before it.
    if (rc === 0) {
      for (const l of ls) {
        if (/(^|[^A-Za-z])ok([^A-Za-z]|$)/i.test(l)) {
          line = trim(l);
          break;
        }
      }
    }
    // never echo a key, even if a server error quotes one back, whole or in part
    const prov = this.prov!;
    const kv = prov.get("KEY_VAR");
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(kv)) line = Wrappers.maskKey(line, this.env[kv] ?? "");
    line = Wrappers.maskKey(line, keyRead(prov.get("KEY_FILE"), prov.get("KEY_FILE_VAR")) ?? "");
    const at = prov.get("AUTH_TOKEN");
    if (!isWord(at)) line = Wrappers.maskKey(line, at);
    // credentials in BASE_URL (scheme://user:password@host)
    let s = prov.get("BASE_URL");
    const i = s.indexOf("://");
    if (i >= 0) s = s.slice(i + 3);
    s = s.split("/")[0]!;
    if (s.includes("@")) {
      s = s.slice(0, s.lastIndexOf("@"));
      if (s !== "") line = line.replaceAll(s, "***");
    }
    line = line.replaceAll("\t", " ");
    if (line.length > 80) line = `${line.slice(0, 77)}...`;
    // 3, 4 and 5 are the launcher's own codes only when it said so; a claude or model server may exit with them too
    const kit = ls.some((l) => /^(claude-with|ack):/.test(l));
    const grep = (re: RegExp): boolean => ls.some((l) => re.test(l));
    let reason = "";
    if (rc === 124) reason = `could not reach ${ans} (no answer after ${timeoutText}s)`;
    else if (rc === 3 && kit) reason = `no key yet — add it to ${this.prov!.get("KEY_FILE")}`;
    else if (rc === 4 && kit) reason = "claude is not installed — install Claude Code, or set ACK_CLAUDE_BIN";
    else if (rc === 5 && kit) {
      if (grep(/claude-code-proxy is not installed/i)) reason = "claude-code-proxy is not installed";
      else if (grep(/sign(ed)? ?in|log(ged)? ?in/i)) reason = "the proxy is not signed in";
      else reason = "the proxy did not start";
    } else if (rc !== 0 || ls.some((l) => l.includes("API Error"))) {
      if (grep(/(^|[^0-9])40[13]([^0-9]|$)|invalid.*(api.?key|x-api-key)|authentication|unauthori/i)) reason = "the provider rejected the key";
      else if (grep(/(^|[^0-9])402([^0-9]|$)|insufficient.?(balance|credit|fund|quota)|payment.?required|billing/i)) reason = "the account has no credit";
      else if (grep(/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|connect|resolve|time.?out|network/i)) reason = `could not reach ${ans}`;
      else reason = line !== "" ? line : `claude exited with status ${rc} and no output`;
    }
    // the answer is a line that is just OK; one that only mentions it (an echoed prompt, "Not OK") is not
    if (reason === "" && tools) {
      if (line === "") reason = "unexpected answer: (empty)";
      else if (!body.includes(token)) reason = "the model answers, but its tool calls do not work, so Claude Code cannot work with files there";
      line = "text and tool calls work";
    } else if (reason === "") {
      const ok = ls.some((l) => /^[Oo][Kk]$/.test(l.replace(/[ \t\n\v\f\r!-/:-@[-`{-~]/g, "")));
      if (!ok) reason = `unexpected answer: ${line !== "" ? line : "(empty)"}`;
    }
    if (reason !== "") {
      this.out(`test\tmissing\t${reason}`);
      return 1;
    }
    this.out(`test\tok\t${line}`);
    return 0;
  }

  // ---- local models ----

  /** _model_ids: the model ids of a /v1/models reply; null when the body is not a model list. */
  static modelIds(body: string): string[] | null {
    let flat = body.replace(/[\n\r\t]/g, " ");
    if (!/"data" *: *\[/.test(flat)) return null;
    if (/"error" *:/.test(flat)) return null;
    flat = flat.replace(/"permission" *: *\[[^\]]*\]/g, "");
    let ids = [...flat.matchAll(/\{ *"id" *: *"([^"]*)"/g)].map((m) => m[1]!);
    if (ids.length === 0) ids = [...flat.matchAll(/"id" *: *"([^"]*)"/g)].map((m) => m[1]!);
    return ids.length > 0 ? ids : null;
  }

  /** GET url over HTTP without any proxy (node:http uses none; the way `curl --noproxy '*'` did): the body, or null when nothing answers within 2 s. */
  private static fetchBody(url: string): Promise<string | null> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (r: string | null) => {
        if (!settled) {
          settled = true;
          resolve(r);
        }
      };
      const timer = setTimeout(() => {
        req.destroy();
        finish(null);
      }, 2000);
      const req = httpRequest(url, { method: "GET", agent: false }, (res) => {
        const parts: Buffer[] = [];
        res.on("data", (c: Buffer) => parts.push(c));
        res.on("end", () => {
          clearTimeout(timer);
          finish(Buffer.concat(parts).toString("utf8"));
        });
        res.on("error", () => {
          clearTimeout(timer);
          finish(null);
        });
      });
      req.on("error", () => {
        clearTimeout(timer);
        finish(null);
      });
      req.end();
    });
  }

  private async cmdProbeLocal(args: string[]): Promise<number> {
    this.parse(args, "");
    if (this.opts.args.length !== 0) this.usageErr("probe-local takes no arguments.");
    // ACK_PROBE_PORTS (comma separated) replaces the usual servers' ports; the tests use it
    const ports = (this.env["ACK_PROBE_PORTS"] ?? "").split(",").filter((p) => validPort(p));
    for (const port of ports.length > 0 ? ports : ["11434", "1234", "8000", "8080"]) {
      const url = `http://127.0.0.1:${port}`;
      const body = await Wrappers.fetchBody(`${url}/v1/models`);
      if (body === null) continue;
      const ids = Wrappers.modelIds(body.replace(/\n+$/, ""));
      if (ids === null) continue;
      const seen = new Set<string>();
      for (const id of ids) {
        if (id === "" || id.includes("\\") || seen.has(id)) continue;
        seen.add(id);
        this.out(`local\t${url}\t${id}`);
      }
    }
    return 0;
  }

  /** _prefix_of: PREFIX of the definition NAME (shipped, then user layer), as far as the files read. */
  private prefixOf(name: string): string {
    let prefix = "";
    for (const f of [`${this.share}/providers/${name}.conf`, `${this.cfg}/providers/${name}.conf`]) {
      if (!isFile(f)) continue;
      for (const raw of lines(readFileSync(f, "utf8"))) {
        const line = trim(raw);
        if (line === "" || line.startsWith("#")) continue;
        const eq = line.indexOf("=");
        if (eq < 0) break;
        const key = trim(line.slice(0, eq));
        if (key === "" || /[^A-Z_]/.test(key)) break;
        if (key === "PREFIX") {
          const val = line.slice(eq + 1);
          const m = /[ \t\n\v\f\r]#/.exec(val);
          prefix = trim(m ? val.slice(0, m.index) : val);
        }
      }
    }
    return prefix;
  }

  private cmdNewProvider(args: string[]): number {
    this.parse(args, "--url --model --context --thinking --key-var --small-model --max-output --description --replace");
    this.needNames(1);
    const o = this.opts;
    if (o.args.length !== 1) this.usageErr("new-provider takes exactly one name.");
    const raw = o.args[0]!;
    const name = /^[a-z][a-z0-9_-]*$/.test(raw) ? raw : "";
    if (name === "") this.usageErr(`'${raw}' is not a valid provider name (start with a-z, then a-z, 0-9, - and _).`);
    if (name === "danger") this.usageErr("'danger' is a reserved name; pick another.");
    if (o.url === "") this.usageErr("new-provider needs --url (try 'ack-wrappers probe-local' to find one).");
    if (o.model === "") this.usageErr("new-provider needs --model (try 'ack-wrappers probe-local' to find one).");
    if (!/^https?:\/\//.test(o.url)) this.usageErr("--url must start with http:// or https://.");
    if (/[ \t\n\v\f\r]/.test(o.url)) this.usageErr("--url must not contain whitespace.");
    if (o.model.includes("\n") || o.model.includes("\r")) this.usageErr("--model must be a single line.");
    o.model = trim(o.model);
    if (o.model === "") this.usageErr("--model must not be empty.");
    this.checkHash("--model", o.model);
    this.checkHash("DESCRIPTION", `Local model ${o.model} at ${o.url}`);
    if (o.model.startsWith("#")) this.usageErr("--model must not start with '#', where the loader cuts the line.");
    if ((o.url + o.model).includes("${")) this.usageErr("--url and --model must not contain a ${...} reference.");
    for (const n of ["small-model", "description"] as const) {
      let other = n === "small-model" ? o.small : o.desc;
      if (other === "") continue;
      if (other.includes("\n") || other.includes("\r")) this.usageErr(`--${n} must be a single line.`);
      other = trim(other);
      if (other === "") this.usageErr(`--${n} must not be empty.`);
      this.checkHash(`--${n}`, other);
      if (other.startsWith("#")) this.usageErr(`--${n} must not start with '#', where the loader cuts the line.`);
      if (other.includes("${")) this.usageErr(`--${n} must not contain a \${...} reference.`);
      if (n === "small-model") o.small = other;
      else o.desc = other;
    }
    for (const [n, v] of [["context", o.context], ["thinking", o.thinking], ["max-output", o.maxOut]] as const) {
      if (v !== "" && !/^(0|[1-9][0-9]*)$/.test(v)) this.usageErr(`--${n} must be a whole number without a leading zero.`);
    }
    if (o.keyVar !== "") {
      if (/^(PATH|HOME|SHELL|USER)$|^(ANTHROPIC_|CLAUDE_|ACK_)/.test(o.keyVar)) {
        this.usageErr(`--key-var ${o.keyVar} is a variable the system or the kit uses; pick another name.`);
      }
      if (!/^[A-Z][A-Z0-9_]*$/.test(o.keyVar)) this.usageErr("--key-var must be upper case letters, digits and _, starting with a letter.");
    }
    if (existsSync(`${this.share}/providers/${name}.conf`)) {
      this.err(`ack-wrappers: '${name}' is the name of a shipped provider and would hide it.`);
      this.err(`ack-wrappers: pick another name; 'ack-wrappers set ${name} KEY=VALUE' changes the shipped one.`);
      return 2;
    }
    const pfx = name.replace(/[a-z]/g, (c) => c.toUpperCase()).replaceAll("-", "_");
    for (const other of providerNames(this.share, this.env)) {
      if (other === name) continue;
      if (this.prefixOf(other) === pfx) {
        this.err(`ack-wrappers: '${name}' would get the PREFIX ${pfx}, which provider '${other}' already uses.`);
        this.err("ack-wrappers: pick a name that differs in more than - and _.");
        return 2;
      }
    }
    if (/^(ANTHROPIC|CLAUDE|ACK)$|^(ANTHROPIC_|CLAUDE_|ACK_)/.test(pfx)) {
      this.err(`ack-wrappers: '${name}' would get the PREFIX ${pfx}, and an outer ${pfx} variable would override the definition.`);
      this.err("ack-wrappers: pick another name that does not start with anthropic, claude or ack.");
      return 2;
    }
    const f = `${this.cfg}/providers/${name}.conf`;
    if (present(f) && !o.replace) {
      this.out(`foreign\t${f}`);
      let ours = false;
      try {
        ours = isFile(f) && readFileSync(f, "utf8").includes('# Written by "ack-wrappers new-provider"');
      } catch {
        // unreadable
      }
      if (ours) {
        this.err(`ack-wrappers: a definition named ${name} exists already; pass --replace to overwrite it`);
        return 3;
      }
      this.foreignMsg(f, "Re-run with --replace to keep a .bak copy and write the new definition, or pick another name.");
      return 3;
    }
    try {
      mkdirSync(dirname(f), { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${dirname(f)}.`);
      this.err("ack-wrappers: check its permissions.");
      return 1;
    }
    const shown = stripUrl(o.url); // list prints DESCRIPTION: no credentials there
    let desc: string;
    if (o.desc !== "") desc = o.desc;
    else if (o.keyVar !== "") desc = `${o.model} at ${shown}`;
    else desc = `Local model ${o.model} at ${shown}`;
    let t = "";
    t += `# ${desc}, served at ${shown}.\n`;
    t += `# Written by "ack-wrappers new-provider"; edit freely, or change single values with "ack-wrappers set ${name} KEY=VALUE".\n`;
    t += `DESCRIPTION=${desc}\nPREFIX=${pfx}\nBASE_URL=${o.url}\nMODEL=${o.model}\n`;
    t += "OPUS_MODEL=${MODEL}\nSONNET_MODEL=${MODEL}\n";
    if (o.small !== "") t += `HAIKU_MODEL=${o.small}\nSMALL_MODEL=\${HAIKU_MODEL}\n`;
    else t += "HAIKU_MODEL=${MODEL}\nSMALL_MODEL=${MODEL}\n";
    t += "CO_AUTHORED_BY=${MODEL}\n";
    t += "UNKNOWN_MODEL_WINDOW=1\nDISABLE_NONESSENTIAL_TRAFFIC=1\nDISABLE_EXPERIMENTAL_BETAS=1\nTOOL_SEARCH=false\n";
    // 0 matters: without it claude expects a thinking block in every answer
    t += `MAX_THINKING_TOKENS=${o.thinking !== "" ? o.thinking : "0"}\n`;
    if (o.context !== "") t += `CONTEXT_WINDOW=${o.context}\nMAX_CONTEXT_TOKENS=${o.context}\nAUTOCOMPACT_PCT=70\n`;
    if (o.maxOut !== "") t += `MAX_OUTPUT_TOKENS=${o.maxOut}\n`;
    if (o.keyVar !== "") t += `KEY_VAR=${o.keyVar}\n`;
    else t += "KEY_REQUIRED=0\nAUTH_TOKEN=local\n";
    let bak = "";
    if (present(f)) {
      const b = this.backup(f);
      if (b === null) return 1;
      this.out(b);
      bak = b.slice(b.lastIndexOf("\t") + 1);
    }
    try {
      writeFileSync(f, t, { mode: 0o600 });
    } catch {
      rmSync(f, { force: true });
      if (bak !== "") renameSync(bak, f);
      this.err(`ack-wrappers: cannot write ${f}.`);
      this.err(`ack-wrappers: check the permissions of ${dirname(f)}.`);
      return 1;
    }
    this.out(`conf\tcreated\t${name}\t${f}`);
    return 0;
  }
}

export const maskKey = Wrappers.maskKey;
export const modelIds = Wrappers.modelIds;
