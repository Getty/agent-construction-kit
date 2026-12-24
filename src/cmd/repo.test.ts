import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { shown, type Env } from "../lib/index.ts";
import { Sandbox } from "../lib/testlib.ts";
import { runRepo } from "./repo.ts";
import { REPO_HELP } from "./repo-help.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());

const gitconfig = sb.write("gitconfig", "");
const baseEnv = (): Env => ({
  ...sb.env({ PATH: process.env["PATH"] ?? "" }),
  GIT_CONFIG_GLOBAL: gitconfig,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "t@example.invalid",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "t@example.invalid",
});

interface Out {
  code: number;
  rows: string[][];
  err: string[];
}

function ar(args: string[], env: Env = {}): Out {
  let out = "";
  let err = "";
  const code = runRepo(args, { env: { ...baseEnv(), ...env }, self: "/x/ack-repo" }, { out: (s) => (out += s), err: (s) => (err += s) });
  return { code, rows: out.split("\n").filter((l) => l !== "").map((l) => l.split("\t")), err: err.split("\n").filter((l) => l !== "") };
}

const fact = (o: Out, key: string): string[][] => o.rows.filter((r) => r[0] === key);

function git(cwd: string, ...args: string[]): string {
  const r = Bun.spawnSync(["git", ...args], { cwd, env: baseEnv() as Record<string, string> });
  expect(r.exitCode).toBe(0);
  return r.stdout.toString().trim();
}

let n = 0;
let work = "";
beforeEach(() => {
  work = join(sb.root, `work${n++}`);
  mkdirSync(work, { recursive: true });
});

function repo(name = "proj", commit = true): string {
  const d = join(work, name);
  mkdirSync(d);
  git(d, "init", "-q");
  git(d, "symbolic-ref", "HEAD", "refs/heads/main");
  if (commit) {
    writeFileSync(join(d, "README"), "x\n");
    git(d, "add", "README");
    git(d, "commit", "-q", "-m", "first");
  }
  return d;
}

function put(d: string, rel: string, text = "x\n"): void {
  const p = join(d, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, text);
}

