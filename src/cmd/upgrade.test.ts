// ack-machine upgrade on macOS and Windows (c105): the plans the core builds, driven through
// runMachine with a platform and a fake runner, so no launchd agent or scheduled task is ever
// made for real. Linux end to end is tests/test_upgrade.py.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Runner } from "@getty/agent-bun-runtime/upgrade";
import { Sandbox } from "../lib/testlib.ts";
import { doctor } from "./doctor.ts";
import { runMachine } from "./machine.ts";
import { runIn } from "./testcmd.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const getty = join(sb.root, "getty");
const home = sb.home;
const plist = join(home, "Library", "LaunchAgents", "com.getty.getty-bun-upgrade.plist");
const CACHE_BIN = join(home, ".claude", "plugins", "cache", "getty", "ack", "1.0.0", "bin");
const TASK_XML = "<?xml version=\"1.0\"?><Task><Triggers><CalendarTrigger><StartBoundary>2026-12-08T04:00:00</StartBoundary></CalendarTrigger></Triggers></Task>";

interface Fake {
  calls: string[][];
  run: Runner;
}

/** A runner that records every call; ANSWERS maps "cmd arg arg" (prefix match, longest first) to a result. */
function fake(answers: Record<string, { code: number; out?: string }> = {}): Fake {
  const calls: string[][] = [];
  const keys = Object.keys(answers).sort((a, b) => b.length - a.length);
  const run: Runner = async (cmd, args) => {
    calls.push([cmd, ...args]);
    const line = [cmd, ...args].join(" ");
    const hit = keys.find((k) => line === k || line.startsWith(`${k} `));
    return hit !== undefined ? { code: answers[hit]!.code, out: answers[hit]!.out ?? "" } : { code: 0, out: "" };
  };
  return { calls, run };
}

const upgrade = (platform: NodeJS.Platform, argv: string[], f: Fake, extra: Record<string, string> = {}) =>
  runIn((a, ctx) => runMachine(a, ctx, platform, { home, run: f.run }), ["upgrade", ...argv], {
    HOME: home,
    USERPROFILE: home,
    GETTY_HOME: getty,
    PATH: `/usr/bin:${CACHE_BIN}:/bin`,
    ...extra,
  });

const lines = (out: string, name: string) => out.split("\n").filter((l) => l.split("\t")[0] === name).map((l) => l.split("\t"));

beforeEach(() => {
  sb.cleanup();
  mkdirSync(home, { recursive: true });
  mkdirSync(sb.bin, { recursive: true });
});

