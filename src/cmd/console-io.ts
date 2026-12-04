// What the commands share: where output goes, the exit that stops a command, the layout of
// the checkout (or of the data copy) the bundle runs from.
import { existsSync, writeSync } from "node:fs";
import { join } from "node:path";
import { AckError } from "../lib/index.ts";
import type { Env } from "../lib/index.ts";

/** Output of a command: text as given, line ends included. */
export interface Io {
  out(text: string): void;
  err(text: string): void;
}

/** Everything a command needs from its caller: tests hand in their own. */
export interface Ctx {
  env: Env;
  io: Io;
  /** The plugin checkout, or the data copy: the parent of dist/. */
  root: string;
  /** The folder with providers/, claude-with and lib.sh: root/share, or root in a data copy. */
  share: string;
}

/** The share folder of a root: a plugin has root/share, a data copy is the share folder itself. */
export function shareOf(root: string): string {
  return existsSync(join(root, "share", "providers")) ? join(root, "share") : root;
}

function writeAll(fd: number, text: string): void {
  const buf = Buffer.from(text, "utf8");
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync(fd, buf, off, buf.length - off);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === "EAGAIN") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
        continue;
      }
      if (code === "EPIPE") return; // the reader is gone, as with a shell script
      throw e;
    }
  }
}

/** Plain synchronous writes to fd 1 and 2: nothing stays buffered when the process ends or execs. */
export const consoleIo: Io = {
  out: (t) => writeAll(1, t),
  err: (t) => writeAll(2, t),
};

/** A command ends with this exit code (the `exit N` of a shell script). */
export class Quit extends Error {
  readonly code: number;
  constructor(code: number) {
    super(`exit ${code}`);
    this.name = "Quit";
    this.code = code;
  }
}

/** Runs a command body: a Quit or an AckError ends it with its code, the lines of an AckError go to stderr. */
export async function guarded(io: Io, body: () => Promise<number> | number): Promise<number> {
  try {
    return await body();
  } catch (e) {
    if (e instanceof Quit) return e.code;
    if (e instanceof AckError) {
      for (const l of e.lines) io.err(`${l}\n`);
      return e.code;
    }
    throw e;
  }
}