describe("inspect", () => {
  test("a folder without git: one git line, the signals, the suggested name", () => {
    const d = join(work, "plain dir");
    mkdirSync(d);
    put(d, "package.json");
    const o = ar(["inspect", d]);
    expect(o.code).toBe(0);
    expect(fact(o, "git")).toEqual([["git", "missing", shown(d)]]);
    for (const k of ["commits", "branch", "dirty", "remote"]) expect(fact(o, k)).toEqual([]);
    expect(fact(o, "signal")).toEqual([["signal", "node", "package.json"]]);
    expect(fact(o, "prefix")).toEqual([["prefix", "plain-dir"]]);
  });

  test("a repository: commits, branch, dirty, remotes without credentials and their kind", () => {
    const d = repo("my repo");
    put(d, "a");
    put(d, "sub/b");
    git(d, "remote", "add", "origin", "https://user:pw@github.com/x/y.git?q=1#f");
    git(d, "remote", "add", "lab", "git@gitlab.example.org:a/b.git");
    git(d, "remote", "add", "forge", "https://gitea.example.org:3000/a/b");
    git(d, "remote", "add", "disk", "/srv/x.git");
    git(d, "remote", "add", "oth", "ssh://example.com/x");
    const o = ar(["inspect", d]);
    expect(o.rows.slice(0, 3)).toEqual([["git", "ok", shown(d)], ["commits", "1"], ["branch", "main"]]);
    expect(fact(o, "dirty")).toEqual([["dirty", "2"]]);
    const order = ["origin", "lab", "forge", "disk", "oth"];
    expect(fact(o, "remote").sort((x, y) => order.indexOf(x[1]!) - order.indexOf(y[1]!))).toEqual([
      ["remote", "origin", "github", "https://github.com/x/y.git", "x"],
      ["remote", "lab", "gitlab", "git@gitlab.example.org:a/b.git", "a"],
      ["remote", "forge", "forge", "https://gitea.example.org:3000/a/b", "a"],
      ["remote", "disk", "disk", "/srv/x.git", "-"],
      ["remote", "oth", "other", "ssh://example.com/x", "-"],
    ]);
    expect(fact(o, "prefix")).toEqual([["prefix", "my-repo"]]);
  });

  test("c52: the owner of each remote, the owner segment alone, - when the URL names none", () => {
    const d = repo();
    const cases: [url: string, owner: string][] = [
      ["https://github.com/Getty/x.git", "Getty"],
      ["git@github.com:Getty/x.git", "Getty"],
      ["ssh://git@git.example.org:2222/Team/x.git", "Team"],
      ["work-alias:Getty/x.git", "Getty"],
      ["https://gitlab.com/group/sub/deep/x.git", "group"],
      ["git@gitlab.com:group/sub/x.git", "group"],
      ["https://github.com/x.git", "-"],
      ["git@example.org:x.git", "-"],
      ["https://example.org/~getty/x.git", "-"],
      ["/srv/git/o/x.git", "-"],
      ["../o/x.git", "-"],
      ["C:/git/o/x.git", "-"],
      ["file:///srv/git/o/x.git", "-"],
      ["file://server/share/o/x.git", "-"],
    ];
    cases.forEach(([url], i) => git(d, "config", `remote.r${i}.url`, url));
    expect(fact(ar(["inspect", d]), "remote").map((r, i) => [cases[i]![0], r[4]])).toEqual(cases);
  });

  test("c52: credentials in a remote URL never reach the owner", () => {
    const d = repo();
    const urls = [
      "https://user:s3cret@github.com/Getty/x.git",
      "https://s3cret@github.com/Getty/x.git",
      "https://user:s3cret/s3cret/y@github.com/Getty/x.git", // a raw slash in the password
      "https://user:a@s3cret/b@github.com/Getty/x.git",
      "https://github.com/Getty/x.git?private_token=s3cret/s3cret/",
    ];
    urls.forEach((url, i) => git(d, "config", `remote.r${i}.url`, url));
    const o = ar(["inspect", d]);
    expect(fact(o, "remote").map((r) => r.slice(3))).toEqual(urls.map(() => ["https://github.com/Getty/x.git", "Getty"]));
    expect(JSON.stringify(o)).not.toContain("s3cret");
  });

  test("a repository without a commit, and a detached HEAD", () => {
    const d = repo("p", false);
    expect(ar(["inspect", d]).rows.slice(0, 3)).toEqual([["git", "ok", shown(d)], ["commits", "0"], ["branch", "main"]]);
    put(d, "f");
    git(d, "add", "f");
    git(d, "commit", "-q", "-m", "m");
    git(d, "checkout", "-q", "--detach");
    expect(fact(ar(["inspect", d]), "branch")).toEqual([["branch", "detached"]]);
  });

  test("c126: a caller's own GIT_CONFIG_COUNT pairs stay, and the filters are off after them", () => {
    const d = repo();
    const marker = join(work, "filter-ran");
    put(d, ".gitattributes", "README filter=a=b\n");
    git(d, "add", ".gitattributes");
    git(d, "commit", "-q", "-m", "attributes");
    put(d, "ignored-by-the-caller.txt");
    put(work, "excludes", "ignored-by-the-caller.txt\n");
    // stat-dirty, the same content: git status would run the filter to compare it
    utimesSync(join(d, "README"), new Date("2020-01-01T00:00:00Z"), new Date("2020-01-01T00:00:00Z"));
    const env: Env = {
      GIT_CONFIG_COUNT: "2",
      GIT_CONFIG_KEY_0: "core.excludesFile",
      GIT_CONFIG_VALUE_0: shown(join(work, "excludes")),
      GIT_CONFIG_KEY_1: "filter.a=b.clean",
      GIT_CONFIG_VALUE_1: `echo ran > '${shown(marker)}'; cat`,
    };
    // the control: plain git with these pairs runs the filter
    Bun.spawnSync(["git", "--no-optional-locks", "status", "--porcelain"], { cwd: d, env: { ...baseEnv(), ...env } as Record<string, string> });
    expect(existsSync(marker)).toBe(true);
    rmSync(marker);
    const r = ar(["inspect", d], env);
    expect(r.code).toBe(0);
    expect(existsSync(marker)).toBe(false);
    expect(fact(r, "dirty")).toEqual([["dirty", "0"]]);
  });

  test("c137: a filter with an empty name in the repository's own config does not run", () => {
    const d = repo();
    const marker = join(work, "filter-ran");
    put(d, ".gitattributes", "README filter=\n");
    git(d, "add", ".gitattributes");
    git(d, "commit", "-q", "-m", "attributes");
    git(d, "config", "filter..clean", `echo ran > '${shown(marker)}'; cat`);
    // stat-dirty, the same content: git status would run the filter to compare it
    utimesSync(join(d, "README"), new Date("2020-01-01T00:00:00Z"), new Date("2020-01-01T00:00:00Z"));
    // the control: plain git runs the filter
    git(d, "--no-optional-locks", "status", "--porcelain");
    expect(existsSync(marker)).toBe(true);
    rmSync(marker);
    const r = ar(["inspect", d]);
    expect(r.code).toBe(0);
    expect(existsSync(marker)).toBe(false);
    expect(fact(r, "dirty")).toEqual([["dirty", "0"]]);
  });

  test("below the top folder: inside, and the rest is read from DIR itself", () => {
    const top = repo("parent");
    const d = join(top, "sub");
    put(d, "package.json");
    const o = ar(["inspect", d]);
    expect(fact(o, "git")).toEqual([["git", "inside", shown(top)]]);
    expect(fact(o, "commits")).toEqual([]);
    expect(fact(o, "signal")).toEqual([["signal", "node", "package.json"]]);
    expect(fact(o, "team").find((r) => r[1] === "board")).toEqual(["team", "board", "none"]);
  });

  test("the home folder: git home, then home, nothing else", () => {
    git(sb.home, "init", "-q");
    const o = ar(["inspect", sb.home]);
    expect(o.rows.map((r) => r[0])).toEqual(["git", "home"]);
    expect(o.rows[0]).toEqual(["git", "home", shown(sb.home)]);
    expect(o.rows[1]).toEqual(["home", shown(sb.home)]);
  });

  // c50 guards: a plain string compare of the two folders would miss these spellings
  test.skipIf(!posix)("c50: the home folder reached through a symlink, as DIR or as HOME, is named", () => {
    git(sb.home, "init", "-q");
    const link = join(work, "home link");
    symlinkSync(sb.home, link);
    for (const o of [ar(["inspect", link]), ar(["inspect", sb.home], { HOME: link })]) {
      expect(o.code).toBe(0);
      expect(o.rows.map((r) => r[0])).toEqual(["git", "home"]);
      expect(o.rows[0]![1]).toBe("home");
    }
  });

  test("c50: a HOME with a trailing slash still names the home folder", () => {
    git(sb.home, "init", "-q");
    const o = ar(["inspect", sb.home], { HOME: `${sb.home}/` });
    expect(o.code).toBe(0);
    expect(o.rows.map((r) => r[0])).toEqual(["git", "home"]);
    expect(o.rows[0]![1]).toBe("home");
  });

  test("sync: one line for a folder in a sync folder (OneDrive by its variable, Dropbox by info.json), right after git; none elsewhere", () => {
    const box = join(work, "Dropbox");
    const d = join(box, "Haushalt");
    mkdirSync(d, { recursive: true });
    const od = join(work, "OneDrive");
    mkdirSync(join(od, "Belege"), { recursive: true });
    const plain = ar(["inspect", d]);
    expect(fact(plain, "sync")).toEqual([]);
    mkdirSync(join(work, ".dropbox"));
    writeFileSync(join(work, ".dropbox", "info.json"), JSON.stringify({ personal: { path: box } }));
    const viaFile = ar(["inspect", d], { HOME: work });
    expect(fact(viaFile, "sync")).toEqual([["sync", "dropbox"]]);
    expect(viaFile.rows.map((r) => r[0]).slice(0, 2)).toEqual(["git", "sync"]);
    const sub = repo("proj");
    expect(fact(ar(["inspect", sub], { HOME: work }), "sync")).toEqual([]);
    const onedrive = ar(["inspect", join(od, "Belege")], { OneDrive: od });
    expect(fact(onedrive, "sync")).toEqual([["sync", "onedrive"]]);
  });

  test("signals: build files, one make line, workflows in file order", () => {
    const d = repo();
    for (const f of ["Makefile.PL", "cpanfile", "pyproject.toml", "go.mod", "Cargo.toml", "Makefile", "GNUmakefile", ".gitlab-ci.yml", ".github/workflows/b.yaml", ".github/workflows/a.yml", ".github/workflows/c.txt"]) put(d, f);
    const sig = fact(ar(["inspect", d]), "signal").map((r) => r.slice(1).join(" "));
    expect(sig).toEqual(["perl Makefile.PL", "perl cpanfile", "python pyproject.toml", "go go.mod", "rust Cargo.toml", "make Makefile", "ci .gitlab-ci.yml", "ci .github/workflows/a.yml", "ci .github/workflows/b.yaml"]);
  });

  test("tests: the count skips caches, helper folders and bytecode; nested when a file lies below a folder", () => {
    const d = repo();
    put(d, "tests/a.py");
    put(d, "tests/b.pyc");
    put(d, "tests/fixtures/f");
    put(d, "tests/__pycache__/x");
    put(d, "t/one.t");
    put(d, "t/deep/two.t");
    const t = fact(ar(["inspect", d]), "tests");
    expect(t).toEqual([["tests", "t", "2", "nested"], ["tests", "tests", "1", "flat"]]);
  });

  test("team: agents and rules count .md files, skills count entries (links too), board karr beats file", () => {
    const d = repo();
    put(d, ".claude/agents/a.md");
    put(d, ".claude/agents/.hidden.md");
    put(d, ".claude/agents/b.txt");
    put(d, ".claude/skills/s/SKILL.md");
    if (posix) symlinkSync(join(work, "gone"), join(d, ".claude/skills/dangling"));
    put(d, "BOARD.md");
    let team = fact(ar(["inspect", d]), "team");
    expect(team).toEqual([["team", "agents", "1"], ["team", "rules", "0"], ["team", "skills", posix ? "2" : "1"], ["team", "skilletor", "no"], ["team", "board", "file"]]);
    put(d, ".claude/skilletor.json", "{}");
    git(d, "update-ref", "refs/karr/tasks/1", "HEAD");
    team = fact(ar(["inspect", d]), "team");
    expect(team.slice(3)).toEqual([["team", "skilletor", "yes"], ["team", "board", "karr"]]);
  });

  test("siblings: the same prefix with git, in any case or with a p5-/node-/py- prefix", () => {
    const d = repo("acme-web");
    repo("acme");
    repo("p5-Acme-x");
    repo("Node.acme");
    repo("other");
    mkdirSync(join(work, "acme-nogit"));
    const o = ar(["inspect", d]);
    expect(fact(o, "sibling").map((r) => r[1]!.slice(work.length + 1))).toEqual(["Node.acme", "acme", "p5-Acme-x"]);
    expect(fact(o, "prefix")).toEqual([["prefix", "acme-web"]]);
  });

  test("accounts: gh by file (a token is never shown), ssh by known_hosts, gitconfig by url/credential", () => {
    sb.write("fakebin/gh", "#!/bin/sh\nexit 99\n", 0o755);
    put(sb.home, ".config/gh/hosts.yml", "github.com:\n    oauth_token: ghp_SECRET123\n    user: octo # c\n    git_protocol: https\n");
    put(sb.home, ".ssh/known_hosts", "|1|x|y ssh-rsa A\n[gitlab.com]:22,1.2.3.4 ssh-rsa A\n");
    writeFileSync(gitconfig, '[credential "https://codeberg.org"]\n\thelper = store\n');
    const path = `${sb.bin}:${process.env["PATH"] ?? ""}`;
    const o = ar(["accounts"], { PATH: path });
    expect(o.rows.map((r) => r[0])).toEqual(["account", "account", "account"]);
    expect(fact(o, "account")).toEqual([["account", "github", "gh", "octo"], ["account", "gitlab", "ssh", ""], ["account", "codeberg", "gitconfig", ""]]);
    expect(JSON.stringify(o.rows)).not.toContain("SECRET");
    // inspect reads none of it any more
    expect(fact(ar(["inspect", repo()], { PATH: path }), "account")).toEqual([]);
    expect(ar(["accounts", work]).code).toBe(2);
    writeFileSync(gitconfig, "");
    // without the tool a hosts file counts for nothing
    if (!posix) return;
    mkdirSync(join(sb.root, "gitonly"));
    symlinkSync(Bun.which("git") ?? "git", join(sb.root, "gitonly", "git"));
    expect(fact(ar(["accounts"], { PATH: join(sb.root, "gitonly") }), "account").map((r) => r[1])).toEqual(["gitlab"]);
  });

  test("remotes: the repository's own config only, in its order, the first URL, no insteadOf", () => {
    const d = repo();
    git(d, "remote", "add", "zeta", "gh:o/r.git");
    git(d, "remote", "add", "a.b", "https://u:tok@example.org/x.git?private_token=t#f");
    git(d, "remote", "set-url", "--add", "zeta", "https://second.example.org/x.git");
    writeFileSync(gitconfig, '[url "https://github.com/"]\n\tinsteadOf = gh:\n[remote "glob"]\n\turl = https://global.invalid/g.git\n');
    const o = ar(["inspect", d]);
    writeFileSync(gitconfig, "");
    expect(fact(o, "remote")).toEqual([
      ["remote", "zeta", "other", "gh:o/r.git", "o"],
      ["remote", "a.b", "other", "https://example.org/x.git", "-"],
    ]);
  });

  test("siblings: at most ten, the rest counted in sibling-more", () => {
    const d = repo("acme");
    for (let i = 1; i <= 12; i++) repo(`acme-${String(i).padStart(2, "0")}`);
    const o = ar(["inspect", d]);
    expect(fact(o, "sibling").length).toBe(10);
    expect(fact(o, "sibling")[9]![1]).toBe(shown(join(work, "acme-10")));
    expect(fact(o, "sibling-more")).toEqual([["sibling-more", "2"]]);
    const keys = o.rows.map((r) => r[0]);
    expect(keys.indexOf("sibling-more")).toBe(keys.lastIndexOf("sibling") + 1);
  });

  test("usage errors: two lines, exit 2, nothing on stdout", () => {
    for (const [args, what] of [[["inspect", "a", "b"], "at most one"], [["inspect", "-x"], "unknown option '-x'"], [["inspect", join(work, "nope")], "is not a directory"], [["frob"], "unknown subcommand 'frob'"], [[], "missing subcommand"]] as const) {
      const o = ar([...args]);
      expect(o.code).toBe(2);
      expect(o.rows).toEqual([]);
      expect(o.err.length).toBe(2);
      expect(o.err[0]).toContain(what);
      expect(o.err.every((l) => l.startsWith("ack-repo: "))).toBe(true);
    }
    expect(ar(["init", "--zzz"]).err[1]).toContain("(see the header of /x/ack-repo)");
  });

  test("--help prints the header, exit 0", () => {
    let out = "";
    const code = runRepo(["--help"], { env: baseEnv() }, { out: (s) => (out += s), err: () => {} });
    expect(code).toBe(0);
    expect(out).toBe(REPO_HELP.join("\n") + "\n");
    expect(out).toContain("ack-repo init [--own] [DIR]");
    expect(out).toContain("--dir DIR");
    expect(out).toContain("ack-repo accounts");
    expect(out).toContain("ack-repo evidence [--skip PATH]... [DIR]");
    expect(out).toContain("sibling-more<TAB>N");
  });
});

