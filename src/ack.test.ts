import { describe, expect, test } from "bun:test";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { libCheck } from "./lib-check.ts";

const root = join(import.meta.dir, "..");

function run(entry: string, ...args: string[]) {
  const r = Bun.spawnSync([process.execPath, join(root, entry), ...args], { env: { PATH: process.env["PATH"] ?? "", HOME: process.env["HOME"] ?? "" } });
  return { code: r.exitCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

describe("lib-check", () => {
  test("every shipped provider loads, share/ has a version and a checksum", () => {
    const lines = libCheck(join(root, "share"), { HOME: "/h", ACK_CONFIG_DIR: join(root, "no-such-dir") });
    expect(lines.filter((l) => l.status !== "ok")).toEqual([]);
    expect(lines.map((l) => l.name)).toContain("provider:openai");
    expect(lines.find((l) => l.name === "provider:minimax")?.detail).toContain("mcp minimax.mcp.json");
    expect(lines.find((l) => l.name === "version")?.detail).toBe("1");
  });
  test("a share/ without providers fails the check", () => {
    const lines = libCheck(join(root, "src"), { HOME: "/h", ACK_CONFIG_DIR: join(root, "no-such-dir") });
    expect(lines.some((l) => l.status === "fail")).toBe(true);
  });
  test("the source entry prints name TAB status TAB detail and exits 0", () => {
    const r = run("src/ack.ts", "lib-check");
    expect(r.code).toBe(0);
    expect(r.out.trim().split("\n").every((l) => l.split("\t").length === 3 && l.split("\t")[1] === "ok")).toBe(true);
  });
  test("the bundled entry answers the same", () => {
    const src = run("src/ack.ts", "lib-check");
    const dist = run("dist/ack.js", "lib-check");
    expect(dist.code).toBe(0);
    expect(dist.out).toBe(src.out);
  });
  test.each(["src/ack.ts", "dist/ack.js"])("%s lib-check leaves no ack-lib-check-* folder in the temp dir", (entry) => {
    const tmp = mkdtempSync(join(tmpdir(), "ack-test-"));
    try {
      const r = Bun.spawnSync([process.execPath, join(root, entry), "lib-check"], { env: { PATH: process.env["PATH"] ?? "", HOME: process.env["HOME"] ?? "", TMPDIR: tmp, TMP: tmp, TEMP: tmp } });
      expect(r.exitCode).toBe(0);
      expect(readdirSync(tmp).filter((n) => n.startsWith("ack-lib-check-"))).toEqual([]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
  test("an unknown command is exit 2 with two lines", () => {
    const r = run("src/ack.ts", "nope");
    expect(r.code).toBe(2);
    expect(r.err.trim().split("\n")).toEqual(["ack: unknown command 'nope'.", "ack: run one of: claude-with, doctor, feedback, lib-check, machine, proxy, repo, survey, team, wrappers"]);
  });
});
