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

/** Git for Windows' bash (next to the git on PATH; System32's bash.exe is WSL), else bash on PATH. */
function gitBash(env: Env): string {
  const git = onPath("git", env);
  if (git !== "") {
    const b = join(dirname(git), "..", "bin", "bash.exe");
    if (existsSync(b)) return b;
  }
  return onPath("bash", env);
}

export function launchable(cmd: string, args: string[], env: Env = process.env): Launch {
  if (process.platform !== "win32") return { cmd, args };
  const file = /[\\/]/.test(cmd) ? cmd : onPath(cmd, env);
  if (file === "" || /\.(exe|com)$/i.test(file) || !startsWithShebang(file)) return { cmd, args };
  const bash = gitBash(env);
  return bash === "" ? { cmd: file, args } : { cmd: bash, args: [file, ...args] };
}
