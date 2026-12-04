// "exec" for Bun: the end of claude-with. Port of `exec "$claude_bin" ...`; the measured
// behaviour and the three precautions are in docs/briefs/2026-12-03-ack-exec-spike.report.md
// of the agent-developer hub.
//
// POSIX: process.execve replaces the process in place (same PID, no wrapper left, tty, raw
// mode, signals and exit code go to the target unchanged). Windows has no exec: Bun.spawn
// with inherited stdio, signals handed on, the exit code (or the death signal) mirrored.
// ACK_FORCE_SPAWN=1 takes the spawn way on any platform, for tests.
import { dlopen, FFIType } from "bun:ffi";
import { isatty } from "node:tty";
import type { Env } from "./env.ts";
import { launchable } from "./winexec.ts";

/** What the caller does with a failure to start the program (execve itself throws). */
export interface ExecFailure {
  code: string | undefined;
  message: string;
}

function cleanEnv(env: Env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(env)) if (v !== undefined && k !== "ACK_FORCE_SPAWN") out[k] = v;
  return out;
}

/**
 * Replaces this process with `cmd args...` in `env`. Returns only when the program cannot be
 * started (the failure), or never: on the spawn way the process ends with the child's status.
 */
export async function replaceProcess(cmd: string, args: string[], env: Env = process.env): Promise<ExecFailure> {
  const childEnv = cleanEnv(env);
  const bin = Bun.which(cmd, { PATH: childEnv["PATH"] ?? "" }) ?? cmd; // execve does not search PATH
  const forced = env["ACK_FORCE_SPAWN"] === "1";
  if (process.platform !== "win32" && typeof process.execve === "function" && !forced) {
    process.removeAllListeners("warning"); // execve prints an ExperimentalWarning on stderr
    try {
      // Bun ignores SIGPIPE and SIGXFSZ, and "ignored" survives execve; what Bash handed
      // its child was "default"
      const libc = dlopen(process.platform === "darwin" ? "libSystem.B.dylib" : "libc.so.6", {
        signal: { args: [FFIType.i32, FFIType.ptr], returns: FFIType.ptr },
      });
      for (const s of [13, 25]) libc.symbols.signal(s, null);
    } catch {
      // musl or an odd libc: the signals stay ignored
    }
    try {
      process.execve(bin, [cmd, ...args], childEnv);
    } catch (e) {
      const err = e as NodeJS.ErrnoException;
      return { code: err.code, message: err.message };
    }
    return { code: undefined, message: "execve returned" };
  }
  return spawnAndMirror(bin, args, childEnv);
}

async function spawnAndMirror(bin: string, args: string[], env: Record<string, string>): Promise<ExecFailure> {
  let child: ReturnType<typeof Bun.spawn>;
  try {
    const l = launchable(bin, args, env);
    child = Bun.spawn([l.cmd, ...l.args], { stdio: ["inherit", "inherit", "inherit"], env });
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    return { code: err.code, message: err.message };
  }
  // not process.stdin.isTTY: touching process.stdin under a pty disturbed signal delivery
  const tty = isatty(0);
  const forward = (s: NodeJS.Signals) => () => {
    try {
      child.kill(s);
    } catch {
      // gone
    }
  };
  // a tty hands ^C to the whole foreground group: handing it on again would deliver it twice
  if (tty) process.on("SIGINT", () => {});
  else process.on("SIGINT", forward("SIGINT"));
  for (const s of ["SIGTERM", "SIGHUP"] as const) process.on(s, forward(s));
  const code = await child.exited;
  if (child.signalCode) {
    process.removeAllListeners();
    process.kill(process.pid, child.signalCode);
    await Bun.sleep(200);
  }
  process.exit(code);
}
