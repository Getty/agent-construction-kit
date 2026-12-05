import { afterEach, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { parseCatalog, loadCatalog, SOURCES, type Source } from "./signals-catalog.ts";
import { commandName, historyCommands, projectName, remoteHost, remoteHosts, scan, signalJson, signalLines, sshHosts, type Platform } from "./signals.ts";
import { survey } from "./survey.ts";

const root = join(import.meta.dir, "..", "..");
const catalog = loadCatalog(join(root, "share", "signals.yaml"));
const posix = process.platform !== "win32";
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

function analyze(sb: Sandbox, read: Source[] = [], extra: { platform?: Platform; now?: () => number; waitSec?: number } = {}) {
  const opened: string[] = [];
  const r = scan({
    home: sb.home,
    shown: sb.home,
    platform: extra.platform ?? "linux",
    catalog,
    now: extra.now ?? Date.now,
    waitSec: extra.waitSec ?? 30,
    read,
    onRead: (rel) => opened.push(rel),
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
      expect(rel).toMatch(/^(\.bash_history|\.ssh\/config|\.gitconfig|dev\/[a-z]+\/(\.git\/config|package\.json|Cargo\.toml))$/);
    }
    expect(opened).toContain(".ssh/config");
    for (const secret of [".ssh/id_ed25519", ".ssh/id_ed25519.pub", ".env", ".env.local", ".secrets", ".aws/credentials", ".npmrc", ".netrc", ".docker/config.json", ".kube/config", ".config/gh", ".mozilla", ".gnupg", ".my-token"]) {
      const s = r.signals.find((x) => x.rel === secret);
      expect(s?.sensitivity).toBe("secret");
      expect(s?.size).toBeNull();
      expect(s?.mtime).toBeNull();
      expect(opened).not.toContain(secret);
    }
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
    expect(Object.keys(listed).sort()).toEqual([...SOURCES].sort());
    expect(listed["ssh-hosts"]).toEqual([".ssh/config"]);
    expect(listed["history"]).toEqual([".bash_history"]);
    expect(listed["git-remotes"]).toEqual([".gitconfig", "dev/app/.git/config"]);
    expect(listed["project-names"]).toEqual(["dev/app/package.json", "dev/lib/Cargo.toml"]);
    expect(JSON.stringify(r)).not.toContain(MARK);
  });

  test("--read opens only the files of that source, and only harmless fields come out", () => {
    const sb = sandbox();
    secretHome(sb);
    const values = (src: Source) => analyze(sb, [src]);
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
    expect(git.r.read.map((x) => x.value)).toEqual(["git.example.com", "github.com", "gitlab.example.org"]);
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
    expect(historyCommands(`ls -la\n: 1700000000:0;git commit -m x\nA=1 B=2 make\n#1700000001\n/usr/bin/curl http://u\n\n`, false)).toEqual(["ls", "git", "make", "curl"]);
    expect(historyCommands("- cmd: docker ps\n  when: 1700000000\n- cmd: ghp_abcdefghijklmnop1234 x\n", true)).toEqual(["docker"]);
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

  test("an empty home gives nothing and no error", () => {
    const sb = sandbox();
    const { r } = analyze(sb);
    expect(r.signals).toEqual([]);
    expect(r.roots).toEqual([]);
    expect(r.partial).toBeNull();
    expect(signalLines(r, false)).toEqual([]);
    expect(signalLines(r, true)).toEqual(["signals\t0\t0"]);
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
    expect(code.path).not.toContain("\\");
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
    expect(j.readable.map((x: { source: string }) => x.source).sort()).toEqual(["project-names", "ssh-hosts"]);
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