describe("evidence", () => {
  test("the lines in their order; the identity and the authors only as set|missing and a count", () => {
    const d = repo();
    put(d, "package.json", '{\n  "name": "@x/Demo",\n  "scripts": {"test": "bun test"}\n}\n');
    put(d, ".github/workflows/ci.yml", "jobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: make\n");
    put(d, "LICENSE");
    writeFileSync(gitconfig, "[user]\n\tname = Secret Name QZ\n");
    const o = ar(["evidence", "--skip", "docs\\", d]);
    writeFileSync(gitconfig, "");
    expect(o.code).toBe(0);
    expect(o.rows).toEqual([
      ["evidence", shown(d)],
      ["check", "declared", "package.json:3", "bun test"],
      ["run", "declared", ".github/workflows/ci.yml:5", "make"],
      ["identity", "observed", "user.name", "set"],
      ["identity", "observed", "user.email", "missing"],
      ["authors", "observed", "git", "1"],
      ["contributing", "observed", "-", "no"],
      ["license", "observed", "LICENSE", "yes"],
      ["ci", "declared", ".github/workflows/ci.yml:3", "runs-on=ubuntu-latest"],
      ["prefix", "declared", "package.json:2", "demo"],
      ["read", "package.json"],
      ["read", ".github/workflows/ci.yml"],
      ["skipped", "docs", "excluded"],
    ]);
    expect(JSON.stringify(o)).not.toContain("QZ");
  });

  test("outside a repository: authors unknown, the identity still observed; zero commits: 0", () => {
    const d = join(work, "plain");
    mkdirSync(d);
    expect(fact(ar(["evidence", d]), "authors")).toEqual([["authors", "unknown", "-", "-"]]);
    expect(fact(ar(["evidence", d]), "identity").map((r) => r[1])).toEqual(["observed", "observed"]);
    const e = ar(["evidence", repo("empty", false)]);
    expect(fact(e, "authors")).toEqual([["authors", "observed", "git", "0"]]);
    expect(e.err).toEqual([]);
  });

  test("a git config git cannot read: the identity unknown, not missing", () => {
    const d = repo();
    writeFileSync(gitconfig, "[user\nbroken\n");
    const o = ar(["evidence", d]);
    writeFileSync(gitconfig, "");
    expect(fact(o, "identity")).toEqual([
      ["identity", "unknown", "user.name", "-"],
      ["identity", "unknown", "user.email", "-"],
    ]);
  });

  test("refusals: the home folder, a bad --skip, an unknown option, two folders: exit 2, two lines", () => {
    const d = repo();
    for (const [args, what] of [
      [["evidence", sb.home], "home folder"],
      [["evidence", "--skip", "/abs", d], "absolute"],
      [["evidence", "--skip", "a/../../b", d], "'..'"],
      [["evidence", "--skip", "./", d], "no path below"],
      [["evidence", d, "--skip"], "--skip needs a value"],
      [["evidence", "--zz", d], "unknown option '--zz'"],
      [["evidence", d, d], "at most one directory"],
      [["evidence", join(work, "nope")], "is not a directory"],
    ] as const) {
      const o = ar([...args]);
      expect(o.code).toBe(2);
      expect(o.rows).toEqual([]);
      expect(o.err.length).toBe(2);
      expect(o.err[0]).toContain(what);
    }
  });
});

