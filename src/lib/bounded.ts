// ack_run_bounded: run a command for at most SECS seconds, with no timeout binary needed.
import { spawn, spawnSync, type ChildProcessByStdio } from "node:child_process";
import type { Readable } from "node:stream";
import type { Env } from "./env.ts";
import { launchable } from "./winexec.ts";

export interface Bounded {
  /** Exit status; 124 on timeout (as the shell function), 128+N for a signal. */
  code: number;
  /** stdout without trailing newlines. */
  out: string;
  /** The first stderr line, carriage returns removed. */
  err: string;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Stops a process: TERM, up to 2 s to end, then KILL. `group`: the process leads a group of
 * its own (detached), and while that group exists it gets the signals, so what the process
 * started goes too. Native Windows has no groups: the process alone.
 */
export async function boundedStop(pid: number, exited: () => boolean, group: boolean): Promise<void> {
  const target = group ? -pid : pid;
  const send = (sig: NodeJS.Signals): void => {
    if (process.platform === "win32") {
      // no groups: taskkill /T takes the child and what it started (a bash that ran `exec sleep`
      // leaves the sleep holding the pipes otherwise)
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      return;
    }
    try {
      process.kill(target, sig);
    } catch {
      if (group) {
        try {
          process.kill(pid, sig);
        } catch {
          // already gone
        }
      }
    }
  };
  send("SIGTERM");
  for (let i = 0; i < 20 && !exited(); i++) await sleep(100);
  if (!exited()) send("SIGKILL");
}

export async function runBounded(secs: number, cmd: string, args: string[], env: Env = process.env): Promise<Bounded> {
  const group = process.platform !== "win32";
  const l = launchable(cmd, args, env);
  let child: ChildProcessByStdio<null, Readable, Readable> | undefined;
  let done = false;
  // a signal stops the child and what it started, then ends the caller like the signal
  // would (the handlers are removed when the call is over). They are set before the child
  // starts (c66): a signal in between would end the caller at once and leave the child running.
  let ending = false;
  const onSignal = (status: number) => async () => {
    ending = true;
    if (child?.pid !== undefined) await boundedStop(child.pid, () => done, group);
    process.exit(status);
  };
  const handlers: [NodeJS.Signals, () => void][] = [
    ["SIGINT", onSignal(130)],
    ["SIGTERM", onSignal(143)],
    ["SIGHUP", onSignal(129)],
  ];
  for (const [sig, h] of handlers) process.on(sig, h);
  const unhandle = (): void => {
    for (const [sig, h] of handlers) process.off(sig, h);
  };
  try {
    child = spawn(l.cmd, l.args, { detached: group, stdio: ["ignore", "pipe", "pipe"], env: env as NodeJS.ProcessEnv });
  } catch (e) {
    unhandle(); // no call is running: a signal ends the caller as before
    throw e;
  }
  const chunks: Buffer[] = [];
  const errChunks: Buffer[] = [];
  child.stdout.on("data", (c: Buffer) => chunks.push(c));
  child.stderr.on("data", (c: Buffer) => errChunks.push(c));
  let status: number | null = null;
  let signal: string | null = null;
  const closed = new Promise<void>((resolve) => {
    child.on("error", () => {
      done = true;
      status = 127;
      resolve();
    });
    child.on("close", (code, sig) => {
      done = true;
      status = code;
      signal = sig;
      resolve();
    });
  });
  const timer = sleep(secs * 1000).then(() => "timeout" as const);
  const winner = await Promise.race([closed.then(() => "closed" as const), timer]);
  // the child went with the signal: the caller must not go on, the handler ends the process
  if (ending) await new Promise<never>(() => {});
  unhandle();
  let code: number;
  if (winner === "timeout" && !done) {
    if (child.pid !== undefined) await boundedStop(child.pid, () => done, group);
    await Promise.race([closed, sleep(1000)]);
    code = 124;
  } else {
    code = status ?? (signal ? 128 + (({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15, SIGKILL: 9 } as Record<string, number>)[signal] ?? 0) : 1);
  }
  const out = Buffer.concat(chunks).toString("utf8").replace(/\n+$/, "");
  const err = (Buffer.concat(errChunks).toString("utf8").split("\n")[0] ?? "").replaceAll("\r", "");
  return { code, out, err };
}
