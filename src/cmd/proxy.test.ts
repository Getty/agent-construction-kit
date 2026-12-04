import { afterAll, afterEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { runProxy } from "./proxy.ts";
import { runIn } from "./testcmd.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const PROXY = `
const a = process.argv.slice(2);
if (a[0] === "models") console.log("codex: gpt-5.6-sol,  gpt-5.6-terra , gpt-5.6-luna\\r\\nother: x, y");
else if (a[0] === "codex") process.exit(require("node:fs").existsSync(process.env.HOME + "/auth-fails") ? 1 : 0);
`;
const SYSTEMCTL = `
require("node:fs").appendFileSync(process.env.HOME + "/systemctl.log", process.argv.slice(2).join(" ") + "\\n");
`;

const env = (extra = {}) => sb.env({ ACK_UNAME: "Linux", ...extra });
const ap = (...argv: string[]) => runIn(runProxy, argv, env());

afterEach(() => {
  for (const n of ["claude-code-proxy", "systemctl"]) Bun.spawnSync(["rm", "-f", join(sb.bin, n)]);
  for (const n of ["auth-fails", "systemctl.log"]) Bun.spawnSync(["rm", "-f", join(sb.home, n)]);
  Bun.spawnSync(["rm", "-rf", join(sb.home, ".config")]);
});

describe("ack-proxy", () => {
  test("no command, an unknown command and a bare service are usage errors (exit 2)", async () => {
    for (const argv of [[], ["bogus"], ["service"], ["service", "frob"]]) {
      const r = await ap(...argv);
      expect(r.code).toBe(2);
      expect(r.out).toBe("");
      expect(r.err.trim().split("\n")).toHaveLength(2);
      expect(r.err).toContain("ack-proxy: usage: ack-proxy status|ensure|models [provider]|check-slots|service install|remove");
    }
  });

  test.skipIf(!posix)("models lists one per line, trimmed, CR dropped; another provider by name", async () => {
    sb.fakeBun("claude-code-proxy", PROXY);
    expect((await ap("models")).out).toBe("gpt-5.6-sol\ngpt-5.6-terra\ngpt-5.6-luna\n");
    expect((await ap("models", "other")).out).toBe("x\ny\n");
    const none = await ap("models", "nope");
    expect(none.code).toBe(1);
    expect(none.err).toContain("claude-code-proxy lists no models for 'nope'.");
  });

  test("a missing binary is exit 5 with two lines", async () => {
    for (const sub of ["models", "check-slots"]) {
      const r = await ap(sub);
      expect(r.code).toBe(5);
      expect(r.err.trim().split("\n")).toEqual([
        "ack-proxy: claude-code-proxy is not installed.",
        "ack-proxy: install it (see the OpenAI proxy reference of /agent-machine), then try again.",
      ]);
    }
  });

  test.skipIf(!posix)("check-slots compares whole lines and names the unknown slot (exit 1)", async () => {
    sb.fakeBun("claude-code-proxy", PROXY);
    const r = await runIn(runProxy, ["check-slots"], env({ ACK_OPENAI_OPUS_MODEL: "gpt-5.6" }));
    expect(r.code).toBe(1);
    expect(r.out).toContain("OPUS_MODEL\tunknown\tgpt-5.6\n");
    expect(r.out).toContain("SONNET_MODEL\tok\tgpt-5.6-terra\n");
    expect(r.out).toContain("FABLE_MODEL\tunknown\tgpt-6-astra\n");
    expect(r.out).toContain("SMALL_MODEL\tok\tgpt-5.6-luna\n");
  });

  test.skipIf(!posix)("status: binary, auth, service, reachable; a listener that is not the proxy is named", async () => {
    sb.fakeBun("claude-code-proxy", PROXY);
    sb.fakeBun("systemctl", SYSTEMCTL);
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("<html>hello</html>") });
    try {
      const r = await runIn(runProxy, ["status"], env({ ACK_OPENAI_PROXY_PORT: String(server.port) }));
      expect(r.code).toBe(0);
      const rows = r.out.trimEnd().split("\n").map((l) => l.split("\t"));
      expect(rows.map((x) => x[0])).toEqual(["binary", "auth", "service", "reachable"]);
      expect(rows.map((x) => x[1])).toEqual(["ok", "ok", "missing", "missing"]);
      expect(rows[3]![2]).toContain("another program answers");
      writeFileSync(join(sb.home, "auth-fails"), "");
      expect((await runIn(runProxy, ["status"], env({ ACK_OPENAI_PROXY_PORT: String(server.port) }))).out).toContain(
        "auth\tmissing\trun: claude-code-proxy codex auth login\n",
      );
    } finally {
      server.stop(true);
    }
  });

  test.skipIf(!posix)("status: the proxy's health answer is reachable ok", async () => {
    sb.fakeBun("claude-code-proxy", PROXY);
    const server = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (q) => new Response(new URL(q.url).pathname === "/healthz" ? '{"ok":true}' : "x", { status: 200 }) });
    try {
      const r = await runIn(runProxy, ["status"], env({ ACK_OPENAI_PROXY_PORT: String(server.port) }));
      expect(r.out).toContain(`reachable\tok\thttp://127.0.0.1:${server.port}/\n`);
    } finally {
      server.stop(true);
    }
  });

  test.skipIf(!posix)("service install writes a marked, escaped unit; update keeps one file; remove deletes it", async () => {
    sb.fakeBun("claude-code-proxy", PROXY);
    sb.fakeBun("systemctl", SYSTEMCTL);
    const r = await ap("service", "install");
    expect(r.code).toBe(0);
    const unit = join(sb.home, ".config/systemd/user/claude-code-proxy.service");
    const text = readFileSync(unit, "utf8");
    const lines = text.split("\n");
    expect(lines[1]).toBe("# agent-construction-kit unit v1");
    expect(lines).toContain(`ExecStart=${join(sb.bin, "claude-code-proxy")} serve --no-monitor --port 18765`);
    expect(lines).toContain("Restart=on-failure");
    expect(lines).toContain("WantedBy=default.target");
    expect(r.out).toBe(`ack-proxy: installed and started ${unit}\n`);
    expect(readFileSync(join(sb.home, "systemctl.log"), "utf8")).toContain("--user enable --now claude-code-proxy.service");
    expect((await runIn(runProxy, ["status"], env())).out).toContain("(port 18765)");
    expect((await runIn(runProxy, ["status"], env({ ACK_OPENAI_PROXY_PORT: "19999" }))).out).toContain("service\tinfo\t");
    const gone = await ap("service", "remove");
    expect(gone.code).toBe(0);
    expect(existsSync(unit)).toBe(false);
    expect((await ap("service", "remove")).out).toBe("ack-proxy: no proxy service unit to remove.\n");
  });

  test.skipIf(!posix)("service refuses a foreign unit (exit 3) and a bad port (exit 2), and answers 6 without a manager", async () => {
    sb.fakeBun("claude-code-proxy", PROXY);
    sb.fakeBun("systemctl", SYSTEMCTL);
    const unit = join(sb.home, ".config/systemd/user/claude-code-proxy.service");
    sb.write("home dir/.config/systemd/user/claude-code-proxy.service", "[Unit]\nDescription=mine\n");
    expect((await ap("service", "install")).code).toBe(3);
    expect((await ap("service", "remove")).code).toBe(3);
    expect(readFileSync(unit, "utf8")).toBe("[Unit]\nDescription=mine\n");
    Bun.spawnSync(["rm", "-f", unit]);
    for (const bad of ["1 --evil; x", "0", "65536", "08", "abc"]) {
      const r = await runIn(runProxy, ["service", "install"], env({ ACK_OPENAI_PROXY_PORT: bad }));
      expect(r.code).toBe(2);
      expect(r.err).toContain("PROXY_PORT");
    }
    const mac = await runIn(runProxy, ["service", "install"], env({ ACK_UNAME: "Darwin" }));
    expect(mac.code).toBe(6);
    expect(mac.err).toContain("no user service manager here; the wrapper starts the proxy on demand");
  });
});
