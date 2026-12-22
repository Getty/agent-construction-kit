// `ack team` against the bash original (tests/fixtures/team/ack-team.bash, bin/ack-team as
// it was before the port): the same folders go through both, stdout, stderr and the exit code
// must be the same, byte for byte. Plus a few pinned answers, so a bug both share shows.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { copyFileSync, mkdirSync, renameSync, rmSync, symlinkSync, writeFileSync, chmodSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, delimiter, join } from "node:path";
import { runTeam } from "./team.ts";
import { shown } from "../lib/index.ts";
import { Sandbox } from "../lib/testlib.ts";

setDefaultTimeout(120_000);
const posix = process.platform !== "win32";
const root = join(import.meta.dir, "..", "..");
const sb = new Sandbox();
afterAll(() => sb.cleanup());

// the original, next to a copy of share/lib.sh, the way it sat in bin/
const orig = join(sb.root, "orig", "bin", "ack-team");
mkdirSync(join(sb.root, "orig", "bin"), { recursive: true });
mkdirSync(join(sb.root, "orig", "share"), { recursive: true });
copyFileSync(join(root, "tests", "fixtures", "team", "ack-team.bash"), orig);
copyFileSync(join(root, "share", "lib.sh"), join(sb.root, "orig", "share", "lib.sh"));

const gitconfig = sb.write("gitconfig", "");
function env(extra: Record<string, string> = {}): Record<string, string> {
  return {
    HOME: sb.home,
    PATH: posix ? `${sb.bin}:/usr/bin:/bin` : `${sb.bin}${delimiter}${process.env["PATH"] ?? ""}`,
    GIT_CONFIG_GLOBAL: gitconfig,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "t@example.invalid",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "t@example.invalid",
    ACK_TEAM_SELF: orig,
    ...extra,
  };
}

interface Answer {
  out: string;
  err: string;
  code: number;
}

function bash(args: string[], cwd: string, e: Record<string, string>): Answer {
  const r = spawnSync("bash", [orig, ...args], { cwd, env: e, encoding: "utf8" });
  return { out: r.stdout, err: r.stderr, code: r.status ?? -1 };
}

function port(args: string[], cwd: string, e: Record<string, string>): Answer {
  const a: Answer = { out: "", err: "", code: 0 };
  const was = process.cwd();
  process.chdir(cwd);
  try {
    a.code = runTeam(args, { ...e, PWD: cwd }, { out: (t) => (a.out += t), err: (t) => (a.err += t) });
  } finally {
    process.chdir(was);
  }
  return a;
}

/** Both answer alike; returns the port's answer for pinned checks. */
function same(args: string[], cwd: string, extra: Record<string, string> = {}): Answer {
  const e = env(extra);
  // Windows has no bash that names paths and answers the way the original did on Linux: there
  // the port's answer is returned for the pinned checks, and the bash comparison is skipped.
  if (!posix) return port(args, cwd, e);
  const b = bash(args, cwd, e);
  const p = port(args, cwd, e);
  // the ack, leaf and guard lines (the project's ACK file, c77, c79) came after the port: the
  // original has none
  expect({ ...p, out: p.out.replace(/^(ack|leaf|guard)\t[^\n]*\n/gm, "") }).toEqual(b);
  return p;
}

let n = 0;
function git(dir: string, ...args: string[]): void {
  const r = spawnSync("git", args, { cwd: dir, env: env(), encoding: "utf8" });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
}
function put(d: string, rel: string, text: string): void {
  const p = join(d, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, text);
}
function agentText(name: string, o: { skills?: string[] | null; style?: string; desc?: string; tools?: string | undefined; extra?: string } = {}): string {
  const l = ["---", `name: ${name}`];
  if (o.desc !== "") l.push(`description: ${o.desc ?? "Does the work."}`);
  if (o.tools) l.push(`disallowedTools: ${o.tools}`);
  const skills = o.skills === undefined ? ["harbor-core"] : o.skills;
  if (skills !== null) {
    if (o.style === "inline") l.push(`skills: [${skills.join(", ")}]`);
    else {
      l.push("skills:");
      for (const s of skills) l.push(`  - ${s}`);
    }
  }
  if (o.extra) l.push(o.extra);
  l.push("---", "", `You are ${name}.`, "");
  return l.join("\n");
}

const LEAF_WARN = "The role starts no agents, yet Agent is not in its disallowedTools. Add Agent to disallowedTools; a line in the body does not stop it.";
const PUSH_ASK = ["Bash(git push *)", "Bash(git * push *)"];
const GUARD_OK = `{"permissions": {"ask": ["${PUSH_ASK[0]}", "${PUSH_ASK[1]}"]}}\n`;
const ACK_HEADER = "<!-- ack: shape=project manager=none board=file committer=main outside_input=on headless=off settings_guard=public-push -->\n";
const HOMELAB_SYSTEMS = ["proxmox", "nas", "network", "backup", "containers", "dns", "monitoring", "home"];

/** A good team in its own repository; `remote` adds a remote, `board` is "file" or "karr". */
function team(o: { remote?: boolean; board?: "file" | "karr" | "none" } = {}): string {
  const d = join(sb.root, `work/t${++n}`);
  mkdirSync(d, { recursive: true });
  git(d, "init", "-q");
  git(d, "symbolic-ref", "HEAD", "refs/heads/main");
  for (const r of ["scout", "worker", "test-writer", "reviewer"]) {
    const ro = r === "scout" || r === "reviewer";
    const tools = ro ? "Edit, Write, Agent" : r === "test-writer" ? "Agent" : undefined;
    put(d, `.claude/agents/harbor-${r}.md`, agentText(`harbor-${r}`, { tools }));
  }
  put(d, ".claude/settings.json", GUARD_OK);
  put(d, ".claude/skills/harbor-core/SKILL.md", "---\nname: harbor-core\n---\n");
  put(d, ".claude/rules/harbor.md", ACK_HEADER + "Be careful.\n");
  if ((o.board ?? "file") === "file") put(d, "BOARD.md", "# Board\n\n## Todo\n\n## In progress\n\n## Review\n\n## Done\n");
  put(d, "CLAUDE.md", "# harbor\n\nAgents: harbor-scout, harbor-worker, harbor-test-writer, harbor-reviewer.\n");
  put(d, "README", "x\n");
  git(d, "add", "-A");
  git(d, "commit", "-q", "-m", "first");
  if (o.board === "karr") git(d, "update-ref", "refs/karr/board", "HEAD");
  if (o.remote !== false) git(d, "remote", "add", "origin", join(sb.root, "elsewhere.git"));
  return d;
}

