import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { ACK_CLEAR_VARS, ACK_KNOWN_KEYS, exportName, loadProvider, providerNames } from "../lib/index.ts";
import { Sandbox } from "../lib/testlib.ts";
import { maskKey, modelIds, runWrappers } from "./wrappers.ts";
import { repoRoot, runIn } from "./testcmd.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const bindir = () => join(sb.home, ".local", "bin");
const conf = (p = "") => join(sb.home, ".config/agent-construction-kit", p);
const env = (extra = {}) => sb.env({ OSTYPE: "linux-gnu", SHELL: "/bin/bash", ...extra });
const aw = (argv: string[], extra = {}) => runIn(runWrappers, argv, env(extra));

/** The starter template of SETUP-PROVIDER.md step 3 for bash or cmd, read from the guide itself. */
function template(lang: "bash" | "bat"): string {
  const guide = readFileSync(join(repoRoot, "SETUP-PROVIDER.md"), "utf8");
  const m = new RegExp(`^\`\`\`${lang}\n([\\s\\S]*?)^\`\`\``, "m").exec(guide);
  if (m === null) throw new Error(`SETUP-PROVIDER.md has no ${lang} block`);
  return m[1]!;
}
/** The guide's rule: <...> from the definition, a line whose definition line is missing left out, the empty key only with API_KEY_EMPTY=1. */
function render(lang: "bash" | "bat", name: string): string {
  const prov = loadProvider(name, join(repoRoot, "share"), env());
  const out: string[] = [];
  for (const line of template(lang).split("\n")) {
    if (lang === "bash" && line === "export ANTHROPIC_API_KEY=''" && prov.get("API_KEY_EMPTY") !== "1") continue;
    let missing = false;
    const filled = line.replace(/<([A-Za-z_]+)>/g, (_, k: string) => {
      if (k === "name") return name;
      const v = prov.get(k);
      if (v === "") missing = true;
      return v;
    });
    if (!missing) out.push(filled);
  }
  return out.join(lang === "bat" ? "\r\n" : "\n");
}

beforeEach(() => {
  for (const d of [bindir(), conf(), join(sb.home, ".local/share"), join(sb.home, ".local/state")]) rmSync(d, { recursive: true, force: true });
  sb.fakeBun("claude", "console.log('claude')");
});

describe("maskKey", () => {
  const key = "sk-live-ABCDEFGH12345678ijklmnop";
  test("the whole key and every run of 8 or more characters of it go", () => {
    for (const shown of [key, key.slice(0, 20), key.slice(5, 17), key.slice(-9)]) {
      const line = maskKey(`server: bad credential ${shown}, try again`, key);
      for (let i = 0; i < key.length - 7; i++) expect(line).not.toContain(key.slice(i, i + 8));
      expect(line).toContain("server: bad credential ***");
      expect(line).toContain(", try again");
    }
    expect(maskKey("server: the word sk-live is fine", key)).toBe("server: the word sk-live is fine");
    expect(maskKey("nothing to mask", "")).toBe("nothing to mask");
  });
});

describe("modelIds", () => {
  test("ids that open an object, a permission array ignored, an error object refused", () => {
    expect(modelIds('{"data":[{"id":"a","permission":[{"id":"p1"}]},{"id":"b"}]}')).toEqual(["a", "b"]);
    expect(modelIds('{"data":[{"id":"a"}],"error":{"x":1}}')).toBeNull();
    expect(modelIds('{"models":[]}')).toBeNull();
    expect(modelIds('{"data":[]}')).toBeNull();
    expect(modelIds('{ "data" :\n[ {"name":"x", "id" : "z"} ]}')).toEqual(["z"]);
  });
});

