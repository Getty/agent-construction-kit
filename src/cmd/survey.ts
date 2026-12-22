// ack-survey: what lies below a folder, told by the names of its entries only. The
// TypeScript port of bin/ack-survey; the header of that file (kept in the shim) is the
// documentation, `-h` prints it.
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { absDir, ackPaths, gitEnv, kebab, onPath, sameDir, shown, type Env } from "../lib/index.ts";
import { stdio } from "./sysio.ts";
import { CatalogError, loadCatalog, SOURCES, type Source } from "./signals-catalog.ts";
import { probeOllama, OLLAMA_PORT } from "./signals-ollama.ts";
import { entryLines, scan, signalJson, signalLines, type Platform } from "./signals.ts";

const TAB = "\t";

export interface SurveyIo {
  out(text: string): void;
  err(text: string): void;
}

export interface SurveyOpts {
  /** The script whose header is the help text (bin/ack-survey). */
  helpFile: string;
  /** How the user named the command, for the usage error. */
  arg0: string;
  /** Milliseconds, for the time bound. */
  now?: (() => number) | undefined;
  /** The folder of share/signals.yaml; default: share/ next to the folder of helpFile. */
  shareDir?: string | undefined;
  /** Called with the relative path of each file whose content the signals reader opens (tests). */
  onRead?: ((rel: string) => void) | undefined;
  /** The port of the local Ollama (default 11434); tests name a port of their own. */
  ollamaPort?: number | undefined;
}

class Fail extends Error {
  constructor(
    readonly code: number,
    readonly what: string,
    readonly todo: string,
  ) {
    super(what);
  }
}

const byteCmp = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b));

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** `[ -d P ] && [ ! -L P ]` */
function isRealDir(p: string): boolean {
  try {
    return lstatSync(p).isDirectory();
  } catch {
    return false;
  }
}

/** `[ -e P ] || [ -L P ]` */
function existsOrLink(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** The entries `"$dir"/*` expands to: no dotfiles, byte order. */
function entries(dir: string): string[] {
  try {
    return readdirSync(dir).filter((n) => !n.startsWith(".")).sort(byteCmp);
  } catch {
    return [];
  }
}

/** The help: the header comment of the script, from its second line on, without the leading "# ". */
function help(file: string): string {
  const lines = readFileSync(file, "utf8").split("\n");
  const out: string[] = [];
  for (const line of lines.slice(1)) {
    if (!line.startsWith("#")) break;
    const t = line.slice(1);
    out.push(t.startsWith(" ") ? t.slice(1) : t);
  }
  return out.map((l) => `${l}\n`).join("");
}

/** The first line of git's answer when it is a date, else "none". */
function lastCommit(project: string, ceiling: string, env: Env): string {
  const r = spawnSync("git", ["-c", "log.mailmap=false", "-c", "log.showSignature=false", "-C", project, "log", "-1", "--format=%cd", "--date=short"], {
    env: { ...gitEnv(env), GIT_CEILING_DIRECTORIES: ceiling, LC_ALL: "C" } as NodeJS.ProcessEnv,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  });
  if (r.error || r.status !== 0) return "none";
  let d = r.stdout.replace(/\n+$/, "");
  if (d.endsWith("\r")) d = d.slice(0, -1);
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d) ? d : "none";
}

interface Row {
  key: string;
  path: string;
  team: string;
}

export function survey(argv: string[], env: Env, io: SurveyIo, opts: SurveyOpts): number {
  const now = opts.now ?? Date.now;
  const started = now();
  try {
    return run(argv, env, io, opts, now, started);
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    io.err(`ack-survey: ${e.what}\nack-survey: ${e.todo}\n`);
    return e.code;
  }
}

