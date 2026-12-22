import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, linkSync, mkdirSync, readFileSync, renameSync, statSync, symlinkSync, truncateSync, utimesSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { checkDuplicateKeys, parseCatalog, loadCatalog, SOURCES, type Source } from "./signals-catalog.ts";
import { touchableDirs, commandCheck, commandName, dateOf, historyCommands, projectName, registryKeys, remoteHost, remoteHosts, remoteOwner, scan, type ScanOpts, signalJson, signalLines, sshHosts, type Platform } from "./signals.ts";
import { probeOllama } from "./signals-ollama.ts";
import { survey } from "./survey.ts";

const root = join(import.meta.dir, "..", "..");
const catalog = loadCatalog(join(root, "share", "signals.yaml"));
const posix = process.platform !== "win32";
// The platform the tests that put programs on PATH must claim: the command check stats real files, so it
// follows the host (a Windows host has no executable bit and drive letter paths, whatever platform is simulated).
const hostPlatform: Platform = process.platform === "win32" ? "windows" : process.platform === "darwin" ? "macos" : "linux";
const sandboxes: Sandbox[] = [];
const MARK = "TOPSECRET-9f3a";

function sandbox(): Sandbox {
  const sb = new Sandbox();
  sandboxes.push(sb);
  return sb;
}
afterEach(() => {
  for (const sb of sandboxes.splice(0)) sb.cleanup();
});

function put(sb: Sandbox, rel: string, text = "x\n"): void {
  sb.write(`home dir/${rel}`, text);
}
function dir(sb: Sandbox, rel: string): void {
  mkdirSync(join(sb.home, rel), { recursive: true });
}

/** Programs on the sandbox PATH: the history reader prints only names that exist there. */
function tools(sb: Sandbox, ...names: string[]): void {
  for (const n of names) sb.write(`fakebin/${n}`, "#!/bin/sh\n", 0o755);
}

function analyze(sb: Sandbox, read: Source[] = [], extra: { platform?: Platform; now?: () => number; started?: number; waitSec?: number; more?: Partial<ScanOpts> } = {}) {
  const opened: string[] = [];
  const r = scan({
    home: sb.home,
    shown: sb.home,
    platform: extra.platform ?? "linux",
    catalog,
    now: extra.now ?? Date.now,
    started: extra.started,
    path: sb.bin,
    waitSec: extra.waitSec ?? 30,
    read,
    onRead: (rel) => opened.push(rel),
    ...extra.more,
  });
  return { r, opened };
}

function run(sb: Sandbox, args: string[], extra: Record<string, string> = {}) {
  let out = "";
  let err = "";
  const env = { ...sb.env({ PATH: `${sb.bin}:${process.env["PATH"] ?? ""}` }), ...extra };
  const code = survey(args, env, { out: (t) => (out += t), err: (t) => (err += t) }, { helpFile: join(root, "bin", "ack-survey"), arg0: "ack-survey", shareDir: join(root, "share") });
  return { code, out, err, lines: out.split("\n").filter(Boolean).map((l) => l.split("\t")) };
}

describe("the catalog", () => {
  test("loads and covers the starting scope", () => {
    const all = new Set(catalog.entries.flatMap((e) => [...e.paths, ...e.windows]));
    for (const p of [".bashrc", ".zshrc", ".gitconfig", ".config/*", ".npmrc", ".cargo", ".rustup", ".nvm", ".pyenv", ".perlbrew", ".go", ".bun", ".deno", ".docker", ".kube", ".aws", ".azure", ".config/gcloud", ".ssh/config", ".terraform.d", ".ansible", ".claude", ".codex", ".hermes", ".vscode", ".config/nvim", ".idea", ".ssh/id_*", ".env", ".aws/credentials", "Documents/PowerShell", "AppData/Local/Microsoft/WinGet", "scoop", ".Brewfile"]) {
      expect(all.has(p)).toBe(true);
    }
    const files = new Set(catalog.markers.map((m) => m.file));
    for (const f of [".git", "package.json", "Cargo.toml", "go.mod", "cpanfile", "pyproject.toml", "composer.json", "*.sln"]) expect(files.has(f)).toBe(true);
    for (const e of catalog.entries) if (e.read) expect(e.sensitivity).not.toBe("secret");
    for (const e of catalog.entries) if (e.read) expect(SOURCES).toContain(e.read);
  });

  test("is checked strictly", () => {
    const ok = "signals:\n  - paths: [.x]\n    kind: tool\n    tag: x\n    means: Says x.\n    sensitivity: plain\nprojects: []\n";
    expect(parseCatalog(ok).entries.length).toBe(1);
    const bad: [string, string][] = [
      [ok.replace("kind: tool", "kind: tool\n    extra: 1"), "unknown key"],
      [ok.replace("kind: tool", "kind: pet"), "unknown kind"],
      [ok.replace("plain", "private"), "unknown sensitivity"],
      [ok.replace("[.x]", "[../x]"), "not allowed"],
      [ok.replace("[.x]", "[/etc/x]"), "relative"],
      [ok.replace("[.x]", "['.x\\\\y']"), "forward slashes"],
      [ok.replace("[.x]", "[.x, .x]"), "already in"],
      [ok.replace("Says x.", "Says x"), "full stop"],
      [ok.replace("plain", "secret\n    read: history"), "no read source"],
      [ok.replace("plain", "sensitive\n    read: mail"), "unknown source"],
      ["- 1\n", "not a mapping"],
      ["signals: []\n", "both be lists"],
    ];
    for (const [text, why] of bad) expect(() => parseCatalog(text)).toThrow(why);
  });
});