describe.skipIf(!posix)("check against the bash original", () => {
  test("a good team prints only ok lines", () => {
    const d = team();
    put(d, "OWNERS", "README\tmain\n.claude/\tmain\n");
    put(d, ".ack.md", "# Decisions\n\nFour agents, a file board.\n");
    const a = same(["check"], d);
    expect(a.code).toBe(0);
    expect(a.out.split("\n").filter((l) => l !== "" && !l.split("\t")[1]!.startsWith("ok"))).toEqual([]);
    expect(a.err).toBe("");
  });
  test("a directory argument, an absolute one and a relative one", () => {
    const d = team();
    same(["check", d], sb.root);
    same(["check", `work/t${n}`], sb.root);
    same(["check", `${d}/`], sb.root);
    same(["check", `${d}/../t${n}`], sb.root);
  });
  test("agent files: no frontmatter, no name, briefing key, no description, a BOM, CRLF, tabs", () => {
    const d = team();
    put(d, ".claude/agents/a-plain.md", "No frontmatter.\n");
    put(d, ".claude/agents/b-noname.md", "---\ndescription: x\n---\n");
    put(d, ".claude/agents/c-empty-name.md", "---\nname:\ndescription: x\n---\n");
    put(d, ".claude/agents/d-briefing.md", "---\nname: d\ndescription: x\nbriefing:\n  skills:\n    - zed\n---\n");
    put(d, ".claude/agents/e-nodesc.md", agentText("e", { desc: "" }));
    put(d, ".claude/agents/f-bom.md", "\uFEFF---\r\nname: f\r\ndescription: x\r\nskills:\r\n  - bom-skill\r\n---\r\n");
    put(d, ".claude/agents/g-tab.md", "---\nname: g\ndescription: x\nskills:\n\t- tab-skill\n---\n");
    put(d, ".claude/agents/h-unclosed.md", "---\nname: h\ndescription: x\nskills: [a, 'b' , \"c\" # not a comment]\n");
    put(d, ".claude/agents/i-quoted.md", "---\nname: \"i\" # c\ndescription: 'x'\nskills: one # trailing\n---\n");
    put(d, ".claude/agents/j-mixed.md", "---\nname: j\ndescription: x\n# a comment\nother: y\nskills:\n- no-indent\n- 'quoted'\n  - [odd]\nlater: z\n---\nskills: after\n");
    put(d, ".claude/agents/k-two words.md", "---\nname: k\ndescription: x\nskills: [a b, c]\n---\n");
    put(d, ".claude/agents/.local.l-local.md", agentText("l", { tools: "Edit" }).replace("l", "l-scout"));
    put(d, ".claude/agents/sub/m-nested.md", agentText("m"));
    put(d, ".claude/agents/not-an-agent.txt", "x");
    same(["check"], d);
  });
  test("skills: plain names, the project, HOME, plugin:skill in the cache", () => {
    const d = team();
    put(d, ".claude/skills/in-home-too/SKILL.md", "x");
    put(sb.home, ".claude/skills/home-skill/SKILL.md", "x");
    put(sb.home, ".claude/skills/dir-only/README", "x");
    put(sb.home, ".claude/plugins/cache/market/plug/1.2.3/skills/there/SKILL.md", "x");
    put(sb.home, ".claude/plugins/cache/.hidden/plug2/1.0/skills/there/SKILL.md", "x");
    put(d, ".claude/agents/s-skills.md", agentText("s", { skills: ["home-skill", "dir-only", "plug:there", "plug:gone", "plug2:there", "nowhere", ":x", "a:b:c", "harbor-core", "home-skill"] }));
    put(d, ".claude/agents/t-inline.md", agentText("t", { skills: ["home-skill", "other-gone"], style: "inline" }));
    same(["check"], d);
    same(["check"], d, { HOME: join(sb.root, "no-such-home") });
  });
  if (posix) {
    test("symlinked and dangling agent files, an agents folder that is a link", () => {
      const d = team();
      symlinkSync(join(d, ".claude/agents/harbor-worker.md"), join(d, ".claude/agents/link.md"));
      symlinkSync(join(d, "nowhere.md"), join(d, ".claude/agents/dangling.md"));
      symlinkSync(join(d, ".claude"), join(d, ".claude/agents/dirlink.md"));
      same(["check"], d);
      const e = team();
      const real = join(sb.root, "real-agents");
      mkdirSync(real);
      copyFileSync(join(d, ".claude/agents/harbor-worker.md"), join(real, "x.md"));
      git(e, "rm", "-rq", ".claude/agents");
      symlinkSync(real, join(e, ".claude/agents"));
      same(["check"], e);
      const f = team();
      git(f, "rm", "-rq", ".claude/rules");
      symlinkSync(join(f, ".claude/skills"), join(f, ".claude/rules"));
      same(["check"], f);
    });
  }
  test("settings, readonly roles, rules", () => {
    const d = team();
    put(d, ".claude/settings.json", '{"enabledPlugins": {"briefing@getty": true}}');
    put(d, ".claude/settings.local.json", "{not json");
    put(d, ".claude/agents/x-checker.md", agentText("x-checker", { tools: "Edit,Write" }));
    put(d, ".claude/agents/y-coordinator.md", agentText("y-coordinator", { tools: "Editor, Writer" }));
    put(d, ".claude/agents/z-scout.md", "---\nname: z-scout\ndescription: x\ndisallowedTools:\n  - Edit\n  - Write\n---\n");
    put(d, ".claude/agents/w-reviewer.md", "---\nname: w-reviewer\ndescription: x\ndisallowedTools: Edit\n- Write\n---\n");
    put(d, ".claude/agents/v-scout.md", "---\nname: v-scout\ndescription: x\ndisallowedTools: [Edit, Write]\n---\n");
    same(["check"], d);
    const e = team();
    git(e, "rm", "-rq", ".claude/rules");
    same(["check"], e);
    put(e, ".claude/rules/notes.txt", "x");
    same(["check"], e);
    put(e, ".claude/rules/sub/deep.md", "x");
    same(["check"], e);
  });
  test("the board: karr refs, a file with headings, fences, markup, none", () => {
    same(["check"], team({ board: "karr" }));
    same(["check"], team({ board: "none" }));
    const d = team();
    for (const board of [
      "# Todo\n## In Progress\n### REVIEW\n#### Done\n",
      "# **Todo** ##\n## _In progress_\n## `Review`\n## Done #\n",
      "```\n# Todo\n# In progress\n```\n# Review\n~~~\n# Done\n",
      "    # Todo\n\t# In progress\n   # Review\n####### Done\n#Todo\n",
      "# Todo\r\n# In progress\r\n# Review\r\n# Done\r\n",
      "# Todo\n# in  progress\n# Reviews\n",
      "",
    ]) {
      put(d, "BOARD.md", board);
      same(["check"], d);
    }
  });
  test("claude-md: named, unnamed, a name inside another name, no file", () => {
    const d = team();
    put(d, "CLAUDE.md", "harbor-scout, harbor-worker\nxharbor-test-writer harbor-reviewer-2\n");
    same(["check"], d);
    put(d, "CLAUDE.md", "harbor-scout harbor-worker harbor-test-writer harbor-reviewer");
    same(["check"], d);
    put(d, ".claude/agents/dot.name.md", agentText("dot"));
    put(d, "CLAUDE.md", "dot.name harbor-scout harbor-worker harbor-test-writer harbor-reviewer");
    same(["check"], d);
    git(d, "rm", "-q", "-f", "CLAUDE.md");
    same(["check"], d);
  });
  test("git: no repository, no remote, a repository git refuses", () => {
    const d = team({ remote: false });
    same(["check"], d);
    const plain = join(sb.root, "work", `plain${++n}`);
    put(plain, ".claude/rules/r.md", "x");
    same(["check"], plain);
    const broken = join(sb.root, "work", `broken${++n}`);
    put(broken, ".git", "gitdir: /nowhere/at/all\n");
    same(["check"], broken);
    const empty = join(sb.root, "work", `empty${++n}`);
    mkdirSync(join(empty, ".git"), { recursive: true });
    same(["check"], empty);
    if (posix) {
      const dangling = join(sb.root, "work", `dang${++n}`);
      mkdirSync(dangling, { recursive: true });
      symlinkSync(join(sb.root, "nope"), join(dangling, ".git"));
      same(["check"], dangling);
    }
    same(["check"], join(plain, ".claude"));
    same(["check"], join(d, ".claude"));
  });
  test("a PATH without git", () => {
    const d = team();
    const lean = join(sb.root, "lean-bin");
    mkdirSync(lean, { recursive: true });
    for (const tool of ["bash", "tr", "sed", "grep", "find", "sort", "head", "cat", "ls", "dirname"]) {
      const src = ["/usr/bin", "/bin"].map((p) => join(p, tool)).find((p) => spawnSync("test", ["-x", p]).status === 0);
      if (src && posix) symlinkSync(src, join(lean, tool));
    }
    same(["check"], d, { PATH: lean });
  });
  test("OWNERS: valid, missing, malformed rows, unknown owner, duplicates", () => {
    const d = team();
    same(["check"], d);
    for (const map of [
      "README\tmain\n.claude/\tharbor-worker\n",
      "# c\n\nREADME\tmain\r\nsrc/\tharbor-scout\n",
      "README main\n",
      "README\t\n",
      "README\tmain\textra\n",
      "README\tstranger\n",
      "README\tmain\nREADME\tmain\n",
      "README\tmain\n./README\tmain\n",
      "a/\tmain\na\tmain\na/\tmain\n",
      "/abs\tmain\n",
      "C:/x\tmain\n",
      "a\\b\tmain\n",
      "../out\tmain\n",
      "a/../b\tmain\n",
      "./\tmain\n",
      "\tmain\n",
      "  # indented comment\n   \nREADME\tmain",
    ]) {
      put(d, "OWNERS", map);
      same(["check"], d);
    }
  });
  test("areas: no table, shape=hub, rows of every kind", () => {
    const d = team();
    const area = team();
    const noRepo = join(sb.root, "work", "norepo");
    mkdirSync(noRepo, { recursive: true });
    const inside = join(area, "sub");
    mkdirSync(inside);
    const bareTeam = team({ board: "karr" });
    const noAgents = team();
    git(noAgents, "rm", "-rq", ".claude/agents");
    const noBoard = team({ board: "none" });
    same(["check"], d);
    put(d, ".claude/rules/hub.md", "<!-- ack: shape=hub manager=none -->\n");
    git(d, "add", "-A");
    git(d, "commit", "-q", "-m", "hub");
    same(["check"], d);
    put(d, ".claude/rules/hub.md", "\uFEFF<!-- ack: shape=project shape=hub-x -->\r\n");
    git(d, "add", "-A");
    git(d, "commit", "-q", "-m", "hub2");
    same(["check"], d);
    const tables = [
      "",
      "# only a comment\n\n",
      `${area}\toperations\tfile\n`,
      `${area}/\toperations\tfile\r\n${bareTeam}\tops\tkarr\n`,
      `${sb.home.replace(/^.*\//, "")}\tx\tfile\n`,
      `~/work-here\toperations\tfile\n`,
      `${area}\toperations\n`,
      `${area}\tOperations\tfile\n`,
      `${area}\t1ops\tfile\n`,
      `${area}\tops_x\tfile\n`,
      `${area}\tops-x\tboard\n`,
      `${area}\tops\tfile\n${area}/\tops\tkarr\n`,
      `${join(sb.root, "gone")}\tops\tfile\n`,
      `${noRepo}\tops\tfile\n`,
      `${inside}\tops\tfile\n`,
      `${noAgents}\tops\tfile\n`,
      `${noBoard}\tops\tfile\n${area}\tops\tkarr\n`,
      `${bareTeam}\tops\tkarr\n${bareTeam}x\tops\tkarr\n`,
      `relative/path\tops\tfile\n`,
      `${area}\t  ops  \t  file  \n`,
    ];
    for (const t of tables) {
      put(d, "AREAS", t);
      same(["check"], d);
    }
    put(sb.home, "work-here/.keep", "x");
    put(d, "AREAS", "~/work-here\tops\tfile\n");
    same(["check"], d);
    if (posix) {
      const e = team();
      mkdirSync(join(e, "AREAS"));
      same(["check"], e);
    }
  });
  test("usage errors", () => {
    const d = team();
    same([], d);
    same(["build"], d);
    same(["check", d, d], d);
    same(["check", "--fix"], d);
    same(["check", "-h"], d);
    same(["check", join(sb.root, "nowhere")], d);
    same(["check", join(d, "README")], d);
    same(["check", ""], d);
    same(["owner"], d);
    same(["owner", "--dir"], d);
    same(["owner", "--dir", d, "--dir", d, "x"], d);
    same(["owner", "--bad", "x"], d);
    same(["owner", "--dir", join(sb.root, "nowhere"), "x"], d);
    same(["owner", "--"], d);
  });
  test("help", () => {
    const d = team();
    for (const a of [["--help"], ["-h"], ["help"], ["owner", "--help"], ["owner", "-h"]]) {
      const r = same(a, d);
      expect(r.code).toBe(0);
      expect(r.out).toContain("ack-team check [DIR]");
    }
  });
});

