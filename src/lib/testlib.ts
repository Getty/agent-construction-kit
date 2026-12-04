// Helpers of the tests: a sandbox HOME (with a space in its name), dummy keys, never the
// real home.
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Env } from "./env.ts";

export class Sandbox {
  readonly root: string;
  readonly home: string;
  readonly bin: string;

  constructor() {
    // .native: on Windows the long name (RUNNER~1 -> runneradmin), the way git and the port name it
    this.root = realpathSync.native(mkdtempSync(join(tmpdir(), "ack-test-")));
    this.home = join(this.root, "home dir");
    this.bin = join(this.root, "fakebin");
    mkdirSync(this.home, { recursive: true });
    mkdirSync(this.bin, { recursive: true });
  }

  /** A clean environment: the sandbox HOME, PATH = the fake bin only plus the system's, no ACK_*, XDG_*, ANTHROPIC_*. */
  env(extra: Env = {}): Env {
    const base: Env = { HOME: this.home, PATH: this.bin, ...extra };
    return base;
  }

  write(rel: string, text: string, mode?: number): string {
    const p = join(this.root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text);
    if (mode !== undefined) chmodSync(p, mode);
    return p;
  }

  /** An executable script in the fake bin, run by the Bun that runs the tests. */
  fakeBun(name: string, source: string): string {
    return this.write(`fakebin/${name}`, `#!${process.execPath}\n${source}`, 0o755);
  }

  cleanup(): void {
    rmSync(this.root, { recursive: true, force: true });
  }
}
