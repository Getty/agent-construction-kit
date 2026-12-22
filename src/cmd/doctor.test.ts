import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { doctor, missingProgram, parseCodexPlugins, parseHermesPlugins, parsePlugins, pluginState, readTabs, urlHost } from "./doctor.ts";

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
if (a === "plugin list --json" && fs.existsSync(h + "/plugins.json")) process.stdout.write(fs.readFileSync(h + "/plugins.json"));
if (a === "plugin list") process.stdout.write(fs.readFileSync(h + "/plugins.txt"));
if (a === "plugin marketplace list") {
  if (fs.existsSync(h + "/markets-fails")) { console.error("boom"); process.exit(1); }
  process.stdout.write(fs.readFileSync(h + "/marketplaces.txt"));
}
`;

async function run(plugins: string, markets: string, extra: Record<string, string> = {}, setup?: (sb: Sandbox) => void, args: string[] = [], late?: (sb: Sandbox) => Record<string, string>) {
  const sb = new Sandbox();
  sandboxes.push(sb);
  sb.fakeBun("claude", CLAUDE);
  sb.write("home dir/plugins.txt", plugins);
  sb.write("home dir/marketplaces.txt", markets);
  // only git and bash of the host: no real codex or hermes can be found
  const tools = join(sb.root, "tools");
  mkdirSync(tools, { recursive: true });
  for (const t of ["git", "bash"]) {
    const p = Bun.which(t);
    if (p) symlinkSync(p, join(tools, t));
  }
  setup?.(sb);
  let out = "";
  let err = "";
  const env = { ...sb.env({ PATH: `${sb.bin}:${tools}`, ...extra, ...late?.(sb) }) };
  const code = await doctor(env, { out: (t) => (out += t), err: (t) => (err += t) }, { root, args });
  const lines = new Map(out.split("\n").filter(Boolean).map((l) => [l.split("\t")[0]!, l.split("\t").slice(1)] as const));
  return { code, out, err, lines, sb };
}

const MARKETS = "Configured marketplaces:\n\n  ❯ getty\n    Source: GitHub (x/getty)\n\n";
const MARKETS_CPO = `${MARKETS}  ❯ claude-plugins-official\n    Source: GitHub (anthropics/claude-plugins-official)\n\n`;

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
    expect(r.lines.get("marketplace:getty")?.[1]).toContain("claude plugin marketplace add https://github.com/Getty/marketplace.git");
    expect(r.lines.get("plugin:skilletor")?.[1]).toBe("skilletor is not installed; run: claude plugin install skilletor@getty");
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("missing");
    expect(r.lines.get("runtime:skilletor")?.[1]).toContain("Install the plugin with: claude plugin install skilletor@getty, then run /reload-plugins.");
  });

  test.skipIf(!posix)("the marketplace getty counts, a longer name does not", async () => {
    const sk = (sb: Sandbox) => sb.fakeBun("skilletor", 'console.log("1.2.3")');
    let r = await run(GOOD, MARKETS, {}, sk);
    expect(r.code).toBe(0);
    expect(r.lines.get("marketplace:getty")).toEqual(["ok", "marketplace getty is configured"]);
    r = await run(GOOD, MARKETS.replaceAll("getty", "getty-mirror"), {}, sk);
    expect(r.code).toBe(1);
    expect(r.lines.get("marketplace:getty")?.[0]).toBe("missing");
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

  test.skipIf(!posix)("c132: an exported GIT_DIR does not steer the repo line", async () => {
    const r = await run(GOOD, MARKETS, {}, undefined, [], (sb) => {
      const other = join(sb.root, "other");
      const git = (...a: string[]) => expect(Bun.spawnSync(["git", ...a], { env: sb.env({ PATH: process.env["PATH"] }) as Record<string, string> }).exitCode).toBe(0);
      git("init", "-q", other);
      git("-C", other, "remote", "add", "elsewhere", "https://other.example/x.git");
      return { GIT_DIR: join(other, ".git") };
    });
    const plain = await run(GOOD, MARKETS);
    expect(plain.lines.get("repo")).toBeDefined();
    expect(r.lines.get("repo")).toEqual(plain.lines.get("repo")!);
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

describe("doctor: superpowers is required for a team", () => {
  const sk = (sb: Sandbox) => sb.fakeBun("skilletor", 'console.log("1")');
  const claudeOnly = (plugins: string) => run(plugins, MARKETS, {}, sk);

  const SK = ["skilletor@getty", "user", "✔ enabled"] as [string, string, string];
  const NEEDS = "and /agent-setup needs it to build a team and to brainstorm.";
  const ADD = "claude plugin marketplace add https://github.com/anthropics/claude-plugins-official.git";
  test.skipIf(!posix)("not installed, its marketplace configured: missing, exit 1, the install command only", async () => {
    const r = await run(blocks(SK), MARKETS_CPO, {}, sk);
    expect(r.code).toBe(1);
    expect(r.lines.get("plugin:superpowers")).toEqual(["missing", `superpowers is not installed, ${NEEDS} To install it, run: ${SP_INSTALL}`]);
    expect(r.lines.get("plugin:skilletor")?.[0]).toBe("ok");
  });
  test.skipIf(!posix)("not installed, its marketplace not configured: the add step with the https address first", async () => {
    const r = await claudeOnly(blocks(SK));
    expect(r.code).toBe(1);
    expect(r.lines.get("plugin:superpowers")).toEqual(["missing", `superpowers is not installed, ${NEEDS} Add its marketplace with ${ADD}, then run: ${SP_INSTALL}`]);
  });
  test.skipIf(!posix)("not installed, the marketplaces not readable: the add step is conditional", async () => {
    const r = await run(blocks(SK), MARKETS_CPO, {}, (sb) => {
      sk(sb);
      sb.write("home dir/markets-fails", "");
    });
    expect(r.code).toBe(1);
    expect(r.lines.get("plugin:superpowers")).toEqual(["missing", `superpowers is not installed, ${NEEDS} If the marketplace claude-plugins-official is missing, first run ${ADD}, then run: ${SP_INSTALL}`]);
  });
  test.skipIf(!posix)("no missing text names the short owner/repo form", async () => {
    for (const m of [MARKETS, MARKETS_CPO]) {
      const r = await run(blocks(SK), m, {}, (sb) => {
        sk(sb);
        if (m === MARKETS) sb.write("home dir/markets-fails", "");
      });
      expect(r.lines.get("plugin:superpowers")?.[0]).toBe("missing");
      expect(r.out).not.toMatch(/marketplace add anthropics\//);
    }
  });
  test.skipIf(!posix)("one from claude-plugins-official is ok", async () => {
    const r = await claudeOnly(blocks(SK, ["superpowers@claude-plugins-official", "user", "✔ enabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled"]);
  });
  test.skipIf(!posix)("one under the old name anthropic-plugin-directory is ok, not an error", async () => {
    const r = await claudeOnly(blocks(SK, ["superpowers@anthropic-plugin-directory", "user", "✔ enabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled"]);
  });
  test.skipIf(!posix)("any marketplace's superpowers counts, a longer name does not", async () => {
    let r = await claudeOnly(blocks(SK, ["superpowers@superpowers-marketplace", "user", "✔ enabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("ok");
    r = await claudeOnly(blocks(SK, ["superpowers-extra@x", "user", "✔ enabled"]));
    expect(r.code).toBe(1);
  });
  test.skipIf(!posix)("two enabled from different marketplaces: a warning naming both, disable one", async () => {
    const r = await claudeOnly(blocks(SK, ["superpowers@anthropic-plugin-directory", "user", "✔ enabled"], ["superpowers@claude-plugins-official", "user", "✔ enabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual([
      "warn",
      "superpowers is enabled from 2 marketplaces at once, as superpowers@anthropic-plugin-directory and superpowers@claude-plugins-official. Keep one and disable the other; run: claude plugin disable superpowers@anthropic-plugin-directory",
    ]);
  });
  test.skipIf(!posix)("two enabled in different scopes: keep the user-scope one, disable the narrower one in its scope", async () => {
    const r = await claudeOnly(blocks(SK, ["superpowers@anthropic-plugin-directory", "user", "✔ enabled"], ["superpowers@claude-plugins-official", "project", "✔ enabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual([
      "warn",
      "superpowers is enabled from 2 marketplaces at once, as superpowers@anthropic-plugin-directory and superpowers@claude-plugins-official. Keep one and disable the other; run: claude plugin disable superpowers@claude-plugins-official --scope project",
    ]);
  });
  test.skipIf(!posix)("two enabled, a local one and a project one: the local one goes, in its scope", async () => {
    const r = await claudeOnly(blocks(SK, ["superpowers@claude-plugins-official", "local", "✔ enabled"], ["superpowers@anthropic-plugin-directory", "project", "✔ enabled"]));
    expect(r.lines.get("plugin:superpowers")?.[1]).toEndWith("run: claude plugin disable superpowers@claude-plugins-official --scope local");
  });
  test.skipIf(!posix)("c72: equally wide, the dropped one enabled in two scopes: one disable per enabled scope", async () => {
    const r = await claudeOnly(
      blocks(SK, ["superpowers@anthropic-plugin-directory", "user", "✔ enabled"], ["superpowers@anthropic-plugin-directory", "project", "✔ enabled"], ["superpowers@claude-plugins-official", "user", "✔ enabled"]),
    );
    const text = r.lines.get("plugin:superpowers")?.[1] ?? "";
    const cmds = (text.split("run: ")[1] ?? "").split(", then ").sort();
    expect(cmds).toEqual([
      "claude plugin disable superpowers@anthropic-plugin-directory --scope project",
      "claude plugin disable superpowers@anthropic-plugin-directory --scope user",
    ]);
  });
  test.skipIf(!posix)("the same id enabled in two scopes is one, not two", async () => {
    const r = await claudeOnly(blocks(SK, ["superpowers@claude-plugins-official", "user", "✔ enabled"], ["superpowers@claude-plugins-official", "project", "✔ enabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled"]);
  });
  test.skipIf(!posix)("a second one that is disabled is not two", async () => {
    const r = await claudeOnly(blocks(SK, ["superpowers@claude-plugins-official", "user", "✔ enabled"], ["superpowers@anthropic-plugin-directory", "user", "✘ disabled"]));
    expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled"]);
  });
  test.skipIf(!posix)("disabled is a warning with the enable line for the installed id; a project scope only is ok with a note", async () => {
    let r = await claudeOnly(blocks(SK, ["superpowers@anthropic-plugin-directory", "user", "✘ disabled"]));
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual(["warn", `superpowers is installed but disabled, ${NEEDS} To enable it, run: claude plugin enable superpowers@anthropic-plugin-directory`]);
    r = await claudeOnly(blocks(SK, ["superpowers@claude-plugins-official", "project", "✔ enabled"]));
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("ok");
    expect(r.lines.get("plugin:superpowers")?.[1]).toContain("only in a project scope");
  });

  // c132: `claude plugin list` shows the project rows of every project; its --json names the project
  const listed = (rows: [string, string, boolean, Record<string, unknown>?][]) =>
    run(blocks(SK, ...rows.map(([id, scope, on]) => [id, scope, on ? "✔ enabled" : "✘ disabled"] as [string, string, string])), MARKETS_CPO, {}, (sb) => {
      sk(sb);
      const at = (more?: Record<string, unknown>) => (more?.["projectPath"] === "OTHER" ? { ...more, projectPath: sb.home } : more);
      sb.write("home dir/plugins.json", JSON.stringify(rows.map(([id, scope, enabled, more]) => ({ id, scope, enabled, ...at(more) }))));
    });
  const CPO = "superpowers@claude-plugins-official";
  const APD = "superpowers@anthropic-plugin-directory";
  test.skipIf(!posix)("c132: a row of another project is no second marketplace", async () => {
    const r = await listed([[APD, "project", false, { projectPath: "OTHER", projectEnabled: false }], [CPO, "user", true]]);
    expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled"]);
  });
  test.skipIf(!posix)("c132: superpowers in another project only is missing here", async () => {
    const r = await listed([[CPO, "project", false, { projectPath: "OTHER", projectEnabled: false }]]);
    expect(r.code).toBe(1);
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("missing");
  });
  // `enabled` and `projectEnabled` hold for the folder asked from, not for the row's project
  test.skipIf(!posix)("c132: a row of another project that the user's settings enable here counts, and not as this project's", async () => {
    const foreign = { projectPath: "OTHER", projectEnabled: false };
    let r = await listed([[CPO, "project", true, foreign]]);
    expect(r.code).toBe(0);
    expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled"]);
    // a second marketplace that way: the command names no scope of a project that is not here
    r = await listed([[APD, "project", true, foreign], [CPO, "user", true]]);
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("warn");
    expect(r.lines.get("plugin:superpowers")?.[1]).toEndWith(`run: claude plugin disable ${APD}`);
  });
  test.skipIf(!posix)("c132: this project's row counts: its folder, a folder above, or enabled by this project's settings", async () => {
    for (const more of [{ projectPath: process.cwd() }, { projectPath: join(process.cwd(), "..") }, { projectPath: "OTHER", projectEnabled: true }]) {
      const r = await listed([[CPO, "project", true, more]]);
      expect(r.code).toBe(0);
      expect(r.lines.get("plugin:superpowers")).toEqual(["ok", "superpowers is installed and enabled, but only in this project's scope"]);
    }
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

  // c127: `ack-doctor --setup` is for /agent-setup, which never repairs another host. The fakes write a
  // marker file when they run, so "not asked at all" is checked, not only "not printed".
  const markerFakes = (sb: Sandbox) => {
    sk(sb);
    const mark = (n: string) => `require("node:fs").writeFileSync(process.env.HOME + "/${n}-called", "x");\n`;
    sb.fakeBun("codex", mark("codex") + codexList([{ pluginId: "briefing@getty", name: "briefing", enabled: true }]));
    sb.fakeBun("hermes", mark("hermes") + hermesList([{ name: "other", status: "enabled" }]));
  };
  test.skipIf(!posix)("--setup: no codex and no hermes line, though both are installed and report superpowers missing", async () => {
    const r = await run(GOOD, MARKETS, {}, markerFakes, ["--setup"]);
    expect(r.code).toBe(0);
    expect(r.out).not.toContain("plugin:superpowers:codex");
    expect(r.out).not.toContain("plugin:superpowers:hermes");
    expect(r.lines.has("plugin:superpowers:codex")).toBe(false);
    expect(r.lines.has("plugin:superpowers:hermes")).toBe(false);
    expect(r.lines.get("plugin:superpowers")?.[0]).toBe("ok");
  });
  test.skipIf(!posix)("--setup: codex and hermes are not run at all", async () => {
    const r = await run(GOOD, MARKETS, {}, markerFakes, ["--setup"]);
    expect(existsSync(join(r.sb.home, "codex-called"))).toBe(false);
    expect(existsSync(join(r.sb.home, "hermes-called"))).toBe(false);
  });
  test.skipIf(!posix)("without --setup the fakes are asked and both lines keep their run: command", async () => {
    const r = await run(GOOD, MARKETS, {}, markerFakes);
    expect(existsSync(join(r.sb.home, "codex-called"))).toBe(true);
    expect(existsSync(join(r.sb.home, "hermes-called"))).toBe(true);
    expect(r.lines.get("plugin:superpowers:codex")?.[0]).toBe("warn");
    expect(r.lines.get("plugin:superpowers:codex")?.[1]).toContain("run: codex plugin add superpowers@openai-curated-remote");
    expect(r.lines.get("plugin:superpowers:hermes")?.[0]).toBe("warn");
    expect(r.lines.get("plugin:superpowers:hermes")?.[1]).toEndWith("run: hermes plugins install obra/superpowers --enable");
  });
  test.skipIf(!posix)("--setup changes nothing else: same other lines, same exit code (0 and 1)", async () => {
    for (const [plugins, code] of [[GOOD, 0], [blocks(["skilletor@getty", "user", "✔ enabled"]), 1]] as const) {
      const plain = await run(plugins, MARKETS, {}, markerFakes);
      const setup = await run(plugins, MARKETS, {}, markerFakes, ["--setup"]);
      expect(plain.code).toBe(code);
      expect(setup.code).toBe(code);
      // each run has its own sandbox folder: compare the lines with it written out
      const rest = (r: { lines: Map<string, string[]>; sb: Sandbox }) =>
        [...r.lines].filter(([k]) => k !== "plugin:superpowers:codex" && k !== "plugin:superpowers:hermes").map(([k, v]) => [k, v.map((x) => x.replaceAll(r.sb.root, "<sb>"))]);
      expect(rest(setup)).toEqual(rest(plain));
    }
  });
  test.skipIf(!posix)("an unknown option is a usage error: exit 2, a message on stderr, no lines, nothing asked", async () => {
    for (const args of [["--bogus"], ["--setup", "--bogus"], ["setup"]]) {
      const r = await run(GOOD, MARKETS, {}, markerFakes, args);
      expect(r.code).toBe(2);
      expect(r.out).toBe("");
      expect(r.err).toMatch(/^ack-doctor: /);
      expect(r.err).toContain(args.find((a) => a !== "--setup")!);
      expect(existsSync(join(r.sb.home, "codex-called"))).toBe(false);
    }
  });
});
