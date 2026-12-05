import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Sandbox } from "../lib/testlib.ts";
import { survey } from "./survey.ts";

const root = join(import.meta.dir, "..", "..");
const posix = process.platform !== "win32";
const sandboxes: Sandbox[] = [];

function sandbox(): Sandbox {
  const sb = new Sandbox();
  sandboxes.push(sb);
  return sb;
}
afterEach(() => {
  for (const sb of sandboxes.splice(0)) sb.cleanup();
});

/** A work tree below DIR with one commit on DATE (or none). */
function repo(sb: Sandbox, rel: string, date?: string): string {
  const dir = join(sb.root, rel);
  mkdirSync(dir, { recursive: true });
  const env = { HOME: sb.home, PATH: process.env["PATH"] ?? "", GIT_CONFIG_NOSYSTEM: "1" };
  spawnSync("git", ["init", "-q"], { cwd: dir, env });
  if (date) {
    const d = `${date}T12:00:00Z`;
    spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "x"], { cwd: dir, env: { ...env, GIT_AUTHOR_DATE: d, GIT_COMMITTER_DATE: d } });
  }
  return dir;
}

function run(sb: Sandbox, args: string[], extra: Record<string, string> = {}, now?: () => number) {
  let out = "";
  let err = "";
  const env = { ...sb.env({ PATH: `${sb.bin}:${process.env["PATH"] ?? ""}`, PWD: sb.root }), ...extra };
  const code = survey(args, env, { out: (t) => (out += t), err: (t) => (err += t) }, { helpFile: join(root, "bin", "ack-survey"), arg0: "ack-survey", now });
  // the signals section has its own tests (signals.test.ts)
  const section = new Set(["signals", "found", "root", "profile", "read", "readable", "signals-partial"]);
  return { code, lines: out.split("\n").filter(Boolean).map((l) => l.split("\t")).filter((l) => !section.has(l[0]!)), err };
}

function put(sb: Sandbox, rel: string): void {
  sb.write(rel, "x\n");
}

/** The whole output, the signals section included. */
function runText(sb: Sandbox, args: string[]): string {
  let out = "";
  const env = sb.env({ PATH: `${sb.bin}:${process.env["PATH"] ?? ""}`, PWD: sb.root });
  survey(args, env, { out: (t) => (out += t), err: () => {} }, { helpFile: join(root, "bin", "ack-survey"), arg0: "ack-survey" });
  return out;
}
const runAll = (sb: Sandbox, args: string[]) => runText(sb, args).split("\n").filter(Boolean).map((l) => l.split("\t"));

