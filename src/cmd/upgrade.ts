// ack-machine upgrade: the daily update of Claude Code, its plugins and the skills, on the core
// of @getty/agent-bun-runtime (./upgrade, ./upgrade-cli), whose logic is reused, never copied.
//   ack-machine upgrade [--no-plugins]                  one run now, then refresh the stable copy
//   ack-machine upgrade [--no-plugins] --schedule[=HH:MM]
//   ack-machine upgrade --remove
//   ack-machine upgrade --status
// The schedule runs the stable copy under <GETTY_HOME>/ack-upgrade/ (the getty-bun starters and
// dist/upgrade.js), never the plugin cache, which the run itself updates, nor a versioned Bun.
// The core's own lines pass through unchanged; the lines added here are tab separated. The
// header of bin/ack-machine describes them and the exit codes.
import { existsSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isTime, parsePluginList, schedulePlan, scheduledCommand, type Platform, type Runner } from "@getty/agent-bun-runtime/upgrade";
import { bunRunner, cli, type CliOptions } from "@getty/agent-bun-runtime/upgrade-cli";
import { homeOf, type Env } from "../lib/env.ts";
import { Quit, type Ctx, type Io } from "./console-io.ts";

/** The core's schedule name: the systemd units, the launchd label's tail, the schtasks task. */
export const SCHEDULE_NAME = "getty-bun-upgrade";
/** The files of the stable copy, relative to its folder and to the plugin root. */
export const COPY_FILES = ["bootstrap/getty-bun.sh", "bootstrap/getty-bun.ps1", "bootstrap/getty-bun.cmd", "dist/upgrade.js"] as const;
/** The forms of upgrade, each a whole command: upgrade's own usage line and the tail of ack-machine's. */
export const UPGRADE_FORMS = "ack-machine upgrade [--no-plugins] [--schedule[=HH:MM]] | ack-machine upgrade --remove | ack-machine upgrade --status";
const DEFAULT_TIME = "04:00";
const DAY_MS = 24 * 60 * 60 * 1000;

export type Method = "systemd" | "launchd" | "schtasks";

/** What a test replaces; everything else comes from the process. */
export interface UpgradeDeps {
  platform?: NodeJS.Platform;
  /** The home the schedule files and the default GETTY_HOME hang off. */
  home?: string;
  run?: Runner;
  now?: Date;
  execPath?: string;
  /** The starter lookup of the core's scheduledCommand. */
  exists?: (path: string) => boolean;
}

/** The scheduler of a platform, null where none is known. */
export function methodOf(platform: string): Method | null {
  return platform === "linux" ? "systemd" : platform === "darwin" ? "launchd" : platform === "win32" ? "schtasks" : null;
}

/** The home as the starters see it: on Windows the user profile (Git Bash sets HOME otherwise). */
export function upgradeHome(env: Env, platform: string): string {
  return platform === "win32" ? env["USERPROFILE"] || homeOf(env) : homeOf(env);
}

/** GETTY_HOME as the starters and the core's log resolve it: the variable, else HOME/.getty. */
export function gettyHomeOf(env: Env, home: string): string {
  const g = env["GETTY_HOME"];
  return g !== undefined && g !== "" ? g : join(home, ".getty");
}

export const copyDirOf = (gettyHome: string): string => join(gettyHome, "ack-upgrade");
export const logPathOf = (gettyHome: string): string => join(gettyHome, "logs", "upgrade.log");

/** The core's platform for a plan or a command: anything not Windows or macOS takes the POSIX form. */
const corePlatform = (platform: string): Platform => (platform === "win32" || platform === "darwin" ? platform : "linux");

