import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { bashQuote, runClaudeWith } from "./claude-with.ts";
import { runIn } from "./testcmd.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const DEMO = `PREFIX=DEMO
KEY_VAR=DEMO_API_KEY
BASE_URL=https://user:secret@demo.example/anthropic?x=1
MODEL=demo-1[1m]
OPUS_MODEL=\${MODEL}
MAX_OUTPUT_TOKENS=64000
`;

beforeEach(() => {
  mkdirSync(join(sb.home, ".config/agent-construction-kit/providers"), { recursive: true });
  writeFileSync(join(sb.home, ".config/agent-construction-kit/providers/demo.conf"), DEMO);
  sb.fakeBun("claude", "console.log('claude')");
});

const cw = (argv: string[], extra = {}) => runIn(runClaudeWith, argv, sb.env(extra));

describe("claude-with", () => {
  test("look-alike and incomplete options are usage errors (exit 2)", async () => {
    for (const argv of [["--provider-demo"], ["--providers", "demo"], ["--permissions-skip"], ["--provider="], ["--provider", ""], ["--provider"], ["--permissions"]]) {
      const r = await cw(argv);
      expect(r.code).toBe(2);
      expect(r.err).toContain("claude-with: usage: claude-with [--provider NAME] [--permissions ask|allow|skip] [--print-env] [--] [claude args...]");
    }
    const bad = await cw(["--permissions=maybe"]);
    expect(bad.code).toBe(2);
    expect(bad.err).toBe("claude-with: 'maybe' is not a permission mode.\nclaude-with: use --permissions ask, allow or skip.\n");
  });

  test("print-env masks the token and the URL credentials, sorts bytewise, and quotes the exec line", async () => {
    const r = await cw(["--provider", "demo", "--permissions", "skip", "--print-env", "--", "-p", "two words"], { DEMO_API_KEY: "k-secret" });
    expect(r.code).toBe(0);
    const lines = r.out.trimEnd().split("\n");
    const exports = lines.slice(0, -1);
    expect(exports).toEqual([...exports].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))));
    expect(exports).toContain("export ANTHROPIC_AUTH_TOKEN=***");
    expect(exports).toContain("export ANTHROPIC_BASE_URL=https://demo.example/anthropic");
    expect(exports).toContain("export ANTHROPIC_MODEL=demo-1[1m]");
    expect(r.out).not.toContain("secret");
    expect(r.out).not.toContain("k-secret");
    expect(lines.at(-1)).toBe(`exec ${bashQuote(`${sb.bin}/claude`)} --dangerously-skip-permissions -p two\\ words`);
  });

  test("a missing key is exit 3 (a dry run goes on), a missing claude is exit 4", async () => {
    const missing = await cw(["--provider", "demo"]);
    expect(missing.code).toBe(3);
    expect(missing.err).toContain("claude-with: no key for provider 'demo': variable DEMO_API_KEY is unset");
    const dry = await cw(["--provider", "demo", "--print-env"]);
    expect(dry.code).toBe(0);
    expect(dry.err).toContain("claude-with: warning: no key for provider 'demo'");
    expect(dry.out).toContain("export ANTHROPIC_AUTH_TOKEN=***\n");
    const none = await runIn(runClaudeWith, ["--provider", "demo"], { HOME: sb.home, PATH: join(sb.root, "empty"), DEMO_API_KEY: "k" });
    expect(none.code).toBe(4);
    expect(none.err).toContain("no claude executable found");
  });

  test.skipIf(!posix)("a key file readable by others warns", async () => {
    const f = join(sb.home, ".config/agent-construction-kit/demo.env");
    writeFileSync(f, "DEMO_API_KEY=k-file\n");
    chmodSync(f, 0o644);
    const r = await cw(["--provider", "demo", "--print-env"]);
    expect(r.code).toBe(0);
    expect(r.err).toContain("claude-with: warning: key file");
    chmodSync(f, 0o600);
    expect((await cw(["--provider", "demo", "--print-env"])).err).toBe("");
  });

  // The session's AI reads ACK_STARTER to name the command a restart needs (claude_with_<name>,
  // not claude). Run as a child, since the end of claude-with replaces the process.
  test.skipIf(!posix)("ACK_STARTER names the starter for claude; without a provider the outer one stays", () => {
    sb.fakeBun("claude", "console.log(`ACK_STARTER=${process.env.ACK_STARTER ?? '(unset)'}`)");
    const start = (args: string[], extra: Record<string, string> = {}) => {
      const r = Bun.spawnSync([process.execPath, join(import.meta.dir, "..", "ack.ts"), "claude-with", ...args], {
        env: { ...(sb.env({ DEMO_API_KEY: "k", ...extra }) as Record<string, string>), ACK_FORCE_SPAWN: "1" },
        stdin: "ignore",
      });
      expect(r.exitCode, r.stderr.toString()).toBe(0);
      return r.stdout.toString();
    };
    expect(start(["--provider", "demo", "--", "-p", "hi"])).toBe("ACK_STARTER=claude_with_demo\n");
    // started from another starter's session: its own name, not the outer one
    expect(start(["--provider", "demo"], { ACK_STARTER: "claude_with_kimi" })).toBe("ACK_STARTER=claude_with_demo\n");
    expect(start(["-p", "hi"], { ACK_STARTER: "claude_with_kimi" })).toBe("ACK_STARTER=claude_with_kimi\n");
    expect(start(["-p", "hi"])).toBe("ACK_STARTER=(unset)\n");
  });

  test("an unknown provider is exit 2 with the library's lines", async () => {
    const r = await cw(["--provider", "nope"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("ack: no provider named 'nope'");
  });
});

describe("bashQuote is printf %q of bash", () => {
  const samples = ["plain-word_1.2/x:y=z@w%+", "two words", "", "it's", 'say "hi"', "a\\b", "$HOME `x` !", "~tilde", "x~y", "#hash", "x#y", "a,b", "a^b", "tab\there", "line\nbreak", "cr\r", "\x01ctl", "\x7f", "é", "[1m]", "{a,b}", "a;b|c&d", "*?"];
  const bash = Bun.which("bash");
  for (const locale of ["C", "en_US.UTF-8"]) {
    test.skipIf(!bash || !posix)(`${locale}`, () => {
      for (const s of samples) {
        const r = Bun.spawnSync([bash!, "-c", 'printf "%q" "$1"', "x", s], { env: { LC_ALL: locale } });
        const got = r.stdout.toString();
        // bash 3.2 (macOS /bin/bash) leaves a leading ~ bare, so the shell would expand it;
        // the port always escapes it, which every bash reads back as the same string.
        if (s.startsWith("~") && got === s) {
          expect(bashQuote(s, { LC_ALL: locale })).toBe(`\\${s}`);
          continue;
        }
        expect(bashQuote(s, { LC_ALL: locale })).toBe(got);
      }
    });
  }
});
