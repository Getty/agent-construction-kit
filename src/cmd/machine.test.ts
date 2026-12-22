import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import type { Env } from "../lib/index.ts";
import { SETUP_PROMPT, SHORTCUT_MARK, USAGE, entryKind, quoteWinArg, runMachine, shortcutLaunch } from "./machine.ts";
import { runIn } from "./testcmd.ts";

const posix = process.platform !== "win32";
const win = process.platform === "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const log = join(sb.root, "powershell.log");
const appdata = join(sb.root, "AppData", "Roaming");
const startMenu = join(appdata, "Microsoft", "Windows", "Start Menu", "Programs");

/** `ack machine` as if on PLATFORM; the fake powershell (POSIX) answers SAYS. */
const machine = (platform: NodeJS.Platform, argv: string[], extra: Env = {}) =>
  runIn((a, ctx) => runMachine(a, ctx, platform), argv, sb.env({ APPDATA: appdata, FAKE_PS_LOG: log, ...extra }));

function fakePowershell(): void {
  sb.write(
    "fakebin/powershell",
    `#!/bin/sh
{
  for a in "$@"; do printf 'arg=%s\\n' "$a"; done
  printf 'path=%s\\ntarget=%s\\nargs=%s\\ndir=%s\\ndesc=%s\\nicon=%s\\nmark=%s\\nremove=%s\\nlist=%s\\n' \\
    "$ACK_LNK_PATH" "$ACK_LNK_TARGET" "$ACK_LNK_ARGS" "$ACK_LNK_DIR" "$ACK_LNK_DESC" "$ACK_LNK_ICON" "$ACK_LNK_MARK" "$ACK_LNK_REMOVE" "$ACK_LNK_LIST"
} > "$FAKE_PS_LOG"
printf '%s\\r\\n' "\${FAKE_PS_SAYS:-created}"
exit "\${FAKE_PS_EXIT:-0}"
`,
    0o755,
  );
}

/** What the fake powershell was handed: its arguments and the ACK_LNK_* values. */
function seen(): { args: string[]; v: Record<string, string> } {
  const args: string[] = [];
  const v: Record<string, string> = {};
  for (const l of readFileSync(log, "utf8").split("\n")) {
    const eq = l.indexOf("=");
    if (eq < 0) continue;
    const [k, val] = [l.slice(0, eq), l.slice(eq + 1)];
    if (k === "arg") args.push(val);
    else v[k] = val;
  }
  return { args, v };
}

const winPath = (p: string) => p.replaceAll("/", "\\");

describe("shortcutLaunch: the one place of the command line", () => {
  test("without Windows Terminal the program itself, the setup command as its argument", () => {
    const l = shortcutLaunch({ program: "C:\\Users\\Ann Lee\\.local\\bin\\claude.exe", folder: "C:\\Users\\Ann Lee", terminal: "", icon: "x.exe,0" });
    expect(l).toEqual({
      target: "C:\\Users\\Ann Lee\\.local\\bin\\claude.exe",
      args: "/agent-construction-kit:agent-setup",
      folder: "C:\\Users\\Ann Lee",
      icon: "x.exe,0",
    });
  });

  test("with Windows Terminal: wt -d FOLDER PROGRAM /agent-construction-kit:agent-setup, every path quoted", () => {
    const l = shortcutLaunch({
      program: "C:\\Users\\Ann Lee\\.local\\bin\\claude_with_zai.cmd",
      folder: "C:\\Users\\Ann Lee\\admin",
      terminal: "C:\\Users\\Ann Lee\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe",
      icon: "",
    });
    expect(l.target).toBe("C:\\Users\\Ann Lee\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe");
    expect(l.args).toBe('-d "C:\\Users\\Ann Lee\\admin" "C:\\Users\\Ann Lee\\.local\\bin\\claude_with_zai.cmd" /agent-construction-kit:agent-setup');
    expect(l.folder).toBe("C:\\Users\\Ann Lee\\admin");
  });

  test("--open: the same command line without the setup command", () => {
    const program = "C:\\Users\\Ann Lee\\.local\\bin\\claude_with_zai.cmd";
    const folder = "C:\\Users\\Ann Lee\\Haushalt";
    const plain = shortcutLaunch({ program, folder, terminal: "", icon: "", kind: "open" });
    expect(plain).toEqual({ target: program, args: "", folder, icon: "" });
    const wt = shortcutLaunch({ program, folder, terminal: "C:\\wt.exe", icon: "", kind: "open" });
    expect(wt.args).toBe(`-d "${folder}" "${program}"`);
    // --show tells the kinds apart by the arguments alone, so entries made before --open count as setup
    expect([plain.args, wt.args, SETUP_PROMPT, `-d "x" "y" ${SETUP_PROMPT}`].map(entryKind)).toEqual(["open", "open", "setup", "setup"]);
  });

  test("a trailing backslash does not swallow the closing quote", () => {
    expect(quoteWinArg("C:\\")).toBe('"C:\\\\"');
    expect(quoteWinArg("C:\\a b")).toBe('"C:\\a b"');
    expect(SETUP_PROMPT).toBe("/agent-construction-kit:agent-setup");
  });
});

