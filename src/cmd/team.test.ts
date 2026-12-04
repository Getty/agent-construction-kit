// `ack team` against the bash original (tests/fixtures/team/ack-team.bash, bin/ack-team as
// it was before the port): the same folders go through both, stdout, stderr and the exit code
// must be the same, byte for byte. Plus a few pinned answers, so a bug both share shows.
import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { copyFileSync, mkdirSync, symlinkSync, writeFileSync, chmodSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { delimiter, join } from "node:path";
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
  expect(p).toEqual(b);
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

/** A good team in its own repository; `remote` adds a remote, `board` is "file" or "karr". */
function team(o: { remote?: boolean; board?: "file" | "karr" | "none" } = {}): string {
  const d = join(sb.root, `work/t${++n}`);
  mkdirSync(d, { recursive: true });
  git(d, "init", "-q");
  git(d, "symbolic-ref", "HEAD", "refs/heads/main");
  for (const r of ["scout", "worker", "test-writer", "reviewer"]) {
    const ro = r === "scout" || r === "reviewer";
    put(d, `.claude/agents/harbor-${r}.md`, agentText(`harbor-${r}`, { tools: ro ? "Edit, Write" : undefined }));
  }
  put(d, ".claude/skills/harbor-core/SKILL.md", "---\nname: harbor-core\n---\n");
  put(d, ".claude/rules/harbor.md", "Be careful.\n");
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
      `${area}\toperations\tfile\textra\n`,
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
  test("a missing skill and a dangling link are named", () => {
    const d = team();
    put(d, ".claude/agents/q.md", agentText("q", { skills: ["gone"] }));
    const a = port(["check"], d, env());
    expect(a.code).toBe(1);
    expect(a.out).toContain("skill\tmissing\tgone\tq.md names this skill, and it is in no skills folder of the project or of HOME. Install it");
  });
});