describe("ack-wrappers", () => {
  test("usage errors are exit 2 with two lines", async () => {
    for (const argv of [[], ["bogus"], ["install"], ["install", "no way"], ["install", "danger"], ["install", "danger", "--permissions", "skip"], ["install", "minimax", "--frob", "x"], ["install", "minimax", "--dir"], ["dir", "x"]]) {
      const r = await aw(argv);
      expect(r.code).toBe(2);
      expect(r.err.trim().split("\n").length).toBeGreaterThanOrEqual(1);
      expect(r.err).toContain("ack-wrappers: ");
    }
  });

  test("help prints the header comment of bin/ack-wrappers", async () => {
    const r = await aw(["--help"]);
    expect(r.code).toBe(0);
    expect(r.out).toContain("ack-wrappers list [--dir DIR]\n");
    expect(r.out).toContain("Exit codes: 0 ok, 1 test found a problem");
  });

  test.skipIf(!posix)("install writes the wrapper, copies share/, the starter and the bundle; uninstall removes it", async () => {
    const r = await aw(["install", "minimax", "--permissions", "skip"]);
    expect(r.code).toBe(0);
    const wrapper = join(bindir(), "claude_with_minimax");
    expect(r.out.split("\n")[0]).toBe(`wrapper\tinstalled\tminimax\t${wrapper}`);
    const lines = readFileSync(wrapper, "utf8").split("\n");
    expect(lines[0]).toBe("#!/usr/bin/env bash");
    expect(lines[1]).toBe("# agent-construction-kit wrapper v1 provider=minimax permissions=skip");
    const data = join(sb.home, ".local/share/agent-construction-kit");
    expect(lines[2]).toBe(`exec "${data}/claude-with" --provider minimax --permissions skip -- "$@"`);
    expect(statSync(wrapper).mode & 0o777).toBe(0o755);
    expect(r.out).toContain(`path\tmissing\t${bindir()}\n`);
    for (const f of ["claude-with", "lib.sh", "providers/minimax.conf", "bootstrap/getty-bun.sh", "bootstrap/getty-bun.ps1", "dist/ack.js", ".ack-data", ".ack-sum"]) {
      expect(existsSync(join(data, f))).toBe(true);
    }
    expect(statSync(join(data, "claude-with")).mode & 0o111).not.toBe(0);
    expect(statSync(join(data, "bootstrap/getty-bun.sh")).mode & 0o111).not.toBe(0);
    expect(statSync(join(data, "lib.sh")).mode & 0o111).toBe(0);
    expect(existsSync(`${data}.lock`)).toBe(false);
    const again = await aw(["install", "minimax", "--permissions", "skip"]);
    expect(again.out.split("\n")[0]).toBe(`wrapper\tupdated\tminimax\t${wrapper}`);
    const list = await aw(["list"]);
    expect(list.out).toContain(`minimax\tinstalled\tskip\t${wrapper}\t`);
    expect(list.out).not.toContain("danger");
    const gone = await aw(["uninstall", "minimax"]);
    expect(gone.out).toBe(`wrapper\tremoved\tminimax\t${wrapper}\n`);
    expect((await aw(["uninstall", "minimax"])).out).toBe(`wrapper\tabsent\tminimax\t${wrapper}\n`);
  });

  // claude_with_danger is not offered any more (Getty, 2026-12-06); one the kit made earlier
  // still shows in list and goes with uninstall, so it can be got rid of.
  test("install danger is refused like an unknown name (exit 2), nothing is written", async () => {
    const r = await aw(["install", "danger"]);
    expect(r.code).toBe(2);
    expect(r.out).toBe("");
    expect(r.err).toContain("ack-wrappers: 'danger' is not offered any more.\n");
    expect(existsSync(join(bindir(), "claude_with_danger"))).toBe(false);
    expect((await aw(["list"])).out).not.toContain("danger");
    expect((await aw(["test", "danger"])).code).toBe(2);
  });
  test.skipIf(!posix)("a claude_with_danger the kit made earlier is listed and uninstalled", async () => {
    mkdirSync(bindir(), { recursive: true });
    const old = join(bindir(), "claude_with_danger");
    writeFileSync(old, '#!/usr/bin/env bash\n# agent-construction-kit wrapper v1 provider=none permissions=skip\nexec "/x/claude-with" --permissions skip -- "$@"\n');
    const list = await aw(["list"]);
    expect(list.code).toBe(0);
    expect(list.out.split("\n").filter((l) => l.startsWith("danger\t"))).toEqual([`danger\tinstalled\tskip\t${old}\tan earlier starter without a provider, no longer offered`]);
    const gone = await aw(["uninstall", "danger"]);
    expect(gone.code).toBe(0);
    expect(gone.out).toBe(`wrapper\tremoved\tdanger\t${old}\n`);
    expect(existsSync(old)).toBe(false);
  });

  test.skipIf(!posix)("a foreign file is left alone (exit 3); --replace moves it to .bak-DATE", async () => {
    mkdirSync(bindir(), { recursive: true });
    const wrapper = join(bindir(), "claude_with_kimi");
    writeFileSync(wrapper, "#!/bin/sh\necho mine KEY=sk-123\n");
    const r = await aw(["install", "kimi"]);
    expect(r.code).toBe(3);
    expect(r.out).toBe(`foreign\t${wrapper}\n`);
    expect(r.err).toMatch(/\(\d+ bytes, last changed \w{3} \d+ [\d:]+\)/);
    expect(r.err).not.toContain("sk-123");
    expect(readFileSync(wrapper, "utf8")).toContain("mine");
    const rep = await aw(["install", "kimi", "--replace"]);
    expect(rep.code).toBe(0);
    expect(rep.out).toMatch(new RegExp(`^backup\\t${wrapper}\\t${wrapper}\\.bak-\\d{4}-\\d\\d-\\d\\d\\n`));
    expect(readdirSync(bindir()).filter((n) => n.includes(".bak-"))).toHaveLength(1);
    const link = join(bindir(), "claude_with_zai");
    symlinkSync("/nowhere", link);
    const l = await aw(["install", "zai"]);
    expect(l.code).toBe(3);
    expect(l.out).toBe(`foreign\t${link}\nsymlink\t${link}\t/nowhere\n`);
    expect(lstatSync(link).isSymbolicLink()).toBe(true);
  });

  test.skipIf(!posix)("the data directory is never home, config or state, nor a foreign non-empty folder", async () => {
    for (const d of [sb.home, join(sb.home, ".config/agent-construction-kit"), "/"]) {
      expect((await aw(["install", "minimax"], { ACK_DATA_DIR: d })).code).toBe(2);
    }
    const other = join(sb.root, "other");
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, "mine.txt"), "x");
    expect((await aw(["install", "minimax"], { ACK_DATA_DIR: other })).code).toBe(2);
    expect(readdirSync(other)).toEqual(["mine.txt"]);
    expect((await aw(["install", "minimax"], { ACK_DATA_DIR: "/tmp/a/../b" })).err).toContain("contains a '..' component");
  });

  test.skipIf(!posix)("a lock whose holder is dead is taken, a live holder's never", async () => {
    const data = join(sb.home, ".local/share/agent-construction-kit");
    mkdirSync(`${data}.lock`, { recursive: true });
    writeFileSync(join(`${data}.lock`, "pid"), "2147483646\n");
    const ok = await aw(["install", "minimax"], { ACK_LOCK_WAIT: "2" });
    expect(ok.code).toBe(0);
    expect(existsSync(`${data}.lock`)).toBe(false);
    const holder = Bun.spawn(["sleep", "30"]);
    try {
      mkdirSync(`${data}.lock`, { recursive: true });
      writeFileSync(join(`${data}.lock`, "pid"), `${holder.pid}\n`);
      const r = await aw(["install", "kimi"], { ACK_LOCK_WAIT: "2" });
      expect(r.code).toBe(1);
      expect(r.err).toContain(`${data}.lock (process ${holder.pid})`);
      expect(existsSync(`${data}.lock`)).toBe(true);
      expect(existsSync(join(bindir(), "claude_with_kimi"))).toBe(false);
    } finally {
      holder.kill();
    }
  });

  test.skipIf(!posix)("path-fix writes one marked line, a second run leaves it", async () => {
    const dir = await aw(["dir"]);
    expect(dir.out).toBe(`dir\tmissing\t${bindir()}\n`);
    const fix = await aw(["path-fix"]);
    expect(fix.out).toBe(`path\tfixed\t${join(sb.home, ".bashrc")}\n`);
    expect(readFileSync(join(sb.home, ".bashrc"), "utf8")).toBe('export PATH="$HOME/.local/bin:$PATH" # agent-construction-kit\n');
    expect((await aw(["path-fix"])).out).toBe(`path\tunchanged\t${join(sb.home, ".bashrc")}\n`);
    const installed = await aw(["install", "minimax"]);
    expect(installed.out).toContain(`path\tpending\t${bindir()}\n`);
    const onPath = await aw(["dir"], { PATH: `${sb.bin}:${bindir()}` });
    expect(onPath.out).toBe(`dir\tok\t${bindir()}\n`);
  });

  test.skipIf(!posix)("new-provider writes a definition that loads; set changes it, refuses keys and typos", async () => {
    const r = await aw(["new-provider", "mylocal", "--url", "http://127.0.0.1:1234", "--model", "qwen3", "--context", "32000"]);
    expect(r.code).toBe(0);
    expect(r.out).toBe(`conf\tcreated\tmylocal\t${conf("providers/mylocal.conf")}\n`);
    const text = readFileSync(conf("providers/mylocal.conf"), "utf8");
    expect(text).toContain("PREFIX=MYLOCAL\n");
    expect(text).toContain("CONTEXT_WINDOW=32000\nMAX_CONTEXT_TOKENS=32000\nAUTOCOMPACT_PCT=70\n");
    expect(text).toContain("MAX_THINKING_TOKENS=0\n");
    expect(text).toContain("KEY_REQUIRED=0\nAUTH_TOKEN=local\n");
    expect(statSync(conf("providers/mylocal.conf")).mode & 0o777).toBe(0o600);
    const again = await aw(["new-provider", "mylocal", "--url", "http://127.0.0.1:1234", "--model", "qwen3"]);
    expect(again.code).toBe(3);
    expect(again.err).toContain("a definition named mylocal exists already; pass --replace to overwrite it");
    const set = await aw(["set", "mylocal", "BASE_URL=http://u:p@127.0.0.1:99/x", "MAX_OUTPUT_TOKENS=8000", "MODEL=qwen4"]);
    expect(set.code).toBe(0);
    expect(set.out).toBe("set\tBASE_URL\thttp://127.0.0.1:99/x\nset\tMAX_OUTPUT_TOKENS\t8000\nset\tMODEL\tqwen4\n");
    const edited = readFileSync(conf("providers/mylocal.conf"), "utf8");
    expect(edited).toContain("BASE_URL=http://u:p@127.0.0.1:99/x\n");
    expect(edited.match(/^MODEL=/gm)).toHaveLength(1);
    expect(edited.endsWith("MAX_OUTPUT_TOKENS=8000\n")).toBe(true);
    for (const bad of ["ANTHROPIC_API_KEY=x", "FROBNICATE=1", "AUTH_TOKEN=sk-ABC-123", "PROXY_PORT=99999"]) {
      expect((await aw(["set", "mylocal", bad])).code).toBe(2);
    }
    expect((await aw(["set", "mylocal", "MODEL=x #y"])).code).toBe(2);
    expect(readFileSync(conf("providers/mylocal.conf"), "utf8")).toBe(edited);
    const broken = await aw(["set", "mylocal", "OPUS_MODEL=${NOPE}"]);
    expect(broken.code).toBe(2);
    expect(broken.err).toContain("those values break the definition of 'mylocal', so nothing was changed.");
    expect(readFileSync(conf("providers/mylocal.conf"), "utf8")).toBe(edited);
    const shipped = await aw(["new-provider", "minimax", "--url", "http://x", "--model", "m"]);
    expect(shipped.code).toBe(2);
    const list = await aw(["list"]);
    expect(list.out).toContain("mylocal\tabsent\t-\t");
  });

  test.skipIf(!posix)("key-template creates a 600 file with the variable name; a keyless provider is refused", async () => {
    const r = await aw(["key-template", "minimax"]);
    expect(r.code).toBe(0);
    const f = r.out.trim();
    expect(readFileSync(f, "utf8")).toBe("MINIMAX_API_KEY=\n");
    expect(statSync(f).mode & 0o777).toBe(0o600);
    await aw(["new-provider", "local1", "--url", "http://127.0.0.1:1", "--model", "m"]);
    const none = await aw(["key-template", "local1"]);
    expect(none.code).toBe(2);
    expect(none.err).toContain("provider 'local1' needs no key file.");
  });

  test.skipIf(!posix)("test: no wrapper installed says how to install one", async () => {
    const r = await aw(["test", "minimax"]);
    expect(r.code).toBe(1);
    expect(r.out).toBe(`test\tmissing\tno wrapper installed at ${join(bindir(), "claude_with_minimax")} — run: ack-wrappers install minimax\n`);
    for (const bad of ["abc", "0", "-3", "1.5", "08"]) expect((await aw(["test", "minimax"], { ACK_TEST_TIMEOUT: bad })).code).toBe(2);
  });

  test.skipIf(!posix)("a starter from SETUP-PROVIDER.md is setup in list and test; install and uninstall keep a .bak of it", async () => {
    mkdirSync(bindir(), { recursive: true });
    const wrapper = join(bindir(), "claude_with_minimax");
    const text = render("bash", "minimax");
    writeFileSync(wrapper, text, { mode: 0o755 });
    expect((await aw(["list"])).out).toContain(`minimax\tsetup\t-\t${wrapper}\t`);
    const t = await aw(["test", "minimax"]);
    expect(t.code).toBe(1);
    expect(t.out).toBe(`test\tmissing\tthe setup starter at ${wrapper} is not the kit's yet — run: ack-wrappers install minimax\n`);
    const r = await aw(["install", "minimax"]);
    expect(r.code).toBe(0);
    const out = r.out.split("\n");
    expect(out[0]).toMatch(new RegExp(`^backup\\t${wrapper}\\t${wrapper}\\.bak-\\d{4}-\\d\\d-\\d\\d$`));
    expect(out[1]).toBe(`wrapper\tinstalled\tminimax\t${wrapper}`);
    expect(readFileSync(out[0]!.split("\t")[2]!, "utf8")).toBe(text);
    expect(readFileSync(wrapper, "utf8").split("\n")[1]).toBe("# agent-construction-kit wrapper v1 provider=minimax permissions=ask");
    expect((await aw(["list"])).out).toContain(`minimax\tinstalled\task\t${wrapper}\t`);
    // uninstall of a setup starter: the same backup, then it is gone
    writeFileSync(wrapper, text, { mode: 0o755 });
    const u = await aw(["uninstall", "minimax"]);
    expect(u.code).toBe(0);
    expect(u.out).toMatch(new RegExp(`^backup\\t${wrapper}\\t${wrapper}\\.bak-[-\\d]+\\nwrapper\\tremoved\\tminimax\\t${wrapper}\\n$`));
    expect(existsSync(wrapper)).toBe(false);
  });

  // What the kit's starter clears (clearEnv): every variable a definition can export, keys and backends.
  const kitClears = (): string[] => [...ACK_KNOWN_KEYS.map(exportName).filter((n): n is string => n !== undefined), ...ACK_CLEAR_VARS];
  // Left to the kit's starter, as SETUP-PROVIDER.md names them with their reason (review A-L2).
  const laterKeys = ["CONTEXT_WINDOW", "MAX_CONTEXT_TOKENS", "AUTOCOMPACT_PCT", "MAX_OUTPUT_TOKENS", "EFFORT_LEVEL", "MAX_TOOL_CHAR_BUDGET", "CO_AUTHORED_BY", "OPUS_MODEL_NAME", "SONNET_MODEL_NAME", "HAIKU_MODEL_NAME", "FABLE_MODEL_NAME"];
  const setupProviders = () => providerNames(join(repoRoot, "share"), env()).filter((n) => {
    const p = loadProvider(n, join(repoRoot, "share"), env());
    return p.get("BASE_URL") !== "" && p.get("KEY_VAR") !== "";
  });

  test("both starters of SETUP-PROVIDER.md clear what the kit's starter clears and set the same names", () => {
    const bash = template("bash");
    const bat = template("bat");
    const unset = [...bash.matchAll(/^unset (.+)$/gm)].flatMap((m) => m[1]!.split(" "));
    const batClear = [...bat.matchAll(/^for %%v in \(([A-Z_ ]+)\) do set "%%v="$/gm)].flatMap((m) => m[1]!.split(" "));
    const batEmpty = [...bat.matchAll(/^set "([A-Z_]+)="$/gm)].map((m) => m[1]!);
    const sorted = (a: string[]) => [...new Set(a)].sort();
    expect(sorted(unset)).toEqual(sorted(kitClears()));
    expect(unset.length).toBe(new Set(unset).size);
    expect(sorted([...batClear, ...batEmpty])).toEqual(sorted(kitClears()));
    const bashSet = sorted([...bash.matchAll(/^export ([A-Z_]+)=/gm)].map((m) => m[1]!));
    const batSet = sorted([...bat.matchAll(/^set "([A-Z_]+)=[^"]/gm)].map((m) => m[1]!));
    expect(batSet).toEqual(bashSet.filter((n) => n !== "ANTHROPIC_API_KEY"));
    // every exported name of the kit is in the templates, or named as left to the kit's starter
    const named = new Set(laterKeys.map((k) => exportName(k)!));
    for (const k of ACK_KNOWN_KEYS) {
      const n = exportName(k);
      if (n !== undefined && !named.has(n)) expect(bashSet, k).toContain(n);
    }
    // the lines left to the kit's starter are named in the guide's help file (docs/setup-provider-more.md)
    const guide = ["SETUP-PROVIDER.md", "docs/setup-provider-more.md"]
      .map((f) => readFileSync(join(repoRoot, f), "utf8")).join("\n").replace(/\s+/g, " ");
    for (const k of laterKeys.filter((k) => !k.endsWith("_MODEL_NAME"))) expect(guide, k).toContain(`\`${k}\``);
    expect(guide).toContain("the `*_MODEL_NAME` labels");
  });

  test.skipIf(!posix)("the bash starter of SETUP-PROVIDER.md sets the kit's values over a dirty terminal, and refuses to start without the key", () => {
    sb.fakeBun("claude", "console.log(JSON.stringify({ argv: process.argv.slice(2), env: process.env }))");
    const names = setupProviders();
    expect(names.length).toBeGreaterThan(9);
    for (const name of names) {
      const prov = loadProvider(name, join(repoRoot, "share"), env());
      const keyVar = prov.get("KEY_VAR");
      const text = render("bash", name);
      expect(text).not.toMatch(/<[A-Za-z_]+>/);
      expect(text.split("\n")[1]).toBe(`# agent-construction-kit setup-provider v1 provider=${name}`);
      const f = join(sb.root, `claude_with_${name}`);
      writeFileSync(f, text, { mode: 0o755 });
      // the terminal of another starter or a Bedrock setup: every name the kit clears holds a stale value
      const dirty = Object.fromEntries(kitClears().map((n) => [n, "stale"]));
      const base = { HOME: sb.home, PATH: `${sb.bin}:/usr/bin:/bin`, ...dirty, ACK_STARTER: "claude_with_other" };
      const ok = Bun.spawnSync(["bash", f, "-p", "two words"], { env: { ...base, [keyVar]: "dummy-key-123" } });
      expect(ok.exitCode).toBe(0);
      const seen = JSON.parse(ok.stdout.toString()) as { argv: string[]; env: Record<string, string> };
      expect(seen.argv).toEqual(["-p", "two words"]);
      expect(seen.env["ACK_STARTER"]).toBe(`claude_with_${name}`);
      // each name the kit clears: the kit's value where the template sets one, else gone
      const kit = new Map(prov.exports().map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]));
      kit.set("ANTHROPIC_AUTH_TOKEN", "dummy-key-123");
      if (prov.get("API_KEY_EMPTY") === "1") kit.set("ANTHROPIC_API_KEY", "");
      const set = new Set([...text.matchAll(/^export ([A-Z_]+)=/gm)].map((m) => m[1]!));
      expect(set.size).toBeGreaterThan(5);
      for (const n of kitClears()) expect(`${n}=${seen.env[n]}`, name).toBe(`${n}=${set.has(n) ? kit.get(n) : undefined}`);
      const keyFile = join(sb.home, ".config", "agent-construction-kit", `${name}.env`);
      rmSync(keyFile, { force: true });
      const none = Bun.spawnSync(["bash", f], { env: base });
      expect(none.exitCode).toBe(1);
      expect(none.stdout.toString()).toBe("");
      expect(none.stderr.toString()).toBe(
        `claude_with_${name}: no key: ${keyVar} is not set and ${keyFile} has no line ${keyVar}=...\n` +
          `claude_with_${name}: put the key into that file as in step 2 of SETUP-PROVIDER.md, then start claude_with_${name} again.\n`,
      );
      // round 2, S3: without the variable, the key file the kit's own starter reads; never shown
      mkdirSync(dirname(keyFile), { recursive: true });
      writeFileSync(keyFile, `# ${name}\n${keyVar}="dummy-file-key-456"\n`, { mode: 0o600 });
      const fromFile = Bun.spawnSync(["bash", f], { env: base });
      expect(fromFile.exitCode).toBe(0);
      expect(fromFile.stderr.toString()).toBe("");
      expect((JSON.parse(fromFile.stdout.toString()) as { env: Record<string, string> }).env["ANTHROPIC_AUTH_TOKEN"]).toBe("dummy-file-key-456");
      rmSync(keyFile);
    }
  });

  test.skipIf(!posix)("on Windows the .cmd of SETUP-PROVIDER.md is setup too; install replaces it and keeps a .bak", async () => {
    // Git Bash on Linux: OSTYPE msys, a bash on PATH for the .cmd to name
    const win = { OSTYPE: "msys", PATH: `${sb.bin}:/usr/bin:/bin` };
    mkdirSync(bindir(), { recursive: true });
    const wrapper = join(bindir(), "claude_with_minimax");
    const cmdf = `${wrapper}.cmd`;
    const text = render("bat", "minimax");
    expect(text).not.toMatch(/<[A-Za-z_]+>/);
    expect(text.split("\r\n")[1]).toBe("rem agent-construction-kit setup-provider v1 provider=minimax");
    writeFileSync(cmdf, text);
    expect((await aw(["list"], win)).out).toContain(`minimax\tsetup\t-\t${wrapper}\t`);
    expect((await aw(["test", "minimax"], win)).out).toStartWith("test\tmissing\tthe setup starter at ");
    const r = await aw(["install", "minimax"], win);
    expect(r.code).toBe(0);
    expect(r.out).toContain(`wrapper\tinstalled\tminimax\t${wrapper}\n`);
    expect(r.out).toMatch(new RegExp(`backup\\t${cmdf}\\t${cmdf}\\.bak-[-\\d]+\\ncmd\\tinstalled\\tminimax\\t${cmdf}\\n`));
    expect(readdirSync(bindir()).filter((n) => n.includes(".bak-")).map((n) => readFileSync(join(bindir(), n), "utf8"))).toEqual([text]);
    expect((await aw(["list"], win)).out).toContain(`minimax\tinstalled\task\t${wrapper}\t`);
    // the kit's bash file with a setup .cmd beside it: cmd and PowerShell still run the setup one
    writeFileSync(cmdf, text);
    expect((await aw(["list"], win)).out).toContain(`minimax\tsetup\t-\t${wrapper}\t`);
  });

  test("the repository root layout holds what the data copy needs", () => {
    for (const f of ["bootstrap/getty-bun.sh", "dist/ack.js", "share/claude-with", "share/providers"]) expect(existsSync(join(repoRoot, f))).toBe(true);
  });
});