// The core joins paths by the host's rules, so the posix paths asserted here only hold on a POSIX host.
describe.skipIf(!posix)("ack-machine upgrade on macOS (launchd)", () => {
  test("--schedule writes an agent that starts the stable starter, never the plugin cache or a Bun", async () => {
    const f = fake();
    const r = await upgrade("darwin", ["--schedule"], f);
    expect(r.code).toBe(0);
    const text = readFileSync(plist, "utf8");
    const args = [...text.matchAll(/<string>([^<]*)<\/string>/g)].map((m) => m[1]!);
    const copy = join(getty, "ack-upgrade");
    // the Label, then ProgramArguments, then the PATH
    expect(args.slice(0, 5)).toEqual(["com.getty.getty-bun-upgrade", "/bin/sh", join(copy, "bootstrap", "getty-bun.sh"), "run", "dist/upgrade.js"]);
    expect(text).toMatch(/<key>Hour<\/key>\s*<integer>4<\/integer>/);
    expect(text).toMatch(/<key>Minute<\/key>\s*<integer>0<\/integer>/);
    // nothing of the plugin or of a Bun version in the schedule
    expect(text).not.toContain("plugins/cache");
    expect(text).not.toMatch(/runtimes\/bun/);
    expect(text).not.toContain(CACHE_BIN);
    // the PATH is baked in without the plugin cache, the rest stays
    expect(text).toContain("<key>PATH</key><string>/usr/bin:/bin</string>");
  });

  test("--schedule=06:30 unloads, then loads the agent, and prints the tab separated lines", async () => {
    const f = fake();
    const r = await upgrade("darwin", ["--schedule=06:30"], f);
    expect(r.code).toBe(0);
    expect(f.calls).toContainEqual(["launchctl", "unload", plist]);
    expect(f.calls).toContainEqual(["launchctl", "load", "-w", plist]);
    expect(f.calls.findIndex((c) => c[1] === "unload")).toBeLessThan(f.calls.findIndex((c) => c[1] === "load"));
    expect(lines(r.out, "copy")).toEqual([["copy", "written", join(getty, "ack-upgrade")]]);
    expect(lines(r.out, "schedule")).toEqual([["schedule", "installed", "launchd", "06:30"]]);
    expect(lines(r.out, "runs")).toEqual([["runs", `/bin/sh ${join(getty, "ack-upgrade", "bootstrap", "getty-bun.sh")} run dist/upgrade.js`]]);
    expect(lines(r.out, "log")).toEqual([["log", join(getty, "logs", "upgrade.log")]]);
    expect(readFileSync(plist, "utf8")).toMatch(/<key>Hour<\/key>\s*<integer>6<\/integer>/);
    // the stable copy is on disk, the plugin's folder is not what runs
    for (const rel of ["bootstrap/getty-bun.sh", "bootstrap/getty-bun.ps1", "bootstrap/getty-bun.cmd", "dist/upgrade.js"]) {
      expect(existsSync(join(getty, "ack-upgrade", rel))).toBe(true);
    }
  });

  test("--status reads the time from the agent file and changes nothing", async () => {
    await upgrade("darwin", ["--schedule=06:30"], fake());
    const f = fake();
    const r = await upgrade("darwin", ["--status"], f);
    expect(r.code).toBe(0);
    expect(lines(r.out, "schedule")).toEqual([["schedule", "yes", "launchd", "06:30"]]);
    expect(f.calls).toEqual([]);
  });

  test("without launchctl nothing is scheduled: no-method, the manual command, exit 3", async () => {
    const f = fake({ "launchctl version": { code: 127, out: "launchctl: not found on PATH" } });
    const r = await upgrade("darwin", ["--schedule"], f);
    expect(r.code).toBe(3);
    expect(existsSync(plist)).toBe(false);
    expect(lines(r.out, "schedule")[0]).toEqual(["schedule", "no-method", "launchctl is not on PATH"]);
    expect(lines(r.out, "manual")).toEqual([["manual", `/bin/sh ${join(getty, "ack-upgrade", "bootstrap", "getty-bun.sh")} run dist/upgrade.js`]]);
    expect(f.calls.some((c) => c[0] === "launchctl" && c[1] === "load")).toBe(false);
  });

  test("--remove unloads the agent, deletes the file and the copy", async () => {
    await upgrade("darwin", ["--schedule"], fake());
    const f = fake();
    const r = await upgrade("darwin", ["--remove"], f);
    expect(r.code).toBe(0);
    expect(f.calls).toContainEqual(["launchctl", "unload", "-w", plist]);
    expect(existsSync(plist)).toBe(false);
    expect(lines(r.out, "schedule")).toEqual([["schedule", "removed", "launchd"]]);
    expect(lines(r.out, "copy")).toEqual([["copy", "removed", join(getty, "ack-upgrade")]]);
  });
});