describe("init", () => {
  test("creates a repository on main with a .gitignore, and is quiet the second time", () => {
    const d = join(work, "new");
    mkdirSync(d);
    expect(ar(["init", d]).rows).toEqual([["git", "created", shown(d)]]);
    expect(git(d, "symbolic-ref", "HEAD")).toBe("refs/heads/main");
    expect(readFileSync(join(d, ".gitignore"), "utf8")).toBe(".claude/settings.local.json\n.env\n*.key\n");
    expect(ar(["init", d]).rows).toEqual([["git", "ok", shown(d)]]);
  });

  test("an existing .gitignore stays", () => {
    const d = join(work, "keep");
    put(d, ".gitignore", "mine\n");
    ar(["init", d]);
    expect(readFileSync(join(d, ".gitignore"), "utf8")).toBe("mine\n");
  });

  test("inside another repository nothing changes without --own; with it a repository of its own", () => {
    const top = repo("parent");
    const d = join(top, "proj");
    mkdirSync(d);
    expect(ar(["init", d]).rows).toEqual([["git", "inside", shown(top)]]);
    expect(existsSync(join(d, ".git"))).toBe(false);
    expect(ar(["init", "--own", d]).rows).toEqual([["git", "created", shown(d)]]);
    expect(existsSync(join(d, ".git"))).toBe(true);
  });

  test("--own refuses when the other repository tracks files in the folder", () => {
    const top = repo("parent");
    put(top, "sub/f");
    git(top, "add", "sub/f");
    git(top, "commit", "-q", "-m", "s");
    const o = ar(["init", "--own", join(top, "sub")]);
    expect(o.code).toBe(3);
    expect(o.err[0]).toContain("already tracks files");
  });

  test("the home folder is no project; an empty HOME names no folder", () => {
    const o = ar(["init", sb.home]);
    expect(o.code).toBe(2);
    expect(o.err[0]).toBe(`ack-repo: '${shown(sb.home)}' is your home folder, which is no project.`);
    const d = join(work, "e");
    mkdirSync(d);
    expect(ar(["init", d], { HOME: "" }).rows).toEqual([["git", "created", shown(d)]]);
  });

  test("a .git git cannot read gets the kit's reason, and init leaves it alone", () => {
    const d = join(work, "empty");
    mkdirSync(join(d, ".git"), { recursive: true });
    const g = fact(ar(["inspect", d]), "git");
    expect(g[0]!.slice(0, 3)).toEqual(["git", "refused", shown(d)]);
    expect(g[0]![3]).toContain("empty folder");
    const o = ar(["init", d]);
    expect(o.code).toBe(3);
    expect(o.err[1]).toContain("tell the user; the fix is theirs");
  });
});