function run(argvIn: string[], env: Env, io: SurveyIo, opts: SurveyOpts, now: () => number, started: number): number {
  let argv = argvIn;
  const usage = (what: string): never => {
    throw new Fail(2, what, `usage: ack-survey [signals [--json]] [--read SOURCE]... [--skip NAME]... [DIR] (see the header of ${opts.arg0}).`);
  };
  const slashes = (s: string) => (process.platform === "win32" ? s.replaceAll("\\", "/") : s);

  // `signals` runs the home analyzer alone; --read SOURCE and --json belong to it
  const signalsOnly = argv[0] === "signals";
  if (signalsOnly) argv = argv.slice(1);
  if (argv[0] === "-h" || argv[0] === "--help") {
    io.out(help(opts.helpFile));
    return 0;
  }
  const readSources: Source[] = [];
  const skip: string[] = [];
  let json = false;
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--json") {
      if (!signalsOnly) usage("--json belongs to 'ack-survey signals'.");
      json = true;
    } else if (a === "--read" || a.startsWith("--read=")) {
      const v = a === "--read" ? argv[++i] : a.slice(7);
      if (v === undefined || !(SOURCES as readonly string[]).includes(v)) {
        usage(`--read takes one source of ${SOURCES.join(", ")}.`);
      }
      if (!readSources.includes(v as Source)) readSources.push(v as Source);
    } else if (a === "--skip" || a.startsWith("--skip=")) {
      const v = a === "--skip" ? argv[++i] : a.slice(7);
      if (v === undefined || v === "" || /[/\\]/.test(v)) usage("--skip takes the name of one entry at the top of the folder, without a slash.");
      skip.push(v!);
    } else {
      rest.push(a);
    }
  }
  argv = rest;
  if (argv.length > 1) usage("ack-survey takes at most one folder.");
  let dir: string;
  if (argv.length === 1) {
    dir = slashes(argv[0]!);
    if (dir.startsWith("-") && !isDir(dir)) usage(`unknown option '${argv[0]}'.`);
  } else {
    const home = env["HOME"];
    if (!home) throw new Fail(2, "HOME is not set, so there is no home folder to survey.", "name the folder: ack-survey DIR.");
    dir = home;
  }
  const wait = env["ACK_SURVEY_WAIT"] || "30";
  if (!/^[1-9][0-9]{0,4}$/.test(wait)) {
    throw new Fail(2, "ACK_SURVEY_WAIT is no number of seconds from 1 to 99999.", "set it to such a number, or unset it for the default of 30 seconds.");
  }
  if (!signalsOnly && !onPath("git", env)) throw new Fail(2, "git is not installed.", "install git and run ack-survey again.");
  if (!isDir(dir)) throw new Fail(2, `'${dir}' is not a directory.`, "pass an existing directory, or none for the home folder.");
  const abs = absDir(dir, env);
  if (abs === null) throw new Fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  const B = abs.endsWith("/") ? abs.slice(0, -1) : abs;
  // The platform is the runtime's. A bash environment that names its own (OSTYPE exported by
  // Git for Windows' bash, or by a test) decides instead; there cygpath -m gives git's form of a
  // folder, as ack_shown did.
  const ostype = env["OSTYPE"] ?? "";
  const platform =
    /^(msys|cygwin)/.test(ostype) ? "windows" : ostype.startsWith("darwin") ? "macos" : process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : "linux";
  let shownDir = shown(abs);
  if (/^(msys|cygwin)/.test(ostype) && process.platform !== "win32") {
    const c = spawnSync("cygpath", ["-m", abs], { env: env as NodeJS.ProcessEnv, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const w = c.status === 0 ? c.stdout.replace(/\n+$/, "") : "";
    if (w !== "") shownDir = w;
  }
  const S = shownDir.endsWith("/") ? shownDir.slice(0, -1) : shownDir;
  const paths = ackPaths(env);

  // the home analyzer: the catalog, then the files it names (share/signals.yaml)
  const signals = (): ReturnType<typeof scan> => {
    let catalog;
    try {
      catalog = loadCatalog(join(opts.shareDir ?? join(dirname(opts.helpFile), "..", "share"), "signals.yaml"));
    } catch (e) {
      if (!(e instanceof CatalogError)) throw e;
      throw new Fail(2, `the signal catalog share/signals.yaml is unusable: ${e.message}.`, "reinstall agent-construction-kit.");
    }
    return scan({ home: B, shown: S, platform: platform as Platform, catalog, now, started, waitSec: Number(wait), read: readSources, skip, path: env["PATH"] ?? env["Path"], env, onRead: opts.onRead, ollamaProbe: () => probeOllama(opts.ollamaPort ?? OLLAMA_PORT) });
  };
  if (signalsOnly) {
    const r = signals();
    io.out(json ? signalJson(r) : signalLines(r, true).map((l) => `${l}\n`).join(""));
    return 0;
  }

  // one of the kit's own folders
  const kit = (name: string, path: string): boolean => {
    for (let k of [paths.dataDir, paths.configDir, paths.stateDir]) {
      k = k.replace(/\/$/, "");
      if (name === k.slice(k.lastIndexOf("/") + 1) && sameDir(path, k, env)) return true;
    }
    return false;
  };
  const enter = (name: string, path: string): boolean => {
    if (name.startsWith(".") || ["node_modules", "__pycache__", "Library", "AppData"].includes(name)) return false;
    if (name.includes("\t") || name.includes("\n")) return false;
    return isRealDir(path) && !kit(name, path);
  };

  const content: string[] = [];
  const pipeline: string[] = [];
  const mark = (rel: string, name: string, path: string): void => {
    if (/^(posts|drafts)$/i.test(name)) {
      if (isDir(path)) content.push(rel);
    } else if (/^(inbox|drop|incoming)$/i.test(name)) {
      if (isDir(path)) pipeline.push(rel);
    }
  };

  const hubs: string[] = [];
  const proj: string[] = [];
  const p5: string[] = [];
  const py: string[] = [];
  const js: string[] = [];
  const tree = (rel: string, name: string, path: string): boolean => {
    if (!existsOrLink(`${path}/.git`)) return false;
    if (existsSync(`${path}/AREAS`) && !isDir(`${path}/AREAS`)) {
      hubs.push(rel);
      return true;
    }
    proj.push(rel);
    if (/^[Pp]5-/.test(name)) p5.push(rel);
    if (existsSync(`${path}/pyproject.toml`)) py.push(`${rel}/pyproject.toml`);
    if (existsSync(`${path}/package.json`)) js.push(`${rel}/package.json`);
    return true;
  };

  // the walk: names only, two levels
  for (const n of entries(B)) {
    if (skip.includes(n)) continue;
    const p = `${B}/${n}`;
    mark(n, n, p);
    if (!enter(n, p)) continue;
    if (tree(n, n, p)) {
      for (const m of entries(p)) mark(`${n}/${m}`, m, `${p}/${m}`);
      continue;
    }
    for (const m of entries(p)) {
      const q = `${p}/${m}`;
      mark(`${n}/${m}`, m, q);
      if (enter(m, q)) tree(`${n}/${m}`, m, q);
    }
  }

  // the dates, until the bound
  let partial = false;
  const rows: Row[] = [];
  const fam: string[] = [];
  for (const r of proj) {
    let date = "none";
    if (!partial && Math.floor((now() - started) / 1000) >= Number(wait)) partial = true;
    if (!partial) {
      const ceil = r.includes("/") ? `${S}/${r.slice(0, r.lastIndexOf("/"))}` : S || "/";
      date = lastCommit(`${B}/${r}`, ceil, env);
    }
    let team = "none";
    for (const f of entries(`${B}/${r}/.claude/agents`)) {
      if (f.endsWith(".md") && existsSync(`${B}/${r}/.claude/agents/${f}`)) {
        team = "team";
        break;
      }
    }
    rows.push({ key: date === "none" ? "0000-00-00" : date, path: `${S}/${r}`, team });
    const w = kebab(r.slice(r.lastIndexOf("/") + 1)).split("-")[0]!;
    if (w !== "") fam.push(w);
  }

  const out: string[] = [];
  out.push(`platform${TAB}${platform}`);
  for (const r of hubs) out.push(`hub${TAB}${S}/${r}`);
  rows.sort((a, b) => byteCmp(b.key, a.key) || byteCmp(a.path, b.path));
  for (const row of rows) out.push(`project${TAB}${row.path}${TAB}${row.key === "0000-00-00" ? "none" : row.key}${TAB}${row.team}`);
  fam.sort(byteCmp);
  for (let i = 0; i < fam.length; ) {
    let j = i;
    while (j < fam.length && fam[j] === fam[i]) j++;
    if (j - i >= 2) out.push(`family${TAB}${fam[i]}${TAB}${j - i}`);
    i = j;
  }

  const evid = (names: string[]) => names.filter((n) => existsSync(`${B}/${n}`));
  const ops = evid([".kube", ".docker", ".ssh/config", ".ansible"]);
  if (ops.length) out.push(`signal${TAB}operations${TAB}${ops.join(", ")}`);
  const perl = evid([".pause", ".dzil", "perl5"]);
  if (p5.length >= 3) perl.push(p5.join(", "));
  if (perl.length) out.push(`signal${TAB}fleet${TAB}perl: ${perl.join(", ")}`);
  if (existsSync(`${B}/.pypirc`) && py.length >= 3) out.push(`signal${TAB}fleet${TAB}python: .pypirc${py.map((x) => `, ${x}`).join("")}`);
  if (existsSync(`${B}/.npmrc`) && js.length >= 3) out.push(`signal${TAB}fleet${TAB}node: .npmrc${js.map((x) => `, ${x}`).join("")}`);
  if (content.length) out.push(`signal${TAB}content${TAB}${content.join(", ")}`);
  if (pipeline.length) out.push(`signal${TAB}pipeline${TAB}${pipeline.join(", ")}`);
  if (platform === "windows") out.push(`signal${TAB}machine${TAB}windows`);
  const sig = signals();
  // the entries at the top; a project or an admin there has its own line
  const own = new Set([...proj, ...hubs].filter((r) => !r.includes("/")));
  out.push(...entryLines(sig.entries.filter((e) => !own.has(e.name)), sig.entriesMore));
  for (const l of signalLines(sig, false)) out.push(l);
  if (partial) out.push(`partial${TAB}${Math.floor((now() - started) / 1000)}`);
  io.out(out.map((l) => `${l}\n`).join(""));
  return 0;
}

/** The entry `ack survey [args]`: ROOT is the plugin's folder, bin/ack-survey in it carries the help. */
export function runSurvey(args: string[], root: string): number {
  const arg0 = process.env["ACK_ARG0"] || join(root, "bin", "ack-survey");
  return survey(args, process.env, stdio, { helpFile: join(root, "bin", "ack-survey"), arg0, shareDir: join(root, "share") });
}
