// Helpers of the command tests: run a command in this process with a sandbox environment
// and collect what it printed.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Env } from "../lib/index.ts";
import { shareOf, type Ctx, type Io } from "./console-io.ts";

export const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export interface Result {
  code: number;
  out: string;
  err: string;
}

export async function runIn(
  command: (argv: string[], ctx: Ctx) => Promise<number>,
  argv: string[],
  env: Env,
  root = repoRoot,
): Promise<Result> {
  let out = "";
  let err = "";
  const io: Io = {
    out: (t) => {
      out += t;
    },
    err: (t) => {
      err += t;
    },
  };
  const code = await command(argv, { env: { ...env }, io, root, share: shareOf(root) });
  return { code, out, err };
}
