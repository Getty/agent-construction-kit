// ack-machine upgrade on macOS and Windows (c105): the plans the core builds, driven through
// runMachine with a platform and a fake runner, so no launchd agent or scheduled task is ever
// made for real. Linux end to end is tests/test_upgrade.py.
import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Runner } from "@getty/agent-bun-runtime/upgrade";
import { Sandbox } from "../lib/testlib.ts";
import { doctor } from "./doctor.ts";
import { doctorLine, scheduleState } from "./upgrade.ts";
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

describe("ack-machine upgrade: robustness (c106)", () => {
  test("the core throwing while its output is routed leaves process.stdout and .stderr as they were", async () => {
    const out = process.stdout.write;
    const err = process.stderr.write;
    const run: Runner = async (_cmd, args) => {
      if (args[0] === "/Create") throw new Error("runner broke");
      return { code: 0, out: "" };
    };
    try {
      const r = await upgrade("win32", ["--schedule"], { calls: [], run });
      expect(r.code).toBe(1);
      expect(r.err).toContain("the schedule could not be installed (runner broke).");
      expect(process.stdout.write).toBe(out);
      expect(process.stderr.write).toBe(err);
    } finally {
      process.stdout.write = out;
      process.stderr.write = err;
    }
  });

  test("the stable copy is replaced by rename, never written in place", async () => {
    const rels = ["bootstrap/getty-bun.sh", "bootstrap/getty-bun.ps1", "bootstrap/getty-bun.cmd", "dist/upgrade.js"];
    const copy = join(getty, "ack-upgrade");
    const witness = (rel: string) => join(sb.root, `witness-${rel.replaceAll("/", "-")}`);
    for (const rel of rels) {
      mkdirSync(join(copy, rel, ".."), { recursive: true });
      writeFileSync(join(copy, rel), "old");
      // a second name of the old file: it changes too when the bytes are written into that file
      linkSync(join(copy, rel), witness(rel));
    }
    expect((await upgrade("win32", ["--schedule"], fake())).code).toBe(0);
    for (const rel of rels) {
      expect(readFileSync(join(copy, rel), "utf8")).not.toBe("old");
      expect(readFileSync(witness(rel), "utf8")).toBe("old");
    }
  });

  test("a blank in GETTY_HOME: /TR quotes the starter's path as one argument", async () => {
    const f = fake();
    const r = await upgrade("win32", ["--schedule"], f, { GETTY_HOME: join(sb.root, "getty home") });
    expect(r.code).toBe(0);
    const create = f.calls.find((c) => c[1] === "/Create")!;
    const command = create[create.indexOf("/TR") + 1]!;
    expect(command).toMatch(/-File "[^"]*getty home[^"]*getty-bun\.ps1" run dist\/upgrade\.js$/);
    expect(lines(r.out, "runs")).toEqual([["runs", command]]);
  });

  test.skipIf(!posix)("the set-up time is the newest mtime of the schedule files, whichever file that is", async () => {
    const units = join(home, ".config", "systemd", "user");
    const service = join(units, "getty-bun-upgrade.service");
    const timer = join(units, "getty-bun-upgrade.timer");
    mkdirSync(units, { recursive: true });
    writeFileSync(service, "[Service]\n");
    writeFileSync(timer, "[Timer]\nOnCalendar=*-*-* 04:00:00\n");
    const older = new Date("2026-12-01T00:00:00Z");
    const newer = new Date("2026-12-05T00:00:00Z");
    for (const [a, b] of [[service, timer], [timer, service]] as const) {
      utimesSync(a, older, older);
      utimesSync(b, newer, newer);
      const s = await scheduleState({ platform: "linux", home, run: fake().run, probe: false });
      expect(s.since).toBe(newer.getTime());
    }
  });
});

