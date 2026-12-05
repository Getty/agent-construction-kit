import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { absDir, ackPaths, clearEnv, findClaude, findProxy, gitRefused, onPath, physDir, proxyName, sameDir, shown } from "./index.ts";
import { Sandbox } from "./testlib.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

describe("paths", () => {
  test("defaults below HOME, XDG and the ACK_ overrides", () => {
    const home = shown(sb.home);
    expect(ackPaths({ HOME: home })).toEqual({
      dataDir: `${home}/.local/share/agent-construction-kit`,
      configDir: `${home}/.config/agent-construction-kit`,
      stateDir: `${home}/.local/state/agent-construction-kit`,
    });
    const p = ackPaths({ HOME: home, XDG_CONFIG_HOME: "/x/cfg", ACK_DATA_DIR: "/d", ACK_STATE_DIR: "" });
    expect(p.configDir).toBe("/x/cfg/agent-construction-kit");
    expect(p.dataDir).toBe("/d");
    expect(p.stateDir).toBe(`${home}/.local/state/agent-construction-kit`);
  });
  test("clearEnv drops every exportable name and the switches to another backend", () => {
    const env: Record<string, string | undefined> = { ANTHROPIC_MODEL: "m", ANTHROPIC_API_KEY: "dummy", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CODE_EFFORT_LEVEL: "high", KEEP: "me", PATH: "/bin" };
    clearEnv(env);
    expect(env).toEqual({ KEEP: "me", PATH: "/bin" });
  });
});

describe("folders", () => {
  test("absDir keeps links, physDir resolves them, a file is no folder", () => {
    const real = join(sb.root, "real dir");
    mkdirSync(real);
    writeFileSync(join(real, "f"), "x");
    if (posix) symlinkSync(real, join(sb.root, "link"));
    expect(absDir(real)).toBe(shown(real));
    expect(absDir(join(real, "f"))).toBeNull();
    expect(absDir(join(sb.root, "nope"))).toBeNull();
    expect(absDir("sub/..", { PWD: real })).toBe(shown(real));
    if (posix) {
      expect(absDir(join(sb.root, "link"))).toBe(join(sb.root, "link"));
      expect(physDir(join(sb.root, "link"))).toBe(real);
      expect(sameDir(join(sb.root, "link"), real)).toBe(true);
    }
    expect(sameDir("", real)).toBe(false);
    expect(sameDir(real, join(sb.root, "nope"))).toBe(false);
  });
  test("shown names a folder one way", () => {
    expect(shown("/a/b")).toBe("/a/b");
    if (process.platform === "win32") expect(shown("C:\\Users\\x")).toBe("C:/Users/x");
  });
});

describe("git refused", () => {
  const git = (sub: string) => join(sb.root, sub);
  test("no repository at all", () => {
    mkdirSync(git("plain"), { recursive: true });
    expect(gitRefused(git("plain"))).toBeNull();
  });
  test("an empty .git folder is named as such", () => {
    mkdirSync(git("empty/.git"), { recursive: true });
    const r = gitRefused(git("empty"));
    expect(r).toEqual({ reason: "'.git' is an empty folder, no repository", at: git("empty") });
  });
  test("a broken gitfile: git's own reason", () => {
    mkdirSync(git("gitfile"), { recursive: true });
    writeFileSync(join(git("gitfile"), ".git"), "gitdir: /nonexistent/xyz\n");
    const r = gitRefused(git("gitfile"));
    expect(r?.at).toBe(git("gitfile"));
    expect(r?.reason).toBeTruthy();
  });
  test.skipIf(!posix)("a dangling .git link counts at the folder itself, not below it (git says not a repository there)", () => {
    mkdirSync(git("dangling/sub"), { recursive: true });
    symlinkSync("/nonexistent/target", git("dangling/.git"));
    expect(gitRefused(git("dangling/sub"))).toBeNull();
    const r = gitRefused(git("dangling"));
    expect(r).toEqual({ reason: "'.git' is a link to something that does not exist", at: git("dangling") });
  });
});

describe("finding programs", () => {
  test.skipIf(!posix)("claude: ACK_CLAUDE_BIN wins and does not fall through; PATH; the home fallbacks", () => {
    const own = sb.write("own-claude", "#!/bin/sh\n", 0o755);
    expect(findClaude({ ...sb.env(), ACK_CLAUDE_BIN: own })).toBe(own);
    expect(findClaude({ ...sb.env(), ACK_CLAUDE_BIN: join(sb.root, "not-there") })).toBeNull();
    expect(findClaude(sb.env())).toBeNull();
    const fallback = sb.write("home dir/.local/bin/claude", "#!/bin/sh\n", 0o755);
    expect(findClaude(sb.env())).toBe(fallback);
    const onp = sb.write("fakebin/claude", "#!/bin/sh\n", 0o755);
    expect(findClaude(sb.env())).toBe(onp);
  });
  test("onPath on Windows also finds NAME.cmd and NAME.ps1 (fake files, the platform faked)", () => {
    const real = Object.getOwnPropertyDescriptor(process, "platform")!;
    const dir = join(sb.root, "winbin");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "shimmed.cmd"), "@echo off\n");
    writeFileSync(join(dir, "scripted.ps1"), "\n");
    writeFileSync(join(dir, "plain.exe"), "\n");
    const e = { PATH: dir };
    try {
      Object.defineProperty(process, "platform", { value: "win32" });
      expect(onPath("shimmed", e)).toBe(`${dir}/shimmed.cmd`);
      expect(onPath("scripted", e)).toBe(`${dir}/scripted.ps1`);
      expect(onPath("plain", e)).toBe(`${dir}/plain.exe`);
      expect(onPath("absent", e)).toBe("");
    } finally {
      Object.defineProperty(process, "platform", real);
    }
    if (posix) expect(onPath("shimmed", e)).toBe("");
  });
  test.skipIf(!posix)("proxy: PATH, then the fallback folders; ACK_PROXY_BIN set but missing means none", () => {
    const e = sb.env({ HOME: join(sb.root, "h2") });
    expect(findProxy(e)).toBeNull();
    const fb = sb.write("h2/bin/claude-code-proxy", "#!/bin/sh\n", 0o755);
    const found = findProxy(e);
    expect(found).toEqual({ path: fb, onPath: false });
    expect(proxyName(found!)).toBe(fb);
    expect(proxyName({ path: "/a b/p", onPath: false })).toBe('"/a b/p"');
    const onp = sb.write("fakebin/claude-code-proxy", "#!/bin/sh\n", 0o755);
    expect(findProxy(e)).toEqual({ path: onp, onPath: true });
    expect(proxyName({ path: onp, onPath: true })).toBe("claude-code-proxy");
    expect(findProxy({ ...e, ACK_PROXY_BIN: onp })).toEqual({ path: onp, onPath: true });
    expect(findProxy({ ...e, ACK_PROXY_BIN: join(sb.root, "gone") })).toBeNull();
    expect(onPath("claude-code-proxy", e)).toBe(onp);
  });
});
