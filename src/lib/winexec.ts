// Starting a program on Windows. Bash ran anything with a #! line there (Git for Windows'
// bash reads the line itself); Bun's spawn does not: a script without .exe is "not found".
// launchable() gives such a script back as `bash SCRIPT ARGS`, the way the originals ran it,
// and finds a bare name on the child's PATH first, since libuv looks for NAME.exe only.
import { closeSync, existsSync, openSync, readSync } from "node:fs";
import { dirname, join } from "node:path";
import { onPath } from "./find.ts";
import type { Env } from "./env.ts";

export interface Launch {
  cmd: string;
  args: string[];
}

function startsWithShebang(file: string): boolean {
  try {
    const fd = openSync(file, "r");
    try {
      const b = Buffer.alloc(2);
      return readSync(fd, b, 0, 2, 0) === 2 && b[0] === 0x23 && b[1] === 0x21;
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}

/** A word for bash -c: single-quoted, so neither bash nor the MSYS start-up globbing sees a `*` or a space. */
function q(w: string): string {
  return `'${w.replaceAll("'", `'\\''`)}'`;
}

/** The Windows spelling of a path, in the forward-slash form bash takes. */
function fwd(p: string): string {
  return p.replaceAll("\\", "/");
}

/** Git for Windows' bash (next to the git on PATH; System32's bash.exe is WSL), else bash on PATH. */
function gitBash(env: Env): string {
  const git = onPath("git", env);
  if (git !== "") {
    const b = join(dirname(git), "..", "bin", "bash.exe");
    if (existsSync(b)) return b;
  }
  return onPath("bash", env);
}

/**
 * A detached start whose output goes to LOG. Bun on Windows does not hand a file descriptor to
 * a detached child (the log stays empty), so there Git bash opens the log itself:
 * `bash -c 'l=$0; exec "$@" >>"$l" 2>&1' LOG PROGRAM ARGS` (bash runs a #! script by itself).
 * Elsewhere, or without a bash, the caller's descriptor way stays.
 */
export function logged(cmd: string, args: string[], log: string, env: Env = process.env): Launch | null {
  if (process.platform !== "win32") return null;
  const file = /[\\/]/.test(cmd) ? cmd : onPath(cmd, env);
  const bash = gitBash(env);
  if (file === "" || bash === "") return null;
  // one -c word: the MSYS runtime globs bare arguments of bash.exe (`*` would become a file list)
  return { cmd: bash, args: ["-c", `exec ${[fwd(file), ...args].map(q).join(" ")} >>${q(fwd(log))} 2>&1`] };
}

export function launchable(cmd: string, args: string[], env: Env = process.env): Launch {
  if (process.platform !== "win32") return { cmd, args };
  const file = /[\\/]/.test(cmd) ? cmd : onPath(cmd, env);
  if (file === "" || /\.(exe|com)$/i.test(file) || !startsWithShebang(file)) return { cmd, args };
  const bash = gitBash(env);
  return bash === "" ? { cmd: file, args } : { cmd: bash, args: ["-c", `exec ${[fwd(file), ...args].map(q).join(" ")}`] };
}