describe.skipIf(!posix)("ack-machine upgrade: a failed --schedule (c132)", () => {
  const units = join(home, ".config", "systemd", "user");
  const service = join(units, "getty-bun-upgrade.service");
  const timer = join(units, "getty-bun-upgrade.timer");
  const link = join(units, "timers.target.wants", "getty-bun-upgrade.timer");
  const there = (p: string): boolean => lstatSync(p, { throwIfNoEntry: false }) !== undefined;
  const relink = (to: string): void => {
    mkdirSync(join(link, ".."), { recursive: true });
    if (!there(link)) symlinkSync(to, link);
  };
  /** systemctl as `enable --now` works: the link first, then the start, which fails; what the units hold at each reload is kept. */
  const failing = (to = timer): Fake & { reloaded: string[] } => {
    const calls: string[][] = [];
    const reloaded: string[] = [];
    const run: Runner = async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args.includes("daemon-reload")) reloaded.push(existsSync(timer) ? readFileSync(timer, "utf8") : "");
      if (!args.includes("enable")) return { code: 0, out: "" };
      relink(to);
      return { code: 1, out: "Failed to start getty-bun-upgrade.timer" };
    };
    return { calls, run, reloaded };
  };

  test("systemd, nothing there before: no unit file and no dangling link stays, and systemd forgets the units", async () => {
    for (const to of [timer, "../getty-bun-upgrade.timer"]) {
      const f = failing(to);
      const r = await upgrade("linux", ["--schedule"], f);
      expect(r.code).toBe(1);
      expect([service, timer, link].map(there)).toEqual([false, false, false]);
      expect(f.reloaded.at(-1)).toBe("");
    }
  });

  test("systemd, a link of that name to another file stays", async () => {
    const own = join(home, "own.timer");
    writeFileSync(own, "");
    relink(own);
    expect((await upgrade("linux", ["--schedule"], failing())).code).toBe(1);
    expect(there(link)).toBe(true);
  });

  test("systemd, a schedule there before: its files, their date and its link are back, and systemd reads them again", async () => {
    expect((await upgrade("linux", ["--schedule=04:30"], fake())).code).toBe(0);
    relink(timer);
    const old = new Date("2026-12-01T00:00:00Z");
    for (const p of [service, timer]) utimesSync(p, old, old);
    const before = [service, timer].map((p) => readFileSync(p, "utf8"));
    const f = failing();
    const r = await upgrade("linux", ["--schedule=06:00", "--no-plugins"], f);
    expect(r.code).toBe(1);
    expect([service, timer].map((p) => readFileSync(p, "utf8"))).toEqual(before);
    expect(statSync(timer).mtimeMs).toBe(old.getTime());
    expect(there(link)).toBe(true);
    // the core reloads the new time before it enables; the last reload reads the old one
    expect(f.reloaded.map((t) => /(\d\d:\d\d):00/.exec(t)?.[1])).toEqual(["06:00", "04:30"]);
    expect(r.err).toContain("the one from before is back");
  });

  test("launchd, a schedule there before: the old agent is written back and loaded again", async () => {
    expect((await upgrade("darwin", ["--schedule=04:30"], fake())).code).toBe(0);
    const before = readFileSync(plist, "utf8");
    const f = fake({ "launchctl load -w": { code: 1, out: "Load failed" } });
    const r = await upgrade("darwin", ["--schedule=06:00"], f);
    expect(r.code).toBe(1);
    expect(readFileSync(plist, "utf8")).toBe(before);
    // the core unloaded it before its own load failed
    expect(f.calls.at(-1)).toEqual(["launchctl", "load", plist]);
    expect(r.err).toContain("the one from before is back");
  });

  /** systemctl whose enable makes MODE of PATHS, then fails. */
  const locking = (mode: number, ...paths: string[]): Fake => {
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (!args.includes("enable")) return { code: 0, out: "" };
      for (const p of paths) chmodSync(p, mode);
      return { code: 1, out: "Failed to start getty-bun-upgrade.timer" };
    };
    return { calls, run };
  };

  // the locks below hold for no root user
  const root = process.getuid?.() === 0;
  test.skipIf(root)("systemd, the core cannot write its second file: the first is back, the cause is named, exit 1", async () => {
    expect((await upgrade("linux", ["--schedule=04:30"], fake())).code).toBe(0);
    const before = [service, timer].map((p) => readFileSync(p, "utf8"));
    chmodSync(timer, 0o444);
    const r = await upgrade("linux", ["--schedule=06:00", "--no-plugins"], fake());
    expect(r.code).toBe(1);
    expect([service, timer].map((p) => readFileSync(p, "utf8"))).toEqual(before);
    expect(r.err).toMatch(/^ack-machine: the schedule could not be installed \(EACCES[^\n]*\); the one from before is back\.\nack-machine: [^\n]+\n$/);
  });

  test.skipIf(root)("systemd, one file cannot be put back: the other one is, and the message names the first", async () => {
    expect((await upgrade("linux", ["--schedule=04:30"], fake())).code).toBe(0);
    const before = readFileSync(timer, "utf8");
    const r = await upgrade("linux", ["--schedule=06:00", "--no-plugins"], locking(0o444, service));
    expect(r.code).toBe(1);
    expect(readFileSync(timer, "utf8")).toBe(before);
    expect(r.err).toContain(`the one from before could not be put back (${service})`);
  });

  test.skipIf(root)("systemd, nothing there before and the new files cannot go: the message names them", async () => {
    try {
      const r = await upgrade("linux", ["--schedule"], locking(0o555, units));
      expect(r.code).toBe(1);
      expect(existsSync(timer)).toBe(true);
      expect(r.err).toContain(`files of it are left behind (${service}, ${timer})`);
      expect(r.err).not.toContain("from before");
    } finally {
      chmodSync(units, 0o755);
    }
  });

  test.skipIf(root)("launchd, an agent file that is not back is not loaded", async () => {
    expect((await upgrade("darwin", ["--schedule=04:30"], fake())).code).toBe(0);
    const calls: string[][] = [];
    const run: Runner = async (cmd, args) => {
      calls.push([cmd, ...args]);
      if (args[0] !== "load") return { code: 0, out: "" };
      chmodSync(plist, 0o444);
      return { code: 1, out: "Load failed" };
    };
    const r = await upgrade("darwin", ["--schedule=06:00"], { calls, run });
    expect(r.code).toBe(1);
    expect(calls.filter((c) => c[1] === "load")).toEqual([["launchctl", "load", "-w", plist]]);
    expect(r.err).toContain(`the one from before could not be put back (${plist})`);
  });

  test("launchd, the old agent does not load again: the message says that its file is back and only that failed", async () => {
    expect((await upgrade("darwin", ["--schedule=04:30"], fake())).code).toBe(0);
    const r = await upgrade("darwin", ["--schedule=06:00"], fake({ "launchctl load": { code: 1, out: "Load failed" } }));
    expect(r.code).toBe(1);
    expect(readFileSync(plist, "utf8")).toContain("<integer>30</integer>");
    expect(r.err).toContain("the files of the one from before are back, but launchd did not load them again");
  });
});