describe("survey", () => {
  test.skipIf(!posix)("lists projects newest first, hubs first, families and signals", () => {
    const sb = sandbox();
    repo(sb, "d/harbor-shop", "2024-03-05");
    repo(sb, "d/harbor-api", "2024-06-01");
    repo(sb, "d/misc/old", undefined);
    const hub = repo(sb, "d/harbor-hub", "2023-01-01");
    writeFileSync(join(hub, "AREAS"), "");
    mkdirSync(join(sb.root, "d/harbor-api/.claude/agents"), { recursive: true });
    writeFileSync(join(sb.root, "d/harbor-api/.claude/agents/x.md"), "");
    mkdirSync(join(sb.root, "d/posts"));
    mkdirSync(join(sb.root, "d/.kube"));
    mkdirSync(join(sb.root, "d/node_modules/skipped"), { recursive: true });
    repo(sb, "d/node_modules/skipped/p");
    const r = run(sb, [join(sb.root, "d")]);
    expect(r.code).toBe(0);
    const d = join(sb.root, "d");
    expect(r.lines).toEqual([
      ["platform", process.platform === "darwin" ? "macos" : "linux"],
      ["hub", `${d}/harbor-hub`],
      ["project", `${d}/harbor-api`, "2024-06-01", "team"],
      ["project", `${d}/harbor-shop`, "2024-03-05", "none"],
      ["project", `${d}/misc/old`, "none", "none"],
      ["family", "harbor", "2"],
      ["signal", "operations", ".kube"],
      ["signal", "content", "posts"],
      ["entry", "misc", "dir", "0", "-"],
      ["entry", "node_modules", "dir", "-", "-"],
      ["entry", "posts", "dir", "0", "-"],
    ]);
  });

  test.skipIf(!posix)("a link is not entered", () => {
    const sb = sandbox();
    repo(sb, "outside/p", "2024-01-01");
    mkdirSync(join(sb.root, "d"));
    symlinkSync(join(sb.root, "outside"), join(sb.root, "d/link"));
    expect(run(sb, [join(sb.root, "d")]).lines).toEqual([["platform", process.platform === "darwin" ? "macos" : "linux"], ["entry", "link", "link", "-", "-"]]);
  });

  test.skipIf(!posix)("the time bound leaves the dates out and says how long it took", () => {
    const sb = sandbox();
    repo(sb, "d/a", "2024-01-01");
    let t = 0;
    const r = run(sb, [join(sb.root, "d")], { ACK_SURVEY_WAIT: "1" }, () => (t += 2000));
    expect(r.lines.find((l) => l[0] === "project")?.[2]).toBe("none");
    expect(r.lines.at(-1)?.[0]).toBe("partial");
  });

  test.skipIf(!posix)("usage errors are two lines and exit 2", () => {
    const sb = sandbox();
    writeFileSync(join(sb.root, "afile"), "");
    const cases: [string[], Record<string, string>][] = [
      [["--bogus"], {}],
      [["a", "b"], {}],
      [[join(sb.root, "nowhere")], {}],
      [[join(sb.root, "afile")], {}],
      [[sb.root], { ACK_SURVEY_WAIT: "abc" }],
      [[sb.root], { ACK_SURVEY_WAIT: "0" }],
      [[sb.root], { ACK_SURVEY_WAIT: "123456" }],
    ];
    for (const [args, env] of cases) {
      const r = run(sb, args, env);
      expect(r.code).toBe(2);
      expect(r.lines).toEqual([]);
      expect(r.err.trimEnd().split("\n").length).toBe(2);
      expect(r.err.startsWith("ack-survey: ")).toBe(true);
    }
  });

  // the persona runs: a folder without a project or a signal is not empty (Mara, Ines)
  test("a client folder names its entries: files counted two levels deep, the commonest endings", () => {
    const sb = sandbox();
    const d = join(sb.root, "Kunden");
    for (const m of ["01", "02", "03", "04"]) put(sb, `Kunden/Rechnungen/Rechnung-2026-${m}.xlsx`);
    for (let i = 1; i <= 6; i++) put(sb, `Kunden/Hochzeit-Braun/Fotos/IMG_000${i}.jpg`);
    const entries = [
      ["entry", "Hochzeit-Braun", "dir", "6", "jpg:6"],
      ["entry", "Rechnungen", "dir", "4", "xlsx:4"],
    ];
    expect(run(sb, [d]).lines.filter((l) => l[0] === "entry")).toEqual(entries);
    const all = runAll(sb, ["signals", d]);
    expect(all.filter((l) => l[0] === "entry")).toEqual(entries);
    const json = JSON.parse(runText(sb, ["signals", "--json", d]));
    expect(json.entries.map((e: { name: string }) => e.name)).toEqual(["Hochzeit-Braun", "Rechnungen"]);
  });

  test.skipIf(!posix)("a home folder names its plain folders, never a dot entry, a project only once", () => {
    const sb = sandbox();
    const d = join(sb.root, "h");
    put(sb, "h/.ssh/config");
    put(sb, "h/.config/docker/config.json");
    put(sb, "h/.bash_history");
    put(sb, "h/homelab/INDEX.md");
    put(sb, "h/homelab/.hidden.md");
    mkdirSync(join(d, "homelab/docs"), { recursive: true });
    mkdirSync(join(d, "dev/app-a"), { recursive: true });
    mkdirSync(join(d, "dev/app-b"), { recursive: true });
    repo(sb, "h/shop", "2024-01-01");
    put(sb, "h/notes.TXT");
    put(sb, "h/README");
    symlinkSync(join(sb.root, "Kunden-nowhere"), join(d, "elsewhere"));
    expect(run(sb, [d]).lines.filter((l) => l[0] === "entry")).toEqual([
      ["entry", "dev", "dir", "0", "-"],
      ["entry", "homelab", "dir", "1", "md:1"],
      ["entry", "README", "file", "-", "-"],
      ["entry", "notes.TXT", "file", "-", "txt"],
      ["entry", "elsewhere", "link", "-", "-"],
    ]);
  });

  test("at most three endings, and a folder past the cap of entries is only counted", () => {
    const sb = sandbox();
    const d = join(sb.root, "m");
    for (const [ext, n] of [["jpg", 3], ["png", 2], ["pdf", 1], ["raw", 1]] as const) {
      for (let i = 0; i < n; i++) put(sb, `m/a/${i}.${ext}`);
    }
    for (let i = 0; i < 45; i++) mkdirSync(join(d, `z${String(i).padStart(2, "0")}`), { recursive: true });
    const lines = run(sb, [d]).lines;
    expect(lines.find((l) => l[1] === "a")).toEqual(["entry", "a", "dir", "7", "jpg:3,png:2,pdf:1"]);
    expect(lines.filter((l) => l[0] === "entry").length).toBe(40);
    expect(lines.find((l) => l[0] === "entries-more")).toEqual(["entries-more", "6"]);
  });

  test("--skip leaves a locked folder out of every line", () => {
    const sb = sandbox();
    const d = join(sb.root, "k");
    put(sb, "k/Mandanten/Mueller/Akte.docx");
    put(sb, "k/Mandanten/inbox/x.pdf");
    put(sb, "k/Vorlagen/Mahnung.docx");
    const r = run(sb, ["--skip", "Mandanten", d]);
    expect(r.code).toBe(0);
    expect(r.lines.filter((l) => l[0] === "entry")).toEqual([["entry", "Vorlagen", "dir", "1", "docx:1"]]);
    expect(r.lines.filter((l) => l.join("\t").includes("Mandanten"))).toEqual([]);
    expect(runAll(sb, ["signals", "--skip=Mandanten", d]).filter((l) => l[0] === "entry")).toEqual([["entry", "Vorlagen", "dir", "1", "docx:1"]]);
    for (const bad of [["--skip"], ["--skip", "a/b", d], ["--skip", "", d]]) expect(run(sb, bad).code).toBe(2);
  });

  test("-h prints the header of bin/ack-survey", () => {
    const sb = sandbox();
    const r = run(sb, ["-h"]);
    expect(r.code).toBe(0);
    expect(r.lines.flat().join(" ")).toContain("ACK_SURVEY_WAIT");
  });
});