describe("ack machine shortcut", () => {
  beforeEach(() => {
    rmSync(sb.bin, { recursive: true, force: true });
    mkdirSync(sb.bin, { recursive: true });
    rmSync(log, { force: true });
  });

  test("on Linux and macOS: says so, calls nothing, exit 0", async () => {
    fakePowershell();
    for (const platform of ["linux", "darwin"] as const) {
      for (const argv of [["shortcut"], ["shortcut", "--remove"], ["shortcut", "--show"]]) {
        const r = await machine(platform, argv);
        expect(r.code).toBe(0);
        expect(r.out).toBe(`shortcut\tskipped\t${platform}\n`);
        expect(r.err).toBe("ack-machine: a start-menu entry exists only on Windows; nothing was done.\n");
      }
    }
    expect(existsSync(log)).toBe(false);
  });

  test("usage errors are exit 2 with the usage line", async () => {
    const show = [["--show", "--name", "x"], ["--show", "--remove"], ["--dir", "x", "--show"], ["--show", "--with", "zai"]].map((a) => ["shortcut", ...a]);
    // --remove looks for the entry by name only: --with or --dir would suggest a narrower removal (review B-L2)
    show.push(...[["--remove", "--with", "kimi"], ["--dir", "x", "--remove"], ["--remove", "--name", "x", "--with", "kimi"]].map((a) => ["shortcut", ...a]));
    // --open needs the team folder; it neither shows nor removes (an entry goes by its name)
    show.push(...[["--open"], ["--open", "--name", "x"], ["--open", "--dir", "x", "--remove"], ["--open", "--remove", "--name", "x"], ["--open", "--show"]].map((a) => ["shortcut", ...a]));
    for (const argv of [[], ["nope"], ["shortcut", "--bogus"], ["shortcut", "--name"], ["shortcut", "--name", ""], ["shortcut", "extra"], ...show]) {
      const r = await machine("win32", argv);
      expect(r.code).toBe(2);
      expect(r.err).toContain(`ack-machine: usage: ${USAGE}`);
    }
    expect(USAGE).toBe(
      "ack-machine shortcut [--name NAME] [--dir FOLDER] [--with PROVIDER] [--remove] | ack-machine shortcut --open --dir FOLDER [--name NAME] [--with PROVIDER] | ack-machine shortcut --show | ack-machine upgrade [--no-plugins] [--schedule[=HH:MM]] | ack-machine upgrade --remove | ack-machine upgrade --status",
    );
    for (const name of ["a/b", "a\\b", "x:y", "q?", "end.", "end ", "CON"]) {
      const r = await machine("win32", ["shortcut", "--name", name]);
      expect(r.code).toBe(2);
      expect(r.err).toContain(`'${name}' cannot be a file name on Windows`);
    }
    const p = await machine("win32", ["shortcut", "--with", "Bad Name"]);
    expect(p.code).toBe(2);
    expect(p.err).toContain("'Bad Name' is not a valid provider name");
  });

  test("help prints the usage, exit 0", async () => {
    const r = await machine("linux", ["--help"]);
    expect(r.code).toBe(0);
    expect(r.out).toBe(`usage: ${USAGE}\n`);
  });

  test.skipIf(!posix)("creates the entry with claude in the home folder; the values reach powershell as variables", async () => {
    fakePowershell();
    const claude = sb.write("fakebin/claude.exe", "", 0o755);
    const r = await machine("win32", ["shortcut"]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    const lnk = join(startMenu, "Configure agents.lnk");
    expect(r.out).toBe(`shortcut\tcreated\t${lnk}\nlaunch\t${winPath(claude)}\t${SETUP_PROMPT}\t${winPath(sb.home)}\n`);
    const { args, v } = seen();
    expect(args.slice(0, -1)).toEqual(["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand"]);
    const script = Buffer.from(args.at(-1)!, "base64").toString("utf16le");
    expect(script).toContain("WScript.Shell");
    expect(script).toContain("$env:ACK_LNK_MARK");
    expect(script).not.toContain(sb.home); // values travel as variables, never inside the script
    expect(v).toEqual({
      path: winPath(lnk),
      target: winPath(claude),
      args: SETUP_PROMPT,
      dir: winPath(sb.home),
      desc: `Claude Code with ${SETUP_PROMPT} [${SHORTCUT_MARK} v1]`,
      icon: `${winPath(claude)},0`,
      mark: SHORTCUT_MARK,
      remove: "",
      list: "",
    });
  });

  test.skipIf(!posix)("--with runs the starter, --dir sets the folder, Windows Terminal when there, --name the file", async () => {
    fakePowershell();
    const starter = sb.write("fakebin/claude_with_zai.cmd", "@echo off\r\n", 0o755);
    const wt = sb.write("fakebin/wt", "", 0o755);
    const admin = join(sb.home, "admin");
    mkdirSync(admin);
    const r = await machine("win32", ["shortcut", "--with", "zai", "--dir", admin, "--name", "Agenten konfigurieren"], { FAKE_PS_SAYS: "updated" });
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    const lnk = join(startMenu, "Agenten konfigurieren.lnk");
    const args = `-d "${winPath(admin)}" "${winPath(starter)}" ${SETUP_PROMPT}`;
    expect(r.out).toBe(`shortcut\tupdated\t${lnk}\nlaunch\t${winPath(wt)}\t${args}\t${winPath(admin)}\n`);
    const { v } = seen();
    expect(v.target).toBe(winPath(wt));
    expect(v.args).toBe(args);
    expect(v.dir).toBe(winPath(admin));
    expect(v.icon).toBe(""); // no claude.exe on PATH: Windows' own icon
  });

  test.skipIf(!posix)("--open: an entry that opens Claude Code in the team folder without a command; named Open FOLDER by default", async () => {
    fakePowershell();
    const claude = sb.write("fakebin/claude.exe", "", 0o755);
    const team = join(sb.home, "Haushalt");
    mkdirSync(team, { recursive: true });
    const r = await machine("win32", ["shortcut", "--open", "--dir", "~/Haushalt"]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    const lnk = join(startMenu, "Open Haushalt.lnk");
    expect(r.out).toBe(`shortcut\tcreated\t${lnk}\nlaunch\t${winPath(claude)}\t\t${winPath(team)}\n`);
    expect(seen().v).toMatchObject({
      path: winPath(lnk),
      target: winPath(claude),
      args: "",
      dir: winPath(team),
      desc: `Claude Code [${SHORTCUT_MARK} v1]`,
      icon: `${winPath(claude)},0`,
      remove: "",
    });

    const starter = sb.write("fakebin/claude_with_zai.cmd", "@echo off\r\n", 0o755);
    const wt = sb.write("fakebin/wt", "", 0o755);
    const named = await machine("win32", ["shortcut", "--open", "--dir", team, "--name", "Haushalt öffnen", "--with", "zai"], { FAKE_PS_SAYS: "updated" });
    expect(named.err).toBe("");
    expect(named.code).toBe(0);
    const args = `-d "${winPath(team)}" "${winPath(starter)}"`;
    expect(named.out).toBe(`shortcut\tupdated\t${join(startMenu, "Haushalt öffnen.lnk")}\nlaunch\t${winPath(wt)}\t${args}\t${winPath(team)}\n`);
    expect(seen().v).toMatchObject({ target: winPath(wt), args, dir: winPath(team) });
    expect(seen().v.args).not.toContain(SETUP_PROMPT);

    const missing = await machine("win32", ["shortcut", "--open", "--dir", join(sb.home, "nowhere")]);
    expect(missing.code).toBe(1);
    expect(missing.err).toContain("does not exist.");
  });

  test.skipIf(!posix)("a missing starter, claude, folder or powershell is exit 1 with two lines", async () => {
    const noPs = await machine("win32", ["shortcut"]);
    expect(noPs.code).toBe(1);
    expect(noPs.err).toBe("ack-machine: neither powershell nor pwsh is on PATH.\nack-machine: run it from a Windows shell that has PowerShell on PATH.\n");
    fakePowershell();
    const noClaude = await machine("win32", ["shortcut"]);
    expect(noClaude.code).toBe(1);
    expect(noClaude.err).toBe("ack-machine: Claude Code (claude.exe) was not found.\nack-machine: install Claude Code first, or pass --with PROVIDER for a claude_with_ starter.\n");
    const noStarter = await machine("win32", ["shortcut", "--with", "zai"]);
    expect(noStarter.code).toBe(1);
    expect(noStarter.err).toBe("ack-machine: there is no starter claude_with_zai.cmd on PATH or in ~/.local/bin.\nack-machine: install it with 'ack-wrappers install zai', then run this again.\n");
    sb.write("fakebin/claude.exe", "", 0o755);
    const noDir = await machine("win32", ["shortcut", "--dir", join(sb.root, "nowhere")]);
    expect(noDir.code).toBe(1);
    expect(noDir.err).toBe(`ack-machine: the folder ${join(sb.root, "nowhere")} does not exist.\nack-machine: create it first, or pass --dir with an existing folder.\n`);
    const noAppdata = await machine("win32", ["shortcut"], { APPDATA: "" });
    expect(noAppdata.code).toBe(1);
    expect(noAppdata.err).toBe("ack-machine: APPDATA is not set, so the start menu cannot be found.\nack-machine: run it from a normal Windows sign-in, where APPDATA is set.\n");
    expect(existsSync(log)).toBe(false);
  });

  test.skipIf(!posix)("a claude_with_ starter in ~/.local/bin counts when PATH lacks it; claude is found as claude.cmd next to an npm shim", async () => {
    fakePowershell();
    const starter = sb.write("home dir/.local/bin/claude_with_zai.cmd", "", 0o755);
    const r = await machine("win32", ["shortcut", "--with", "zai"]);
    expect(r.code).toBe(0);
    expect(seen().v.target).toBe(winPath(starter));
    sb.write("fakebin/claude", "#!/bin/sh\n", 0o755);
    const cmd = sb.write("fakebin/claude.cmd", "", 0o755);
    const c = await machine("win32", ["shortcut"]);
    expect(c.code).toBe(0);
    expect(seen().v.target).toBe(winPath(cmd));
    expect(seen().v.icon).toBe("");
  });

  test.skipIf(!posix)("claude.exe in ~/.local/bin counts when PATH lacks it; a broken ACK_CLAUDE_BIN does not fall through", async () => {
    fakePowershell();
    const exe = sb.write("home dir/.local/bin/claude.exe", "", 0o755);
    const r = await machine("win32", ["shortcut"]);
    expect(r.code).toBe(0);
    expect(seen().v).toMatchObject({ target: winPath(exe), icon: `${winPath(exe)},0` });
    const broken = await machine("win32", ["shortcut"], { ACK_CLAUDE_BIN: join(sb.root, "no-claude.exe") });
    expect(broken.code).toBe(1);
    expect(broken.err).toContain("Claude Code (claude.exe) was not found.");
    rmSync(exe);
  });

  test.skipIf(!posix)("--remove --name hands over only the path; removed, absent", async () => {
    fakePowershell();
    const lnk = join(startMenu, "Configure agents.lnk");
    const r = await machine("win32", ["shortcut", "--remove", "--name", "Configure agents"], { FAKE_PS_SAYS: "removed" });
    expect(r.code).toBe(0);
    expect(r.out).toBe(`shortcut\tremoved\t${lnk}\n`);
    expect(seen().v).toMatchObject({ path: winPath(lnk), remove: "1", list: "", target: "", mark: SHORTCUT_MARK });
    const a = await machine("win32", ["shortcut", "--name", "Configure agents", "--remove"], { FAKE_PS_SAYS: "absent" });
    expect(a.code).toBe(0);
    expect(a.out).toBe(`shortcut\tabsent\t${lnk}\n`);
  });

  test.skipIf(!posix)("an entry the kit did not make is left alone: exit 3; a failing powershell is exit 1", async () => {
    fakePowershell();
    sb.write("fakebin/claude.exe", "", 0o755);
    const lnk = join(startMenu, "Configure agents.lnk");
    for (const argv of [["shortcut"], ["shortcut", "--remove", "--name", "Configure agents"]]) {
      const r = await machine("win32", argv, { FAKE_PS_SAYS: "foreign" });
      expect(r.code).toBe(3);
      expect(r.out).toBe(`foreign\t${lnk}\n`);
      expect(r.err).toBe(`ack-machine: ${lnk} was not created by agent-construction-kit, so it was left alone.\nack-machine: pass --name with another name, or remove that entry by hand.\n`);
    }
    const bad = await machine("win32", ["shortcut"], { FAKE_PS_SAYS: "Exception calling Save", FAKE_PS_EXIT: "1" });
    expect(bad.code).toBe(1);
    expect(bad.err).toBe("ack-machine: PowerShell could not write the start-menu entry (Exception calling Save).\nack-machine: check that the start menu folder is writable, then run this again.\n");
  });
});

// What the script reports per entry in list mode: KIND|base64 fields (UTF-8), so no
// console code page touches a name or a path.
const b64 = (s: string) => Buffer.from(s, "utf8").toString("base64");
const listLine = (kind: string, ...fields: string[]) => [kind, ...fields.map(b64)].join("|");

describe("ack machine shortcut: --show, --remove for all, ~ in --dir", () => {
  beforeEach(() => {
    rmSync(sb.bin, { recursive: true, force: true });
    mkdirSync(sb.bin, { recursive: true });
    rmSync(log, { force: true });
  });

  test.skipIf(!posix)("--show prints one line per own entry: KIND, NAME, PROGRAM, ARGUMENTS, FOLDER; the program behind wt", async () => {
    fakePowershell();
    const home = "C:\\Users\\Jörg Lee";
    const claude = `${home}\\.local\\bin\\claude.exe`;
    const starter = `${home}\\.local\\bin\\claude_with_zai.cmd`;
    const wt = `${home}\\AppData\\Local\\Microsoft\\WindowsApps\\wt.exe`;
    const viaWt = shortcutLaunch({ program: starter, folder: `${home}\\admin`, terminal: wt, icon: "" });
    const says = [
      listLine("entry", `${winPath(startMenu)}\\Zwei für Jörg.lnk`, viaWt.target, viaWt.args, viaWt.folder),
      listLine("entry", `${winPath(startMenu)}\\Agenten konfigurieren.lnk`, claude, SETUP_PROMPT, home),
      listLine("entry", `${winPath(startMenu)}\\Haushalt öffnen.lnk`, claude, "", `${home}\\Haushalt`),
      "done",
    ].join("\n");
    const r = await machine("win32", ["shortcut", "--show"], { FAKE_PS_SAYS: says });
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(r.out).toBe(
      `shortcut\tsetup\tAgenten konfigurieren\t${claude}\t${SETUP_PROMPT}\t${home}\n` +
        `shortcut\topen\tHaushalt öffnen\t${claude}\t\t${home}\\Haushalt\n` +
        `shortcut\tsetup\tZwei für Jörg\t${starter}\t${viaWt.args}\t${home}\\admin\n`,
    );
    expect(seen().v).toMatchObject({ path: winPath(startMenu), list: "show", remove: "", target: "", mark: SHORTCUT_MARK });
  });

  test.skipIf(!posix)("--show without an own entry prints nothing, exit 0", async () => {
    fakePowershell();
    const r = await machine("win32", ["shortcut", "--show"], { FAKE_PS_SAYS: "done" });
    expect(r.code).toBe(0);
    expect(r.out).toBe("");
    expect(r.err).toBe("");
  });

  test.skipIf(!posix)("--remove without --name removes every own entry: one removed line each, none when none", async () => {
    fakePowershell();
    const says = [listLine("removed", `${winPath(startMenu)}\\Zwei.lnk`), listLine("removed", `${winPath(startMenu)}\\Eins.lnk`), "done"].join("\n");
    const r = await machine("win32", ["shortcut", "--remove"], { FAKE_PS_SAYS: says });
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(r.out).toBe(`shortcut\tremoved\t${join(startMenu, "Eins.lnk")}\nshortcut\tremoved\t${join(startMenu, "Zwei.lnk")}\n`);
    expect(seen().v).toMatchObject({ path: winPath(startMenu), list: "remove", remove: "", mark: SHORTCUT_MARK });
    const none = await machine("win32", ["shortcut", "--remove"], { FAKE_PS_SAYS: "done" });
    expect(none.code).toBe(0);
    expect(none.out).toBe("");
  });

  test.skipIf(!posix)("a failing powershell in list mode is exit 1 with two lines", async () => {
    fakePowershell();
    for (const [argv, verb] of [[["shortcut", "--show"], "read"], [["shortcut", "--remove"], "remove"]] as const) {
      const r = await machine("win32", [...argv], { FAKE_PS_SAYS: "error: Access denied", FAKE_PS_EXIT: "1" });
      expect(r.code).toBe(1);
      expect(r.out).toBe("");
      expect(r.err).toBe(`ack-machine: PowerShell could not ${verb} the start-menu entries (Access denied).\nack-machine: check that the start menu folder is readable and writable, then run this again.\n`);
    }
    const cut = await machine("win32", ["shortcut", "--show"], { FAKE_PS_SAYS: listLine("entry", "x.lnk", "a", "b", "c") });
    expect(cut.code).toBe(1); // no closing "done": the list may be incomplete
  });

  test.skipIf(!posix)("--dir expands a leading ~/ and ~ to the home folder", async () => {
    fakePowershell();
    sb.write("fakebin/claude.exe", "", 0o755);
    const assistant = join(sb.home, "assistant");
    mkdirSync(assistant, { recursive: true });
    const r = await machine("win32", ["shortcut", "--dir", "~/assistant"]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(seen().v.dir).toBe(winPath(assistant));
    const h = await machine("win32", ["shortcut", "--dir=~"]);
    expect(h.code).toBe(0);
    expect(seen().v.dir).toBe(winPath(sb.home));
    const missing = await machine("win32", ["shortcut", "--dir", "~/nowhere"]);
    expect(missing.code).toBe(1);
    expect(missing.err).toBe(`ack-machine: the folder ${join(sb.home, "nowhere")} does not exist.\nack-machine: create it first, or pass --dir with an existing folder.\n`);
    const other = await machine("win32", ["shortcut", "--dir", "~other/x"]);
    expect(other.code).toBe(1); // only the own home: ~user is not expanded
  });
});

// The real thing: windows-latest in CI creates, reads back and removes a .lnk.
describe.skipIf(!win)("ack machine shortcut on Windows", () => {
  const ps = (script: string, env: Env) =>
    spawnSync("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", env: env as NodeJS.ProcessEnv });

  test("creates, reads back (Target, Arguments, WorkingDirectory), refuses a foreign entry, shows, removes one and all", async () => {
    const claude = sb.write("bin/claude.exe", "");
    const admin = join(sb.home, "admin folder");
    mkdirSync(admin, { recursive: true });
    const sys = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32");
    const env: Env = {
      ...process.env,
      HOME: sb.home,
      APPDATA: appdata,
      // no wt.exe, whatever the runner has: the plain program form
      PATH: [join(sys, "WindowsPowerShell", "v1.0"), sys, dirname(claude)].join(";"),
    };
    const run = (argv: string[]) => runIn((a, ctx) => runMachine(a, ctx), argv, env);
    const lnk = join(startMenu, "Agenten konfigurieren.lnk");
    const shownLnk = lnk.replaceAll("\\", "/"); // the output names paths with forward slashes

    const made = await run(["shortcut", "--dir", admin, "--name", "Agenten konfigurieren"]);
    expect(made.err).toBe("");
    expect(made.code).toBe(0);
    expect(made.out.split("\n")[0]).toBe(`shortcut\tcreated\t${shownLnk}`);
    expect(existsSync(lnk)).toBe(true);

    const read = ps(
      "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $s.TargetPath; $s.Arguments; $s.WorkingDirectory; $s.Description",
      { ...env, LNK: lnk },
    );
    expect(read.status).toBe(0);
    const [target, args, folder, desc] = read.stdout.split(/\r?\n/);
    expect(target!.toLowerCase()).toBe(claude.toLowerCase());
    expect(args).toBe(SETUP_PROMPT);
    expect(folder!.toLowerCase()).toBe(admin.toLowerCase());
    expect(desc).toContain(SHORTCUT_MARK);

    const again = await run(["shortcut", "--dir", admin, "--name", "Agenten konfigurieren"]);
    expect(again.code).toBe(0);
    expect(again.out.split("\n")[0]).toBe(`shortcut\tupdated\t${shownLnk}`);

    const foreign = join(startMenu, "Mine.lnk");
    const own = ps("$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $s.TargetPath = $env:T; $s.Save()", { ...env, LNK: foreign, T: claude });
    expect(own.status).toBe(0);
    const refused = await run(["shortcut", "--name", "Mine"]);
    expect(refused.code).toBe(3);
    expect(refused.out).toBe(`foreign\t${foreign.replaceAll("\\", "/")}\n`);
    const kept = await run(["shortcut", "--name", "Mine", "--remove"]);
    expect(kept.code).toBe(3);
    expect(existsSync(foreign)).toBe(true);

    // --show: the own entry only, not Mine; the fields as the .lnk holds them
    const shown = await run(["shortcut", "--show"]);
    expect(shown.err).toBe("");
    expect(shown.code).toBe(0);
    const rows = shown.out.split("\n").filter((l) => l !== "");
    expect(rows.length).toBe(1);
    const [line, kind, name, program, args2, folder2] = rows[0]!.split("\t");
    expect([line, kind, name, args2]).toEqual(["shortcut", "setup", "Agenten konfigurieren", SETUP_PROMPT]);
    expect(program!.toLowerCase()).toBe(claude.toLowerCase());
    expect(folder2!.toLowerCase()).toBe(admin.toLowerCase());

    const gone = await run(["shortcut", "--name", "Agenten konfigurieren", "--remove"]);
    expect(gone.code).toBe(0);
    expect(gone.out).toBe(`shortcut\tremoved\t${shownLnk}\n`);
    expect(existsSync(lnk)).toBe(false);
    const absent = await run(["shortcut", "--name", "Agenten konfigurieren", "--remove"]);
    expect(absent.out).toBe(`shortcut\tabsent\t${shownLnk}\n`);

    // --open: the team folder without a command; read back from the .lnk
    const opened = await run(["shortcut", "--open", "--dir", "~/admin folder", "--name", "Zwei für Jörg"]);
    expect(opened.err).toBe("");
    expect(opened.code).toBe(0);
    const openLnk = join(startMenu, "Zwei für Jörg.lnk");
    const back = ps("$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LNK); $s.TargetPath; '[' + $s.Arguments + ']'; $s.WorkingDirectory; $s.Description", { ...env, LNK: openLnk });
    expect(back.status).toBe(0);
    const [target3, args3, folder3, desc3] = back.stdout.split(/\r?\n/);
    expect(target3!.toLowerCase()).toBe(claude.toLowerCase());
    expect(args3).toBe("[]");
    expect(folder3!.toLowerCase()).toBe(admin.toLowerCase());
    expect(desc3).toContain(SHORTCUT_MARK);

    // two own entries of both kinds, one with a non-ASCII name; --remove without --name takes both, never Mine
    const made2 = await run(["shortcut", "--name", "Eins", "--dir", "~/admin folder"]);
    expect(made2.err).toBe("");
    expect(made2.code).toBe(0);
    const both = await run(["shortcut", "--show"]);
    const bothRows = both.out.split("\n").filter((l) => l !== "").map((l) => l.split("\t"));
    expect(bothRows.map((f) => [f[1], f[2], f[4]])).toEqual([["setup", "Eins", SETUP_PROMPT], ["open", "Zwei für Jörg", ""]]);
    expect(bothRows[0]![5]!.toLowerCase()).toBe(admin.toLowerCase());
    const all = await run(["shortcut", "--remove"]);
    expect(all.err).toBe("");
    expect(all.code).toBe(0);
    const fwd = (p: string) => p.replaceAll("\\", "/");
    expect(all.out).toBe(`shortcut\tremoved\t${fwd(join(startMenu, "Eins.lnk"))}\nshortcut\tremoved\t${fwd(join(startMenu, "Zwei für Jörg.lnk"))}\n`);
    expect(existsSync(foreign)).toBe(true);
    const empty = await run(["shortcut", "--show"]);
    expect(empty.code).toBe(0);
    expect(empty.out).toBe("");
  }, 60000);
});
