// ack-machine: what /agent-machine sets up on the machine besides the starters.
//   ack-machine shortcut [--name NAME] [--dir FOLDER] [--with PROVIDER] [--remove]
//   ack-machine shortcut --open --dir FOLDER [--name NAME] [--with PROVIDER]
//   ack-machine shortcut --show
//   ack-machine upgrade [--no-plugins] [--schedule[=HH:MM]] | --remove | --status
// shortcut: the user's start-menu entry on Windows that starts Claude Code with
// /agent-construction-kit:agent-setup (kind setup) or, with --open, in a team's folder without a
// command (kind open); a .lnk written through PowerShell's WScript.Shell, marked in its
// description, so only the kit's own entries are ever replaced, listed or removed. --show lists
// them, --remove without --name removes all of them. Elsewhere it does nothing and says so.
// upgrade: the daily update and its schedule (src/cmd/upgrade.ts). The header of
// bin/ack-machine describes the lines and exit codes.
import { spawnSync } from "node:child_process";
import { statSync } from "node:fs";
import { absDir, findClaude, homeOf, isExecutable, onPath, shown, type Env } from "../lib/index.ts";
import { guarded, Quit, type Ctx } from "./console-io.ts";
import { runUpgradeCommand, UPGRADE_FORMS, type UpgradeDeps } from "./upgrade.ts";

/** The command the entry starts Claude Code with. */
export const SETUP_PROMPT = "/agent-construction-kit:agent-setup";
/** The mark in the entry's description: an entry without it is not the kit's. */
export const SHORTCUT_MARK = "agent-construction-kit shortcut";
const DESCRIPTION = { setup: `Claude Code with ${SETUP_PROMPT} [${SHORTCUT_MARK} v1]`, open: `Claude Code [${SHORTCUT_MARK} v1]` } as const;
const DEFAULT_NAME = "Configure agents";
export const USAGE =
  `ack-machine shortcut [--name NAME] [--dir FOLDER] [--with PROVIDER] [--remove] | ack-machine shortcut --open --dir FOLDER [--name NAME] [--with PROVIDER] | ack-machine shortcut --show | ${UPGRADE_FORMS}`;

/** setup: the entry starts /agent-construction-kit:agent-setup; open: Claude Code in a team's folder, no command. */
export type Kind = "setup" | "open";

/** The kind of an entry, read from its arguments: setup when they end in the setup command (also every entry made before --open). */
export function entryKind(args: string): Kind {
  return args.trimEnd().endsWith(SETUP_PROMPT) ? "setup" : "open";
}

/** One argument of a Windows command line in double quotes; trailing backslashes doubled, so they do not escape the quote. */
export function quoteWinArg(s: string): string {
  return `"${s.replace(/(\\+)$/, "$1$1")}"`;
}

export interface Launch {
  /** The program the entry runs (the .lnk's Target). */
  target: string;
  /** Its command line after the program (Arguments). */
  args: string;
  /** Where it starts (WorkingDirectory). */
  folder: string;
  /** IconLocation, "" for Windows' own. */
  icon: string;
}

/**
 * The one place of the entry's command line. PROGRAM is claude.exe (or claude.cmd) or a
 * claude_with_<provider>.cmd starter, all of which hand their arguments on to claude; TERMINAL is
 * Windows Terminal (wt.exe) or "". Assumed, to be confirmed on a Windows host: `claude PROMPT`
 * opens the interactive session with PROMPT as its first input; a .lnk runs a .cmd directly, and
 * so does `wt -d FOLDER PROGRAM ...` (CreateProcess starts cmd.exe for it).
 */
export function shortcutLaunch(o: { program: string; folder: string; terminal: string; icon: string; kind?: Kind }): Launch {
  const prompt = o.kind === "open" ? "" : SETUP_PROMPT;
  if (o.terminal === "") return { target: o.program, args: prompt, folder: o.folder, icon: o.icon };
  return {
    target: o.terminal,
    args: `-d ${quoteWinArg(o.folder)} ${quoteWinArg(o.program)}${prompt === "" ? "" : ` ${prompt}`}`,
    folder: o.folder,
    icon: o.icon,
  };
}

