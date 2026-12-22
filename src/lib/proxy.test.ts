import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { hasUserService, proxyEnsure, proxyReachable, proxyUnitFile, runBounded } from "./index.ts";
import { Sandbox } from "./testlib.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
const servers: Server[] = [];
const pids: number[] = [];
afterEach(() => {
  for (const s of servers.splice(0)) s.close();
});
afterAll(() => {
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // gone
    }
  }
  sb.cleanup();
});

/** A local server with the given answer; resolves to its port. */
async function serve(handler: (url: string) => [number, string]): Promise<string> {
  const server = createServer((req, res) => {
    const [status, body] = handler(req.url ?? "");
    res.writeHead(status);
    res.end(body);
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return String((server.address() as { port: number }).port);
}

/**
 * A port for a server that is started later. listen(0) picks from the range the system also
 * gives to everyone else who asks for "any port" (the Python suite running beside this one), so
 * the port could be gone before the fake proxy binds it (c109). This picks below that range
 * (Linux from 32768, macOS and Windows from 49152).
 */
async function freePort(): Promise<string> {
  for (;;) {
    const port = 20000 + Math.floor(Math.random() * 10000);
    const s = createServer();
    const free = await new Promise<boolean>((r) => {
      s.once("error", () => r(false));
      s.listen(port, "127.0.0.1", () => r(true));
    });
    if (!free) continue;
    await new Promise<void>((r) => s.close(() => r()));
    return String(port);
  }
}

describe("proxyReachable", () => {
  test("the proxy's own answer is up, with blanks around it too", async () => {
    expect(await proxyReachable(await serve(() => [200, '{"ok":true}']))).toBe("up");
    expect(await proxyReachable(await serve(() => [200, ' { "ok" : true }\n']))).toBe("up");
  });
  test("another program's answer is taken: a different body, a big one, an error page", async () => {
    expect(await proxyReachable(await serve(() => [200, "hello"]))).toBe("taken");
    expect(await proxyReachable(await serve(() => [200, "x".repeat(5000)]))).toBe("taken");
    expect(await proxyReachable(await serve(() => [502, "bad gateway"]))).toBe("taken");
  });
  test("nothing there is down", async () => {
    expect(await proxyReachable(await freePort())).toBe("down");
  });
  test("an HTTP proxy variable does not matter", async () => {
    const old = process.env["HTTP_PROXY"];
    process.env["HTTP_PROXY"] = "http://127.0.0.1:9";
    try {
      expect(await proxyReachable(await serve(() => [200, '{"ok":true}']))).toBe("up");
    } finally {
      if (old === undefined) delete process.env["HTTP_PROXY"];
      else process.env["HTTP_PROXY"] = old;
    }
  });
  test("no answer within 2 s is down", async () => {
    const server = createServer(() => {});
    servers.push(server);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    const t = Date.now();
    expect(await proxyReachable(String((server.address() as { port: number }).port))).toBe("down");
    expect(Date.now() - t).toBeLessThan(5000);
    server.closeAllConnections();
  });
});

describe("service helpers", () => {
  test("a user unit lives below HOME; ACK_UNAME pins the OS", () => {
    expect(proxyUnitFile({ HOME: "/h" })).toBe("/h/.config/systemd/user/claude-code-proxy.service");
    expect(hasUserService({ ACK_UNAME: "Darwin", PATH: "/bin:/usr/bin" })).toBe(false);
  });
  test.skipIf(!posix)("Linux with systemctl on PATH has one", () => {
    sb.write("svc/systemctl", "#!/bin/sh\n", 0o755);
    expect(hasUserService({ ACK_UNAME: "Linux", PATH: join(sb.root, "svc") })).toBe(true);
    expect(hasUserService({ ACK_UNAME: "Linux", PATH: join(sb.root, "none") })).toBe(false);
  });
});

function collect(): { lines: string[]; io: { err: (l: string) => void } } {
  const lines: string[] = [];
  return { lines, io: { err: (l) => lines.push(l) } };
}

describe("proxyEnsure", () => {
  const env = (extra = {}) => ({ ...sb.env({ ACK_UNAME: "Darwin" }), ...extra });
  test("no port, a bad port", async () => {
    const a = collect();
    expect(await proxyEnsure("", a.io, env())).toBe(5);
    expect(a.lines).toEqual(["ack: the provider has no PROXY_PORT, so the proxy cannot be started.", "ack: set PROXY_PORT=... in its definition."]);
    const b = collect();
    expect(await proxyEnsure("70000", b.io, env())).toBe(5);
    expect(b.lines[0]).toBe("ack: PROXY_PORT '70000' is not a port number from 1 to 65535, so the proxy cannot be started.");
    expect(b.lines[1]).toContain("ack-wrappers set <provider> PROXY_PORT=18765");
  });
  test("a proxy that answers is left alone", async () => {
    const c = collect();
    expect(await proxyEnsure(await serve(() => [200, '{"ok":true}']), c.io, env())).toBe(0);
    expect(c.lines).toEqual([]);
  });
  test("a port another program answers on is refused, nothing started", async () => {
    const c = collect();
    const port = await serve(() => [200, "not the proxy"]);
    expect(await proxyEnsure(port, c.io, env())).toBe(5);
    expect(c.lines).toEqual([
      `ack: another program answers on port ${port}, not claude-code-proxy, so the proxy cannot start there.`,
      "ack: pick a free port with: ack-wrappers set openai PROXY_PORT=<port>",
    ]);
  });
  test("without the binary", async () => {
    const c = collect();
    expect(await proxyEnsure(await freePort(), c.io, env({ HOME: join(sb.root, "empty-home") }))).toBe(5);
    expect(c.lines).toEqual(["ack: claude-code-proxy is not installed.", "ack: install it (see the OpenAI proxy reference of /agent-machine), then try again."]);
  });

  const FAKE = (extra: string) => `
import { createServer } from "node:http";
import { appendFileSync, writeFileSync } from "node:fs";
const a = process.argv.slice(2);
appendFileSync(process.env.HOME + "/proxy.calls", JSON.stringify({ a, key: process.env.ANTHROPIC_API_KEY ?? null, tok: process.env.ANTHROPIC_AUTH_TOKEN ?? null }) + "\\n");
${extra}
if (a[0] === "serve") {
  writeFileSync(process.env.HOME + "/proxy.pid", String(process.pid));
  createServer((q, r) => r.end('{"ok":true}')).listen(Number(a[a.indexOf("--port") + 1]), "127.0.0.1");
}
`;

  test.skipIf(!posix)("starts the binary detached, with its arguments, a private log and no key of the session", async () => {
    sb.fakeBun("claude-code-proxy", FAKE(""));
    const port = await freePort();
    const state = join(sb.root, "state");
    const c = collect();
    const e = env({ ACK_STATE_DIR: state, ANTHROPIC_API_KEY: "dummy-key", ANTHROPIC_AUTH_TOKEN: "dummy-token", PATH: sb.bin });
    // with the messages: a failure says which way it failed
    expect({ code: await proxyEnsure(port, c.io, e), lines: c.lines }).toEqual({ code: 0, lines: [] });
    pids.push(Number(readFileSync(join(sb.home, "proxy.pid"), "utf8")));
    const call = JSON.parse(readFileSync(join(sb.home, "proxy.calls"), "utf8").trim().split("\n")[0]!);
    expect(call).toEqual({ a: ["serve", "--no-monitor", "--port", port], key: null, tok: null });
    expect(statSync(join(state, "proxy.log")).mode & 0o777).toBe(0o600);
    expect(statSync(state).mode & 0o777).toBe(0o700);
    // a second call finds it up and starts nothing
    expect(await proxyEnsure(port, collect().io, e)).toBe(0);
    expect(readFileSync(join(sb.home, "proxy.calls"), "utf8").trim().split("\n").length).toBe(1);
  });

  test.skipIf(!posix)("a proxy that never answers and is not signed in", async () => {
    writeFileSync(join(sb.home, "proxy.calls"), "");
    sb.fakeBun("claude-code-proxy", FAKE(`if (a[0] === "codex") process.exit(1); if (a[0] === "serve") process.exit(0);`));
    const c = collect();
    const rc = await proxyEnsure(await freePort(), c.io, env({ ACK_STATE_DIR: join(sb.root, "state2"), PATH: sb.bin }));
    expect(rc).toBe(5);
    expect(c.lines).toEqual([`ack: The proxy is not signed in. Run: claude-code-proxy codex auth login`]);
  });

  test.skipIf(!posix)("a proxy that never answers but is signed in: read the log", async () => {
    sb.fakeBun("claude-code-proxy", FAKE(`if (a[0] === "serve") process.exit(0);`));
    const state = join(sb.root, "state3");
    const c = collect();
    expect(await proxyEnsure(await freePort(), c.io, env({ ACK_STATE_DIR: state, PATH: sb.bin }))).toBe(5);
    expect(c.lines).toEqual([expect.stringMatching(/^ack: the proxy was started but nothing answers on port \d+\.$/), `ack: read the log at ${state}/proxy.log.`]);
  });

  test.skipIf(!posix)("a big log is started afresh", async () => {
    sb.fakeBun("claude-code-proxy", FAKE(`if (a[0] === "serve") process.exit(0);`));
    const state = join(sb.root, "state4");
    writeFileSync(join(sb.root, "dummy"), "");
    sb.write("state4/proxy.log", "x".repeat(1048577));
    await proxyEnsure(await freePort(), collect().io, env({ ACK_STATE_DIR: state, PATH: sb.bin }));
    expect(statSync(join(state, "proxy.log")).size).toBeLessThan(1048577);
  });
});

describe("runBounded", () => {
  test.skipIf(!posix)("returns status, stdout and the first stderr line", async () => {
    const r = await runBounded(5, "sh", ["-c", "printf 'a\\nb\\n\\n'; printf 'e1\\r\\ne2\\n' >&2; exit 3"]);
    expect(r).toEqual({ code: 3, out: "a\nb", err: "e1" });
  });
  test("a command that is not there", async () => {
    expect((await runBounded(5, join(sb.root, "nope"), [])).code).not.toBe(0);
  });
  test.skipIf(!posix)("cuts off a hung command with 124", async () => {
    const t = Date.now();
    expect((await runBounded(1, "sleep", ["30"])).code).toBe(124);
    expect(Date.now() - t).toBeLessThan(6000);
  });
  test.skipIf(!posix)("cuts off a command that ignores TERM", async () => {
    const t = Date.now();
    expect((await runBounded(1, "sh", ["-c", "trap '' TERM; sleep 30"])).code).toBe(124);
    expect(Date.now() - t).toBeLessThan(15000);
  });
  test("c132: a spawn that throws leaves no signal handler behind", async () => {
    const count = () => (["SIGINT", "SIGTERM", "SIGHUP"] as const).map((s) => process.listenerCount(s));
    const before = count();
    // node refuses a NUL byte in an argument with a throw, not with an error event
    await expect(runBounded(5, "sh", ["-c", "a\0b"])).rejects.toThrow();
    expect(count()).toEqual(before);
  });
  const gone = async (pid: number, secs = 5) => {
    for (let i = 0; i < secs * 10; i++) {
      try {
        process.kill(pid, 0);
      } catch {
        return true;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  };
  test.skipIf(!posix)("a timeout leaves no grandchild, not even one that ignores TERM", async () => {
    const pidfile = join(sb.root, "gc.pid");
    const r = await runBounded(1, "sh", ["-c", `( trap '' TERM; exec sleep 30 ) & echo $! > '${pidfile}'; wait`]);
    expect(r.code).toBe(124);
    const pid = Number(readFileSync(pidfile, "utf8").trim());
    pids.push(pid);
    expect(await gone(pid)).toBe(true);
  });
  test.skipIf(!posix)("a TERM to the caller stops the child and what it started, and ends the caller with 143", async () => {
    const pidfile = join(sb.root, "gc2.pid");
    const script = sb.write("caller.ts", `import { runBounded } from "${join(import.meta.dir, "bounded.ts")}";
await runBounded(30, "sh", ["-c", "sleep 30 & echo $! > '${pidfile}'; wait"]);`);
    const caller = Bun.spawn([process.execPath, script], { stdout: "ignore", stderr: "ignore" });
    for (let i = 0; i < 50 && !existsSync(pidfile); i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 300));
    const pid = Number(readFileSync(pidfile, "utf8").trim());
    pids.push(pid);
    caller.kill("SIGTERM");
    expect(await caller.exited).toBe(143);
    expect(await gone(pid)).toBe(true);
  });
  // c66: the signal can arrive while the caller is still on its way from spawn to its
  // handlers (a loaded machine). The caller is held inside spawn and the child sends the TERM
  // as its first act, so that moment is hit every time.
  test.skipIf(!posix)("a TERM that arrives as soon as the child runs still stops it and ends the caller with 143", async () => {
    const pidfile = join(sb.root, "gc3.pid");
    const script = sb.write("early-caller.ts", `import cp from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const spawn = cp.spawn;
cp.spawn = ((...a: Parameters<typeof spawn>) => {
  const child = spawn(...a);
  Bun.sleepSync(1000);
  return child;
}) as typeof spawn;
syncBuiltinESMExports();
const { runBounded } = await import("${join(import.meta.dir, "bounded.ts")}");
await runBounded(30, "sh", ["-c", "echo $$ > '${pidfile}'; kill -TERM $PPID; exec sleep 30"]);`);
    const caller = Bun.spawn([process.execPath, script], { stdout: "ignore", stderr: "ignore" });
    await caller.exited;
    const pid = Number(readFileSync(pidfile, "utf8").trim());
    pids.push(pid);
    expect({ code: caller.exitCode, signal: caller.signalCode }).toEqual({ code: 143, signal: null });
    expect(await gone(pid)).toBe(true);
  });
});
