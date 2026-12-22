// Folders and git: ack_absdir, ack_physdir, ack_shown, ack_same_dir, ack_share_sum,
// ack_git_refused.
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { cksum } from "./cksum.ts";
import { gitEnv, type Env } from "./env.ts";

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function fwd(p: string): string {
  return process.platform === "win32" ? p.replaceAll("\\", "/") : p;
}

/** ack_absdir: the logical absolute path of DIR (links not resolved), null when DIR is no directory. */
export function absDir(dir: string, env: Env = process.env): string | null {
  const pwd = env["PWD"];
  const cwd = pwd && isDir(pwd) ? pwd : process.cwd();
  // forward slashes on Windows: git and the output name folders that way, and every
  // "/" split of a folder name below depends on it
  const abs = fwd(resolve(cwd, dir));
  return isDir(abs) ? abs : null;
}

/** ack_physdir: the same with links resolved. */
export function physDir(dir: string, env: Env = process.env): string | null {
  const abs = absDir(dir, env);
  if (abs === null) return null;
  try {
    // .native expands Windows 8.3 short names (RUNNER~1), which git and the long spelling never use
    return fwd(realpathSync.native(abs).replace(/^\\\\\?\\/, ""));
  } catch {
    return null;
  }
}

/**
 * ack_shown: DIR as the output names it. On Windows git names a folder C:/Users/.../x,
 * so the output does too (forward slashes); elsewhere DIR is unchanged. Only for output.
 */
export function shown(dir: string): string {
  return process.platform === "win32" ? dir.replaceAll("\\", "/") : dir;
}

/** Git Bash's spelling of a drive path, `/c/x`, as `C:/x` on Windows, where no other program knows it; anything else unchanged. */
export function driveForm(path: string, platform: string = process.platform): string {
  const m = platform === "win32" ? /^\/([A-Za-z])\/(.*)$/s.exec(path) : null;
  return m ? `${m[1]!.toUpperCase()}:/${m[2]}` : path;
}

/** ack_same_dir: both name the same directory (physical paths; case-blind on macOS and Windows, whose disks usually are). */
export function sameDir(a: string, b: string, env: Env = process.env): boolean {
  if (a === "" || b === "") return false; // an empty HOME names no folder
  let pa = physDir(a, env);
  let pb = physDir(b, env);
  if (pa === null || pb === null) return false;
  if (process.platform === "darwin" || process.platform === "win32") {
    pa = pa.toLowerCase();
    pb = pb.toLowerCase();
  }
  return pa === pb;
}

/**
 * ack_share_sum: one checksum over the names and contents of DIR's files (dotfiles aside),
 * the same as `find . -type f ! -name '.*' | sort | (name, cksum) | cksum` prints with GNU
 * and BSD tools: "CRC SIZE". null when DIR cannot be read.
 */
export function shareSum(dir: string): string | null {
  return sumOf([["", dir]], true);
}

/**
 * kit_sum: the checksum `.ack-sum` holds: names and contents of the files of the plugin's
 * share/, bootstrap/ and dist/ (names carry the folder, dotfiles aside), in the "CRC SIZE" form of
 * shareSum. share/ must be readable (null otherwise); bootstrap/ and dist/ count as empty when
 * they are not there, so a plugin without them still has a sum.
 */
export function kitSum(root: string): string | null {
  return sumOf([["share/", `${root}/share`], ["bootstrap/", `${root}/bootstrap`], ["dist/", `${root}/dist`]], false);
}

function sumOf(dirs: [string, string][], plain: boolean): string | null {
  const files: [string, string][] = [];
  const walk = (base: string, dir: string, rel: string): void => {
    for (const e of readdirSync(`${dir}/${rel}`, { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(base, dir, r);
      else if (e.isFile() && !e.name.startsWith(".")) files.push([plain ? r : `${base}${r.slice(2)}`, `${dir}/${r}`]);
    }
  };
  try {
    dirs.forEach(([base, dir], i) => {
      try {
        walk(base, dir, ".");
      } catch (e) {
        if (plain || i === 0 || (e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
    });
    const cmp = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));
    files.sort((x, y) => cmp(x[0], y[0]));
    const parts: Buffer[] = [];
    for (const [name, path] of files) {
      const [crc, size] = cksum(readFileSync(path));
      parts.push(Buffer.from(`${name} ${crc} ${size}\n`));
    }
    const [crc, size] = cksum(Buffer.concat(parts));
    return `${crc} ${size}`;
  } catch {
    return null;
  }
}

export interface GitRefused {
  /** git's reason (first line, without "fatal: "), or the kit's own where git's would mislead. */
  reason: string;
  /** The folder that holds the .git. */
  at: string;
}

function exists(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/**
 * ack_git_refused: a .git (folder, file or link) exists at DIR or above, but git refuses
 * to read it (dubious ownership, a broken gitfile, a dangling link). DIR's own .git always
 * counts; one above only when git names another reason than "not a git repository" (git
 * skips such a folder and looks no further). null when git reads the repository or there is
 * none. DIR is absolute.
 */
export function gitRefused(dir: string, env?: Env): GitRefused | null {
  let err = "";
  if (isDir(dir)) {
    const r = spawnSync("git", ["rev-parse", "--git-dir"], { cwd: dir, encoding: "utf8", env: gitEnv(env) as NodeJS.ProcessEnv });
    if (r.status === 0) return null;
    err = r.stderr ?? "";
  }
  err = err.split("\n")[0]!.replaceAll("\r", "").replace(/^fatal: /, "");
  let p = dir;
  for (;;) {
    if (exists(`${p}/.git`)) {
      if (p === dir) break;
      if (err.startsWith("not a git repository")) return null;
      break;
    }
    if (p === "" || p === "/") return null;
    const i = p.lastIndexOf("/");
    if (i < 0) return null; // a drive root such as C: has no parent to climb to
    p = p.slice(0, i);
  }
  const git = `${p}/.git`;
  if (lstatSync(git).isSymbolicLink() && !isReachable(git)) {
    err = "'.git' is a link to something that does not exist";
  } else if (isDir(git) && readdirSync(git).length === 0) {
    err = "'.git' is an empty folder, no repository";
  }
  return { reason: err || "git cannot read it", at: p || "/" };
}

function isReachable(p: string): boolean {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}
