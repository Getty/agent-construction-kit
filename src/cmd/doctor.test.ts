import { afterEach, describe, expect, test } from "bun:test";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { doctor, missingProgram, parsePlugins, pluginState, readTabs, urlHost } from "./doctor.ts";

const root = join(import.meta.dir, "..", "..");
const posix = process.platform !== "win32";
const sandboxes: Sandbox[] = [];
afterEach(() => {
  for (const sb of sandboxes.splice(0)) sb.cleanup();
});

const blocks = (...e: [string, string, string | null][]) =>
  "Installed plugins:\n\n" + e.map(([id, scope, st]) => `  ❯ ${id}\n    Version: 1.0.0\n    Scope: ${scope}\n${st ? `    Status: ${st}\n` : ""}\n`).join("");

describe("helpers", () => {
  test("urlHost drops scheme, credentials, port and path", () => {
    expect(urlHost("https://user:pw@api.example.com:8080/v1?x=1#f")).toBe("api.example.com");
    expect(urlHost("http://[::1]:3000/x")).toBe("[::1]");
    expect(urlHost("localhost:4000")).toBe("localhost");
  });
  test("parsePlugins and pluginState", () => {
    const e = parsePlugins(blocks(["a@getty", "project", "✔ enabled"], ["b@getty", "user", "✘ disabled"], ["c@getty", "user", null]));
    expect(e).toEqual([
      { id: "a@getty", status: "enabled", scope: "project" },
      { id: "b@getty", status: "disabled", scope: "user" },
      { id: "c@getty", status: "disabled", scope: "user" },
    ]);
    expect(pluginState(e, "a")).toEqual({ state: "enabled", scope: "project" });
    expect(pluginState(e, "b").state).toBe("disabled");
    expect(pluginState(e, "ab").state).toBe("absent");
  });
  test("missingProgram reads the first stderr line", () => {
    expect(missingProgram("node is required but was not found on PATH")).toBe("node");
    expect(missingProgram("/x/skilletor: node: command not found")).toBe("node");
    expect(missingProgram("boom")).toBeNull();
  });
  test("readTabs folds runs of tabs like read does", () => {
    expect(readTabs("a\t\tb\tc\td\t", 3)).toEqual(["a", "b", "c\td"]);
    expect(readTabs("a", 3)).toEqual(["a", "", ""]);
  });
});

const CLAUDE = `
const a = process.argv.slice(2).join(" ");
const fs = require("node:fs");
const h = process.env.HOME;
if (fs.existsSync(h + "/claude-fails")) { console.error("boom"); process.exit(1); }
if (a === "--version") console.log("9.9.9 (Claude Code)");
if (a === "plugin list") process.stdout.write(fs.readFileSync(h + "/plugins.txt"));
if (a === "plugin marketplace list") process.stdout.write(fs.readFileSync(h + "/marketplaces.txt"));
`;

async function run(plugins: string, markets: string, extra: Record<string, string> = {}, setup?: (sb: Sandbox) => void) {
  const sb = new Sandbox();
  sandboxes.push(sb);
  sb.fakeBun("claude", CLAUDE);
  sb.write("home dir/plugins.txt", plugins);
  sb.write("home dir/marketplaces.txt", markets);
  setup?.(sb);
  let out = "";
  let err = "";
  const env = { ...sb.env({ PATH: `${sb.bin}:/usr/bin:/bin`, ...extra }) };
  const code = await doctor(env, { out: (t) => (out += t), err: (t) => (err += t) }, { root });
  const lines = new Map(out.split("\n").filter(Boolean).map((l) => [l.split("\t")[0]!, l.split("\t").slice(1)] as const));
  return { code, out, err, lines };
}

const MARKETS = "Configured marketplaces:\n\n  ❯ getty\n    Source: GitHub (x/getty)\n\n";

describe("doctor", () => {
  test.skipIf(!posix)("a machine with everything is exit 0 and every line has three columns", async () => {
    const r = await run(blocks(["skilletor@getty", "user", "✔ enabled"]), MARKETS, {}, (sb) => sb.fakeBun("skilletor", 'console.log("1.2.3")'));
    expect(r.code).toBe(0);
    expect(r.out.split("\n").filter(Boolean).every((l) => l.split("\t").length === 3)).toBe(true);
    expect(r.lines.get("claude")?.[0]).toBe("ok");
    expect(r.lines.get("runtime:skilletor")?.[0]).toBe("ok");
    expect(r.lines.get("marketplace:getty")?.[0]).toBe("ok");
    expect(r.lines.get("plugin:skilletor")).toEqual(["ok", "skilletor is installed and enabled"]);
    expect(r.lines.get("plugin:superpowers")).toEqual(["missing", "superpowers is not installed (optional)"]);
  });

  test.skipIf(!posix)("a required plugin and marketplace missing is exit 1, with the advice", async () => {
    const r = await run(blocks(), "Configured marketplaces:\n\n");
    expect(r.code).toBe(1);
    expect(r.lines.get("marketplace:getty")?.[1]).toContain("claude plugin marketplace add Getty/marketplace");
    expect(r.lines.get("plugin:skilletor")?.[1]).toBe("skilletor is not installed; run: claude plugin install skilletor@getty");
    expect(r.lines.get("runtime:skilletor")?.[1]).toContain("Install the plugin with: claude plugin install skilletor@getty, then run /reload-plugins.");
  });

  test.skipIf(!posix)("a failing claude warns and does not count as missing", async () => {
    const r = await run("", "", {}, (sb) => {
      sb.write("home dir/claude-fails", "");
      sb.fakeBun("skilletor", 'console.log("1")');
    });
    expect(r.code).toBe(0);
    expect(r.lines.get("claude")?.[0]).toBe("warn");
    expect(r.lines.get("plugin:skilletor")?.[1]).toBe("could not ask claude, so this required line is not counted as missing; run the check again");
    expect(r.lines.get("plugin:superpowers")?.[1]).toBe("could not ask claude; run the check again");
  });

  test.skipIf(!posix)("claude not found is exit 1", async () => {
    const r = await run("", "", { ACK_CLAUDE_BIN: "/nonexistent/claude" });
    expect(r.code).toBe(1);
    expect(r.lines.get("claude")?.[0]).toBe("missing");
  });

  test.skipIf(!posix)("the session model names the host and no token", async () => {
    const r = await run("", "", { ANTHROPIC_MODEL: "m1", ANTHROPIC_BASE_URL: "https://u:secret@h.example:9/x", ANTHROPIC_AUTH_TOKEN: "secret" });
    expect(r.lines.get("session-model")).toEqual(["info", "m1 via h.example"]);
    expect(r.out).not.toContain("secret");
  });

  test.skipIf(!posix)("a missing share directory is exit 2", async () => {
    const sb = new Sandbox();
    sandboxes.push(sb);
    let err = "";
    const code = await doctor(sb.env(), { out: () => {}, err: (t) => (err += t) }, { root: sb.root });
    expect(code).toBe(2);
    expect(err).toBe("ack-doctor: cannot find the share directory next to bin/.\nack-doctor: reinstall agent-construction-kit.\n");
  });
});
