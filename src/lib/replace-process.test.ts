import { afterAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "./testlib.ts";

const posix = process.platform !== "win32";
const hasProc = existsSync("/proc/self/status");
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const module = join(import.meta.dir, "replace-process.ts");

/** Runs replaceProcess(cmd, args) in a Bun of its own; the script reports its own pid first. */
function run(cmd: string, args: string[], env: Record<string, string> = {}) {
  const script = sb.write(
    "wrapper.ts",
    `import { replaceProcess } from ${JSON.stringify(module)};
     console.log("W " + process.pid);
     const f = await replaceProcess(${JSON.stringify(cmd)}, ${JSON.stringify(args)});
     console.error("failed " + f.code);
     process.exit(99);`,
  );
  const base: Record<string, string> = posix ? { PATH: "/usr/bin:/bin" } : { PATH: process.env["PATH"] ?? "", SystemRoot: process.env["SystemRoot"] ?? "" };
  const r = Bun.spawnSync([process.execPath, script], { env: { ...base, HOME: sb.home, ...env }, stdin: "ignore" });
  return { code: r.exitCode, signal: r.signalCode, out: r.stdout.toString(), err: r.stderr.toString() };
}

describe("replaceProcess", () => {
  test.skipIf(!posix)("execve: same pid, the exit code, no warning on stderr", () => {
    const r = run("sh", ["-c", 'echo "T $$"; exit 7']);
    expect(r.code).toBe(7);
    expect(r.err).toBe("");
    const [w, t] = r.out.trim().split("\n").map((l) => l.split(" ")[1]);
    expect(t).toBe(w);
  });

  test.skipIf(!hasProc)("execve: SIGPIPE and SIGXFSZ are not inherited as ignored, PATH is searched", () => {
    const r = run("sh", ["-c", "grep SigIgn /proc/self/status"]);
    expect(r.out).toContain("SigIgn:\t0000000000000000");
  });

  // no /proc (macOS): an ignored SIGPIPE shows as a write error of the writer, "Broken pipe"
  test.skipIf(!posix || hasProc)("execve: SIGPIPE is not inherited as ignored, PATH is searched (no /proc)", () => {
    const r = run("sh", ["-c", "yes | head -n 1 >/dev/null; echo done"]);
    expect(r.out).toContain("done");
    expect(r.err).not.toContain("Broken pipe");
  });

  test.skipIf(!posix)("the spawn way (ACK_FORCE_SPAWN=1): another pid, the exit code", () => {
    const r = run("sh", ["-c", 'echo "T $$"; exit 7'], { ACK_FORCE_SPAWN: "1" });
    expect(r.code).toBe(7);
    const [w, t] = r.out.trim().split("\n").map((l) => l.split(" ")[1]);
    expect(t).not.toBe(w);
  });

  test.skipIf(!posix)("the spawn way mirrors death by a signal", () => {
    const r = run("sh", ["-c", "kill -TERM $$"], { ACK_FORCE_SPAWN: "1" });
    expect(r.signal).toBe("SIGTERM"); // the wrapper dies of the same signal, as the shell reports 143
  });

  test("a program that does not exist comes back as a failure, nothing is replaced", () => {
    const r = run("no-such-program-ack", []);
    expect(r.code).toBe(99);
    expect(r.err).toContain("failed");
  });

  test("ACK_FORCE_SPAWN does not reach the program", () => {
    const r = run(process.platform === "win32" ? "cmd" : "sh", process.platform === "win32" ? ["/c", "echo %ACK_FORCE_SPAWN%"] : ["-c", 'echo "[$ACK_FORCE_SPAWN]"'], { ACK_FORCE_SPAWN: "1" });
    expect(r.out).toContain(process.platform === "win32" ? "%ACK_FORCE_SPAWN%" : "[]");
  });
});