describe("ack-doctor line `upgrade` on Windows", () => {
  /** The whole doctor with the bounded runner replaced; only the `upgrade` line matters here. */
  async function doc(answers: Record<string, { code: number; out: string }>, now = new Date("2026-12-07T12:00:00Z"), platform: NodeJS.Platform = "win32") {
    const asked: string[][] = [];
    const bounded = async (_secs: number, cmd: string, args: string[]) => {
      asked.push([cmd, ...args]);
      const hit = answers[[cmd, ...args].join(" ")];
      return { code: hit?.code ?? 0, out: hit?.out ?? "", err: "" };
    };
    let out = "";
    const env = { ...sb.env({ PATH: `${sb.bin}:/usr/bin:/bin`, GETTY_HOME: getty, USERPROFILE: home }) };
    const code = await doctor(env, { out: (t) => (out += t), err: () => {} }, { root: join(import.meta.dir, "..", ".."), bounded, platform, now });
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

  test.skipIf(!posix)("no task is info, never missing, and does not turn the exit code", async () => {
    const r = await doc({ "schtasks /Query /TN getty-bun-upgrade /XML": { code: 1, out: "ERROR: The system cannot find the file specified." } });
    expect(r.row[0]![1]).toBe("info");
    expect(r.row[0]![2]).toContain("ack-machine upgrade --schedule");
  });

  const taskXml = (inner: string) => `<?xml version="1.0"?><Task>${inner}</Task>`;
  const registered = (date: string) => `<RegistrationInfo><Date>${date}</Date></RegistrationInfo>`;
  const boundary = (date: string) => `<Triggers><CalendarTrigger><StartBoundary>${date}</StartBoundary></CalendarTrigger></Triggers>`;
  const QUERY = "schtasks /Query /TN getty-bun-upgrade /XML";

  test.skipIf(!posix)("a task registered 3 days ago that never ran is a warning with the 48 hours and the --status hint", async () => {
    const r = await doc({ [QUERY]: { code: 0, out: taskXml(registered("2026-12-04T12:00:00") + boundary("2026-12-08T04:00:00")) } });
    expect(r.row[0]![1]).toBe("warn");
    expect(r.row[0]![2]).toContain("48 hours");
    expect(r.row[0]![2]).toContain("ack-machine upgrade --status");
  });

  test.skipIf(!posix)("a task registered 1 day ago that never ran is ok", async () => {
    const r = await doc({ [QUERY]: { code: 0, out: taskXml(registered("2026-12-06T12:00:00") + boundary("2026-12-08T04:00:00")) } });
    expect(r.row[0]![1]).toBe("ok");
  });

  test.skipIf(!posix)("without RegistrationInfo the StartBoundary date is the set-up time: 3 days old and never ran is a warning", async () => {
    const r = await doc({ [QUERY]: { code: 0, out: taskXml(boundary("2026-12-04T04:00:00")) } });
    expect(r.row[0]![1]).toBe("warn");
    expect(r.row[0]![2]).toContain("48 hours");
  });

  test.skipIf(!posix)("unparsable or absent dates leave the set-up time unknown: ok, no never-ran warning", async () => {
    for (const xml of [taskXml(registered("not a date") + boundary("later")), taskXml(""), taskXml(boundary(""))]) {
      const r = await doc({ [QUERY]: { code: 0, out: xml } });
      expect(r.row[0]![1]).toBe("ok");
    }
  });

  // What schtasks /XML really answers: UTF-16 (BOM FF FE, a NUL after each character), which the runner
  // decodes as UTF-8, so the BOM arrives as two U+FFFD; Windows writes seven fraction digits.
  const utf16 = (xml: string) => "\uFFFD\uFFFD" + [...xml].join("\0") + "\0";

  test.skipIf(!posix)("the real form: UTF-16 and seven fraction digits in RegistrationInfo, 3 days old and never ran, is a warning", async () => {
    const xml = utf16(taskXml(registered("2026-12-04T12:00:00.1234567") + boundary("2026-12-08T04:00:00")));
    const r = await doc({ [QUERY]: { code: 0, out: xml } });
    expect(r.row[0]![1]).toBe("warn");
    expect(r.row[0]![2]).toContain("48 hours");
  });

  test.skipIf(!posix)("the real form: UTF-16 and seven fraction digits in StartBoundary alone, 3 days old and never ran, is a warning", async () => {
    const xml = utf16(taskXml(boundary("2026-12-04T04:00:00.1234567")));
    const r = await doc({ [QUERY]: { code: 0, out: xml } });
    expect(r.row[0]![1]).toBe("warn");
    expect(r.row[0]![2]).toContain("48 hours");
  });

  test.skipIf(!posix)("the real form with a date 1 day old stays ok", async () => {
    const xml = utf16(taskXml(registered("2026-12-06T12:00:00.1234567") + boundary("2026-12-08T04:00:00")));
    const r = await doc({ [QUERY]: { code: 0, out: xml } });
    expect(r.row[0]![1]).toBe("ok");
  });

  test.skipIf(!posix)("a task whose last run is older than 48 hours is a warning that names the age", async () => {
    writeLog("2026-12-01T02:00:00.000Z");
    const r = await doc({ "schtasks /Query /TN getty-bun-upgrade /XML": { code: 0, out: TASK_XML } });
    expect(r.row[0]![1]).toBe("warn");
    expect(r.row[0]![2]).toContain("48 hours");
  });
});

// skipIf(!posix): the core joins the plist path by the host's rules (as the launchd block above).
describe.skipIf(!posix)("ack-doctor line `upgrade` on macOS: the set-up time is the plist's mtime", () => {
  const now = new Date("2026-12-07T12:00:00Z");
  const plistAge = async (hours: number) => {
    mkdirSync(join(home, "Library", "LaunchAgents"), { recursive: true });
    writeFileSync(plist, "<plist><dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>0</integer></dict></plist>");
    const at = new Date(now.getTime() - hours * 3600_000);
    utimesSync(plist, at, at);
    const bounded = async () => ({ code: 0, out: "", err: "" });
    let out = "";
    const env = { ...sb.env({ PATH: `${sb.bin}:/usr/bin:/bin`, GETTY_HOME: getty, USERPROFILE: home }) };
    await doctor(env, { out: (t) => (out += t), err: () => {} }, { root: join(import.meta.dir, "..", ".."), bounded, platform: "darwin", now });
    return lines(out, "upgrade")[0]!;
  };

  test("a plist 72 hours old and no log is a warning with the 48 hours", async () => {
    const row = await plistAge(72);
    expect(row[1]).toBe("warn");
    expect(row[2]).toContain("48 hours");
  });

  test("a plist 24 hours old and no log is ok", async () => {
    const row = await plistAge(24);
    expect(row[1]).toBe("ok");
  });
});

describe("doctorLine", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  const yes = { state: "yes", method: "systemd", time: "04:00", reason: "" } as const;
  const no = { state: "no", method: "systemd", time: "-", reason: "" } as const;

  test("a schedule whose last run ended with skilletor's untrusted-source warning is a warning", () => {
    const last = { status: "warn", date: "2026-12-08T04:00:00.000Z", detail: "skilletor sync - untrusted source getty" } as const;
    const l = doctorLine(yes, last, now);
    expect(l.status).toBe("warn");
    expect(l.detail).toContain("untrusted source");
  });

  test("no schedule is info whatever the last run was, and the run still shows", () => {
    for (const last of [
      { status: "none", date: "-", detail: "-" },
      { status: "failed", date: "2026-12-08T04:00:00.000Z", detail: "claude update - network unreachable" },
      { status: "warn", date: "2026-12-08T04:00:00.000Z", detail: "claude auth - login expires" },
      { status: "ok", date: "2026-11-01T04:00:00.000Z", detail: "-" },
    ] as const) {
      const l = doctorLine(no, last, now);
      expect(l.status).toBe("info");
      expect(l.detail).toContain("ack-machine upgrade --schedule");
      if (last.status !== "none") expect(l.detail).toContain(last.date);
    }
  });
});