describe("ack-machine upgrade on Windows (schtasks)", () => {
  const tr = (f: Fake): string => {
    const create = f.calls.find((c) => c[0] === "schtasks" && c[1] === "/Create");
    expect(create).toBeDefined();
    return create![create!.indexOf("/TR") + 1]!;
  };

  test("--schedule creates a daily task whose /TR is powershell with the stable getty-bun.ps1", async () => {
    const f = fake();
    const r = await upgrade("win32", ["--schedule"], f);
    expect(r.code).toBe(0);
    const create = f.calls.find((c) => c[1] === "/Create")!;
    expect(create.slice(0, 9)).toEqual(["schtasks", "/Create", "/F", "/SC", "DAILY", "/ST", "04:00", "/TN", "getty-bun-upgrade"]);
    const command = tr(f);
    expect(command.startsWith("powershell.exe ")).toBe(true);
    // -File <GETTY_HOME>\ack-upgrade\bootstrap\getty-bun.ps1 run dist/upgrade.js
    const file = command.replaceAll("\\", "/");
    expect(file).toContain("-File ");
    expect(file).toContain(`${getty.replaceAll("\\", "/")}/ack-upgrade/bootstrap/getty-bun.ps1 run dist/upgrade.js`);
    expect(command).toMatch(/\\ack-upgrade\\bootstrap\\getty-bun\.ps1 run dist\/upgrade\.js$/);
    // never the plugin's folder, its cache or a versioned Bun
    expect(command).not.toContain("plugins");
    expect(command).not.toMatch(/runtimes.bun/);
    expect(command).not.toContain(process.execPath);
    expect(lines(r.out, "schedule")).toEqual([["schedule", "installed", "schtasks", "04:00"]]);
    expect(lines(r.out, "runs")[0]![1]).toBe(command);
  });

  test("--status reads the time from <StartBoundary> of the XML, not from the localized list", async () => {
    const f = fake({ "schtasks /Query /TN getty-bun-upgrade /XML": { code: 0, out: TASK_XML } });
    const r = await upgrade("win32", ["--status"], f);
    expect(r.code).toBe(0);
    expect(lines(r.out, "schedule")).toEqual([["schedule", "yes", "schtasks", "04:00"]]);
    expect(f.calls).toEqual([["schtasks", "/Query", "/TN", "getty-bun-upgrade", "/XML"]]);
  });

  test("--status reads UTF-16 XML (NULs between the characters) too", async () => {
    const wide = TASK_XML.replace("04:00:00", "05:15:00").split("").join("\0");
    const f = fake({ "schtasks /Query /TN getty-bun-upgrade /XML": { code: 0, out: wide } });
    const r = await upgrade("win32", ["--status"], f);
    expect(lines(r.out, "schedule")).toEqual([["schedule", "yes", "schtasks", "05:15"]]);
  });

  test("a task that does not exist is `no`, and without schtasks it is no-method", async () => {
    const none = await upgrade("win32", ["--status"], fake({ "schtasks /Query": { code: 1, out: "ERROR: The system cannot find the file specified." } }));
    expect(lines(none.out, "schedule")).toEqual([["schedule", "no", "schtasks", "-"]]);
    const gone = await upgrade("win32", ["--status"], fake({ "schtasks /Query": { code: 127, out: "schtasks: not found on PATH" } }));
    expect(lines(gone.out, "schedule")[0]).toEqual(["schedule", "no-method", "schtasks", "-"]);
  });

  test("--remove deletes the task; a second --remove asks /Query first and never calls /Delete", async () => {
    await upgrade("win32", ["--schedule"], fake());
    const first = fake({ "schtasks /Query": { code: 0, out: "" } });
    const r1 = await upgrade("win32", ["--remove"], first);
    expect(r1.code).toBe(0);
    expect(first.calls).toEqual([["schtasks", "/Query", "/TN", "getty-bun-upgrade"], ["schtasks", "/Delete", "/F", "/TN", "getty-bun-upgrade"]]);
    expect(lines(r1.out, "schedule")).toEqual([["schedule", "removed", "schtasks"]]);

    const second = fake({ "schtasks /Query": { code: 1, out: "ERROR: The system cannot find the file specified." } });
    const r2 = await upgrade("win32", ["--remove"], second);
    expect(r2.code).toBe(0);
    expect(second.calls).toEqual([["schtasks", "/Query", "/TN", "getty-bun-upgrade"]]);
    expect(second.calls.some((c) => c[1] === "/Delete")).toBe(false);
    expect(lines(r2.out, "schedule")).toEqual([["schedule", "absent", "schtasks"]]);
    expect(lines(r2.out, "copy")).toEqual([["copy", "absent", join(getty, "ack-upgrade")]]);
  });

  test("a failed /Delete is exit 1 and the stable copy stays", async () => {
    await upgrade("win32", ["--schedule"], fake());
    const f = fake({ "schtasks /Query": { code: 0, out: "" }, "schtasks /Delete": { code: 1, out: "ERROR: Access is denied." } });
    const r = await upgrade("win32", ["--remove"], f);
    expect(r.code).toBe(1);
    expect(existsSync(join(getty, "ack-upgrade", "dist", "upgrade.js"))).toBe(true);
  });
});

