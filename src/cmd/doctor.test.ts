import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { bunSlotPresent, doctor, missingProgram, parseCodexPlugins, parseHermesPlugins, parsePlugins, pluginState, readTabs, urlHost } from "./doctor.ts";

const root = join(import.meta.dir, "..", "..");
const posix = process.platform !== "win32";
const sandboxes: Sandbox[] = [];
afterEach(() => {
  for (const sb of sandboxes.splice(0)) sb.cleanup();
});

const blocks = (...e: [string, string, string | null][]) =>
  "Installed plugins:\n\n" + e.map(([id, scope, st]) => `  ❯ ${id}\n    Version: 1.0.0\n    Scope: ${scope}\n${st ? `    Status: ${st}\n` : ""}\n`).join("");

const GOOD = blocks(["skilletor@getty", "user", "✔ enabled"], ["superpowers@claude-plugins-official", "user", "✔ enabled"]);
const SP_INSTALL = "claude plugin install superpowers@claude-plugins-official";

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
  test("parseCodexPlugins reads installed[] and nothing else", () => {
    const j = JSON.stringify({
      installed: [
        { pluginId: "superpowers@openai-curated-remote", name: "superpowers", enabled: true },
        { pluginId: "briefing@getty", enabled: false },
        { name: "x" },
      ],
      available: [{ pluginId: "other@m", name: "other", enabled: true }],
    });
    expect(parseCodexPlugins(j)).toEqual([
      { name: "superpowers", enabled: true },
      { name: "briefing", enabled: false },
      { name: "x", enabled: false },
    ]);
    expect(parseCodexPlugins(`warning: something\n${j}\n`)?.length).toBe(3);
    expect(parseCodexPlugins('{"installed":[]}')).toEqual([]);
    expect(parseCodexPlugins("[]")).toBeNull();
    expect(parseCodexPlugins("not json")).toBeNull();
    expect(parseCodexPlugins("")).toBeNull();
  });
  test("parseHermesPlugins reads the array, status enabled only", () => {
    const j = JSON.stringify([{ name: "superpowers", status: "enabled" }, { name: "obra/other", status: "disabled" }, { status: "enabled" }]);
    expect(parseHermesPlugins(j)).toEqual([
      { name: "superpowers", enabled: true },
      { name: "other", enabled: false },
    ]);
    expect(parseHermesPlugins('{"installed":[]}')).toBeNull();
    expect(parseHermesPlugins("usage: hermes plugins")).toBeNull();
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
  // a download tool, so tool:download is ok; a test that wants it gone removes sb.bin/curl
  sb.fakeBun("curl", "");
  // only git and bash of the host: no real codex, hermes, curl or wget can be found
  const tools = join(sb.root, "tools");
  mkdirSync(tools, { recursive: true });
  for (const t of ["git", "bash"]) {
    const p = Bun.which(t);
    if (p) symlinkSync(p, join(tools, t));
  }
  setup?.(sb);
  let out = "";
  let err = "";
  const env = { ...sb.env({ PATH: `${sb.bin}:${tools}`, ...extra }) };
  const code = await doctor(env, { out: (t) => (out += t), err: (t) => (err += t) }, { root });
  const lines = new Map(out.split("\n").filter(Boolean).map((l) => [l.split("\t")[0]!, l.split("\t").slice(1)] as const));
  return { code, out, err, lines };
}

const MARKETS = "Configured marketplaces:\n\n  ❯ getty\n    Source: GitHub (x/getty)\n\n";

describe("doctor", () => {
  test.skipIf(!posix)("a machine with everything is exit 0 and every line has three columns", async () => {
    const r = await run(GOOD, MARKETS, {}, (sb) => sb.fakeBun("skilletor", 'console.log("1.2.3")'));
    expect(r.code).toBe(0);
    expect(r.out.split("\n").filter(Boolean).every((l) => l.split("\t").length === 3)).toBe(true);
    expect(r.lines.get("claude")?.[0]).toBe("ok");
    expect(r.lines.get("runtime:skilletor")?.[0]).toBe("ok");
    expect(r.lines.get("marketplace:getty")?.[0]).toBe("ok");
    expect(r.lines.get("plugin:skilletor")).toEqual(["ok", "skilletor is installed and enabled"]);
    expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled"]);
    expect(r.lines.get("plugin:superpowers:codex")?.[0]).toBe("info");
    expect(r.lines.get("plugin:superpowers:hermes")?.[0]).toBe("info");
  });

  test.skipIf(!posix)("a required plugin and marketplace missing is exit 1, with the advice", async () => {
    const r = await run(blocks(), "Configured marketplaces:\n\n");
    expect(r.code).toBe(1);
    expect(r.lines.get("marketplace:getty")?.[1]).toContain("claude plugin marketplace add Getty/marketplace");
    expect(r.lines.get("plugin:skilletor")?.[1]).toBe("skilletor is not installed; run: claude plugin install skilletor@getty");
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("missing");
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
    expect(r.lines.get("plugin:superpowers")?.[1]).toBe("could not ask claude, so this required line is not counted as missing; run the check again");
  });

  test.skipIf(!posix)("claude not found is exit 1", async () => {
    const r = await run("", "", { ACK_CLAUDE_BIN: "/nonexistent/claude" });
    expect(r.code).toBe(1);
    expect(r.lines.get("claude")?.[0]).toBe("missing");
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("info");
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

describe("doctor: superpowers is required", () => {
  const sk = (sb: Sandbox) => sb.fakeBun("skilletor", 'console.log("1")');
  const claudeOnly = (plugins: string) => run(plugins, MARKETS, {}, sk);

  test.skipIf(!posix)("not installed in Claude Code is missing, exit 1, with the install command", async () => {
    const r = await claudeOnly(blocks(["skilletor@getty", "user", "✔ enabled"]));
    expect(r.code).toBe(1);
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("missing");
    expect(r.lines.get("plugin:superpowers")?.[1]).toEndWith(`run: ${SP_INSTALL}`);
    expect(r.lines.get("plugin:skilletor")?.[0]).toBe("ok");
  });
  test.skipIf(!posix)("any marketplace's superpowers counts, a longer name does not", async () => {
    let r = await claudeOnly(blocks(["skilletor@getty", "user", "✔ enabled"], ["superpowers@superpowers-marketplace", "user", "✔ enabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("ok");
    r = await claudeOnly(blocks(["skilletor@getty", "user", "✔ enabled"], ["superpowers-extra@x", "user", "✔ enabled"]));
    expect(r.code).toBe(1);
  });
  test.skipIf(!posix)("disabled is a warning, a project scope only is ok with a note", async () => {
    let r = await claudeOnly(blocks(["skilletor@getty", "user", "✔ enabled"], ["superpowers@claude-plugins-official", "user", "✘ disabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual(["warn", "superpowers is installed but disabled, and the kit does not load while it is disabled; run: claude plugin enable superpowers"]);
    r = await claudeOnly(blocks(["skilletor@getty", "user", "✔ enabled"], ["superpowers@claude-plugins-official", "project", "✔ enabled"]));
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("ok");
    expect(r.lines.get("plugin:superpowers")?.[1]).toContain("only in a project scope");
  });

  const codexList = (installed: unknown[]) => `process.stdout.write(${JSON.stringify(JSON.stringify({ installed, available: [] }))})`;
  const fakeCodex = (body: string) => (sb: Sandbox) => {
    sk(sb);
    sb.fakeBun("codex", `const a = process.argv.slice(2).join(" ");\nif (a === "plugin list --json") { ${body} } else process.exit(3);`);
  };
  test.skipIf(!posix)("Codex: installed and enabled is ok", async () => {
    const r = await run(GOOD, MARKETS, {}, fakeCodex(codexList([{ pluginId: "superpowers@openai-curated-remote", name: "superpowers", enabled: true }])));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:codex")).toEqual(["ok", "superpowers is installed and enabled"]);
  });
  test.skipIf(!posix)("Codex: missing is a loud warning with the install command, exit 0; the Claude line stays ok", async () => {
    const r = await run(GOOD, MARKETS, {}, fakeCodex(codexList([{ pluginId: "briefing@getty", name: "briefing", enabled: true }])));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:codex")?.[0]).toBe("warn");
    expect(r.lines.get("plugin:superpowers:codex")?.[1]).toContain("without it the brainstorming runs much worse in codex");
    expect(r.lines.get("plugin:superpowers:codex")?.[1]).toContain("run: codex plugin add superpowers@openai-curated-remote");
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("ok");
  });
  test.skipIf(!posix)("Codex: installed but not enabled is a warning", async () => {
    const r = await run(GOOD, MARKETS, {}, fakeCodex(codexList([{ pluginId: "superpowers@openai-curated-remote", name: "superpowers", enabled: false }])));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:codex")?.[0]).toBe("warn");
  });
  test.skipIf(!posix)("Codex: not installed at all is info, no error", async () => {
    const r = await run(GOOD, MARKETS, {}, sk);
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:codex")).toEqual(["info", "codex is not installed, so superpowers is not checked for it"]);
  });
  test.skipIf(!posix)("Codex: a failing or garbled answer is not checkable, no error", async () => {
    for (const body of ['console.error("boom"); process.exit(1);', 'process.stdout.write("this is not json");', 'process.stdout.write("[]");']) {
      const r = await run(GOOD, MARKETS, {}, fakeCodex(body));
      expect(r.code).toBe(0);
      expect(r.lines.get("plugin:superpowers:codex")).toEqual(["warn", "could not ask codex; run the check again"]);
    }
  });

  // hermes is not installed on the host that wrote this: the answers are fakes of the shape read in its source
  const fakeHermes = (body: string) => (sb: Sandbox) => {
    sk(sb);
    sb.fakeBun("hermes", `const a = process.argv.slice(2).join(" ");\nif (a === "plugins list --json") { ${body} } else process.exit(3);`);
  };
  const hermesList = (list: unknown[]) => `process.stdout.write(${JSON.stringify(JSON.stringify(list))})`;
  test.skipIf(!posix)("Hermes: enabled is ok", async () => {
    const r = await run(GOOD, MARKETS, {}, fakeHermes(hermesList([{ name: "superpowers", status: "enabled", version: "7.0.2" }])));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:hermes")).toEqual(["ok", "superpowers is installed and enabled"]);
  });
  test.skipIf(!posix)("Hermes: missing is a loud warning with the install command, exit 0", async () => {
    const r = await run(GOOD, MARKETS, {}, fakeHermes(hermesList([{ name: "other", status: "enabled" }])));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:hermes")?.[0]).toBe("warn");
    expect(r.lines.get("plugin:superpowers:hermes")?.[1]).toContain("without it the brainstorming runs much worse in hermes");
    expect(r.lines.get("plugin:superpowers:hermes")?.[1]).toEndWith("run: hermes plugins install obra/superpowers --enable");
  });
  test.skipIf(!posix)("Hermes: present but not enabled is a warning; not installed is info; a bad answer is not checkable", async () => {
    let r = await run(GOOD, MARKETS, {}, fakeHermes(hermesList([{ name: "superpowers", status: "disabled" }])));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:hermes")?.[0]).toBe("warn");
    r = await run(GOOD, MARKETS, {}, sk);
    expect(r.lines.get("plugin:superpowers:hermes")?.[0]).toBe("info");
    r = await run(GOOD, MARKETS, {}, fakeHermes('process.stdout.write("usage: hermes plugins list"); process.exit(2);'));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers:hermes")?.[1]).toContain("could not ask hermes");
  });
  test.skipIf(!posix)("every line stays three columns with all harnesses present", async () => {
    const r = await run(GOOD, MARKETS, {}, (sb) => {
      fakeCodex(codexList([]))(sb);
      fakeHermes(hermesList([]))(sb);
    });
    expect(r.code).toBe(0);
    expect(r.out.split("\n").filter(Boolean).every((l) => l.split("\t").length === 3)).toBe(true);
  });
});

describe("doctor: tool:download", () => {
  const sk = (sb: Sandbox) => sb.fakeBun("skilletor", 'console.log("1")');
  const noCurl = (sb: Sandbox) => {
    sk(sb);
    rmSync(join(sb.bin, "curl"));
  };
  const withSlot = (sb: Sandbox) => {
    const pin = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).gettyBun.bunVersion as string;
    sb.write(`home dir/.getty/runtimes/bun/${pin}/linux-x64/bin/bun`, "#!/bin/sh\n", 0o755);
  };
  test.skipIf(!posix)("curl is ok", async () => {
    const r = await run(GOOD, MARKETS, {}, sk);
    expect(r.code).toBe(0);
    expect(r.lines.get("tool:download")?.[0]).toBe("ok");
    expect(r.lines.has("tool:curl")).toBe(false);
  });
  test.skipIf(!posix)("wget alone is ok", async () => {
    const r = await run(GOOD, MARKETS, {}, (sb) => {
      noCurl(sb);
      sb.fakeBun("wget", "");
    });
    expect(r.lines.get("tool:download")?.[0]).toBe("ok");
    expect(r.lines.get("tool:download")?.[1]).toEndWith("/wget");
  });
  test.skipIf(!posix)("neither, and Bun not installed: an error that turns the exit code", async () => {
    const r = await run(GOOD, MARKETS, {}, noCurl);
    expect(r.lines.get("tool:download")?.[0]).toBe("missing");
    expect(r.lines.get("tool:download")?.[1]).toContain("Bun cannot be downloaded");
    expect(r.code).toBe(1);
  });
  test.skipIf(!posix)("neither, but Bun is installed: a hint only, exit 0", async () => {
    const r = await run(GOOD, MARKETS, {}, (sb) => {
      noCurl(sb);
      withSlot(sb);
    });
    expect(r.lines.get("tool:download")?.[0]).toBe("warn");
    expect(r.lines.get("tool:download")?.[1]).toContain("Bun is installed");
    expect(r.code).toBe(0);
  });
  test("bunSlotPresent reads the pin and GETTY_HOME", () => {
    const sb = new Sandbox();
    sandboxes.push(sb);
    sb.write("p/package.json", JSON.stringify({ gettyBun: { bunVersion: "9.9.9" } }));
    const env = { HOME: sb.home, GETTY_HOME: join(sb.root, "gh") };
    expect(bunSlotPresent(join(sb.root, "p"), env)).toBe(false);
    sb.write("gh/runtimes/bun/1.0.0/linux-x64/bin/bun", "x");
    expect(bunSlotPresent(join(sb.root, "p"), env)).toBe(false);
    sb.write(`gh/runtimes/bun/9.9.9/${process.platform === "win32" ? "windows-x64" : "linux-x64"}/bin/${process.platform === "win32" ? "bun.exe" : "bun"}`, "x");
    expect(bunSlotPresent(join(sb.root, "p"), env)).toBe(true);
    expect(bunSlotPresent(join(sb.root, "no-package"), env)).toBe(true);
  });
});