describe.skipIf(!posix)("owner against the bash original", () => {
  function owned(): string {
    const d = team();
    put(d, ".claude/agents/harbor-api.md", agentText("harbor-api"));
    put(d, "OWNERS", "README\tmain\nsrc/\tharbor-worker\nsrc/api/\tharbor-api\nsrc/api/special.ts\tmain\ndocs/\tharbor-reviewer\n");
    return d;
  }
  test("exact paths win, the longest directory prefix wins, the rest is unowned", () => {
    const d = owned();
    const a = same(["owner", "--", "README", "src/a.ts", "src/api/x.ts", "src/api/special.ts", "src/apix.ts", "src", "docs/a/b/c", "zzz"], d);
    expect(a.out.split("\n").slice(0, 4)).toEqual([
      "owner\tok\tREADME\tmain",
      "owner\tok\tsrc/a.ts\tharbor-worker",
      "owner\tok\tsrc/api/x.ts\tharbor-api",
      "owner\tok\tsrc/api/special.ts\tmain",
    ]);
    expect(a.code).toBe(1);
  });
  test("spellings of a requested path", () => {
    const d = owned();
    same(["owner", "--dir", d, "--", "./src/../README", "src//a.ts", "src/./api/y", "src/api/", "../x", "/abs", "C:/x", "a\tb", "a\nb", "a\rb", "", ".", "..", "src\\a.ts"], sb.root);
    same(["owner", "--dir", d, "src/a.ts"], sb.root);
    same(["owner", "--dir", `${d}/`, "src/a.ts"], sb.root);
    same(["owner", "--dir", `work/t${n}`, "src/a.ts"], sb.root);
    // `--dir ""` is left out: bash 5.3 treats `cd ""` as the current folder, bash 5.2 (the CI runner) refuses it.
  });
  test("a missing or invalid map is one missing line", () => {
    const d = team();
    same(["owner", "README"], d);
    put(d, "OWNERS", "README\tstranger\n");
    same(["owner", "README"], d);
    put(d, "OWNERS", "README\tmain\n/abs\tmain\n");
    same(["owner", "README"], d);
  });
  test("an owner named by the frontmatter name, not by the file name", () => {
    const d = team();
    put(d, ".claude/agents/file-name.md", agentText("frontmatter-name"));
    put(d, ".claude/agents/.local.hidden.md", agentText("hidden-name"));
    put(d, "OWNERS", "a\tfrontmatter-name\nb\thidden-name\nc\tfile-name\n");
    same(["owner", "a", "b", "c"], d);
  });
  if (posix) {
    test("an unreadable OWNERS", () => {
      const d = team();
      put(d, "OWNERS", "README\tmain\n");
      chmodSync(join(d, "OWNERS"), 0);
      if (process.getuid?.() !== 0) same(["owner", "README"], d);
      chmodSync(join(d, "OWNERS"), 0o644);
    });
  }
});