// Constant: every value comes in as an ACK_LNK_* variable, so no path is ever quoted into it.
// For one entry (ACK_LNK_PATH the .lnk) it prints one word (created, updated, removed, absent,
// foreign) or `error: MESSAGE`. In list mode (ACK_LNK_LIST show or remove, ACK_LNK_PATH the
// Programs folder) it prints `entry|PATH|TARGET|ARGUMENTS|FOLDER` or `removed|PATH` per own entry,
// each field base64 of its UTF-8 bytes so no console code page touches a name, then `done`.
const SCRIPT = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function B64([string]$s) { [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes([string]$s)) }
try {
  $lnk = $env:ACK_LNK_PATH
  $sh = New-Object -ComObject WScript.Shell
  if ($env:ACK_LNK_LIST) {
    if ([System.IO.Directory]::Exists($lnk)) {
      foreach ($f in [System.IO.Directory]::GetFiles($lnk)) {
        if (-not $f.EndsWith('.lnk', [System.StringComparison]::OrdinalIgnoreCase)) { continue }
        $s = $null
        try { $s = $sh.CreateShortcut($f) } catch { continue }
        if (-not ([string]$s.Description).Contains($env:ACK_LNK_MARK)) { continue }
        if ($env:ACK_LNK_LIST -eq 'remove') { [System.IO.File]::Delete($f); 'removed|' + (B64 $f) }
        else { 'entry|' + (B64 $f) + '|' + (B64 $s.TargetPath) + '|' + (B64 $s.Arguments) + '|' + (B64 $s.WorkingDirectory) }
      }
    }
    'done'
    exit 0
  }
  $state = 'created'
  if ([System.IO.Directory]::Exists($lnk)) { 'foreign'; exit 3 }
  if ([System.IO.File]::Exists($lnk)) {
    $desc = ''
    try { $desc = [string]$sh.CreateShortcut($lnk).Description } catch { }
    if (-not $desc.Contains($env:ACK_LNK_MARK)) { 'foreign'; exit 3 }
    if ($env:ACK_LNK_REMOVE -eq '1') { [System.IO.File]::Delete($lnk); 'removed'; exit 0 }
    $state = 'updated'
  } elseif ($env:ACK_LNK_REMOVE -eq '1') { 'absent'; exit 0 }
  [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($lnk))
  $s = $sh.CreateShortcut($lnk)
  $s.TargetPath = $env:ACK_LNK_TARGET
  $s.Arguments = $env:ACK_LNK_ARGS
  $s.WorkingDirectory = $env:ACK_LNK_DIR
  $s.Description = $env:ACK_LNK_DESC
  if ($env:ACK_LNK_ICON) { $s.IconLocation = $env:ACK_LNK_ICON }
  $s.Save()
  $state
} catch {
  'error: ' + $_.Exception.Message
  exit 1
}
`;

const winPath = (p: string): string => p.replaceAll("/", "\\");

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** A program Windows starts from a .lnk: an .exe or .cmd as found, or the one next to an npm shell shim. */
function windowsProgram(p: string): string | null {
  if (/\.(exe|cmd|bat)$/i.test(p)) return p;
  for (const ext of [".exe", ".cmd"]) if (isExecutable(p + ext)) return p + ext;
  return null;
}

interface Opts {
  /** "" when --name was not given. */
  name: string;
  dir: string;
  with: string;
  remove: boolean;
  show: boolean;
  open: boolean;
}

/** An entry as --show prints it. */
interface Entry {
  kind: Kind;
  name: string;
  program: string;
  args: string;
  folder: string;
}

const fromB64 = (s: string | undefined): string => Buffer.from(s ?? "", "base64").toString("utf8");
const fwd = (p: string): string => p.replaceAll("\\", "/");

/**
 * The program an entry starts Claude Code with: its target, or under Windows Terminal the
 * program after `-d "FOLDER"` (the form shortcutLaunch writes).
 */
export function entryProgram(target: string, args: string): string {
  if (!/(^|[\\/])wt(\.exe)?$/i.test(target)) return target;
  const m = /^-d\s+"[^"]*"\s+"([^"]+)"/.exec(args);
  return m === null ? target : m[1]!;
}

class Machine {
  private readonly env: Env;
  private readonly ctx: Ctx;
  private readonly platform: NodeJS.Platform;

  constructor(ctx: Ctx, platform: NodeJS.Platform) {
    this.ctx = ctx;
    this.env = ctx.env;
    this.platform = platform;
  }

  private out(s: string): void {
    this.ctx.io.out(`${s}\n`);
  }
  private fail(code: number, what: string, todo: string): never {
    this.ctx.io.err(`ack-machine: ${what}\nack-machine: ${todo}\n`);
    throw new Quit(code);
  }
  private usage(msg: string): never {
    this.fail(2, msg, `usage: ${USAGE} (see the header of bin/ack-machine).`);
  }

  run(argv: string[]): number {
    const [sub, ...rest] = argv;
    if (sub === "--help" || sub === "-h" || sub === "help") {
      this.out(`usage: ${USAGE}`);
      return 0;
    }
    if (sub === undefined) this.usage("missing subcommand.");
    if (sub !== "shortcut") this.usage(`unknown subcommand '${sub}'.`);
    return this.shortcut(this.parse(rest));
  }

  private parse(args: string[]): Opts {
    const o: Opts = { name: "", dir: "", with: "", remove: false, show: false, open: false };
    for (let i = 0; i < args.length; i++) {
      const a = args[i]!;
      if (a === "--remove") {
        o.remove = true;
        continue;
      }
      if (a === "--show") {
        o.show = true;
        continue;
      }
      if (a === "--open") {
        o.open = true;
        continue;
      }
      const eq = a.indexOf("=");
      const opt = a.startsWith("--") && eq >= 0 ? a.slice(0, eq) : a;
      if (opt !== "--name" && opt !== "--dir" && opt !== "--with") {
        this.usage(a.startsWith("-") ? `unknown option '${opt}'.` : `unexpected argument '${a}'.`);
      }
      let val: string;
      if (eq >= 0 && a.startsWith("--")) val = a.slice(eq + 1);
      else {
        if (i + 1 >= args.length) this.usage(`${opt} needs a value.`);
        val = args[++i]!;
      }
      if (val === "") this.usage(`${opt} needs a non-empty value.`);
      if (opt === "--name") o.name = val;
      else if (opt === "--dir") o.dir = val;
      else o.with = val;
    }
    if (o.show && args.length > 1) this.usage("--show takes no other option.");
    if (o.remove && (o.with !== "" || o.dir !== "" || o.open)) this.usage("--remove takes only --name: it removes the entry of that name, or every entry of the kit.");
    if (o.open && o.dir === "") this.usage("--open needs --dir with the team's folder.");
    this.checkName(o.name);
    if (o.with !== "" && (/[^a-z0-9_-]/.test(o.with) || o.with.startsWith("-"))) {
      this.fail(2, `'${o.with}' is not a valid provider name (a-z, 0-9, - and _).`, "pass the name of an installed starter, as 'ack-wrappers list' shows it.");
    }
    return o;
  }

  /** NAME as a .lnk file name; a usage error (exit 2) when Windows refuses it. */
  private checkName(name: string): void {
    if (/[\\/:*?"<>|\x00-\x1f]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) {
      this.fail(2, `'${name}' cannot be a file name on Windows.`, `pass --name without \\ / : * ? " < > |, not ending in a dot or a space.`);
    }
  }

  private shortcut(o: Opts): number {
    if (this.platform !== "win32") {
      this.out(`shortcut\tskipped\t${this.platform}`);
      this.ctx.io.err("ack-machine: a start-menu entry exists only on Windows; nothing was done.\n");
      return 0;
    }
    const appdata = this.env["APPDATA"] ?? "";
    if (appdata === "") this.fail(1, "APPDATA is not set, so the start menu cannot be found.", "run it from a normal Windows sign-in, where APPDATA is set.");
    const programs = `${appdata.replace(/[\\/]+$/, "")}/Microsoft/Windows/Start Menu/Programs`;
    const ps = onPath("powershell", this.env) || onPath("pwsh", this.env);
    if (ps === "") this.fail(1, "neither powershell nor pwsh is on PATH.", "run it from a Windows shell that has PowerShell on PATH.");
    if (o.show || (o.remove && o.name === "")) return this.list(ps, programs, o.show ? "show" : "remove");

    let launch: Launch | null = null;
    if (!o.remove) launch = this.launch(o);
    // an open entry is named after its folder unless --name says otherwise
    const fallback = o.open && launch !== null ? `Open ${launch.folder.replace(/[\\/]+$/, "").split(/[\\/]/).at(-1)}` : DEFAULT_NAME;
    if (o.name === "") this.checkName(fallback);
    const lnk = `${programs}/${o.name || fallback}.lnk`;
    const r = this.powershell(ps, {
      ACK_LNK_PATH: winPath(lnk),
      ACK_LNK_REMOVE: o.remove ? "1" : "",
      ACK_LNK_TARGET: launch?.target ?? "",
      ACK_LNK_ARGS: launch?.args ?? "",
      ACK_LNK_DIR: launch?.folder ?? "",
      ACK_LNK_DESC: launch === null ? "" : DESCRIPTION[o.open ? "open" : "setup"],
      ACK_LNK_ICON: launch?.icon ?? "",
    });
    const word = r.said.at(-1) ?? "";
    const where = shown(lnk);
    if (word === "foreign") {
      this.out(`foreign\t${where}`);
      this.fail(3, `${where} was not created by agent-construction-kit, so it was left alone.`, "pass --name with another name, or remove that entry by hand.");
    }
    const ok = o.remove ? ["removed", "absent"] : ["created", "updated"];
    if (r.status !== 0 || !ok.includes(word)) {
      this.fail(1, `PowerShell could not ${o.remove ? "remove" : "write"} the start-menu entry (${r.detail}).`, "check that the start menu folder is writable, then run this again.");
    }
    this.out(`shortcut\t${word}\t${where}`);
    if (launch !== null) this.out(`launch\t${launch.target}\t${launch.args}\t${launch.folder}`);
    return 0;
  }

  /** The script with VARS (and the mark); its non-empty output lines, and what to say when it failed. */
  private powershell(ps: string, vars: Env): { status: number | null; said: string[]; detail: string } {
    const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
    const r = spawnSync(ps, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
      env: { ...this.env, ACK_LNK_MARK: SHORTCUT_MARK, ACK_LNK_LIST: "", ...vars } as NodeJS.ProcessEnv,
      encoding: "utf8",
      timeout: 60000,
      windowsHide: true,
    });
    const said = `${r.stdout ?? ""}`.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "");
    const detail = (said.at(-1) || `${r.stderr ?? ""}`.trim().split(/\r?\n/).at(-1) || r.error?.message || `exit ${r.status}`).replace(/^error: /, "");
    return { status: r.status, said, detail };
  }

  /** --show (MODE show) or --remove without --name (MODE remove): every own entry in PROGRAMS. */
  private list(ps: string, programs: string, mode: "show" | "remove"): number {
    const r = this.powershell(ps, { ACK_LNK_PATH: winPath(programs), ACK_LNK_LIST: mode, ACK_LNK_REMOVE: "" });
    if (r.status !== 0 || r.said.at(-1) !== "done") {
      this.fail(1, `PowerShell could not ${mode === "show" ? "read" : "remove"} the start-menu entries (${r.detail}).`, "check that the start menu folder is readable and writable, then run this again.");
    }
    if (mode === "remove") {
      const gone = r.said.filter((l) => l.startsWith("removed|")).map((l) => fwd(fromB64(l.split("|")[1])));
      for (const p of gone.sort()) this.out(`shortcut\tremoved\t${p}`);
      return 0;
    }
    const entries: Entry[] = r.said
      .filter((l) => l.startsWith("entry|"))
      .map((l) => {
        const [, path, target, args, folder] = l.split("|").map(fromB64);
        const name = (path ?? "").split(/[\\/]/).at(-1)!.replace(/\.lnk$/i, "");
        return { kind: entryKind(args ?? ""), name, program: entryProgram(target ?? "", args ?? ""), args: args ?? "", folder: folder ?? "" };
      });
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const e of entries) this.out(`shortcut\t${e.kind}\t${e.name}\t${e.program}\t${e.args}\t${e.folder}`);
    return 0;
  }

  /** Claude Code as Windows starts it: ACK_CLAUDE_BIN, PATH, ~/.local/bin (the native installer's folder). */
  private claude(): string | null {
    const found = findClaude(this.env);
    if (found !== null || this.env["ACK_CLAUDE_BIN"]) return found === null ? null : windowsProgram(found);
    const exe = onPath("claude.exe", this.env);
    if (exe !== "") return exe;
    const own = `${homeOf(this.env)}/.local/bin/claude.exe`;
    return isExecutable(own) ? own : null;
  }

  /** What the entry runs: the starter or claude, in Windows Terminal when there, in --dir or the home folder. */
  private launch(o: Opts): Launch {
    let folder = homeOf(this.env);
    if (o.dir !== "") {
      // a leading ~ or ~/ (on Windows also ~\) is the home folder: quoted, as a plan line
      // passes it, no shell expands it; ~user is not
      const tilde = this.platform === "win32" ? /^~(?:$|[/\\])/ : /^~(?:$|\/)/;
      const dir = tilde.test(o.dir) ? `${folder}${o.dir.slice(1)}` : o.dir;
      const d = absDir(dir, this.env);
      if (d === null) this.fail(1, `the folder ${dir} does not exist.`, "create it first, or pass --dir with an existing folder.");
      folder = d;
    } else if (!isDir(folder)) {
      this.fail(1, `the home folder ${folder} does not exist.`, "pass --dir with an existing folder.");
    }
    const claude = this.claude();
    let program: string;
    if (o.with !== "") {
      const file = `claude_with_${o.with}.cmd`;
      let p = onPath(file, this.env);
      if (p === "") {
        const own = `${homeOf(this.env)}/.local/bin/${file}`;
        if (isExecutable(own)) p = own;
      }
      if (p === "") this.fail(1, `there is no starter ${file} on PATH or in ~/.local/bin.`, `install it with 'ack-wrappers install ${o.with}', then run this again.`);
      program = p;
    } else {
      if (claude === null) this.fail(1, "Claude Code (claude.exe) was not found.", "install Claude Code first, or pass --with PROVIDER for a claude_with_ starter.");
      program = claude;
    }
    return shortcutLaunch({
      program: winPath(program),
      folder: winPath(folder),
      terminal: winPath(onPath("wt", this.env)),
      icon: claude !== null && /\.exe$/i.test(claude) ? `${winPath(claude)},0` : "",
      kind: o.open ? "open" : "setup",
    });
  }
}

/**
 * `ack machine ...`; PLATFORM is a parameter so the tests drive the Windows path on any system,
 * UPGRADE what `upgrade` takes from the process otherwise (home, runner, clock).
 */
export async function runMachine(argv: string[], ctx: Ctx, platform: NodeJS.Platform = process.platform, upgrade: UpgradeDeps = {}): Promise<number> {
  if (argv[0] === "upgrade") return guarded(ctx.io, () => runUpgradeCommand(argv.slice(1), ctx, { platform, ...upgrade }));
  return guarded(ctx.io, () => new Machine(ctx, platform).run(argv));
}