describe("what is never read", () => {
  function secretHome(sb: Sandbox): void {
    put(sb, ".ssh/id_ed25519", `-----BEGIN ${MARK}-----\n`);
    put(sb, ".ssh/id_ed25519.pub", MARK);
    put(sb, ".env", `API_KEY=${MARK}\n`);
    put(sb, ".env.local", MARK);
    put(sb, ".secrets", MARK);
    put(sb, ".aws/credentials", `aws_secret_access_key=${MARK}\n`);
    put(sb, ".npmrc", `//registry.npmjs.org/:_authToken=${MARK}\n`);
    put(sb, ".netrc", MARK);
    put(sb, ".docker/config.json", MARK);
    put(sb, ".kube/config", MARK);
    put(sb, ".config/gh/hosts.yml", MARK);
    put(sb, ".mozilla/firefox/profiles.ini", MARK);
    put(sb, ".gnupg/pubring.kbx", MARK);
    put(sb, ".my-token", MARK);
    put(sb, ".ssh/config", `Host web1 db.example\n  HostName 10.1.2.3\n  User ${MARK}\n  IdentityFile ~/.ssh/id_${MARK}\nHost *\n  ForwardAgent yes\n`);
    put(sb, ".bash_history", `ls -la\nexport TOKEN=${MARK}\nFOO=${MARK} make all\nmysql -p${MARK}\nsk-${MARK}${MARK}${MARK} --x\n/usr/local/bin/git push ${MARK}\n`);
    put(sb, ".gitconfig", `[url "https://bob:${MARK}@git.example.com/"]\n\tinsteadOf = ex:\n`);
    put(sb, "dev/app/package.json", JSON.stringify({ name: "my-app", scripts: { x: MARK } }));
    put(sb, "dev/app/.git/config", `[remote "origin"]\n\turl = https://bob:${MARK}@github.com/o/r.git\n[remote "up"]\n\turl = git@gitlab.example.org:o/r.git\n`);
    put(sb, "dev/lib/Cargo.toml", `[package]\nname = "my-crate"\nversion = "0.1.0"\n[dependencies]\nx = "${MARK}"\n`);
  }

  test("secret files are only present, even with every source allowed", () => {
    const sb = sandbox();
    secretHome(sb);
    const { r, opened } = analyze(sb, [...SOURCES]);
    // nothing opened outside the lists of the sources
    for (const rel of opened) {
      expect(rel).toMatch(/^(\.bash_history|\.ssh\/config|\.gitconfig|\.npmrc|\.docker\/config\.json|\.config\/gh\/hosts\.yml|dev\/[a-z]+\/(\.git\/config|package\.json|Cargo\.toml))$/);
    }
    expect(opened).toContain(".ssh/config");
    for (const secret of [".ssh/id_ed25519", ".ssh/id_ed25519.pub", ".env", ".env.local", ".secrets", ".aws/credentials", ".npmrc", ".netrc", ".docker/config.json", ".kube/config", ".config/gh", ".mozilla", ".gnupg", ".my-token"]) {
      const s = r.signals.find((x) => x.rel === secret);
      expect(s?.sensitivity).toBe("secret");
      expect(s?.size).toBeNull();
      expect(s?.mtime).toBeNull();
      // only the key names of three login files may be read, and only for registry-keys
      if (![".npmrc", ".docker/config.json", ".config/gh"].includes(secret)) expect(opened).not.toContain(secret);
    }
    const others = analyze(sb, SOURCES.filter((x) => x !== "registry-keys"));
    for (const secret of [".npmrc", ".docker/config.json", ".config/gh/hosts.yml"]) expect(others.opened).not.toContain(secret);
    const text = signalLines(r, true).join("\n") + signalJson(r);
    expect(text).not.toContain(MARK);
    expect(text.toLowerCase()).not.toContain(MARK.toLowerCase());
    expect(text).not.toContain("IdentityFile");
    expect(text).not.toContain("HostName");
    expect(text).not.toContain("10.1.2.3");
    expect(text).not.toContain("bob");
  });

  test("by default no file is opened, and the sources that would be asked for are listed", () => {
    const sb = sandbox();
    secretHome(sb);
    const { r, opened } = analyze(sb);
    expect(opened).toEqual([]);
    expect(r.read).toEqual([]);
    const listed = Object.fromEntries(r.readable.map((x) => [x.source, x.files]));
    expect(Object.keys(listed).sort()).toEqual(SOURCES.filter((x) => x !== "env-names" && x !== "ollama").sort());
    expect(listed["registry-keys"]).toEqual([".npmrc", ".docker/config.json", ".config/gh/hosts.yml"]);
    expect(listed["ssh-hosts"]).toEqual([".ssh/config"]);
    expect(listed["history"]).toEqual([".bash_history"]);
    expect(listed["git-remotes"]).toEqual([".gitconfig", "dev/app/.git/config"]);
    expect(listed["project-names"]).toEqual(["dev/app/package.json", "dev/lib/Cargo.toml"]);
    expect(JSON.stringify(r)).not.toContain(MARK);
  });

  test("--read opens only the files of that source, and only harmless fields come out", () => {
    const sb = sandbox();
    secretHome(sb);
    tools(sb, "ls", "git", "make", "mysql");
    const values = (src: Source) => analyze(sb, [src], { platform: hostPlatform });
    const ssh = values("ssh-hosts");
    expect(ssh.opened).toEqual([".ssh/config"]);
    expect(ssh.r.read).toEqual([
      { source: "ssh-hosts", value: "db.example", count: 1 },
      { source: "ssh-hosts", value: "web1", count: 1 },
    ]);
    expect(ssh.r.readable.map((x) => x.source)).not.toContain("ssh-hosts");
    const hist = values("history");
    expect(hist.opened).toEqual([".bash_history"]);
    expect(hist.r.read.map((x) => `${x.value}:${x.count}`)).toEqual(["export:1", "git:1", "ls:1", "make:1", "mysql:1"]);
    const git = values("git-remotes");
    expect(git.opened.sort()).toEqual([".gitconfig", "dev/app/.git/config"]);
    expect(git.r.read.map((x) => x.value)).toEqual(["git.example.com", "github.com", "gitlab.example.org", "owner:github.com/o", "owner:gitlab.example.org/o"]);
    const names = values("project-names");
    expect(names.opened.sort()).toEqual(["dev/app/package.json", "dev/lib/Cargo.toml"]);
    expect(names.r.read.map((x) => x.value)).toEqual(["my-app", "my-crate"]);
    for (const x of [ssh, hist, git, names]) expect(JSON.stringify(x.r)).not.toContain(MARK);
  });

  test("a link is not read", () => {
    if (!posix) return;
    const sb = sandbox();
    put(sb, "elsewhere/hist", "ls\nls\n");
    symlinkSync(join(sb.home, "elsewhere/hist"), join(sb.home, ".bash_history"));
    const { r, opened } = analyze(sb, ["history"]);
    expect(opened).toEqual([]);
    expect(r.read).toEqual([]);
    expect(r.signals.find((s) => s.rel === ".bash_history")?.type).toBe("link");
  });
});

describe("the readers", () => {
  test("history keeps the first word only and drops key-like words", () => {
    const any = () => true;
    expect(historyCommands(`ls -la\n: 1700000000:0;git commit -m x\nA=1 B=2 make\n#1700000001\n/usr/bin/curl http://u\n\n`, false, any)).toEqual(["ls", "git", "make", "curl"]);
    expect(historyCommands("- cmd: docker ps\n  when: 1700000000\n- cmd: ghp_abcdefghijklmnop1234 x\n", true, any)).toEqual(["docker"]);
    // only names the machine knows: a typo or a pasted word is dropped
    expect(historyCommands("ls\nxyzzy\n", false, (n) => n === "ls")).toEqual(["ls"]);
    expect(commandName("sk-abcdefghijklmnopqrstuvwxyz")).toBeNull();
    expect(commandName("abcdefghij0123456789ABCD")).toBeNull();
    expect(commandName("docker-compose")).toBe("docker-compose");
    expect(commandName("C:\\Tools\\node.exe")).toBe("node.exe");
    expect(commandName("$(rm")).toBeNull();
  });

  test("remote hosts lose user, password, port and path", () => {
    expect(remoteHost("https://bob:pw@Example.com:8443/o/r.git")).toBe("example.com");
    expect(remoteHost("git@github.com:o/r.git")).toBe("github.com");
    expect(remoteHost("ssh://git@host.example/o/r")).toBe("host.example");
    expect(remoteHost("../local/repo")).toBeNull();
    expect(remoteHost("C:/work/repo")).toBeNull();
    expect(remoteHosts(`[remote "o"]\n\turl = https://u:p@a.example/x\n[url "git@b.example:"]\n\tinsteadOf = b:\n`)).toEqual(["a.example", "b.example"]);
  });

  test("ssh hosts: aliases only, no pattern", () => {
    expect(sshHosts("Host a b\r\n  User x\nhost c # note\nHost *.int !d e?\nMatch host z\n")).toEqual(["a", "b", "c"]);
  });

  test("project names", () => {
    expect(projectName("package.json", '{"name":"@o/p","version":"1"}')).toBe("@o/p");
    expect(projectName("package.json", "{")).toBeNull();
    expect(projectName("go.mod", "module example.com/m\n\ngo 1.22\n")).toBe("example.com/m");
    expect(projectName("pyproject.toml", '[build-system]\nname = "no"\n[project]\nname = "py-app"\n')).toBe("py-app");
    expect(projectName("Cargo.toml", '[package]\nname = "bad name!"\n')).toBeNull();
  });
});

