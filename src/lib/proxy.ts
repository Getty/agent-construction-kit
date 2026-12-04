// The claude-code-proxy behind the provider `openai`: is it up, start it if not.
// ack_proxy_reachable, ack_has_user_service, ack_proxy_unit_file, ack_proxy_ensure.
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, closeSync, mkdirSync, openSync, statSync, truncateSync } from "node:fs";
import { request } from "node:http";
import { runBounded } from "./bounded.ts";
import { ackPaths, homeOf, type Env } from "./env.ts";
import { findProxy, onPath, proxyName } from "./find.ts";
import { validPort } from "./text.ts";
import { launchable, logged } from "./winexec.ts";

export const ACK_PROXY_UNIT = "claude-code-proxy.service";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** ack_has_user_service: a user service manager is here (Linux with systemctl). ACK_UNAME pins the OS name for tests. */
export function hasUserService(env: Env = process.env): boolean {
  const uname = env["ACK_UNAME"] || ({ linux: "Linux", darwin: "Darwin", win32: "Windows_NT" } as Record<string, string>)[process.platform];
  return uname === "Linux" && onPath("systemctl", env) !== "";
}

/** ack_proxy_unit_file: the path of the user unit. */
export function proxyUnitFile(env: Env = process.env): string {
  return `${homeOf(env)}/.config/systemd/user/${ACK_PROXY_UNIT}`;
}

/** up: claude-code-proxy answers; taken: another program answers there; down: nothing answers. */
export type Reachable = "up" | "taken" | "down";

/**
 * ack_proxy_reachable: "up" when claude-code-proxy answers on 127.0.0.1:PORT, that is GET
 * /healthz gives {"ok":true} (its liveness answer in every release since v0.0.1); "taken"
 * when another program answers there (any other body, or one over 1 KiB); "down" when
 * nothing answers (no connection, no answer within 2 s). No proxy from the environment is
 * used: a gateway's own 502 must not count as an answer.
 */
export function proxyReachable(port: string): Promise<Reachable> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r: Reachable) => {
      if (!settled) {
        settled = true;
        resolve(r);
      }
    };
    const req = request({ host: "127.0.0.1", port: Number(port), path: "/healthz", method: "GET", agent: false, timeout: 2000 }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > 1024) {
          finish("taken");
          req.destroy();
          return;
        }
        parts.push(c);
      });
      res.on("end", () => finish(Buffer.concat(parts).toString("utf8").replace(/\s/g, "") === '{"ok":true}' ? "up" : "taken"));
      res.on("error", () => finish("down"));
    });
    req.on("timeout", () => {
      req.destroy();
      finish("down");
    });
    req.on("error", () => finish("down"));
    req.end();
  });
}

export interface EnsureIo {
  /** One message line (to stderr in the commands). */
  err: (line: string) => void;
}

/**
 * ack_proxy_ensure: make the proxy answer on PORT. Returns 0, or 5 when that fails or when
 * another program answers on PORT (left running, nothing is started).
 */
export async function proxyEnsure(port: string, io: EnsureIo, env: Env = process.env, provider = "openai"): Promise<0 | 5> {
  if (port === "") {
    io.err("ack: the provider has no PROXY_PORT, so the proxy cannot be started.");
    io.err("ack: set PROXY_PORT=... in its definition.");
    return 5;
  }
  if (!validPort(port)) {
    io.err(`ack: PROXY_PORT '${port}' is not a port number from 1 to 65535, so the proxy cannot be started.`);
    io.err("ack: set PROXY_PORT to a number in its definition (ack-wrappers set <provider> PROXY_PORT=18765).");
    return 5;
  }
  const taken = () => {
    io.err(`ack: another program answers on port ${port}, not claude-code-proxy, so the proxy cannot start there.`);
    io.err(`ack: pick a free port with: ack-wrappers set ${provider} PROXY_PORT=<port>`);
    return 5 as const;
  };
  const first = await proxyReachable(port);
  if (first === "up") return 0;
  if (first === "taken") return taken();
  const { stateDir } = ackPaths(env);
  if (hasUserService(env) && exists(proxyUnitFile(env))) {
    const r = (() => {
      const sc = launchable("systemctl", ["--user", "start", ACK_PROXY_UNIT], env);
      return spawnSync(sc.cmd, sc.args, { stdio: "ignore", env: env as NodeJS.ProcessEnv });
    })();
    if (r.status === 0) {
      if ((await proxyWait(port)) === "up") return 0;
      io.err(`ack: the proxy service was started but nothing answers on port ${port}.`);
      io.err(`ack: check it with: systemctl --user status ${ACK_PROXY_UNIT}`);
      return 5;
    }
    io.err(`ack: systemctl --user could not start ${ACK_PROXY_UNIT} (no user service manager session?); starting the proxy directly.`);
  }
  const found = findProxy(env);
  if (found === null) {
    io.err("ack: claude-code-proxy is not installed.");
    io.err("ack: install it (see the OpenAI proxy reference of /agent-machine), then try again.");
    return 5;
  }
  // only the user reads the state directory and the log; the proxy gets no key of the
  // session it is started from
  const log = `${stateDir}/proxy.log`;
  try {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 });
    if (exists(log)) {
      chmodSync(log, 0o600);
      if (statSync(log).size > 1048576) truncateSync(log, 0);
    }
  } catch {
    return 5;
  }
  const childEnv = { ...env };
  delete childEnv["ANTHROPIC_API_KEY"];
  delete childEnv["ANTHROPIC_AUTH_TOKEN"];
  const fd = openSync(log, "a", 0o600);
  let gone = false;
  const serve = ["serve", "--no-monitor", "--port", port];
  const viaBash = logged(found.path, serve, log, env);
  const l = viaBash ?? launchable(found.path, serve, env);
  const child = spawn(l.cmd, l.args, {
    detached: true,
    stdio: viaBash === null ? ["ignore", fd, fd] : "ignore",
    env: childEnv as NodeJS.ProcessEnv,
  });
  closeSync(fd);
  child.on("exit", () => (gone = true));
  child.on("error", () => (gone = true));
  child.unref();
  if ((await proxyWait(port, () => gone)) === "up") return 0;
  const auth = await runBounded(20, found.path, ["codex", "auth", "status"], env);
  if (auth.code === 124) {
    io.err("ack: the proxy was started but 'claude-code-proxy codex auth status' timed out after 20 s.");
    io.err(`ack: read the log at ${log}.`);
    return 5;
  }
  if (auth.code !== 0) {
    io.err(`ack: The proxy is not signed in. Run: ${proxyName(found)} codex auth login`);
    return 5;
  }
  io.err(`ack: the proxy was started but nothing answers on port ${port}.`);
  io.err(`ack: read the log at ${log}.`);
  return 5;
}

/**
 * _ack_proxy_wait: up to 10 rounds of 0.5 s until the proxy answers (another program's
 * answer does not count); stops at once when `gone()` (the process just started has ended).
 */
async function proxyWait(port: string, gone?: () => boolean): Promise<Reachable> {
  for (let i = 0; i < 10; i++) {
    const r = await proxyReachable(port);
    if (r === "up") return r;
    if (gone?.()) return proxyReachable(port);
    await sleep(500);
  }
  return proxyReachable(port);
}

function exists(p: string): boolean {
  try {
    statSync(p);
    return true;
  } catch {
    return false;
  }
}