describe("ack-doctor line `upgrade` on Windows", () => {
  /** The whole doctor with the bounded runner replaced; only the `upgrade` line matters here. */
  async function doc(answers: Record<string, { code: number; out: string }>, now = new Date("2026-12-07T12:00:00Z")) {
    const asked: string[][] = [];
    const bounded = async (_secs: number, cmd: string, args: string[]) => {
      asked.push([cmd, ...args]);
      const hit = answers[[cmd, ...args].join(" ")];
      return { code: hit?.code ?? 0, out: hit?.out ?? "", err: "" };
    };
    let out = "";
    const env = { ...sb.env({ PATH: `${sb.bin}:/usr/bin:/bin`, GETTY_HOME: getty, USERPROFILE: home }) };
    const code = await doctor(env, { out: (t) => (out += t), err: () => {} }, { root: join(import.meta.dir, "..", ".."), bounded, platform: "win32", now });
    return { code, asked, row: lines(out, "upgrade") };
  }
  const writeLog = (stamp: string, result = "ok") => {
    mkdirSync(join(getty, "logs"), { recursive: true });
    writeFileSync(join(getty, "logs", "upgrade.log"), `${stamp}\nok      claude auth - logged in until 2099-01-01\nupgrade: ${result}\n`);
  };

  test.skipIf(!posix)("a task that exists and a good run last night is ok, asked of schtasks through the bounded runner", async () => {
    writeLog("2026-12-07T02:00:00.000Z");
    const r = await doc({ "schtasks /Query /TN getty-bun-upgrade /XML": { code: 0, out: TASK_XML } });
    expect(r.asked).toContainEqual(["schtasks", "/Query", "/TN", "getty-bun-upgrade", "/XML"]);
    expect(r.row).toHaveLength(1);
    expect(r.row[0]![1]).toBe("ok");
    expect(r.row[0]![2]).toContain("daily at 04:00 (schtasks)");
    expect(r.row[0]![2]).toContain("2026-12-07T02:00:00.000Z ok");
  });

  test.skipIf(!posix)("no task is a warning, never missing, and does not turn the exit code", async () => {
    const r = await doc({ "schtasks /Query /TN getty-bun-upgrade /XML": { code: 1, out: "ERROR: The system cannot find the file specified." } });
    expect(r.row[0]![1]).toBe("warn");
    expect(r.row[0]![2]).toContain("ack-machine upgrade --schedule");
    expect(r.row[0]![1]).not.toBe("missing");
  });

  test.skipIf(!posix)("a task whose last run is older than 48 hours is a warning that names the age", async () => {
    writeLog("2026-12-01T02:00:00.000Z");
    const r = await doc({ "schtasks /Query /TN getty-bun-upgrade /XML": { code: 0, out: TASK_XML } });
    expect(r.row[0]![1]).toBe("warn");
    expect(r.row[0]![2]).toContain("48 hours");
  });
});