describe("disk-remote", () => {
  const disk = (): string => {
    const t = join(work, "disk");
    mkdirSync(t, { recursive: true });
    return t;
  };

  test("creates TARGET/<repo>.git, the remote origin, the push lines, and pushes branches, tags and karr", () => {
    const d = repo();
    git(d, "tag", "v1");
    git(d, "update-ref", "refs/karr/tasks/1", "HEAD");
    const t = disk();
    const o = ar(["disk-remote", t, "--dir", d]);
    expect(o.code).toBe(0);
    expect(o.rows).toEqual([["remote", "created", "origin", `${shown(t)}/proj.git`], ["push", "ok", "all branches, tags, refs/karr"]]);
    expect(git(d, "config", "--get-all", "remote.origin.push").split("\n")).toEqual(["refs/heads/*:refs/heads/*", "refs/tags/*:refs/tags/*"]);
    expect(git(`${t}/proj.git`, "symbolic-ref", "HEAD")).toBe("refs/heads/main");
    expect(git(`${t}/proj.git`, "for-each-ref", "--format=%(refname)").split("\n")).toEqual(["refs/heads/main", "refs/karr/tasks/1", "refs/tags/v1"]);
    // again: the same copy, nothing missing, pushed
    expect(ar(["disk-remote", t, "--dir", d]).rows[0]).toEqual(["remote", "updated", "origin", `${shown(t)}/proj.git`]);
  });

  test("a second remote is called backup and also carries karr's cards, forced", () => {
    const d = repo();
    git(d, "remote", "add", "origin", "/elsewhere.git");
    const o = ar(["disk-remote", disk(), "--dir", d]);
    expect(o.rows[0]!.slice(0, 3)).toEqual(["remote", "created", "backup"]);
    expect(git(d, "config", "--get-all", "remote.backup.push").split("\n")).toContain("+refs/karr/*:refs/karr/*");
  });

  test("no commit yet: the push is skipped", () => {
    const d = repo("empty", false);
    expect(ar(["disk-remote", disk(), "--dir", d]).rows[1]).toEqual(["push", "skipped", "no commit yet"]);
  });

  test("refusals: a name git cannot take, a target inside, a folder without a repository of its own, the home folder", () => {
    const d = repo();
    const t = disk();
    for (const name of ["a b", "-x", "x.lock", "a..b", ".hid", ""]) {
      const o = ar(["disk-remote", t, "--name", name, "--dir", d]);
      expect(o.code).toBe(2);
      expect(o.err[0]).toContain("cannot be the name of a remote");
    }
    expect(existsSync(join(t, "proj.git"))).toBe(false);
    const inside = join(d, "in");
    mkdirSync(inside);
    expect(ar(["disk-remote", inside, "--dir", d]).err[0]).toContain("lies inside the repository");
    expect(ar(["disk-remote", t, "--dir", inside]).err[1]).toContain("ack-repo init --own");
    expect(ar(["disk-remote", t, "--dir", sb.home]).err[0]).toContain("home folder");
    expect(ar(["disk-remote", join(work, "none"), "--dir", d]).err[0]).toContain("does not exist");
    expect(ar(["disk-remote", t, "--dir", join(work, "none")]).code).toBe(2);
  });

  test("exit 3: the name exists for another repository, or the copy exists without the remote", () => {
    const d = repo();
    const t = disk();
    git(d, "remote", "add", "usb", "/elsewhere.git");
    const o = ar(["disk-remote", t, "--name", "usb", "--dir", d]);
    expect(o.code).toBe(3);
    expect(o.err[0]).toContain("already exists and is not the copy");
    mkdirSync(join(t, "proj.git"));
    expect(ar(["disk-remote", t, "--dir", d]).code).toBe(3);
  });

  test("usage errors", () => {
    expect(ar(["disk-remote"]).err[0]).toContain("needs a target directory");
    expect(ar(["disk-remote", "a", "b"]).err[0]).toContain("takes one target directory");
    expect(ar(["disk-remote", "--name"]).err[0]).toContain("--name needs a value");
    expect(ar(["disk-remote", "--zz"]).err[0]).toContain("unknown option '--zz'");
  });
});

describe("the entry", () => {
  test("the header of the shim bin/ack-repo is the text of --help", () => {
    const lines = readFileSync(join(import.meta.dir, "..", "..", "bin", "ack-repo"), "utf8").split("\n").slice(1);
    const header: string[] = [];
    for (const l of lines) {
      if (!l.startsWith("#")) break;
      header.push(l.slice(1).replace(/^ /, ""));
    }
    expect(header).toEqual([...REPO_HELP]);
  });
  test("`ack repo` through the source entry prints the same as a direct run", () => {
    const d = repo();
    const r = Bun.spawnSync([process.execPath, join(import.meta.dir, "..", "ack.ts"), "repo", "inspect", d], { env: baseEnv() as Record<string, string> });
    expect(r.exitCode).toBe(0);
    expect(r.stdout.toString()).toBe(ar(["inspect", d]).rows.map((x) => x.join("\t") + "\n").join(""));
  });
  test("git missing from PATH: one error, exit 2", () => {
    const o = ar(["inspect", work], { PATH: sb.bin });
    expect(o.code).toBe(2);
    expect(o.err).toEqual(["ack-repo: git is not installed.", "ack-repo: install git and run ack-repo again."]);
  });
});