describe("pinned answers", () => {
  test("the unknown-subcommand answer is two lines and exit 2", () => {
    const a = port(["build"], sb.root, env());
    expect(a.code).toBe(2);
    expect(a.out).toBe("");
    expect(a.err).toBe(`ack-team: unknown subcommand 'build'.\nack-team: usage: ack-team check [DIR] | owner [--dir DIR] [--] FILE... (see the header of ${shown(orig)}).\n`);
  });
  // A customer's area carries `private` as a fourth field: the admin's scout reads only counts
  // and dates there. The bash original knew three fields only, so these answers are pinned.
  test("an AREAS row may carry private as a fourth field; any other fourth field is malformed", () => {
    const d = team();
    const area = team();
    const check = (table: string) => {
      put(d, "AREAS", table);
      return port(["check"], d, env());
    };
    for (const t of [`${area}\tops\tfile\tprivate\n`, `${area}\tops\tfile\t private \r\n`]) {
      const a = check(t);
      expect(a.out).toContain(`areas\tok\t${area}\t\n`);
      expect(a.out).not.toContain("areas\tmissing");
    }
    const bad: [string, string][] = [
      [`${area}\tops\tfile\textra\n`, "Line 1 of AREAS has a fourth field other than private, the only word allowed there."],
      [`${area}\tops\tfile\tprivate\tx\n`, "Line 1 of AREAS has more than four fields (the fourth is private or absent)."],
    ];
    for (const [t, why] of bad) {
      const a = check(t);
      expect(a.code).toBe(1);
      expect(a.out).toContain(`areas\tmissing\tAREAS\t${why} Rows are folder<TAB>kind<TAB>board; correct the table and run ack-team check again.\n`);
    }
  });
  describe("c51: AREAS folder fields", () => {
    const DUP = "Line 2 of AREAS names a folder that an earlier row names already. Rows are folder<TAB>kind<TAB>board; correct the table and run ack-team check again.";
    /** The `areas` lines of `check` for TABLE, in an admin of its own. */
    const areas = (table: string, extra: Record<string, string> = {}): string[] => {
      const d = team();
      put(d, "AREAS", table);
      return port(["check"], d, env(extra))
        .out.split("\n")
        .filter((l) => l.startsWith("areas\t"));
    };
    /** An area below the sandbox HOME, so it has a `~/` spelling too. */
    const homeArea = (): { area: string; tilde: string } => {
      const made = team();
      const name = `c51-${n}`;
      const area = join(sb.home, name);
      renameSync(made, area);
      return { area, tilde: `~/${name}` };
    };

    test("c51: a leading space and trailing blanks around the folder are trimmed", () => {
      const area = team();
      for (const field of [` ${area}`, `${area}  `, `  ${area} `]) {
        expect(areas(`${field}\tops\tfile\n`)).toEqual([`areas\tok\t${area}\t`]);
      }
    });

    test("c51: a trailing tab after the third field is no fourth field", () => {
      const area = team();
      for (const end of ["\t\n", "\t\r\n"]) {
        expect(areas(`${area}\tops\tfile${end}`)).toEqual([`areas\tok\t${area}\t`]);
      }
    });

    test("c51: one folder written with .. counts once", () => {
      const area = team();
      const twice = `${area}/../${basename(area)}`;
      expect(areas(`${area}\tops\tfile\n${twice}\tops\tfile\n`)).toEqual([`areas\tmissing\tAREAS\t${DUP}`]);
    });

    test("c51: one folder written as ~/ and as an absolute path counts once", () => {
      const { area, tilde } = homeArea();
      // the control: the ~/ spelling alone names the folder
      expect(areas(`${tilde}\tops\tfile\n`)).toEqual([`areas\tok\t${tilde}\t`]);
      expect(areas(`${tilde}\tops\tfile\n${area}\tops\tfile\n`)).toEqual([`areas\tmissing\tAREAS\t${DUP}`]);
      // a HOME with a trailing slash: the two spellings differ as text, only the physical path is one
      expect(areas(`${tilde}\tops\tfile\n${area}\tops\tfile\n`, { HOME: `${sb.home}/` })).toEqual([`areas\tmissing\tAREAS\t${DUP}`]);
    });

    test.skipIf(!posix)("c51: one folder written directly and through a symlink counts once", () => {
      const area = team();
      const link = `${area}-link`;
      symlinkSync(area, link);
      expect(areas(`${area}\tops\tfile\n${link}\tops\tfile\n`)).toEqual([`areas\tmissing\tAREAS\t${DUP}`]);
    });

    test.skipIf(posix)("c132: C:/x and /c/x are one folder on Windows", () => {
      const area = shown(team());
      const bashForm = `/${area[0]!.toLowerCase()}${area.slice(2)}`;
      expect(areas(`${bashForm}\tops\tfile\n`)).toEqual([`areas\tok\t${bashForm}\t`]);
      expect(areas(`${area}\tops\tfile\n${bashForm}\tops\tfile\n`)).toEqual([`areas\tmissing\tAREAS\t${DUP}`]);
    });

    test("c132: a bare drive is no folder on Windows, as C:/ or as /c/", () => {
      const real = Object.getOwnPropertyDescriptor(process, "platform")!;
      Object.defineProperty(process, "platform", { ...real, value: "win32" });
      try {
        for (const drive of ["C:/", "/c/"]) {
          expect([drive, areas(`${drive}\tops\tfile\n`)]).toEqual([
            drive,
            ["areas\tmissing\tAREAS\tLine 1 of AREAS names a folder that is neither absolute nor below ~/. Rows are folder<TAB>kind<TAB>board; correct the table and run ack-team check again."],
          ]);
        }
      } finally {
        Object.defineProperty(process, "platform", real);
      }
    });

    test.skipIf(!posix)("c51: a drive form is no absolute folder on Linux and macOS", () => {
      expect(areas("C:/x\tops\tfile\n")).toEqual([
        "areas\tmissing\tAREAS\tLine 1 of AREAS names a folder that is neither absolute nor below ~/. Rows are folder<TAB>kind<TAB>board; correct the table and run ack-team check again.",
      ]);
    });
  });

  // An area has one home admin (c63): another admin, named in the area's .local.admin.md, that
  // lists it in its AREAS too turns this admin's row into a warn. The bash original had no such check.
  test("an area that another admin, named in its .local.admin.md, lists too is a warn", () => {
    const x = team();
    const y = team();
    const area = team();
    put(x, "AREAS", `${area}\tops\tfile\n`);
    put(y, "AREAS", `${area}/\tops\tfile\n`);
    const admin = (ref: string) => put(area, ".claude/rules/.local.admin.md", `Work for another area: a card on the admin's board in \`${ref}\`.\r\n`);
    admin(`${x}/`);
    const a = port(["check"], y, env());
    expect(a.code).toBe(0);
    expect(a.out).toContain(`areas\twarn\t${area}/\tThe area's .local.admin.md names the admin in ${x}/, whose AREAS lists the area too; an area has one admin. Remove this row here, or move the area: take its row out of that admin's AREAS and point its .local.admin.md at this admin.\n`);
    expect(port(["check"], x, env()).out).toContain(`areas\tok\t${area}\t\n`);
    for (const ref of [y, "nowhere", ""]) {
      admin(ref);
      expect(port(["check"], y, env()).out).toContain(`areas\tok\t${area}/\t\n`);
    }
    admin(x);
    for (const t of [`${area}\tops\n`, `${join(area, "..")}\tops\tfile\n`]) {
      put(x, "AREAS", t);
      expect(port(["check"], y, env()).out).toContain(`areas\tok\t${area}/\t\n`);
    }
  });
  // The ACK file: the setup's decisions for this project, read by the kit's commands only.
  describe("the ACK file", () => {
    const ackLine = (d: string): string[] => {
      const a = port(["check"], d, env());
      const rows = a.out.split("\n").filter((l) => l.startsWith("ack\t"));
      expect(rows.length).toBe(1);
      return rows[0]!.split("\t");
    };
    const decisions = "# Entscheidungen\n\nAgenten: harbor-worker, harbor-reviewer.\nWeggelassen: ein Scout, weil es nur einen Ordner gibt.\nPasswort-Manager: Bitwarden, Schlüssel liegen nur dort.\n";

    test("none: warn, and .ack.md is the name a new one gets; the exit code stays 0", () => {
      const d = team();
      const a = port(["check"], d, env());
      expect(a.code).toBe(0);
      expect(ackLine(d)).toEqual(["ack", "warn", ".ack.md", "no ACK file (ack.md, .ack.md or .claude/ack.md): /agent-setup writes .ack.md with this project's decisions."]);
    });

    test("one at each of the three places counts; a folder of that name does not", () => {
      for (const rel of ["ack.md", ".ack.md", ".claude/ack.md"]) {
        const d = team();
        put(d, rel, decisions);
        expect(ackLine(d)).toEqual(["ack", "ok", rel, ""]);
      }
      const d = team();
      mkdirSync(join(d, "ack.md"));
      put(d, ".claude/ack.md", decisions.replaceAll("\n", "\r\n"));
      expect(ackLine(d)).toEqual(["ack", "ok", ".claude/ack.md", ""]);
    });

    test("several: the first of ack.md, .ack.md, .claude/ack.md counts, the line names the others", () => {
      const d = team();
      for (const rel of [".claude/ack.md", ".ack.md", "ack.md"]) put(d, rel, decisions);
      const [, status, file, text] = ackLine(d);
      expect([status, file]).toEqual(["warn", "ack.md"]);
      expect(text).toBe("counts, as the first of ack.md, .ack.md and .claude/ack.md; also there: .ack.md, .claude/ack.md. Ask the user which one holds the decisions, then merge or remove the others.");
      const two = team();
      for (const rel of [".claude/ack.md", ".ack.md"]) put(two, rel, decisions);
      expect(ackLine(two).slice(1, 3)).toEqual(["warn", ".ack.md"]);
    });

    test("anything that looks like a key: warn with file and line, never the value", () => {
      // test keys only split in the source, so no scanner takes them for real ones
      const secret = "Zq8xLm3NvR7tKp2WcY5hJd";
      const value = "c0ffee" + "B4dK3yV4lu3Xy9Q";
      const cases: [string, string][] = [
        ["sk-" + "ant-" + "api03-" + secret, secret],
        [`Schlüssel: ZAI_API_KEY=${value}`, value],
        [`export ZAI_API_KEY="${value}"`, value],
        ["https://ann:" + "s3cr3t" + "@nas.example/x", "s3cr3t"],
        ["password: " + "hunter" + "2", "hunter" + "2"],
      ];
      for (const [line, hidden] of cases) {
        const d = team();
        put(d, ".ack.md", `# Entscheidungen\n\nAgenten: harbor-worker.\n${line}\nEnde.\n`);
        const a = port(["check"], d, env());
        expect(a.code).toBe(0);
        const row = ackLine(d);
        expect(row.slice(0, 3)).toEqual(["ack", "warn", ".ack.md"]);
        expect(row[3]).toBe("line 4 of .ack.md looks like a key: take it out of the file; if the file was shared or committed, replace the key at its provider.");
        expect(a.out + a.err).not.toContain(hidden);
      }
      // prose about keys is no key
      const d = team();
      put(d, ".ack.md", decisions + "Der Schlüssel steht in ~/.config/agent-construction-kit/zai.env, nie hier.\nPasswort: im Passwort-Manager.\n");
      expect(ackLine(d)).toEqual(["ack", "ok", ".ack.md", ""]);
    });

    test("a key in a file that does not count is named all the same; several files and a key make one line", () => {
      const d = team();
      put(d, "ack.md", decisions);
      put(d, ".claude/ack.md", "x\n" + "gh" + "p_" + "A1b2C3d4E5f6G7h8I9j0K1l2M3n4\n");
      const [, status, file, text] = ackLine(d);
      expect([status, file]).toEqual(["warn", "ack.md"]);
      expect(text).toStartWith("line 2 of .claude/ack.md looks like a key: ");
      expect(text).toContain("; counts, as the first of ack.md, .ack.md and .claude/ack.md; also there: .claude/ack.md.");
    });

    test.skipIf(!posix || process.getuid?.() === 0)("an ACK file that cannot be read is missing, exit 1", () => {
      const d = team();
      put(d, ".ack.md", decisions);
      chmodSync(join(d, ".ack.md"), 0o000);
      const a = port(["check"], d, env());
      expect(a.code).toBe(1);
      expect(ackLine(d)).toEqual(["ack", "missing", ".ack.md", "cannot be read: check its permissions, then run ack-team check again."]);
      chmodSync(join(d, ".ack.md"), 0o644);
    });
  });

  // c107: a shared project (the ACK file says `Project: shared`) names no machine of the user
  // in its fixed files: CLAUDE.md and the .md and .json files below .claude/.
  describe("a shared project (c107)", () => {
    const TAIL = ", and a shared project's fixed files name no machine of yours. Move it to .claude/rules/.local.<name>.md, which git does not keep.";
    const OK = ["shared", "ok", ".ack.md", ""];
    /** The shared lines of a check, with this machine's name given as HOST. */
    const shared = (d: string, o: { host?: string; extra?: Record<string, string>; code?: number } = {}): string[][] => {
      const a: Answer = { out: "", err: "", code: 0 };
      const was = process.cwd();
      process.chdir(d);
      try {
        a.code = runTeam(["check"], { ...env(o.extra), PWD: d }, { out: (t) => (a.out += t), err: (t) => (a.err += t) }, undefined, o.host ?? "nohost");
      } finally {
        process.chdir(was);
      }
      expect(a.code).toBe(o.code ?? 0);
      return a.out.split("\n").filter((l) => l.startsWith("shared\t")).map((l) => l.split("\t"));
    };
    const sharedTeam = (line = "- Project: shared, public on GitHub.\n"): string => {
      const d = team();
      put(d, ".ack.md", `# harbor\n\n${line}`);
      return d;
    };
    const withSsh = (text: string, f: () => void): void => {
      put(sb.home, ".ssh/config", text);
      try {
        f();
      } finally {
        rmSync(join(sb.home, ".ssh"), { recursive: true, force: true });
      }
    };

    test("no shared line without the line `Project: shared`", () => {
      const d = team();
      put(d, "CLAUDE.md", `# harbor\n\nAgents: harbor-scout, harbor-worker, harbor-test-writer, harbor-reviewer.\nSee ${sb.home}/x.\n`);
      expect(shared(d)).toEqual([]);
      put(d, ".ack.md", "# harbor\n\n- Project: own, only me.\n");
      expect(shared(d)).toEqual([]);
      put(d, ".ack.md", "# harbor\n\n- Project: shared-ish.\nThe project is shared, says nobody.\n");
      expect(shared(d)).toEqual([]);
      // the ACK file that counts decides: ack.md comes before .ack.md
      put(d, ".ack.md", "- Project: shared, public.\n");
      put(d, "ack.md", "- Project: own, only me.\n");
      expect(shared(d)).toEqual([]);
    });

    test("clean files: ok, in any spelling of the line, with and without \\r; right after the ack line", () => {
      for (const line of ["- Project: shared, public.\n", "- Project: shared, public.\r\n", "* project: SHARED, public.\n", "  Project:shared\n", "- Project: shared\r\n"]) {
        expect(shared(sharedTeam(line))).toEqual([OK]);
      }
      const d = sharedTeam();
      const a = port(["check"], d, env());
      const names = a.out.split("\n").map((l) => l.split("\t")[0]);
      expect(names[names.indexOf("ack") + 1]).toBe("shared");
    });

    test("a home path: HOME and USERPROFILE, in the / and the \\ spelling, never the value itself", () => {
      const back = sb.home.replaceAll("/", "\\");
      const fwd = sb.home.replaceAll("\\", "/");
      for (const text of [`${fwd}/bin/tool`, `${back}\\bin\\tool`, `in ${fwd}.`, `"${fwd}"`, fwd]) {
        const d = sharedTeam();
        put(d, ".claude/rules/x.md", `fine\nRun ${text} first.\n`);
        const rows = shared(d);
        expect(rows).toEqual([["shared", "warn", ".claude/rules/x.md", `line 2 names a home path${TAIL}`]]);
      }
      // a longer name that only starts like the home is another folder
      for (const text of [`${fwd}2/x`, `${fwd}-old/x`, `${fwd}.bak/x`]) {
        const d = sharedTeam();
        put(d, ".claude/rules/x.md", `Run ${text} first.\n`);
        expect(shared(d)).toEqual([OK]);
      }
      const profile = "C:\\Users\\Jane Doe";
      const d = sharedTeam();
      put(d, ".claude/settings.json", `{"x": "C:/Users/Jane Doe/.cache"}\n`);
      expect(shared(d, { extra: { USERPROFILE: profile } })).toEqual([["shared", "warn", ".claude/settings.json", `line 1 names a home path${TAIL}`]]);
      expect(shared(d)).toEqual([OK]);
      // a JSON-escaped path doubles every \\: still the home
      const esc = sharedTeam();
      put(esc, ".claude/settings.json", `{"x": "C:\\\\Users\\\\Jane Doe\\\\bin"}\n`);
      expect(shared(esc, { extra: { USERPROFILE: profile } })).toEqual([["shared", "warn", ".claude/settings.json", `line 1 names a home path${TAIL}`]]);
      // a path that only ends like the home is another folder
      for (const text of [`/srv${fwd}/bin`, `x${fwd}/bin`, `.${fwd}/bin`, `\\srv${back}\\bin`]) {
        const other = sharedTeam();
        put(other, ".claude/rules/x.md", `Run ${text} first.\n`);
        expect(shared(other)).toEqual([OK]);
      }
      // a HOME of / or empty names nothing
      const root = sharedTeam();
      put(root, ".claude/rules/x.md", "Run /bin/tool.\n");
      expect(shared(root, { extra: { USERPROFILE: "/" } })).toEqual([OK]);
      expect(shared(root, { extra: { USERPROFILE: "" } })).toEqual([OK]);
    });

    test("a home path in other case counts on Windows only", () => {
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "Run C:\\USERS\\JANE DOE\\x.\n");
      const rows = shared(d, { extra: { USERPROFILE: "C:\\Users\\Jane Doe" } });
      if (posix) expect(rows).toEqual([OK]);
      else expect(rows).toEqual([["shared", "warn", ".claude/rules/x.md", `line 1 names a home path${TAIL}`]]);
    });

    test("c108: a version number v10.1.2.3 is no address", () => {
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "Pinned at v10.1.2.3 since spring.\n");
      expect(shared(d)).toEqual([OK]);
    });

    test("c108: a documented network range is no address; a host's address before a / still is", () => {
      for (const range of ["192.168.0.0/16", "10.0.0.0/8", "172.16.0.0/12"]) {
        const d = sharedTeam();
        put(d, ".claude/rules/x.md", `Private ranges such as ${range} stay local.\n`);
        expect(shared(d)).toEqual([OK]);
      }
      // a URL path is no prefix length
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "Open http://192.168.1.20/admin there.\n");
      expect(shared(d)).toEqual([["shared", "warn", ".claude/rules/x.md", `line 1 names the address 192.168.1.20${TAIL}`]]);
    });

    test("c132: an address right after an escaped line break or tab is found, one in a word is not", () => {
      for (const esc of ["\\n", "\\r", "\\t"]) {
        const d = sharedTeam();
        put(d, ".claude/settings.json", `{"x": "hosts:${esc}10.0.0.5"}\n`);
        expect(shared(d)).toEqual([["shared", "warn", ".claude/settings.json", `line 1 names the address 10.0.0.5${TAIL}`]]);
      }
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "ip10.0.0.5, n10.0.0.5 and \\v10.0.0.5\n");
      expect(shared(d)).toEqual([OK]);
    });

    test("c132: a home path right after an escaped line break or tab is found, one in a longer path is not", () => {
      const extra = { USERPROFILE: "C:\\Users\\Jane Doe" };
      for (const esc of ["\\n", "\\r", "\\t"]) {
        for (const path of [sb.home.replaceAll("\\", "/"), "C:/Users/Jane Doe", "/c/Users/Jane Doe"]) {
          const d = sharedTeam();
          put(d, ".claude/settings.json", `{"x": "run:${esc}${path}/bin/tool"}\n`);
          expect([esc, path, shared(d, { extra })]).toEqual([esc, path, [["shared", "warn", ".claude/settings.json", `line 1 names a home path${TAIL}`]]]);
        }
      }
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "Run n/c/Users/Jane Doe/x and \\v/c/Users/Jane Doe/x first.\n");
      expect(shared(d, { extra })).toEqual([OK]);
    });

    test("c132: the drive of the home in either case, and as WSL and Cygwin name it", () => {
      for (const profile of ["C:\\Users\\Jane Doe", "c:\\Users\\Jane Doe"]) {
        const extra = { USERPROFILE: profile };
        for (const drive of ["C:", "c:", "/c", "/C", "/mnt/c", "/cygdrive/c", "file:///c:", "file:///mnt/c"]) {
          const d = sharedTeam();
          put(d, ".claude/rules/x.md", `Run ${drive}/Users/Jane Doe/bin/tool first.\n`);
          expect([drive, shared(d, { extra })]).toEqual([drive, [["shared", "warn", ".claude/rules/x.md", `line 1 names a home path${TAIL}`]]]);
        }
        // another drive, or the same words inside another path
        for (const text of ["d:/Users/Jane Doe/x", "/mnt/d/Users/Jane Doe/x", "/srv/mnt/c/Users/Jane Doe/x", "/mnt/x/c/Users/Jane Doe/x"]) {
          const d = sharedTeam();
          put(d, ".claude/rules/x.md", `Run ${text} first.\n`);
          expect([text, shared(d, { extra })]).toEqual([text, [OK]]);
        }
      }
    });

    test("c108: the Git Bash form of the home path (/c/Users/<name>) is found", () => {
      const extra = { USERPROFILE: "C:\\Users\\Jane Doe" };
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "Run /c/Users/Jane Doe/bin/tool first.\n");
      expect(shared(d, { extra })).toEqual([["shared", "warn", ".claude/rules/x.md", `line 1 names a home path${TAIL}`]]);
      // inside another path, or only the start of another name: no home
      for (const text of ["/srv/c/Users/Jane Doe/bin", "/c/Users/Jane Doe2/bin"]) {
        const other = sharedTeam();
        put(other, ".claude/rules/x.md", `Run ${text} first.\n`);
        expect(shared(other, { extra })).toEqual([OK]);
      }
    });

    test("c108: a file URL of the home (file:///C:/Users/<name>/...) is found", () => {
      const extra = { USERPROFILE: "C:\\Users\\Jane Doe" };
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "See file:///C:/Users/Jane Doe/notes.md there.\n");
      expect(shared(d, { extra })).toEqual([["shared", "warn", ".claude/rules/x.md", `line 1 names a home path${TAIL}`]]);
    });

    test("this machine's name, full and before the first dot, as a whole word", () => {
      for (const [text, name] of [["Deploy to build-box.example.lan.", "build-box.example.lan"], ["Deploy to BUILD-BOX now.", "BUILD-BOX"]] as const) {
        const d = sharedTeam();
        put(d, "CLAUDE.md", `# harbor\n\nAgents: harbor-scout, harbor-worker, harbor-test-writer, harbor-reviewer.\n${text}\n`);
        expect(shared(d, { host: "build-box.example.lan" })).toEqual([["shared", "warn", "CLAUDE.md", `line 4 names the host ${name}${TAIL}`]]);
      }
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "No build-boxes, no my-build-box, no build-box2.\n");
      expect(shared(d, { host: "build-box.example.lan" })).toEqual([OK]);
      // a bare word and localhost are no machine names
      put(d, ".claude/rules/x.md", "The dev branch on localhost.\n");
      expect(shared(d, { host: "dev" })).toEqual([OK]);
      expect(shared(d, { host: "localhost" })).toEqual([OK]);
      // nor are localhost.localdomain, localhost6 and localhost6.localdomain6
      put(d, ".claude/rules/x.md", "Serve on localhost.localdomain, localhost6 and localhost6.localdomain6.\n");
      for (const host of ["localhost.localdomain", "localhost6", "localhost6.localdomain6"]) expect(shared(d, { host })).toEqual([OK]);
    });

    test("the hosts of ~/.ssh/config: Host and HostName, no patterns, no bare word, no forge", () => {
      withSsh("# my hosts\r\nHost nas build-vm-01 *.lan !x\r\n  HostName = 10.1.2.3\r\nHost=gitbox\r\n  HostName git.home.arpa\r\nHost dev\n  HostName github.com\nInclude other.conf\n", () => {
        for (const name of ["build-vm-01", "git.home.arpa", "10.1.2.3"]) {
          const d = sharedTeam();
          put(d, ".claude/agents/harbor-worker.md", agentText("harbor-worker", { extra: `# reach ${name} first` }));
          expect(shared(d)).toEqual([["shared", "warn", ".claude/agents/harbor-worker.md", `line 6 names the host ${name}${TAIL}`]]);
        }
        const d = sharedTeam();
        put(d, ".claude/rules/x.md", "The nas, the dev branch, gitbox, github.com and other.conf.\n");
        expect(shared(d)).toEqual([OK]);
      });
      // an ssh config that is a folder is no error
      mkdirSync(join(sb.home, ".ssh", "config"), { recursive: true });
      try {
        expect(shared(sharedTeam())).toEqual([OK]);
      } finally {
        rmSync(join(sb.home, ".ssh"), { recursive: true, force: true });
      }
    });

    test("a private address, whole; a public one, loopback and longer numbers are none", () => {
      for (const ip of ["10.0.0.5", "172.16.3.4", "172.31.255.255", "192.168.1.20"]) {
        const d = sharedTeam();
        put(d, ".claude/rules/x.md", `at ${ip}:8080.\n`);
        expect(shared(d)).toEqual([["shared", "warn", ".claude/rules/x.md", `line 1 names the address ${ip}${TAIL}`]]);
      }
      const d = sharedTeam();
      put(d, ".claude/rules/x.md", "127.0.0.1 8.8.8.8 172.32.0.1 172.15.0.1 110.0.0.1 10.0.0.256 10.0.0.1.5 1.10.0.0.1 192.168.1\n");
      expect(shared(d)).toEqual([OK]);
    });

    test("one warn per file at its first hit; local files and settings.local.json are not read", () => {
      const d = sharedTeam();
      put(d, ".claude/rules/a.md", `fine\nat 10.0.0.5 and\n${sb.home}/x\n`);
      put(d, ".claude/b/c/d.json", `{"at": "172.16.3.4"}\n`);
      put(d, ".claude/b/c/d.txt", "at 172.16.3.4\n");
      for (const f of [".claude/rules/.local.env.md", ".claude/settings.local.json", ".claude/skilletor.local.json", ".claude/skilletor.lock.json"]) put(d, f, "at 10.0.0.9\n");
      expect(shared(d)).toEqual([
        ["shared", "warn", ".claude/b/c/d.json", `line 1 names the address 172.16.3.4${TAIL}`],
        ["shared", "warn", ".claude/rules/a.md", `line 2 names the address 10.0.0.5${TAIL}`],
      ]);
      // a file outside CLAUDE.md and .claude/ is no fixed file of the team
      const e = sharedTeam();
      put(e, "notes/x.md", "at 10.0.0.5\n");
      expect(shared(e)).toEqual([OK]);
    });

    /** Hits in a checkout below .claude/worktrees/x/, which is no fixed file of the team. */
    const worktreeHits = (d: string, wt = ".claude/worktrees/x"): void => {
      put(d, `${wt}/docs/net.md`, "net 192.168.1.0/24\n");
      put(d, `${wt}/node_modules/a/package.json`, `{"host": "10.0.0.1"}\n`);
    };

    test("in a repository the files are git's: ignored ones, a nested worktree's are not read", () => {
      const d = sharedTeam();
      put(d, ".gitignore", ".claude/worktrees/\n.claude/cache/\n");
      worktreeHits(d);
      put(d, ".claude/cache/x.md", "at 10.0.0.7\n");
      expect(shared(d)).toEqual([OK]);
      // a real worktree is a nested checkout: git lists none of its files
      const e = sharedTeam();
      git(e, "worktree", "add", "-q", ".claude/worktrees/y");
      worktreeHits(e, ".claude/worktrees/y");
      expect(shared(e)).toEqual([OK]);
      // an untracked file git would add still counts
      put(e, ".claude/rules/new.md", "at 10.0.0.5\n");
      expect(shared(e)).toEqual([["shared", "warn", ".claude/rules/new.md", `line 1 names the address 10.0.0.5${TAIL}`]]);
    });

    test("outside a repository every file below .claude/ is read but .claude/worktrees/", () => {
      const d = sharedTeam();
      rmSync(join(d, ".git"), { recursive: true, force: true });
      worktreeHits(d);
      expect(shared(d, { code: 1 })).toEqual([OK]);
      put(d, ".claude/rules/a.md", "at 10.0.0.5\n");
      put(d, ".claude/worktrees-old/b.md", "at 10.0.0.6\n");
      expect(shared(d, { code: 1 })).toEqual([
        ["shared", "warn", ".claude/rules/a.md", `line 1 names the address 10.0.0.5${TAIL}`],
        ["shared", "warn", ".claude/worktrees-old/b.md", `line 1 names the address 10.0.0.6${TAIL}`],
      ]);
    });
  });

  describe("leaf and guard (c77, c79)", () => {
    const rows = (d: string, what: string): string[][] =>
      port(["check"], d, env()).out.split("\n").filter((l) => l.startsWith(`${what}\t`)).map((l) => l.split("\t"));

    test("leaf: ok with Agent as a word in disallowedTools, warn without, no line for other roles", () => {
      const d = team();
      expect(rows(d, "leaf")).toEqual([
        ["leaf", "ok", "harbor-reviewer.md", ""],
        ["leaf", "ok", "harbor-scout.md", ""],
        ["leaf", "ok", "harbor-test-writer.md", ""],
      ]);
      put(d, ".claude/agents/harbor-scout.md", agentText("harbor-scout", { tools: "Edit, Write, SubAgent" }));
      put(d, ".claude/agents/harbor-release-manager.md", agentText("harbor-release-manager"));
      put(d, ".claude/agents/harbor-coordinator.md", agentText("harbor-coordinator"));
      const a = port(["check"], d, env());
      expect(a.code).toBe(0);
      const leaf = rows(d, "leaf");
      expect(leaf.map((r) => [r[1], r[2]])).toEqual([
        ["warn", "harbor-release-manager.md"],
        ["ok", "harbor-reviewer.md"],
        ["warn", "harbor-scout.md"],
        ["ok", "harbor-test-writer.md"],
      ]);
      expect(leaf[2]![3]).toBe(LEAF_WARN);
    });

    test("c97: leaf knows the entry ids and agents of share/homelab/index.yaml; without it, its fixed list", () => {
      const d = team();
      for (const n of ["lab-truenas", "lab-windows-host", "lab-virt", "lab-proxmox"]) put(d, `.claude/agents/${n}.md`, agentText(n));
      const share = join(sb.root, "c97-share");
      mkdirSync(join(share, "homelab"), { recursive: true });
      writeFileSync(join(share, "homelab", "index.yaml"), "groups:\r\n  - {id: virt, name: \"V\"}\r\n\r\nentries:\r\n  - {id: truenas, group: storage}\r\n  - {id: hyperv, group: virt, agent: windows-host}\r\n");
      const leafOf = (shareDir: string | undefined): string[] => {
        let out = "";
        const was = process.cwd();
        process.chdir(d);
        try {
          runTeam(["check"], { ...env(), PWD: d }, { out: (t) => (out += t), err: () => {} }, shareDir);
        } finally {
          process.chdir(was);
        }
        return out.split("\n").filter((l) => l.startsWith("leaf\twarn\tlab-")).map((l) => l.split("\t")[2]!);
      };
      // a group id names no agent; proxmox is in the fixed list either way
      expect(leafOf(share)).toEqual(["lab-proxmox.md", "lab-truenas.md", "lab-windows-host.md"]);
      expect(leafOf(join(sb.root, "c97-none"))).toEqual(["lab-proxmox.md"]);
      expect(leafOf(undefined)).toEqual(["lab-proxmox.md"]);
    });

    describe("c99: the catalog suffixes count in a lab only", () => {
      const catalogLeaf = (d: string): string[] => {
        put(d, ".claude/agents/app-ci.md", agentText("app-ci"));
        const share = join(d, "kit-share");
        put(d, "kit-share/homelab/index.yaml", "entries:\n  - {id: woodpecker, group: forge-ci, agent: ci}\n");
        let out = "";
        const was = process.cwd();
        process.chdir(d);
        try {
          runTeam(["check"], { ...env(), PWD: d }, { out: (t) => (out += t), err: () => {} }, share);
        } finally {
          process.chdir(was);
        }
        return out.split("\n").filter((l) => l.startsWith("leaf\twarn\t")).map((l) => l.split("\t")[2]!);
      };

      test("a software team's app-ci gets no leaf line", () => {
        expect(catalogLeaf(team())).toEqual([]);
      });

      test("an INDEX.md at the top makes a lab", () => {
        const d = team();
        put(d, "INDEX.md", "# Lab\n");
        expect(catalogLeaf(d)).toEqual(["app-ci.md"]);
      });

      test("index.md in another spelling, or an INDEX.md further down, makes none", () => {
        const d = team();
        put(d, "index.md", "# Pages\n");
        put(d, "docs/INDEX.md", "# Docs\n");
        expect(catalogLeaf(d)).toEqual([]);
      });

      test("an agent of the fixed system list makes a lab", () => {
        const d = team();
        put(d, ".claude/agents/lab-nas.md", agentText("lab-nas", { tools: "Agent" }));
        expect(catalogLeaf(d)).toEqual(["app-ci.md"]);
      });
    });

    test("leaf: the homelab system agents are leaf roles, a lab worker is not (c88)", () => {
      const d = team();
      for (const s of HOMELAB_SYSTEMS) put(d, `.claude/agents/lab-${s}.md`, agentText(`lab-${s}`));
      put(d, ".claude/agents/lab-worker.md", agentText("lab-worker"));
      const leaf = rows(d, "leaf").filter((r) => r[2]!.startsWith("lab-"));
      expect(leaf.map((r) => [r[1], r[2]])).toEqual(HOMELAB_SYSTEMS.map((s) => ["warn", `lab-${s}.md`]).sort((a, b) => (a[1]! < b[1]! ? -1 : 1)));
      expect(leaf[0]![3]).toBe(LEAF_WARN);
      for (const s of HOMELAB_SYSTEMS) put(d, `.claude/agents/lab-${s}.md`, agentText(`lab-${s}`, { tools: "Agent" }));
      const ok = rows(d, "leaf").filter((r) => r[2]!.startsWith("lab-"));
      expect(ok.map((r) => r[1])).toEqual(HOMELAB_SYSTEMS.map(() => "ok"));
      expect(ok.map((r) => r[2])).not.toContain("lab-worker.md");
    });

    test("leaf after readonly, guard after leaf, before rules", () => {
      const kinds = port(["check"], team(), env()).out.split("\n").map((l) => l.split("\t")[0]);
      const at = (k: string): number => kinds.indexOf(k);
      expect(kinds.lastIndexOf("readonly")).toBeLessThan(at("leaf"));
      expect(kinds.lastIndexOf("leaf")).toBe(at("guard") - 1);
      expect(at("guard")).toBe(at("rules") - 1);
    });
  });

  test("a missing skill and a dangling link are named", () => {
    const d = team();
    put(d, ".claude/agents/q.md", agentText("q", { skills: ["gone"] }));
    const a = port(["check"], d, env());
    expect(a.code).toBe(1);
    expect(a.out).toContain("skill\tmissing\tgone\tq.md names this skill, and it is in no skills folder of the project or of HOME. Install it");
  });

  describe("settings guard from the rule header", () => {
    const header = (guard?: "public-push" | "none"): string => {
      const setting = guard === undefined ? "" : ` settings_guard=${guard}`;
      return `<!-- ack: shape=project manager=none board=file committer=main outside_input=on headless=off${setting} -->\n`;
    };
    const guardRows = (d: string): string[][] =>
      port(["check"], d, env()).out.split("\n").filter((line) => line.startsWith("guard\t")).map((line) => line.split("\t"));
    const guardTeam = (guard: "public-push" | "none" | undefined, settings: string | null, local: string | null = null): string => {
      const d = team();
      put(d, ".claude/rules/harbor.md", header(guard) + "Be careful.\n");
      for (const [rel, text] of [[".claude/settings.json", settings], [".claude/settings.local.json", local]] as const) {
        if (text === null) rmSync(join(d, rel), { force: true });
        else put(d, rel, text);
      }
      return d;
    };

    test("public-push accepts the two direct-push ask forms", () => {
      const d = guardTeam("public-push", `{"permissions": {"ask": ["${PUSH_ASK[0]}", "${PUSH_ASK[1]}"]}}\n`);
      expect(guardRows(d)).toEqual([["guard", "ok", ".claude/settings.json", ""]]);
    });

    test("public-push names each missing direct-push ask form", () => {
      for (const missing of PUSH_ASK) {
        const ask = PUSH_ASK.filter((form) => form !== missing);
        const d = guardTeam("public-push", `{"permissions": {"ask": ["${ask[0]}"]}}\n`);
        const row = guardRows(d);
        expect(row).toHaveLength(1);
        expect(row[0]![1]).toBe("warn");
        expect(row[0]![3]).toContain(missing);
      }
    });

    test("none accepts committed settings without permission lists", () => {
      const d = guardTeam("none", '{"enabledPlugins": {"team@market": true}}\n');
      expect(guardRows(d)).toEqual([["guard", "ok", ".claude/settings.json", ""]]);
    });

    test("none warns about committed ask and deny lists", () => {
      const d = guardTeam("none", `{"permissions": {"ask": ["${PUSH_ASK[0]}"], "deny": ["Read(.env)"]}}\n`);
      const row = guardRows(d);
      expect(row).toHaveLength(1);
      expect(row[0]![1]).toBe("warn");
      expect(row[0]![3]).toContain("ask");
      expect(row[0]![3]).toContain("deny");
    });

    test("none ignores local permission lists", () => {
      const d = guardTeam("none", '{"enabledPlugins": {"team@market": true}}\n', `{"permissions": {"ask": ["${PUSH_ASK[0]}"], "deny": ["Read(.env)"]}}\n`);
      expect(guardRows(d)).toEqual([["guard", "ok", ".claude/settings.json", ""]]);
    });

    test("an untracked header selects none before the first commit", () => {
      const d = join(sb.root, `work/unborn${++n}`);
      mkdirSync(d, { recursive: true });
      git(d, "init", "-q");
      put(d, ".claude/rules/pending.md", header("none") + "Be careful.\n");
      put(d, ".claude/settings.json", '{"enabledPlugins": {"team@market": true}}\n');
      expect(guardRows(d)).toEqual([["guard", "ok", ".claude/settings.json", ""]]);
    });

    test("an untracked header selects none in a working tree", () => {
      const d = team();
      rmSync(join(d, ".claude/rules/harbor.md"));
      put(d, ".claude/rules/pending.md", header("none") + "Be careful.\n");
      put(d, ".claude/settings.json", '{"enabledPlugins": {"team@market": true}}\n');
      expect(guardRows(d)).toEqual([["guard", "ok", ".claude/settings.json", ""]]);
    });

    test("a legacy header warns about settings_guard migration", () => {
      const d = guardTeam(undefined, `{"permissions": {"ask": ["${PUSH_ASK[0]}", "${PUSH_ASK[1]}"]}}\n`);
      const row = guardRows(d);
      expect(row).toHaveLength(1);
      expect(row[0]![1]).toBe("warn");
      const text = row[0]![3]!;
      expect(text).toContain("settings_guard");
      expect(text.toLowerCase()).toContain("migrat");
    });

    test("the first CRLF rule-header line selects public-push", () => {
      const d = guardTeam("public-push", `{"permissions": {"ask": ["${PUSH_ASK[0]}", "${PUSH_ASK[1]}"]}}\n`);
      put(d, ".claude/rules/harbor.md", header("public-push").replaceAll("\n", "\r\n") + "Be careful.\r\n");
      expect(guardRows(d)).toEqual([["guard", "ok", ".claude/settings.json", ""]]);
    });
  });
});