/** An argv as one line: an argument with a blank or a quote in double quotes (the form schtasks /TR gets). */
export function commandLine(argv: string[]): string {
  return argv.map((a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(" ");
}

const oneLine = (s: string): string => s.replace(/[\t\r\n]+/g, " ").trim();
const lastLine = (s: string): string => s.trim().split(/\r?\n/).pop() ?? "";

export interface LastRun {
  status: "ok" | "warn" | "failed" | "none";
  /** The block's timestamp line, "-" when there is none. */
  date: string;
  /** The warn and failed steps (the claude auth one with its words), "-" when none. */
  detail: string;
}

const STAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
const END = /^upgrade: (ok|ok with warnings|FAILED)$/;
const STEP = /^(ok|warn|failed|skipped)\s+(.*)$/;

/** The last complete block of upgrade.log: its result, timestamp and the steps that did not pass. */
export function lastRun(log: string): LastRun {
  const lines = log.replaceAll("\r", "").split("\n");
  let end = -1;
  for (let i = lines.length - 1; i >= 0 && end < 0; i--) if (END.test(lines[i]!)) end = i;
  if (end < 0) return { status: "none", date: "-", detail: "-" };
  let start = -1;
  for (let i = end - 1; i >= 0; i--) {
    if (STAMP.test(lines[i]!)) {
      start = i;
      break;
    }
    if (END.test(lines[i]!)) break;
  }
  let from = start + 1;
  if (start < 0) {
    from = 0;
    for (let i = end - 1; i >= 0; i--) {
      if (END.test(lines[i]!)) {
        from = i + 1;
        break;
      }
    }
  }
  const result = END.exec(lines[end]!)![1];
  const bad: string[] = [];
  for (const line of lines.slice(from, end)) {
    const m = STEP.exec(line);
    if (m === null || (m[1] !== "warn" && m[1] !== "failed")) continue;
    const rest = m[2]!;
    const cut = rest.indexOf(" - ");
    const name = cut < 0 ? rest : rest.slice(0, cut);
    // the login warning is the one said in its words: it tells the user what to run
    bad.push(name === "claude auth" && cut >= 0 ? `${m[1]} ${rest}` : `${m[1]} ${name}`);
  }
  return {
    status: result === "ok" ? "ok" : result === "FAILED" ? "failed" : "warn",
    date: start >= 0 ? lines[start]! : "-",
    detail: bad.length ? oneLine(bad.join(" | ")) : "-",
  };
}

/** Reads the log; a missing or unreadable one is no run yet. */
export function readLastRun(logPath: string): LastRun {
  try {
    return lastRun(readFileSync(logPath, "utf8"));
  } catch {
    return { status: "none", date: "-", detail: "-" };
  }
}

export interface ScheduleState {
  state: "yes" | "no" | "no-method";
  /** The method, "-" on a platform without one. */
  method: string;
  /** HH:MM, "-" where unknown. */
  time: string;
  /** Why there is no method (state no-method only). */
  reason: string;
  /** When the schedule was set up (ms since the epoch); null or absent where unknown. Not in --status. */
  since?: number | null;
}

const two = (n: string): string => n.padStart(2, "0");

/** The time of a schedule file the core wrote, "-" when it cannot be read. */
function fileTime(method: Method, text: string): string {
  if (method === "systemd") return /^OnCalendar=\S+\s+(\d\d:\d\d)/m.exec(text)?.[1] ?? "-";
  const h = /<key>Hour<\/key>\s*<integer>(\d+)<\/integer>/.exec(text)?.[1];
  const m = /<key>Minute<\/key>\s*<integer>(\d+)<\/integer>/.exec(text)?.[1];
  return h !== undefined && m !== undefined ? `${two(h)}:${two(m)}` : "-";
}

/**
 * A Task Scheduler date-time (local time unless it carries a zone; Windows writes up to seven
 * fraction digits, which Date.parse may refuse) as ms, null when it is no date.
 */
function taskTime(text: string | undefined): number | null {
  const m = /^\s*(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:\.\d+)?(Z|[+-]\d\d:\d\d)?\s*$/.exec(text ?? "");
  if (m === null) return null;
  const at = Date.parse(m[1]! + (m[2] ?? ""));
  return Number.isNaN(at) ? null : at;
}

/** Why the platform cannot schedule (null: it can); asks the runner, changes nothing. */
export async function noMethod(platform: string, run: Runner): Promise<string | null> {
  const method = methodOf(platform);
  if (method === null) return `no scheduler is known for ${platform}`;
  if (method === "systemd") {
    const r = await run("systemctl", ["--user", "show-environment"]);
    if (r.code === 127) return "systemctl is not on PATH";
    if (r.code !== 0) return `systemctl --user finds no user service manager (${oneLine(lastLine(r.out)) || `exit ${r.code}`})`;
    return null;
  }
  const tool = method === "launchd" ? "launchctl" : "schtasks";
  const r = await run(tool, [method === "launchd" ? "version" : "/?"]);
  return r.code === 127 ? `${tool} is not on PATH` : null;
}

/**
 * The schedule as it stands: the core's files on Linux and macOS, `schtasks /Query /XML` on
 * Windows (its list output is localized). With `probe`, a missing schedule is told apart from
 * a platform without a usable scheduler (no-method); without it, that is "no".
 */
export async function scheduleState(o: { platform: string; home: string; run: Runner; probe: boolean }): Promise<ScheduleState> {
  const method = methodOf(o.platform);
  if (method === null) return { state: o.probe ? "no-method" : "no", method: "-", time: "-", reason: `no scheduler is known for ${o.platform}` };
  if (method === "schtasks") {
    const q = await o.run("schtasks", ["/Query", "/TN", SCHEDULE_NAME, "/XML"]);
    if (q.code === 0) {
      // the XML may come as UTF-16: the NULs between the characters go
      const xml = q.out.replaceAll("\0", "");
      const t = /<StartBoundary>[^<]*T(\d\d):(\d\d)/.exec(xml);
      // set up: the registration date, else the start boundary (/Create without /SD: that day)
      const since =
        taskTime(/<RegistrationInfo>[\s\S]*?<Date>([^<]*)<\/Date>[\s\S]*?<\/RegistrationInfo>/.exec(xml)?.[1]) ??
        taskTime(/<StartBoundary>([^<]*)<\/StartBoundary>/.exec(xml)?.[1]);
      return { state: "yes", method, time: t ? `${t[1]}:${t[2]}` : "-", reason: "", since };
    }
    if (q.code === 127 && o.probe) return { state: "no-method", method, time: "-", reason: "schtasks is not on PATH" };
    return { state: "no", method, time: "-", reason: "" };
  }
  const files = schedulePlan({ platform: corePlatform(o.platform), command: [], home: o.home }).files.map((f) => join(o.home, f.path));
  if (files.some((f) => existsSync(f))) {
    let time = "-";
    let since: number | null = null;
    for (const f of files) {
      try {
        const t = fileTime(method, readFileSync(f, "utf8"));
        if (t !== "-") time = t;
      } catch {
        // unreadable: the time stays unknown
      }
      try {
        // set up: the newest of the files the core wrote
        since = Math.max(since ?? 0, statSync(f).mtimeMs);
      } catch {
        // missing or unreadable: no set-up time from this one
      }
    }
    return { state: "yes", method, time, reason: "", since };
  }
  const why = o.probe ? await noMethod(o.platform, o.run) : null;
  return why === null ? { state: "no", method, time: "-", reason: "" } : { state: "no-method", method, time: "-", reason: why };
}

/**
 * The ack-doctor line `upgrade`: ok, info or warn, never missing. No schedule is info, whatever
 * the log says (the user's choice, not a fault); a schedule warns on a failed or warning run, on
 * a last run older than 48 hours, and on no run yet more than 48 hours after it was set up (an
 * unknown set-up time never warns).
 */
export function doctorLine(s: ScheduleState, last: LastRun, now: Date): { status: "ok" | "info" | "warn"; detail: string } {
  const parts: string[] = [];
  let warn = false;
  if (s.state === "yes") parts.push(`daily at ${s.time} (${s.method})`);
  else parts.push("no daily update is scheduled; set it up with: ack-machine upgrade --schedule");
  if (last.status === "none") {
    const since = s.state === "yes" ? (s.since ?? null) : null;
    if (since !== null && now.getTime() - since > 2 * DAY_MS) {
      warn = true;
      parts.push("no run yet, set up more than 48 hours ago; check it with: ack-machine upgrade --status");
    } else parts.push("no run yet");
  } else if (last.status === "ok") parts.push(`last run ${last.date} ok`);
  else {
    warn = true;
    parts.push(`last run ${last.date} ${last.status === "warn" ? "ended with warnings" : "FAILED"}: ${last.detail}`);
  }
  const at = Date.parse(last.date);
  if (s.state === "yes" && last.status !== "none" && !Number.isNaN(at) && now.getTime() - at > 2 * DAY_MS) {
    warn = true;
    parts.push("that is more than 48 hours ago; check it with: ack-machine upgrade --status");
  }
  if (s.state !== "yes") return { status: "info", detail: parts.join("; ") };
  return { status: warn ? "warn" : "ok", detail: parts.join("; ") };
}

/** Routes what the core writes to process.stdout and .stderr through IO, in order, while BODY runs. */
async function through<T>(io: Io, body: () => Promise<T>): Promise<T> {
  const out = process.stdout.write;
  const err = process.stderr.write;
  const text = (c: unknown): string => (typeof c === "string" ? c : Buffer.from(c as Uint8Array).toString("utf8"));
  process.stdout.write = ((c: unknown) => {
    io.out(text(c));
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = ((c: unknown) => {
    io.err(text(c));
    return true;
  }) as typeof process.stderr.write;
  try {
    return await body();
  } finally {
    process.stdout.write = out;
    process.stderr.write = err;
  }
}

/**
 * Writes FILES (relative path, bytes) into DEST: each to a temp name in its folder, then renamed
 * over. A limit (c106): the renames are one per file, so one that fails partway leaves files of
 * two versions; the next run or --schedule writes all of them again.
 */
function writeCopy(dest: string, files: [string, Buffer][]): void {
  const done: [string, string][] = [];
  try {
    for (const [rel, bytes] of files) {
      const target = join(dest, rel);
      mkdirSync(dirname(target), { recursive: true });
      const tmp = `${target}.tmp-${process.pid}`;
      done.push([tmp, target]);
      writeFileSync(tmp, bytes);
    }
    for (const [tmp, target] of done) renameSync(tmp, target);
  } catch (e) {
    for (const [tmp] of done) rmSync(tmp, { force: true });
    throw e;
  }
}

/** The four files of a kit root, or the first one missing. */
function copyFilesOf(root: string): { files: [string, Buffer][] } | { missing: string } {
  const files: [string, Buffer][] = [];
  for (const rel of COPY_FILES) {
    try {
      files.push([rel, readFileSync(join(root, rel))]);
    } catch {
      return { missing: rel };
    }
  }
  return { files };
}

/** A file of the schedule before the core writes it; was null: it was not there. */
interface FileBefore {
  path: string;
  was: { bytes: Buffer; mtime: Date } | null;
}

/** The absolute path a symlink names, null when PATH is none. */
function linkTarget(path: string): string | null {
  try {
    return resolve(dirname(path), readlinkSync(path));
  } catch {
    return null;
  }
}

interface Opts {
  noPlugins: boolean;
  schedule: string | null;
  remove: boolean;
  status: boolean;
}

class Upgrade {
  private readonly ctx: Ctx;
  private readonly platform: NodeJS.Platform;
  private readonly home: string;
  private readonly run: Runner;
  private readonly now: Date | undefined;
  private readonly deps: UpgradeDeps;
  private readonly getty: string;

  constructor(ctx: Ctx, deps: UpgradeDeps) {
    this.ctx = ctx;
    this.deps = deps;
    this.platform = deps.platform ?? process.platform;
    this.home = deps.home ?? upgradeHome(ctx.env, this.platform);
    this.run = deps.run ?? bunRunner;
    this.now = deps.now;
    this.getty = gettyHomeOf(ctx.env, this.home);
  }

  private out(s: string): void {
    this.ctx.io.out(`${s}\n`);
  }
  private fail(code: number, what: string, todo: string): never {
    this.ctx.io.err(`ack-machine: ${what}\nack-machine: ${todo}\n`);
    throw new Quit(code);
  }
  private usage(msg: string): never {
    this.fail(2, msg, `usage: ${UPGRADE_FORMS} (see the header of bin/ack-machine).`);
  }

  private get copyDir(): string {
    return copyDirOf(this.getty);
  }
  private get logPath(): string {
    return logPathOf(this.getty);
  }

  /** What the core's cli gets from this process, so a test can drive another platform. */
  private cliOpts(): CliOptions {
    const o: CliOptions = { platform: this.platform, home: this.home, env: this.ctx.env as Record<string, string | undefined> };
    if (this.now !== undefined) o.now = this.now;
    if (this.deps.execPath !== undefined) o.execPath = this.deps.execPath;
    return o;
  }

  /** The starter lookup: on Windows both slashes name the same file (and a Windows plan tested elsewhere finds its files). */
  private exists(p: string): boolean {
    if (this.deps.exists) return this.deps.exists(p);
    return this.platform === "win32" ? existsSync(p.replaceAll("\\", "/")) : existsSync(p);
  }

  parse(args: string[]): Opts {
    const o: Opts = { noPlugins: false, schedule: null, remove: false, status: false };
    for (const a of args) {
      if (a === "--no-plugins") o.noPlugins = true;
      else if (a === "--remove") o.remove = true;
      else if (a === "--status") o.status = true;
      else if (a === "--schedule") o.schedule = DEFAULT_TIME;
      else if (a.startsWith("--schedule=")) {
        const t = a.slice("--schedule=".length);
        if (!isTime(t)) this.usage(`--schedule wants a time HH:MM from 00:00 to 23:59, got '${t}'.`);
        o.schedule = t;
      } else this.usage(a.startsWith("-") ? `unknown option '${a.split("=")[0]}'.` : `unexpected argument '${a}'.`);
    }
    if (o.status && args.length > 1) this.usage("--status takes no other option.");
    if (o.remove && args.length > 1) this.usage("--remove takes no other option.");
    return o;
  }

  async main(args: string[]): Promise<number> {
    const o = this.parse(args);
    if (o.status) return this.status();
    if (o.remove) return this.remove();
    if (o.schedule !== null) return this.schedule(o.schedule, o.noPlugins);
    return this.upgrade(o.noPlugins);
  }

  /** The command the schedule runs: the stable starter with dist/upgrade.js, never a Bun path. */
  private command(noPlugins: boolean): string[] {
    const c = scheduledCommand({
      platform: corePlatform(this.platform),
      execPath: this.deps.execPath ?? process.execPath,
      script: join(this.copyDir, "dist", "upgrade.js"),
      exists: (p) => this.exists(p),
    });
    if (c.via !== "starter") {
      this.fail(1, `the stable copy in ${this.copyDir} has no getty-bun starter.`, "run ack-machine upgrade --schedule again; if it fails again, reinstall agent-construction-kit.");
    }
    return noPlugins ? [...c.command, "--no-plugins"] : c.command;
  }

  /** The core's schedule files (systemd, launchd; none on Windows) with what they hold now, null where there is none. */
  private scheduleFiles(): FileBefore[] {
    const plan = schedulePlan({ platform: corePlatform(this.platform), command: [], home: this.home });
    return plan.files.map((f) => {
      const path = join(this.home, f.path);
      if (!existsSync(path)) return { path, was: null };
      try {
        return { path, was: { bytes: readFileSync(path), mtime: statSync(path).mtime } };
      } catch (e) {
        return this.fail(1, `cannot read the schedule file ${path} (${(e as Error).message}).`, "check its permissions, then run this again.");
      }
    });
  }

  /**
   * Undoes a failed install (c132). The core writes its files, then on macOS unloads the old agent,
   * then enables: systemctl reloads, links the timer into timers.target.wants and starts it. So the
   * files get back what they held (with their date, which is the set-up time) or go, a link to a
   * file that went goes too, and the scheduler reads them again. One file that fails stops no
   * other. Returns how the message goes on: what is there now.
   */
  private async putBack(before: FileBefore[]): Promise<string> {
    const back: string[] = [];
    const lost: string[] = [];
    const left: string[] = [];
    for (const { path, was } of before) {
      if (was !== null) {
        try {
          // a file the core could not write still holds it, and cannot be written here either
          if (!existsSync(path) || !readFileSync(path).equals(was.bytes)) writeFileSync(path, was.bytes);
          utimesSync(path, was.mtime, was.mtime);
          back.push(path);
        } catch {
          lost.push(path);
        }
        continue;
      }
      const link = join(dirname(path), "timers.target.wants", basename(path));
      for (const p of linkTarget(link) === path ? [path, link] : [path]) {
        try {
          if (existsSync(p) || linkTarget(p) !== null) rmSync(p, { force: true });
        } catch {
          left.push(p);
        }
      }
    }
    const method = methodOf(this.platform);
    let read = true;
    if (method === "systemd") read = (await this.run("systemctl", ["--user", "daemon-reload"])).code === 0;
    if (method === "launchd") {
      for (const path of back) {
        // still loaded when the core failed before its own unload
        await this.run("launchctl", ["unload", path]);
        read = (await this.run("launchctl", ["load", path])).code === 0 && read;
      }
    }
    const behind = left.length > 0 ? `; files of it are left behind (${left.join(", ")})` : "";
    if (lost.length > 0) return `, and the one from before could not be put back (${lost.join(", ")})${behind}`;
    if (back.length === 0) return behind;
    return (read ? "; the one from before is back" : `; the files of the one from before are back, but ${method} did not load them again`) + behind;
  }

  private async schedule(time: string, noPlugins: boolean): Promise<number> {
    const dest = this.copyDir;
    // a run of the copy itself (its own --schedule) has nothing to write
    const own = resolve(this.ctx.root) === resolve(dest);
    if (!own) {
      const src = copyFilesOf(this.ctx.root);
      if ("missing" in src) this.fail(1, `the kit in ${this.ctx.root} has no ${src.missing}.`, "reinstall agent-construction-kit, then run this again.");
      try {
        writeCopy(dest, src.files);
      } catch (e) {
        this.fail(1, `cannot write the stable copy in ${dest} (${(e as Error).message}).`, "check that GETTY_HOME is writable, then run this again.");
      }
    }
    this.out(own ? `copy\tkept\t${dest}: this run is the copy itself` : `copy\twritten\t${dest}`);
    const command = this.command(noPlugins);
    const why = await noMethod(this.platform, this.run);
    if (why !== null) {
      this.out(`schedule\tno-method\t${oneLine(why)}`);
      this.out(`manual\t${commandLine(command)}`);
      this.ctx.io.err(`ack-machine: this computer has no scheduler the update can use (${oneLine(why)}).\nack-machine: run the command of the manual line by hand to update.\n`);
      return 3;
    }
    const argv = [`--schedule=${time}`, ...(noPlugins ? ["--no-plugins"] : [])];
    const before = this.scheduleFiles();
    let code = 1;
    let cause = "";
    try {
      code = await through(this.ctx.io, () =>
        cli(argv, this.run, { ...this.cliOpts(), script: join(dest, "dist", "upgrade.js"), exists: (p) => this.exists(p) }),
      );
    } catch (e) {
      // the core does not catch a schedule file it cannot write
      cause = ` (${oneLine((e as Error).message)})`;
    }
    if (code !== 0) {
      const now = await this.putBack(before);
      this.ctx.io.err(`ack-machine: the schedule could not be installed${cause}${now}.\nack-machine: fix what the line above names, then run ack-machine upgrade --schedule again.\n`);
      return code;
    }
    this.out(`schedule\tinstalled\t${methodOf(this.platform)}\t${time}`);
    this.out(`runs\t${commandLine(command)}`);
    this.out(`log\t${this.logPath}`);
    return 0;
  }

  private async remove(): Promise<number> {
    const method = methodOf(this.platform);
    let present = false;
    if (method === "schtasks") {
      // the core removes on Windows without asking, and fails when there is nothing
      present = (await this.run("schtasks", ["/Query", "/TN", SCHEDULE_NAME])).code === 0;
    } else if (method !== null) {
      present = schedulePlan({ platform: corePlatform(this.platform), command: [], home: this.home }).files.some((f) => existsSync(join(this.home, f.path)));
    }
    if (present) {
      const code = await through(this.ctx.io, () => cli(["--remove"], this.run, this.cliOpts()));
      if (code !== 0) {
        // the copy stays: the schedule that is left still runs it
        this.ctx.io.err("ack-machine: the schedule could not be removed, so the stable copy stays.\nack-machine: fix what the line above names, then run ack-machine upgrade --remove again.\n");
        return 1;
      }
    }
    this.out(`schedule\t${present ? "removed" : "absent"}\t${method ?? "-"}`);
    const dest = this.copyDir;
    const had = existsSync(dest);
    if (had) {
      try {
        rmSync(dest, { recursive: true, force: true });
      } catch (e) {
        this.fail(1, `cannot remove the stable copy in ${dest} (${(e as Error).message}).`, "remove that folder by hand.");
      }
    }
    this.out(`copy\t${had ? "removed" : "absent"}\t${dest}`);
    return 0;
  }

  private async status(): Promise<number> {
    const s = await scheduleState({ platform: this.platform, home: this.home, run: this.run, probe: true });
    this.out(`schedule\t${s.state}\t${s.method}\t${s.time}`);
    const last = readLastRun(this.logPath);
    this.out(`last-run\t${last.status}\t${last.date}\t${last.detail}`);
    this.out(`log\t${this.logPath}`);
    return 0;
  }

  private async upgrade(noPlugins: boolean): Promise<number> {
    const code = await through(this.ctx.io, () => cli(noPlugins ? ["--no-plugins"] : [], this.run, this.cliOpts()));
    this.out(await this.refresh());
    return code;
  }

  /** The copy line after a run: the stable copy anew from the kit the run just updated. Never fails the run. */
  private async refresh(): Promise<string> {
    const dest = this.copyDir;
    if (!existsSync(dest)) return `copy\tabsent\t${dest}`;
    const kept = (why: string): string => `copy\tkept\t${dest}: ${oneLine(why)}`;
    try {
      const listed = await this.run("claude", ["plugin", "list", "--json"]);
      if (listed.code !== 0) return kept(`claude plugin list failed (${lastLine(listed.out) || `exit ${listed.code}`})`);
      const kit = parsePluginList(listed.out).find(
        (e) => e.id.startsWith("agent-construction-kit@") && e.enabled !== false && (e.scope ?? "user") === "user" && e.installPath,
      );
      if (kit?.installPath === undefined) return kept("no enabled agent-construction-kit in the user scope of claude plugin list");
      const src = copyFilesOf(kit.installPath);
      if ("missing" in src) return kept(`the installed ${kit.id}${kit.version ? ` ${kit.version}` : ""} has no ${src.missing}`);
      writeCopy(dest, src.files);
      return `copy\trefreshed\t${dest} from ${kit.installPath}`;
    } catch (e) {
      return kept(e instanceof Error ? e.message : String(e));
    }
  }
}

/** `ack-machine upgrade ARGV`, and the scheduled dist/upgrade.js; DEPS stand in for the process in tests. */
export async function runUpgradeCommand(argv: string[], ctx: Ctx, deps: UpgradeDeps = {}): Promise<number> {
  return new Upgrade(ctx, deps).main(argv);
}