describe("what it finds", () => {
  test("signals with their meaning, metadata and profiles", () => {
    const sb = sandbox();
    put(sb, ".bashrc", "alias x=y\n");
    put(sb, ".zshrc");
    put(sb, ".gitconfig", "[user]\n");
    dir(sb, ".cargo");
    dir(sb, ".config/nvim");
    dir(sb, ".config/toolx");
    dir(sb, ".claude");
    dir(sb, ".codex");
    dir(sb, ".kube");
    put(sb, "a/Cargo.toml");
    put(sb, "b/Cargo.toml");
    put(sb, "c/go.mod");
    put(sb, "c/main.tf");
    put(sb, "d/e/package.json");
    put(sb, "d/e/tsconfig.json");
    mkdirSync(join(sb.home, "d/e/.git"));
    const { r } = analyze(sb);
    const bashrc = r.signals.find((s) => s.rel === ".bashrc")!;
    expect(bashrc).toMatchObject({ kind: "shell", tag: "bash", sensitivity: "plain", type: "file", size: 10 });
    expect(bashrc.mtime).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(r.signals.find((s) => s.rel === ".config/nvim")?.kind).toBe("editor"); // the specific entry beats .config/*
    expect(r.signals.find((s) => s.rel === ".config/toolx")).toMatchObject({ kind: "tool", tag: "toolx" });
    expect(r.signals.find((s) => s.rel === ".claude")?.kind).toBe("ai-agent");
    const prof = (k: string) => Object.fromEntries(r.profiles[k]!.map((p) => [p.name, p.count]));
    expect(prof("languages")).toMatchObject({ rust: 3, go: 1, javascript: 1, typescript: 1 });
    expect(prof("agents")).toMatchObject({ claude: 1, codex: 1 });
    expect(prof("clouds")).toMatchObject({ kubernetes: 1, terraform: 1 });
    expect(r.roots.map((x) => [x.rel, x.languages, x.git])).toEqual([
      ["a", ["rust"], false],
      ["b", ["rust"], false],
      ["c", ["go"], false],
      ["d/e", ["javascript", "typescript"], true],
    ]);
    expect(Object.keys(r.profiles).sort()).toEqual(["agents", "clouds", "editors", "hosts", "languages", "services", "shells", "tools", "vcs"]);
  });

  test("c97: a name with an entry of its own beside .config/* is one signal, with that entry's sensitivity", () => {
    const sb = sandbox();
    dir(sb, ".config/jellyfin");
    dir(sb, ".config/toolx");
    const { r } = analyze(sb);
    expect(r.signals.filter((s) => s.rel === ".config/jellyfin").map((s) => [s.kind, s.tag, s.sensitivity])).toEqual([["service", "jellyfin", "plain"]]);
    expect(r.signals.find((s) => s.rel === ".config/toolx")?.sensitivity).toBe("sensitive");
  });

  test("c132: names with an exact entry need no `except` on .config/*: the output is the same with and without", () => {
    const names = ["VirtualBox", "immich", "jellyfin"];
    const wild = catalog.entries.find((e) => e.paths.includes(".config/*"))!;
    const rest = wild.except!.filter((n) => !names.includes(n));
    const found = (except: string[], platform: Platform) =>
      analyze(sb, [], { platform, more: { catalog: { ...catalog, entries: catalog.entries.map((e) => (e === wild ? { ...e, except } : e)) } } }).r;
    const sb = sandbox();
    for (const n of names) dir(sb, `.config/${n}`);
    put(sb, ".config/immich/auth.yml");
    for (const platform of ["linux", "windows"] as const) {
      const without = found(rest, platform);
      expect(without.signals.map((s) => s.rel).sort()).toEqual([".config/VirtualBox", ".config/immich", ".config/immich/auth.yml", ".config/jellyfin"]);
      expect(without.signals).toEqual(found([...rest, ...names], platform).signals);
      expect(without.profiles).toEqual(found([...rest, ...names], platform).profiles);
    }
    expect(wild.except).toEqual(rest);
  });

  test("c99: a plain entry under .config keeps its own sensitivity beside the .config/* wildcard", () => {
    // every `.config/<name>` with exact entries that are all plain: the wildcard must not raise it
    const own = new Map<string, string[]>();
    for (const e of catalog.entries) {
      for (const p of e.paths) {
        if (/^\.config\/[^/*]+$/.test(p)) own.set(p, [...(own.get(p) ?? []), e.sensitivity]);
      }
    }
    const plain = [...own].filter(([, s]) => s.every((x) => x === "plain")).map(([p]) => p);
    expect(plain).toContain(".config/fish");
    const sb = sandbox();
    for (const p of plain) {
      if (p.endsWith(".toml")) put(sb, p);
      else dir(sb, p);
    }
    dir(sb, ".config/toolx");
    const { r } = analyze(sb);
    const got = Object.fromEntries(plain.map((p) => [p, r.signals.filter((s) => s.rel === p).map((s) => s.sensitivity).join(",")]));
    expect(got).toEqual(Object.fromEntries(plain.map((p) => [p, "plain"])));
    // an unknown name has the wildcard only
    expect(r.signals.find((s) => s.rel === ".config/toolx")?.sensitivity).toBe("sensitive");
  });

  test("an empty home gives nothing and no error", () => {
    const sb = sandbox();
    const { r } = analyze(sb);
    expect(r.signals).toEqual([]);
    expect(r.roots).toEqual([]);
    expect(r.partial).toBeNull();
    expect(signalLines(r, false)).toEqual([]);
    expect(signalLines(r, true).slice(0, 1)).toEqual(["signals\t0\t0"]);
    expect(signalLines(r, true)[1]).toMatch(/^hardware\t\d+\t\d+\t(\d+|-)$/);
  });
});

describe("the limits", () => {
  test("a link is not entered, node_modules and hidden folders are skipped, depth is two", () => {
    const sb = sandbox();
    put(sb, "outside/p/package.json");
    if (posix) symlinkSync(join(sb.home, "outside"), join(sb.home, "link"));
    put(sb, "node_modules/x/package.json");
    put(sb, ".hidden/x/package.json");
    put(sb, "one/two/three/package.json");
    put(sb, "one/ok/package.json");
    const { r } = analyze(sb);
    const rels = r.roots.map((x) => x.rel);
    expect(rels).toContain("outside/p");
    expect(rels).toContain("one/ok");
    expect(rels.filter((x) => x.startsWith("link") || x.includes("node_modules") || x.includes(".hidden") || x.includes("three"))).toEqual([]);
  });

  test("the time bound stops the walk and says so", () => {
    const sb = sandbox();
    for (const n of ["a", "b", "c"]) put(sb, `${n}/x/package.json`);
    let t = 0;
    const { r } = analyze(sb, [], { now: () => (t += 2000), waitSec: 1 });
    expect(r.partial?.reason).toBe("time");
    expect(signalLines(r, false).at(-1)).toMatch(/^signals-partial\t\d+\ttime$/);
  });

  test("missing rights are no error", () => {
    if (!posix || process.getuid?.() === 0) return;
    const sb = sandbox();
    put(sb, "locked/p/package.json");
    put(sb, "open/p/package.json");
    chmodSync(join(sb.home, "locked"), 0o000);
    try {
      const { r } = analyze(sb);
      expect(r.roots.map((x) => x.rel)).toEqual(["open/p"]);
    } finally {
      chmodSync(join(sb.home, "locked"), 0o755);
    }
  });

  test("Windows: its paths count, in forward slashes, and AppData is names only", () => {
    const sb = sandbox();
    dir(sb, "Documents/PowerShell");
    put(sb, "AppData/Roaming/Code/User/settings.json", MARK);
    put(sb, "AppData/Roaming/Microsoft/Windows/PowerShell/PSReadLine/ConsoleHost_history.txt", `ls\n${MARK}\n`);
    dir(sb, "scoop");
    const linux = analyze(sb, [...SOURCES], { platform: "linux" }).r;
    expect(linux.signals.find((s) => s.rel === "AppData/Roaming/Code")).toBeUndefined();
    const win = analyze(sb, [...SOURCES], { platform: "windows" });
    expect(win.r.signals.find((s) => s.rel === "Documents/PowerShell")?.tag).toBe("powershell");
    const code = win.r.signals.find((s) => s.rel === "AppData/Roaming/Code")!;
    expect(code.tag).toBe("vscode");
    // the folder the test names as "shown" is the sandbox's own spelling; the part the scan adds has forward slashes
    expect(code.path.startsWith(sb.home)).toBe(true);
    expect(code.path.slice(sb.home.length)).toBe("/AppData/Roaming/Code");
    expect(win.r.signals.find((s) => s.rel === "scoop")?.tag).toBe("scoop");
    expect(win.opened.filter((x) => x.startsWith("AppData"))).toEqual([]);
    expect(JSON.stringify(win.r)).not.toContain(MARK);
  });
});

describe("through ack-survey", () => {
  test("signals --json is one document with the three parts", () => {
    const sb = sandbox();
    put(sb, ".bashrc");
    put(sb, ".ssh/config", "Host h1\n");
    put(sb, "dev/x/Cargo.toml");
    const r = run(sb, ["signals", "--json"]);
    expect(r.code).toBe(0);
    const j = JSON.parse(r.out);
    expect(j.signals.map((s: { rel: string }) => s.rel)).toEqual([".ssh/config", ".bashrc"]);
    expect(j.roots[0].rel).toBe("dev/x");
    expect(j.profiles.languages).toEqual([{ name: "rust", count: 1 }]);
    expect(j.readable.map((x: { source: string }) => x.source).sort()).toEqual(["env-names", "project-names", "ssh-hosts"]);
    expect(j.read).toEqual([]);
  });

  test("signals --read names the source; the plain survey carries the section too", () => {
    const sb = sandbox();
    put(sb, ".ssh/config", "Host h1\n");
    const a = run(sb, ["signals", "--read", "ssh-hosts"]);
    expect(a.lines).toContainEqual(["read", "ssh-hosts", "h1", "1"]);
    const b = run(sb, ["--read=ssh-hosts", sb.home]);
    expect(b.lines.map((l) => l[0])).toContain("signals");
    expect(b.lines).toContainEqual(["read", "ssh-hosts", "h1", "1"]);
    // the signal lines of the older survey are still there
    expect(b.lines).toContainEqual(["signal", "operations", ".ssh/config"]);
  });

  test("usage errors are two lines and exit 2", () => {
    const sb = sandbox();
    for (const args of [["signals", "--read"], ["signals", "--read", "mail"], ["--json"], ["signals", "a", "b"]]) {
      const r = run(sb, args);
      expect(r.code).toBe(2);
      expect(r.out).toBe("");
      expect(r.err.trimEnd().split("\n").length).toBe(2);
    }
  });

  test("a broken catalog is an error with a way out", () => {
    const sb = sandbox();
    sb.write("share/signals.yaml", "signals: 1\n");
    let err = "";
    const code = survey(["signals"], sb.env({ PATH: process.env["PATH"] ?? "" }), { out() {}, err: (t) => (err += t) }, { helpFile: join(root, "bin", "ack-survey"), arg0: "ack-survey", shareDir: join(sb.root, "share") });
    expect(code).toBe(2);
    expect(err).toContain("share/signals.yaml is unusable");
    expect(err.trimEnd().split("\n").length).toBe(2);
  });
});

describe("a path that is not what it says", () => {
  test("a hard link to a secret is not read", () => {
    if (!posix) return;
    const sb = sandbox();
    put(sb, "stash/x", `ls\n${MARK}\n`);
    linkSync(join(sb.home, "stash/x"), join(sb.home, ".bash_history"));
    tools(sb, "ls");
    const { r, opened } = analyze(sb, ["history"]);
    expect(opened).toEqual([]);
    expect(JSON.stringify(r)).not.toContain(MARK);
    expect(r.read).toEqual([]);
    expect(r.readable.map((x) => x.source)).not.toContain("history");
  });

  test("a link in the path in front of the file is not followed: .git -> .kube, fish -> vault", () => {
    if (!posix) return;
    const sb = sandbox();
    put(sb, ".kube/config", `[remote "x"]\n\turl = https://${MARK}.example/o/r\n`);
    put(sb, "dev/k/package.json", JSON.stringify({ name: "k" }));
    symlinkSync(join(sb.home, ".kube"), join(sb.home, "dev/k/.git"));
    put(sb, "vault/fish_history", `- cmd: ls\n- cmd: ${MARK}\n`);
    mkdirSync(join(sb.home, ".local/share"), { recursive: true });
    symlinkSync(join(sb.home, "vault"), join(sb.home, ".local/share/fish"));
    tools(sb, "ls");
    const { r, opened } = analyze(sb, [...SOURCES]);
    expect(opened.filter((x) => x.includes(".git/config") || x.includes("fish"))).toEqual([]);
    expect(r.roots.find((x) => x.rel === "dev/k")?.git).toBe(false);
    expect(r.signals.find((x) => x.rel === ".local/share/fish/fish_history")?.type).toBe("link");
    expect(JSON.stringify(r)).not.toContain(MARK);
    for (const x of r.readable) for (const f of x.files) expect(f).not.toMatch(/\.git\/config|fish_history/);
  });

  test("a link to another folder as the home folder's own folder is no .git", () => {
    if (!posix) return;
    const sb = sandbox();
    put(sb, "elsewhere/config", "x");
    put(sb, "dev/p/Cargo.toml");
    symlinkSync(join(sb.home, "elsewhere"), join(sb.home, "dev/p/.git"));
    expect(analyze(sb).r.roots[0]?.git).toBe(false);
    // a .git that is a file (a work tree of a submodule) is no folder either
    put(sb, "dev/q/Cargo.toml");
    put(sb, "dev/q/.git", "gitdir: ../x\n");
    expect(analyze(sb).r.roots.find((x) => x.rel === "dev/q")?.git).toBe(false);
  });

  test("a file that starts as a key is refused", () => {
    const sb = sandbox();
    put(sb, ".bash_history", `-----BEGIN OPENSSH PRIVATE KEY-----\nls\n${MARK}\n`);
    put(sb, ".ssh/config", `\n-----BEGIN ${MARK}-----\nHost h1\n`);
    tools(sb, "ls");
    const { r } = analyze(sb, ["history", "ssh-hosts"]);
    expect(r.read).toEqual([]);
  });

  test("a PATH-less run prints only built-ins", () => {
    const sb = sandbox();
    put(sb, ".bash_history", "ls\ncd\nexport X=1\n");
    const r = scan({ home: sb.home, shown: sb.home, platform: "linux", catalog, now: Date.now, waitSec: 30, read: ["history"], path: undefined });
    expect(r.read.map((x) => x.value).sort()).toEqual(["cd", "export"]);
  });
});

describe("the history reader on messy files", () => {
  const ok = (names: string[]) => (n: string) => names.includes(n);
  test("continuation lines, here-documents and zsh multi-line entries are skipped", () => {
    const text = [
      "ls -la",
      `curl -d '{"k":"x"}' \\`,
      `docker login -p ${MARK} \\`,
      `docker pull x`,
      "cat <<EOF > f",
      `docker ${MARK}`,
      "EOF",
      "cat <<-'END'",
      `\tdocker again`,
      "\tEND",
      "make",
      `: 1700000000:0;git commit -m 'a' \\`,
      `docker leaked`,
      `: 1700000001:0;make all`,
      "echo <<< here",
      "docker ps",
    ].join("\n");
    const got = historyCommands(text, false, ok(["ls", "curl", "docker", "cat", "make", "git", "echo"]));
    expect(got).toEqual(["ls", "curl", "cat", "cat", "make", "git", "make", "echo", "docker"]);
  });

  test("a word with a slash counts only as a path; a name that a tool starts with is no key", () => {
    expect(commandName("a/b")).toBeNull();
    expect(commandName("sk/ab")).toBeNull();
    expect(commandName("./run.sh")).toBe("run.sh");
    expect(commandName("~/bin/tool")).toBe("tool");
    expect(commandName("/usr/bin/git")).toBe("git");
    expect(commandName("\\ls")).toBe("ls");
    expect(commandName("skilletor")).toBe("skilletor");
    expect(commandName("pkill")).toBe("pkill");
    expect(commandName("pk_live_abcdefghijkl")).toBeNull();
    expect(commandName("sk-abc")).toBeNull();
    expect(commandName("npm_abcdefghijkl")).toBeNull();
  });

  test("a name is on PATH only as an executable file", () => {
    if (!posix) return;
    const sb = sandbox();
    tools(sb, "real");
    sb.write("fakebin/plain", "x", 0o644);
    const is = commandCheck(sb.bin, "linux");
    expect(is("real")).toBe(true);
    expect(is("plain")).toBe(false);
    expect(is("nowhere")).toBe(false);
    expect(is("cd")).toBe(true);
    expect(commandCheck("fakebin:", "linux")("real")).toBe(false); // a relative folder is no PATH folder
  });

  test("reading from the middle of a long file drops the cut first line", () => {
    const sb = sandbox();
    const line = "mysql -pAAAA\n";
    put(sb, ".bash_history", line.repeat(161400));
    tools(sb, "mysql", "AAAA");
    const r = analyze(sb, ["history"], { platform: hostPlatform }).r;
    expect(r.read.map((x) => x.value)).toEqual(["mysql"]);
  });
});

describe("the limits hold", () => {
  test("too many project roots, folders and names stop the walk with signals-partial", () => {
    const sb = sandbox();
    for (let i = 0; i < 520; i++) put(sb, `d${String(i).padStart(3, "0")}/package.json`, "{}");
    const roots = analyze(sb).r;
    expect(roots.roots.length).toBe(500);
    expect(roots.partial?.reason).toBe("entries");
    expect(signalLines(roots, false).at(-1)).toMatch(/^signals-partial\t\d+\tentries$/);
  });

  test("more than 4000 folders", () => {
    const sb = sandbox();
    for (let i = 0; i < 4100; i++) mkdirSync(join(sb.home, `e${i}`));
    const r = analyze(sb).r;
    expect(r.partial?.reason).toBe("entries");
  });

  test("more than 3000 names in one folder", () => {
    const sb = sandbox();
    for (let i = 0; i < 3100; i++) writeFileSync(join(sb.home, `f${i}`), "");
    expect(analyze(sb).r.partial?.reason).toBe("entries");
  });

  test("one clock: a start long ago is already past the time bound", () => {
    const sb = sandbox();
    put(sb, "a/x/package.json");
    const r = analyze(sb, [], { started: Date.now() - 60_000, waitSec: 5 }).r;
    expect(r.partial?.reason).toBe("time");
  });

  test("cloud placeholder folders are not entered", () => {
    const sb = sandbox();
    for (const d of ["OneDrive", "OneDrive - Firma", "Dropbox", "iCloudDrive", "Google Drive", "Box", "Creative Cloud Files", "MEGA", "Proton Drive", "pCloud"]) put(sb, `${d}/p/package.json`);
    put(sb, "ok/p/package.json");
    expect(analyze(sb).r.roots.map((x) => x.rel)).toEqual(["ok/p"]);
  });

  test("a modification time out of range is no error", () => {
    expect(dateOf(Number.NaN)).toBeNull();
    expect(dateOf(1e16)).toBeNull();
    expect(dateOf(-1e14)).toBeNull();
    expect(dateOf(1.7e12)).toBe("2023-11-14");
    const sb = sandbox();
    put(sb, ".bashrc");
    // a far-future time: some file systems keep it (tmpfs), others clamp it (ext4: year 2446); either way no error
    try {
      utimesSync(join(sb.home, ".bashrc"), 1e12, 1e12);
    } catch {
      // Windows takes no such time (EINVAL): the file keeps its own time, which the checks below accept too
    }
    const f = analyze(sb).r.signals.find((x) => x.rel === ".bashrc");
    expect(f).toBeDefined();
    expect(f?.mtime === null || /^\d{4,}-\d{2}-\d{2}$/.test(String(f?.mtime))).toBe(true);
    expect(f?.size).toBe(2);
  });
});

describe("the catalog, round two", () => {
  test("a key twice in one entry is an error", () => {
    const dup = "signals:\n  - paths: [.x]\n    kind: tool\n    tag: x\n    means: Says x.\n    sensitivity: plain\n    sensitivity: secret\nprojects: []\n";
    expect(() => parseCatalog(dup)).toThrow("stands twice");
    expect(() => checkDuplicateKeys("a: 1\nb:\n  c: 1\n  c: 2\n")).toThrow("line 4");
    // the same key in two entries is fine
    expect(() => checkDuplicateKeys("signals:\n  - kind: a\n    tag: b\n  - kind: c\n    tag: d\nprojects:\n  - file: x\n")).not.toThrow();
    expect(() => parseCatalog(readFileSync(join(root, "share", "signals.yaml"), "utf8"))).not.toThrow();
  });

  test(".config/* gives folders only, minus the noise", () => {
    const sb = sandbox();
    put(sb, ".config/mimeapps.list");
    dir(sb, ".config/toolx");
    dir(sb, ".config/pulse");
    const tags = analyze(sb).r.signals.filter((x) => x.rel.startsWith(".config/")).map((x) => x.rel);
    expect(tags).toEqual([".config/toolx"]);
  });

  test("secrets of the registries and the agent are present only", () => {
    const sb = sandbox();
    for (const f of [".claude.json", ".terraformrc", ".dzil/config.ini", ".gem/credentials", ".m2/settings.xml", ".m2/settings-security.xml", ".gradle/gradle.properties", ".composer/auth.json", ".config/composer/auth.json", ".thunderbird/profiles.ini", ".pause", ".pypirc", ".cargo/credentials.toml", ".cargo/credentials"]) put(sb, f, MARK);
    const r = analyze(sb, [...SOURCES]);
    const by = (rel: string) => r.r.signals.find((x) => x.rel === rel);
    for (const rel of [".claude.json", ".terraformrc", ".dzil", ".gem/credentials", ".m2/settings.xml", ".m2/settings-security.xml", ".gradle/gradle.properties", ".composer/auth.json", ".config/composer/auth.json", ".thunderbird", ".pause", ".pypirc", ".cargo/credentials.toml", ".cargo/credentials"]) {
      expect(by(rel)?.sensitivity).toBe("secret");
      expect(by(rel)?.size).toBeNull();
    }
    expect(r.opened).toEqual([]);
    expect(JSON.stringify(r.r)).not.toContain(MARK);
  });

  test("git config in .config/git is a source file; the folder is not", () => {
    const sb = sandbox();
    put(sb, ".config/git/config", `[remote "o"]\n\turl = git@git.example.net:o/r.git\n`);
    const r = analyze(sb, ["git-remotes"]);
    expect(r.opened).toEqual([".config/git/config"]);
    expect(r.r.read.map((x) => x.value)).toEqual(["git.example.net"]);
    const dirSignal = r.r.signals.find((x) => x.rel === ".config/git");
    expect(dirSignal?.read).toBeUndefined();
  });

  test("a raw slash or at-sign in the credentials of a remote names no host", () => {
    expect(remoteHost(`https://bob:pa/ss@github.com/o/r`)).toBeNull();
    expect(remoteHost(`bob:pa/ss@github.com:o/r.git`)).toBeNull();
    expect(remoteHost(`https://bob:p@ss@github.com/o/r`)).toBe("github.com");
    expect(remoteHost(`https://bob:pw@Example.com:8443/o/r.git`)).toBe("example.com");
    expect(remoteHost(`git@github.com:o/r.git`)).toBe("github.com");
    expect(remoteHost(`/srv/git/r.git`)).toBeNull();
  });
});

describe("the decoy marker never shows", () => {
  test("not in any output form, with every source allowed", () => {
    const sb = sandbox();
    put(sb, ".ssh/id_rsa", `-----BEGIN ${MARK}-----\n`);
    put(sb, ".env", MARK);
    put(sb, ".claude.json", MARK);
    put(sb, ".dzil/config.ini", `password = ${MARK}\n`);
    put(sb, ".npmrc", `//r/:_authToken=${MARK}\n`);
    put(sb, ".bash_history", `ls\nexport T=${MARK}\n${MARK} x\nls \\\n  ${MARK}\n`);
    put(sb, ".ssh/config", `Host h1\n  User ${MARK}\n`);
    put(sb, ".gitconfig", `[url "https://u:${MARK}/x@github.com/"]\n`);
    put(sb, "dev/a/package.json", JSON.stringify({ name: "a", x: MARK }));
    put(sb, "dev/c/Cargo.toml", `[package]\nname = "c"\n[dependencies]\nx = "${MARK}"\n`);
    tools(sb, "ls");
    const args = ["--read", "history", "--read", "ssh-hosts", "--read", "git-remotes", "--read", "project-names"];
    for (const a of [["signals", ...args], ["signals", "--json", ...args], args]) {
      const r = run(sb, a);
      expect(r.code).toBe(0);
      expect((r.out + r.err).toLowerCase()).not.toContain(MARK.toLowerCase());
    }
  });
});

describe("publishers, owners, provider variables, hardware", () => {
  test("a publisher's login is only present; the hint names the registries", () => {
    const sb = sandbox();
    for (const f of [".pypirc", ".cargo/credentials.toml", ".gem/credentials", ".pause", ".m2/settings.xml", ".config/gh/hosts.yml", ".config/glab-cli/config.yml"]) put(sb, f, MARK);
    const { r, opened } = analyze(sb);
    expect(opened).toEqual([]);
    const hint = r.hints.find((h) => h.name === "publisher");
    expect(hint?.evidence).toEqual(["cpan", "crates.io", "maven", "pypi", "rubygems"]); // gh and glab are tools, not logins
    expect(r.hints.find((h) => h.name === "forge-cli")?.evidence).toEqual(["github", "gitlab"]);
    expect(r.hints.find((h) => h.name === "maintainer")).toBeUndefined(); // no checkouts
    expect(signalLines(r, true).some((l) => l.startsWith("hint\tpublisher\t"))).toBe(true);
    expect(JSON.stringify(r)).not.toContain(MARK);
  });

  test("many checkouts with a publisher login make a maintainer hint", () => {
    const sb = sandbox();
    put(sb, ".pypirc", MARK);
    for (let i = 0; i < 5; i++) put(sb, `dev/r${i}/.git/config`, "");
    const r = analyze(sb).r;
    expect(r.hints.map((h) => h.name)).toEqual(["publisher", "maintainer"]);
  });

  test("registry-keys: the host names of the logins, never a value", () => {
    const sb = sandbox();
    put(sb, ".npmrc", `//registry.npmjs.org/:_authToken=${MARK}\n@scope:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${MARK}2\nemail=${MARK}@x.org\n`);
    put(sb, ".docker/config.json", JSON.stringify({ auths: { "https://index.docker.io/v1/": { auth: MARK }, "ghcr.io": { auth: MARK } }, credsStore: MARK }));
    put(sb, ".config/gh/hosts.yml", `github.com:\n    oauth_token: ${MARK}\n    user: ${MARK}\ngit.example.org:\n    oauth_token: ${MARK}\n`);
    const { r, opened } = analyze(sb, ["registry-keys"]);
    expect(opened.sort()).toEqual([".config/gh/hosts.yml", ".docker/config.json", ".npmrc"]);
    expect(r.read.map((x) => x.value).sort()).toEqual(["docker:ghcr.io", "docker:index.docker.io", "gh:git.example.org", "gh:github.com", "npm:npm.pkg.github.com", "npm:registry.npmjs.org"]);
    expect(JSON.stringify(r)).not.toContain(MARK);
    expect(signalLines(r, true).join("\n")).not.toContain(MARK);
    expect(r.hints.find((h) => h.name === "publisher")?.evidence).toContain("npm:registry.npmjs.org");
  });

  test("registry-keys: a broken or key-like file says nothing of its content", () => {
    const sb = sandbox();
    put(sb, ".docker/config.json", `{"auths": {"x": ${MARK}`);
    put(sb, ".npmrc", `-----BEGIN ${MARK}-----\n//registry.npmjs.org/:_authToken=x\n`);
    const { r } = analyze(sb, ["registry-keys"]);
    expect(r.read).toEqual([]);
    expect(JSON.stringify(r)).not.toContain(MARK);
    expect(registryKeys(".docker/config.json", `{"auths": ${MARK}}`)).toEqual([]);
  });

  test("a login file behind a link is not read", () => {
    if (!posix) return;
    const sb = sandbox();
    put(sb, "vault/npmrc", `//registry.npmjs.org/:_authToken=${MARK}\n`);
    symlinkSync(join(sb.home, "vault/npmrc"), join(sb.home, ".npmrc"));
    const { r, opened } = analyze(sb, ["registry-keys"]);
    expect(opened).toEqual([]);
    expect(r.read).toEqual([]);
  });

  test("git-remotes also counts the owners per host, from the remote URLs without credentials", () => {
    const sb = sandbox();
    put(sb, "dev/a/.git/config", `[remote "o"]\n\turl = https://bob:${MARK}@github.com/Getty/a.git\n[remote "u"]\n\turl = git@github.com:Getty/a-fork.git\n`);
    put(sb, "dev/b/.git/config", `[remote "o"]\n\turl = git@github.com:Getty/b.git\n`);
    put(sb, "dev/c/.git/config", `[remote "o"]\n\turl = ssh://git@git.corp.example:2222/team/c.git\n`);
    const r = analyze(sb, ["git-remotes"]).r;
    expect(r.read.filter((x) => x.value.startsWith("owner:"))).toEqual([
      { source: "git-remotes", value: "owner:github.com/Getty", count: 2 },
      { source: "git-remotes", value: "owner:git.corp.example/team", count: 1 },
    ]);
    expect(r.profiles["hosts"]?.map((x) => x.name)).toEqual(["git.corp.example", "github.com"]);
    expect(JSON.stringify(r)).not.toContain(MARK);
    expect(remoteOwner("https://u:p/x@github.com/o/r")).toBeNull();
    expect(remoteOwner("/srv/git/o/r")).toBeNull();
  });

  test("commercial: many checkouts on hosts that are no public forge, only after a yes", () => {
    const sb = sandbox();
    for (let i = 0; i < 5; i++) put(sb, `dev/p${i}/.git/config`, `[remote "o"]\n\turl = git@git.corp.example:team/p${i}.git\n`);
    expect(analyze(sb).r.hints).toEqual([]);
    const h = analyze(sb, ["git-remotes"]).r.hints.find((x) => x.name === "commercial");
    expect(h?.evidence[0]).toContain("5 checkouts");
  });

  test("env-names: provider variable names from the environment and the start files, never a value; one offer per provider", () => {
    const sb = sandbox();
    put(sb, ".zshrc", `export ZAI_API_KEY=${MARK}\nOPENAI_API_KEY="${MARK}"\nexport PATH=${MARK}\n# ANTHROPIC_API_KEY=${MARK}\nset -gx OPENROUTER_API_KEY ${MARK}\nexport OTHER_SECRET=${MARK}\n`);
    const env = { ZAI_API_KEY: MARK, GEMINI_API_KEY: MARK, MISTRAL_API_KEY: "", HOME: sb.home };
    const r = scan({ home: sb.home, shown: sb.home, platform: "linux", catalog, now: Date.now, waitSec: 30, read: ["env-names"], path: sb.bin, env });
    expect(r.read.map((x) => `${x.value}:${x.count}`)).toEqual(["ZAI_API_KEY:2", "GEMINI_API_KEY:1", "OPENAI_API_KEY:1", "OPENROUTER_API_KEY:1"]);
    expect(r.suggestions.map((x) => x.provider)).toEqual(["zai", "openai", "openrouter"]);
    // OPENAI_API_KEY is no reason for a key wrapper: the kit's openai provider is the proxy with a ChatGPT login
    expect(r.suggestions.map((x) => x.what)).toEqual(["wrapper", "note", "wrapper"]);
    expect(signalLines(r, true).join("\n")).not.toContain("wrapper for openai");
    expect(signalLines(r, true).join("\n")).toContain("suggest\tnote\topenai\tOpenAI: the kit's way is the proxy");
    expect(JSON.stringify(r)).not.toContain(MARK);
    const lines = signalLines(r, true).join("\n");
    expect(lines).not.toContain(MARK);
    expect(lines).toContain("suggest\twrapper\tzai\tcreate a claude-with wrapper for zai?");
    expect(lines).not.toContain("MISTRAL");
    // without a yes the environment is not looked at, and the listing says what a yes would read
    const none = scan({ home: sb.home, shown: sb.home, platform: "linux", catalog, now: Date.now, waitSec: 30, read: [], path: sb.bin, env });
    expect(none.read).toEqual([]);
    expect(none.suggestions).toEqual([]);
    expect(none.readable.find((x) => x.source === "env-names")?.files).toEqual(["(environment)", ".zshrc"]);
  });

  test("ollama by folder and program, hardware as numbers", () => {
    const sb = sandbox();
    dir(sb, ".ollama");
    tools(sb, "ollama");
    const r = analyze(sb, [], { platform: hostPlatform }).r;
    expect(r.local.ollama).toEqual({ folder: true, program: true });
    expect(signalLines(r, true)).toContain("local\tollama\tfolder,program");
    expect(r.hardware.ramGb).toBeGreaterThan(0);
    expect(r.hardware.cores).toBeGreaterThan(0);
    expect(r.hardware.freeDiskGb === null || r.hardware.freeDiskGb >= 0).toBe(true);
  });
});

describe("round three", () => {
  test("a login's forge command line is a tool; gh is a login only when registry-keys names a host", () => {
    const sb = sandbox();
    put(sb, ".config/gh/hosts.yml", `github.com:\n    oauth_token: ${MARK}\n`);
    const alone = analyze(sb).r;
    expect(alone.hints.find((h) => h.name === "publisher")).toBeUndefined();
    expect(alone.hints.find((h) => h.name === "forge-cli")?.evidence).toEqual(["github"]);
    const read = analyze(sb, ["registry-keys"]).r;
    expect(read.hints.find((h) => h.name === "publisher")?.evidence).toEqual(["gh:github.com"]);
    expect(read.hints.find((h) => h.name === "forge-cli")).toBeUndefined();
    expect(JSON.stringify(read)).not.toContain(MARK);
  });

  test(".thunderbird is a mail client, secret", () => {
    const sb = sandbox();
    put(sb, ".thunderbird/profiles.ini", MARK);
    const { r, opened } = analyze(sb);
    const f = r.signals.find((x) => x.rel === ".thunderbird");
    expect(f).toMatchObject({ tag: "mail", sensitivity: "secret", size: null, mtime: null });
    expect(opened).toEqual([]);
  });

  test("Outlook is a mail client, OneDrive and iCloud are file sync: names only, nothing entered", () => {
    const sb = sandbox();
    put(sb, "AppData/Local/Microsoft/Outlook/mail.ost", MARK);
    put(sb, "Library/Group Containers/UBF8T346G9.Office/Outlook/a.olk15", MARK);
    for (const d of ["OneDrive", "OneDrive - Harbor", "iCloudDrive", "Library/Mobile Documents", "Library/CloudStorage"]) put(sb, `${d}/p/package.json`, MARK);
    const win = analyze(sb, [], { platform: "windows" });
    expect(win.r.signals.find((x) => x.rel === "AppData/Local/Microsoft/Outlook")).toMatchObject({ tag: "mail", sensitivity: "secret", size: null, mtime: null });
    const mac = analyze(sb, [], { platform: "macos" });
    expect(mac.r.signals.find((x) => x.rel === "AppData/Local/Microsoft/Outlook")).toBeUndefined(); // a Windows path is tested on Windows only
    expect(mac.r.signals.find((x) => x.rel === "Library/Group Containers/UBF8T346G9.Office/Outlook")).toMatchObject({ tag: "mail", sensitivity: "secret" });
    for (const rel of ["OneDrive", "OneDrive - Harbor", "iCloudDrive", "Library/Mobile Documents", "Library/CloudStorage"]) {
      expect(win.r.signals.find((x) => x.rel === rel)).toMatchObject({ tag: "file-sync", sensitivity: "plain" });
    }
    expect(win.r.roots).toEqual([]); // a cloud folder is a signal by its name; no project is looked for inside
    expect([...win.opened, ...mac.opened]).toEqual([]);
    expect(JSON.stringify([win.r, mac.r])).not.toContain(MARK);
  });

  test("the catalog parser sees a quoted key, a flow mapping, a merge key and an alias", () => {
    const entry = (extra: string) => `signals:\n  - paths: [.x]\n    kind: tool\n    tag: x\n    means: Says x.\n    sensitivity: plain\n${extra}projects: []\n`;
    expect(() => parseCatalog(entry('    "sensitivity": secret\n'))).toThrow("stands twice");
    expect(() => parseCatalog(entry("    'sensitivity': secret\n"))).toThrow("stands twice");
    expect(() => parseCatalog(entry('    "sens\\u0069tivity": secret\n'))).toThrow("plain key");
    expect(() => parseCatalog(entry("  - {paths: [.y], kind: tool, tag: y, means: Says y., sensitivity: plain, sensitivity: secret}\n"))).toThrow("flow mapping");
    expect(() => parseCatalog(entry("    except: {a: 1}\n"))).toThrow("flow mapping");
    expect(() => parseCatalog(entry("    <<: *base\n"))).toThrow("flow mapping");
    expect(() => parseCatalog(entry("    ? sensitivity\n"))).toThrow("flow mapping");
    // a flow list and a quoted brace in a value are fine
    expect(parseCatalog(entry("").replace("tag: x", 'tag: "x"')).entries.length).toBe(1);
  });

  test("a macOS file that is only a size (moved to the cloud) is not read, below Documents too", () => {
    const sb = sandbox();
    put(sb, "Documents/app/package.json", `{"name":"${"cloudy"}"}`);
    put(sb, "dev/app/package.json", `{"name":"local"}`);
    const fake = (rel: string) => (rel.startsWith("Documents/") ? { blocks: 0n } : { blocks: 8n }); // NTFS reports no blocks at all: say what macOS would
    const { r, opened } = analyze(sb, ["project-names"], { platform: "macos", more: { statOverride: fake } });
    expect(opened).toEqual(["dev/app/package.json"]);
    expect(r.read.map((x) => x.value)).toEqual(["local"]);
    expect(r.refused).toEqual([{ rel: "Documents/app/package.json", why: "offloaded" }]);
    expect(signalLines(r, true).some((l) => l.startsWith("refused\tDocuments/app/package.json\toffloaded\t"))).toBe(true);
    // the same file is read on Linux: the check is macOS's
    expect(analyze(sb, ["project-names"], { more: { statOverride: fake } }).r.read.map((x) => x.value).sort()).toEqual(["cloudy", "local"]);
  });

  test("a sparse file with a size and no blocks is refused on macOS (the real stat)", () => {
    const sb = sandbox();
    put(sb, "dev/app/package.json", "");
    truncateSync(join(sb.home, "dev/app/package.json"), 4096);
    const st = statSync(join(sb.home, "dev/app/package.json"));
    if (st.blocks !== 0) return; // this file system allocates at once
    const { opened, r } = analyze(sb, ["project-names"], { platform: "macos" });
    expect(opened).toEqual([]);
    expect(r.refused.map((x) => x.why)).toEqual(["offloaded"]);
  });

  test("Windows without a file id: a sensitive source is not read, a plain one is, and it is told", () => {
    const sb = sandbox();
    put(sb, ".ssh/config", "Host box\n");
    put(sb, ".npmrc", `//registry.npmjs.org/:_authToken=${MARK}\n`);
    put(sb, ".zshrc", "export ZAI_API_KEY=x\n");
    const noId = () => ({ ino: 0n });
    const { r, opened } = analyze(sb, ["ssh-hosts", "registry-keys", "env-names"], { platform: "windows", more: { statOverride: noId } });
    expect(opened).toEqual([".zshrc"]);
    expect(r.read.map((x) => x.value)).toEqual(["ZAI_API_KEY"]);
    expect(r.refused.map((x) => `${x.rel}:${x.why}`).sort()).toEqual([".npmrc:no-file-id", ".ssh/config:no-file-id"]);
    expect(signalLines(r, true).filter((l) => l.startsWith("refused\t")).length).toBe(2);
    expect(JSON.stringify(r)).not.toContain(MARK);
  });

  test("Linux: a folder swapped for a link between the check and the open is caught by the descriptor's path", () => {
    if (process.platform !== "linux") return;
    const sb = sandbox();
    put(sb, "dev/app/package.json", `{"name":"swapped"}`);
    const swap = (rel: string) => {
      // the same file, reached through another folder: the inode and the device stay the same
      renameSync(join(sb.home, "dev/app"), join(sb.home, "dev/app2"));
      symlinkSync(join(sb.home, "dev/app2"), join(sb.home, "dev/app"));
      void rel;
    };
    const { r, opened } = analyze(sb, ["project-names"], { more: { onRead: swap } });
    expect(opened).toEqual([]);
    expect(r.read).toEqual([]);
    expect(r.refused).toEqual([{ rel: "dev/app/package.json", why: "moved" }]);
  });

  test("PATH entries on a network path are never touched; on Windows only the local drives count", () => {
    expect(touchableDirs(["//server/share/bin", "/usr/bin", "\\\\srv\\x"].join(delimiter), "linux")).toEqual(["/usr/bin"]);
    expect(touchableDirs("\\\\server\\share\\bin;C:\\Windows;D:\\tools;//srv/x;c:/git/bin", "windows", ["C"])).toEqual(["C:\\Windows", "c:/git/bin"]);
    expect(touchableDirs("C:\\Windows;D:\\tools", "windows")).toEqual([]);
    const sb = sandbox();
    tools(sb, "real");
    // on Windows only the named local drives count: name the drive of the scratch folder
    expect(commandCheck(sb.bin, hostPlatform, posix ? [] : [sb.bin.slice(0, 1).toUpperCase()])("real")).toBe(true);
    if (posix) expect(commandCheck(`/${sb.bin}`, "linux")("real")).toBe(false); // //tmp/... names the same folder, but is the network spelling
  });
});

/** A local Ollama in a child process, so that the test's own loop is free while the probe waits. */
async function fakeOllama(logFile: string, body: string | null) {
  const script = `
    const fs = require("node:fs");
    const srv = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(req) { fs.appendFileSync(process.env.LOG, new URL(req.url).pathname + "\\n"); return ${body === null ? 'new Response("no", { status: 500 })' : "new Response(process.env.BODY, { headers: { 'content-type': 'application/json' } })"}; } });
    console.log(srv.port);
    setInterval(() => {}, 1000);
  `;
  const p = Bun.spawn([process.execPath, "-e", script], { env: { LOG: logFile, BODY: body ?? "", PATH: process.env["PATH"] ?? "" }, stdout: "pipe", stderr: "ignore" });
  const reader = p.stdout.getReader();
  const first = await reader.read();
  const port = Number(new TextDecoder().decode(first.value).trim());
  return { port, stop: () => p.kill() };
}

describe("ollama", () => {
  const models = JSON.stringify({ models: [{ name: "llama3.2:3b", size: 1, digest: MARK }, { name: "qwen2.5-coder:7b" }, { name: "bad name; rm" }] });

  test("--read ollama lists the model names and offers a wrapper; nothing else of the answer", async () => {
    const sb = sandbox();
    const log = join(sb.root, "requests.log");
    writeFileSync(log, "");
    const srv = await fakeOllama(log, models);
    try {
      expect(probeOllama(srv.port)).toEqual(["llama3.2:3b", "qwen2.5-coder:7b"]);
      expect(readFileSync(log, "utf8")).toBe("/api/tags\n");
      const { r } = analyze(sb, ["ollama"], { more: { ollamaProbe: () => probeOllama(srv.port) } });
      expect(r.read.map((x) => `${x.source}:${x.value}`)).toEqual(["ollama:llama3.2:3b", "ollama:qwen2.5-coder:7b"]);
      expect(r.suggestions).toEqual([{ what: "local-wrapper", provider: "ollama", because: "ollama", text: "local models found: create a wrapper?" }]);
      expect(signalLines(r, true)).toContain("suggest\tlocal-wrapper\tollama\tlocal models found: create a wrapper?");
      expect(JSON.stringify(r)).not.toContain(MARK);
    } finally {
      srv.stop();
    }
  });

  test("without --read ollama no request is made, also through ack-survey", async () => {
    const sb = sandbox();
    dir(sb, ".ollama");
    const log = join(sb.root, "requests.log");
    writeFileSync(log, "");
    const srv = await fakeOllama(log, models);
    try {
      let calls = 0;
      const { r } = analyze(sb, [], { more: { ollamaProbe: () => (calls++, []) } });
      expect(calls).toBe(0);
      expect(r.readable.find((x) => x.source === "ollama")?.files).toEqual(["http://127.0.0.1:11434/api/tags"]);
      const env = sb.env({ PATH: `${sb.bin}:${process.env["PATH"] ?? ""}` });
      const out: string[] = [];
      const code = survey(["signals"], env, { out: (t) => out.push(t), err: () => {} }, { helpFile: join(root, "bin", "ack-survey"), arg0: "ack-survey", shareDir: join(root, "share"), ollamaPort: srv.port });
      expect(code).toBe(0);
      expect(readFileSync(log, "utf8")).toBe("");
      // and with the flag the same call asks once
      const out2: string[] = [];
      survey(["signals", "--read", "ollama"], env, { out: (t) => out2.push(t), err: () => {} }, { helpFile: join(root, "bin", "ack-survey"), arg0: "ack-survey", shareDir: join(root, "share"), ollamaPort: srv.port });
      expect(readFileSync(log, "utf8")).toBe("/api/tags\n");
      expect(out2.join("")).toContain("read\tollama\tllama3.2:3b\t1");
    } finally {
      srv.stop();
    }
  });

  test("nothing listening, a failing server and a bad port give no names and no error", async () => {
    const sb = sandbox();
    const log = join(sb.root, "requests.log");
    writeFileSync(log, "");
    const srv = await fakeOllama(log, null);
    try {
      expect(probeOllama(srv.port)).toBeNull();
    } finally {
      srv.stop();
    }
    expect(probeOllama(1)).toBeNull();
    expect(probeOllama(0)).toBeNull();
    const { r } = analyze(sb, ["ollama"], { more: { ollamaProbe: () => null } });
    expect(r.read).toEqual([]);
    expect(r.suggestions).toEqual([]);
  });
});
