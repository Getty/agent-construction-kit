import os
import pathlib
import re
import shutil
import subprocess
import unittest

from helpers import ROOT, Sandbox

AT = str(ROOT / "bin" / "ack-team")
JSON_TOOL = re.compile(
    r"(?:^|[|;&(`]|\$\(|\bexec\s|\bcommand\s+-v\s|\btype\s+-P\s|\bwhich\s)\s*"
    r"(?:jq|node|nodejs|python[0-9.]*|py)(?:\s|$|\))"
    r"|\back_find_python\b|\b_json_ok\b")
TAB = "\t"
RUN_LIMIT = 90

ROLES = ("scout", "worker", "test-writer", "reviewer")
READONLY = ("scout", "reviewer")
LEAF = ("scout", "reviewer", "test-writer")
# A settings file that denies reading secrets: the guard line is ok with it.
# c88: and asks before one command that destroys or publishes.
GUARD_OK_SETTINGS = ('{"permissions": {"deny": ["Read(.env)", "Read(~/.ssh/**)"], '
                     '"ask": ["Bash(git push:*)"]}}\n')
ASK = '"ask": ["Bash(git push:*)"]'
GUARD_ASK_TEXT = ("The project's settings ask before no command. "
                  "Add the ask list for destroying and publishing.")
HOMELAB_SYSTEMS = ("proxmox", "nas", "network", "backup", "containers", "dns", "monitoring", "home")


def rmtree_force(path):
    """Remove a tree including a .git directory (read-only object files on Windows)."""
    def onerror(func, p, _info):
        os.chmod(p, 0o700)
        func(p)
    shutil.rmtree(path, onerror=onerror)


def agent_text(name, skills=("harbor-core",), extra="", description="Does the work.",
               style="block", nl="\n", indent="  ", tools=None):
    lines = ["---", "name: " + name, "description: " + description]
    if tools:
        lines.append("disallowedTools: " + tools)
    if skills is not None:
        if style == "block":
            lines.append("skills:")
            lines += [indent + "- " + s for s in skills]
        elif style == "inline":
            lines.append("skills: [" + ", ".join(skills) + "]")
    if extra:
        lines.append(extra)
    lines += ["---", "", "You are " + name + ".", ""]
    return nl.join(lines)


# What the check prints first for the team below: the agent, skill and settings lines.
TEAM_GOOD = [
    ["agent", "ok", "harbor-reviewer.md", ""],
    ["agent", "ok", "harbor-scout.md", ""],
    ["agent", "ok", "harbor-test-writer.md", ""],
    ["agent", "ok", "harbor-worker.md", ""],
    ["skill", "ok", "harbor-core", ""],
    ["settings", "ok", ".claude/settings.json", ""],
]


class TeamBase(Sandbox):
    """The sandbox and the helpers; the tests are in TeamTest."""

    def setUp(self):
        super().setUp()
        gitconfig = self.root / "gitconfig"
        gitconfig.write_text("")
        self.env.update({
            "GIT_CONFIG_GLOBAL": str(gitconfig),
            "GIT_CONFIG_NOSYSTEM": "1",
            "GIT_AUTHOR_NAME": "Test", "GIT_AUTHOR_EMAIL": "t@example.invalid",
            "GIT_COMMITTER_NAME": "Test", "GIT_COMMITTER_EMAIL": "t@example.invalid",
        })
        self.work = self.root / "work"
        self.work.mkdir()

    # ---- helpers

    def at(self, *args, cwd=None, env=None, raw=False):
        """Run ack-team with a time limit: a hang is a failure, not a stuck CI job.
        raw: stdout and stderr as bytes (text mode would turn a CRLF into a newline)."""
        full = dict(self.env)
        full.update(env or {})
        argv = self._launchable(("bash", AT) + args, full["PATH"])
        if os.name == "nt" and os.path.basename(argv[0]).lower() == "bash.exe":
            argv = self._quoted(argv)
        try:
            return subprocess.run(argv, env=full, text=not raw, cwd=str(cwd) if cwd else None,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                  timeout=RUN_LIMIT)
        except subprocess.TimeoutExpired:
            self.fail("ack-team check did not finish within %d s" % RUN_LIMIT)

    def git(self, cwd, *args):
        full = dict(os.environ)
        full.update(self.env)
        r = subprocess.run(["git"] + list(args), cwd=str(cwd), env=full, text=True,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout.strip()

    def put(self, d, rel, text, nl=None):
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        if nl:
            text = text.replace("\n", nl)
        with open(str(p), "w", newline="") as f:
            f.write(text)
        return p

    def agent(self, d, role, **kw):
        name = "harbor-" + role
        if "tools" not in kw:
            if role in READONLY:
                kw["tools"] = "Edit, Write, Agent"
            elif role in LEAF:
                kw["tools"] = "Agent"
        return self.put(d, ".claude/agents/%s.md" % name, agent_text(name, **kw))

    def team(self, name="harbor", remote=True, board="file"):
        """A repository holding a good team: every check prints ok."""
        d = self.work / name
        d.mkdir()
        self.git(d, "init", "-q")
        self.git(d, "symbolic-ref", "HEAD", "refs/heads/main")
        for role in ROLES:
            self.agent(d, role)
        self.put(d, ".claude/skills/harbor-core/SKILL.md",
                 "---\nname: harbor-core\ndescription: Use for harbor.\n---\n\nBody.\n")
        self.put(d, ".claude/rules/harbor.md", "Be careful.\n")
        self.put(d, ".claude/settings.json", GUARD_OK_SETTINGS)
        if board == "file":
            self.put(d, "BOARD.md", "# Board\n\n## Todo\n\n## In progress\n\n## Review\n\n## Done\n")
        names = ", ".join("harbor-" + r for r in ROLES)
        self.put(d, "CLAUDE.md", "# harbor\n\nAgents: %s.\n" % names)
        self.put(d, ".ack.md", "# harbor\n\nFour agents and a file board; no second copy yet.\n")
        (d / "README").write_text("x\n")
        self.git(d, "add", "-A")
        self.git(d, "commit", "-q", "-m", "first")
        if board == "karr":
            self.git(d, "update-ref", "refs/karr/board", "HEAD")
        if remote:
            self.git(d, "remote", "add", "origin", str(self.root / "elsewhere.git"))
        return d

    def rows(self, r):
        return [l.split(TAB) for l in r.stdout.splitlines()]

    def of(self, r, what):
        return [x for x in self.rows(r) if x[0] == what]

    def one(self, r, what, status=None, name=None):
        hits = [x for x in self.of(r, what)
                if (status is None or x[1] == status) and (name is None or x[2] == name)]
        self.assertEqual(len(hits), 1, "%s %s %s in:\n%s" % (what, status, name, r.stdout))
        return hits[0]

    def none(self, r, what, status):
        hits = [x for x in self.of(r, what) if x[1] == status]
        self.assertEqual(hits, [], r.stdout)

    def owner(self, directory, *files, cwd=None, env=None):
        """Run the public ownership lookup against DIRECTORY."""
        return self.at("owner", "--dir", str(directory), "--", *files, cwd=cwd, env=env)

    def complete_team(self, name="harbor"):
        """A good team that also carries a valid OWNERS map, committed."""
        d = self.team(name=name)
        self.put(d, "OWNERS", "README\tmain\n.claude/\tmain\n")
        self.git(d, "add", "-A")
        self.git(d, "commit", "-q", "-m", "owners")
        return d

    def admin(self, name="harbor-admin", area="harbor-operations", kind="operations"):
        """A complete team with an AREAS table of one row, and the complete team that row
        names (a repository of its own beside it); returns (admin, area)."""
        d = self.complete_team(name=name)
        a = self.team(name=area)
        self.put(d, "AREAS", "%s\t%s\tfile\n" % (a, kind))
        self.git(d, "add", "-A")
        self.git(d, "commit", "-q", "-m", "areas")
        return d, a

    def ownable_team(self, name="owned harbor"):
        """A valid team with purpose-specific names available to OWNERS."""
        d = self.team(name=name)
        self.agent(d, "api")
        self.agent(d, "docs")
        self.put(d, "CLAUDE.md", "# harbor\n\nAgents: harbor-scout, harbor-worker, "
                 "harbor-test-writer, harbor-reviewer, harbor-api and harbor-docs.\n")
        return d


class TeamTest(TeamBase):
    # ---- the good team

    def test_good_team_prints_only_ok(self):
        d = self.complete_team()
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(r.stderr, "")
        # the agent, skill and settings lines first, then the others, in this order
        self.assertEqual(self.rows(r), TEAM_GOOD + [
            ["readonly", "ok", "harbor-reviewer.md", ""],
            ["readonly", "ok", "harbor-scout.md", ""],
            ["leaf", "ok", "harbor-reviewer.md", ""],
            ["leaf", "ok", "harbor-scout.md", ""],
            ["leaf", "ok", "harbor-test-writer.md", ""],
            ["guard", "ok", ".claude/settings.json", ""],
            ["rules", "ok", ".claude/rules", ""],
            ["board", "ok", "BOARD.md", ""],
            ["claude-md", "ok", "CLAUDE.md", ""],
            ["ack", "ok", ".ack.md", ""],
            ["git", "ok", ".", ""],
            ["owners", "ok", "OWNERS", ""],
        ])

    def test_directory_argument_and_spaces_in_the_path(self):
        d = self.complete_team(name="my harbor")
        r = self.at("check", str(d), cwd=self.root)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual([x for x in self.rows(r) if x[1] != "ok"], [])
        self.assertEqual(len(self.rows(r)), len(TEAM_GOOD) + 12)

    def test_the_ack_file_counts_in_the_order_ack_md_dot_ack_md_claude_ack_md(self):
        # crosscheck round 2, S4: one line; none is a warning, several name the others
        d = self.team()
        os.remove(str(d / ".ack.md"))
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertEqual(self.of(r, "ack"), [["ack", "warn", ".ack.md", "no ACK file (ack.md, .ack.md or "
                                              ".claude/ack.md): /agent-setup writes .ack.md with this "
                                              "project's decisions."]])
        self.put(d, ".claude/ack.md", "Decisions.\r\n")
        self.assertEqual(self.of(self.at("check", cwd=d), "ack"), [["ack", "ok", ".claude/ack.md", ""]])
        self.put(d, "ack.md", "Decisions.\n")
        row = self.of(self.at("check", cwd=d), "ack")
        self.assertEqual(row[0][:3], ["ack", "warn", "ack.md"])
        self.assertIn("also there: .claude/ack.md.", row[0][3])

    # ---- c107: a shared project's fixed files name no machine of the user

    def shared_team(self, line="- Project: shared, public on GitHub.\n", nl=None, name="harbor"):
        d = self.team(name=name)
        self.put(d, ".ack.md", "# harbor\n\n" + line, nl=nl)
        return d

    def claude(self, d, extra):
        """CLAUDE.md naming all four agents, as the good team has it, plus one line at line 5."""
        names = ", ".join("harbor-" + r for r in ROLES)
        self.put(d, "CLAUDE.md", "# harbor\n\nAgents: %s.\n\n%s\n" % (names, extra))

    def ssh_config(self, text):
        self.put(self.home, ".ssh/config", text)

    def test_no_shared_line_without_the_project_shared_line(self):
        # mutation: let the check run for every project
        d = self.team()
        self.claude(d, "See %s/x." % self.home)
        self.assertEqual(self.of(self.at("check", cwd=d), "shared"), [])
        self.put(d, ".ack.md", "# harbor\n\n- Project: own, only me.\n")
        self.assertEqual(self.of(self.at("check", cwd=d), "shared"), [])
        os.remove(str(d / ".ack.md"))
        self.assertEqual(self.of(self.at("check", cwd=d), "shared"), [])

    def test_a_shared_project_with_clean_files_is_ok_in_any_spelling(self):
        for i, (line, nl) in enumerate((("- Project: shared, public.\n", None),
                                        ("- Project: shared, public.\n", "\r\n"),
                                        ("* project: Shared, public.\n", None),
                                        ("Project: shared, public.\n", None))):
            d = self.shared_team(line, nl=nl, name="spell%d" % i)
            r = self.at("check", cwd=d)
            self.assertEqual(self.of(r, "shared"), [["shared", "ok", ".ack.md", ""]], repr(line))

    def test_the_shared_line_comes_right_after_the_ack_line(self):
        d = self.shared_team()
        names = [x[0] for x in self.rows(self.at("check", cwd=d))]
        self.assertEqual(names[names.index("ack") + 1], "shared")

    def test_a_shared_project_naming_the_home_path_warns_with_its_line(self):
        d = self.shared_team()
        self.claude(d, "Run %s/bin/tool first." % self.home)
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        rows = self.of(r, "shared")
        self.assertEqual(len(rows), 1, r.stdout)
        self.assertEqual(rows[0][:2], ["shared", "warn"])
        self.assertEqual(rows[0][2], "CLAUDE.md")
        self.assertTrue(rows[0][3].startswith("line 5 names a home path"), rows[0][3])
        self.assertIn(".claude/rules/.local.<name>.md", rows[0][3])

    def test_a_home_path_that_only_starts_like_the_home_is_no_hit(self):
        # followed by a character that continues a path name: "home dir2" is another folder
        # USERPROFILE is the sandbox home: on Windows the real one is a prefix of the sandbox
        d = self.shared_team()
        self.claude(d, "See %s2/x." % self.home)
        self.assertEqual(self.of(self.at("check", cwd=d, env={"USERPROFILE": str(self.home)}), "shared"),
                         [["shared", "ok", ".ack.md", ""]])

    def test_a_host_of_the_ssh_config_in_a_fixed_file_warns(self):
        self.ssh_config("Host build-vm-01\n  HostName nas.example.lan\n")
        for name in ("build-vm-01", "nas.example.lan"):
            d = self.shared_team(name="host-" + name[:3])
            self.put(d, ".claude/rules/x.md", "Deploy to %s.\n" % name)
            r = self.at("check", cwd=d)
            rows = self.of(r, "shared")
            self.assertEqual(len(rows), 1, r.stdout)
            self.assertEqual(rows[0][:3], ["shared", "warn", ".claude/rules/x.md"])
            self.assertTrue(rows[0][3].startswith("line 1 names the host " + name), rows[0][3])
            self.assertEqual(r.returncode, 0)

    def test_the_host_name_in_a_local_rule_is_fine(self):
        self.ssh_config("Host build-vm-01\n")
        d = self.shared_team()
        self.put(d, ".claude/rules/.local.env.md", "Deploy to build-vm-01.\n")
        self.assertEqual(self.of(self.at("check", cwd=d), "shared"),
                         [["shared", "ok", ".ack.md", ""]])

    def test_a_bare_alias_and_a_public_forge_host_are_no_hit(self):
        self.ssh_config("Host dev\n  HostName github.com\nHost github.com\nHost *.lan\n")
        d = self.shared_team()
        self.put(d, ".claude/rules/x.md", "The dev branch lives on github.com.\n")
        self.assertEqual(self.of(self.at("check", cwd=d), "shared"),
                         [["shared", "ok", ".ack.md", ""]])

    def test_a_private_address_in_an_agent_file_warns_and_loopback_does_not(self):
        d = self.shared_team()
        self.put(d, ".claude/agents/harbor-worker.md",
                 agent_text("harbor-worker", extra="# reach 192.168.1.20 for the NAS"))
        r = self.at("check", cwd=d)
        rows = self.of(r, "shared")
        self.assertEqual(len(rows), 1, r.stdout)
        self.assertEqual(rows[0][:3], ["shared", "warn", ".claude/agents/harbor-worker.md"])
        self.assertIn("the address 192.168.1.20", rows[0][3])
        d2 = self.shared_team(name="second")
        self.put(d2, ".claude/rules/x.md", "Serve on 127.0.0.1 and 8.8.8.8 and 172.32.0.1.\n")
        self.assertEqual(self.of(self.at("check", cwd=d2), "shared"),
                         [["shared", "ok", ".ack.md", ""]])

    def test_one_warn_per_file_at_its_first_hit_and_one_per_file(self):
        d = self.shared_team()
        self.put(d, ".claude/rules/a.md", "fine\nat 10.0.0.5 and\n%s/x\n" % self.home)
        self.put(d, ".claude/rules/b.md", "at 172.16.3.4\n")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        rows = self.of(r, "shared")
        self.assertEqual(sorted(x[2] for x in rows),
                         [".claude/rules/a.md", ".claude/rules/b.md"], r.stdout)
        a = [x for x in rows if x[2].endswith("a.md")][0]
        self.assertTrue(a[3].startswith("line 2 names the address 10.0.0.5"), a[3])
        self.assertTrue(all(x[1] == "warn" for x in rows))

    def hits(self, d):
        """A private address in a doc and in a package.json, below .claude/worktrees/x/."""
        self.put(d, ".claude/worktrees/x/docs/net.md", "NAS at 192.168.1.20\n")
        self.put(d, ".claude/worktrees/x/node_modules/a/package.json", '{"host": "192.168.1.20"}\n')

    def test_a_shared_check_skips_what_git_ignores(self):
        # mutation: walk the folder instead of asking git (`git ls-files -co --exclude-standard`)
        d = self.shared_team()
        self.put(d, ".gitignore", ".claude/worktrees/\n")
        self.hits(d)
        r = self.at("check", cwd=d)
        self.assertEqual(self.of(r, "shared"), [["shared", "ok", ".ack.md", ""]], r.stdout)

    def test_a_shared_check_without_git_skips_the_worktrees_folder(self):
        # mutation: drop the fixed skip of .claude/worktrees and node_modules outside git
        d = self.shared_team()
        rmtree_force(d / ".git")
        self.hits(d)
        r = self.at("check", cwd=d)
        self.assertEqual(self.of(r, "shared"), [["shared", "ok", ".ack.md", ""]], r.stdout)

    def test_an_untracked_file_git_does_not_ignore_still_warns(self):
        # mutation: read tracked files only (`git ls-files` without -o)
        d = self.shared_team()
        self.put(d, ".gitignore", ".claude/worktrees/\n")
        self.put(d, ".claude/rules/new.md", "NAS at 192.168.1.20\n")
        r = self.at("check", cwd=d)
        rows = self.of(r, "shared")
        self.assertEqual(len(rows), 1, r.stdout)
        self.assertEqual(rows[0][:3], ["shared", "warn", ".claude/rules/new.md"])

    def test_a_path_that_only_ends_like_the_home_is_no_hit(self):
        # a home path inside another path ("/srv" + home) is no home path
        # USERPROFILE is the sandbox home: on Windows the real one differs from it
        d = self.shared_team()
        self.put(d, ".claude/rules/x.md", "Run /srv%s/bin first.\n" % str(self.home).replace("\\", "/"))
        r = self.at("check", cwd=d, env={"USERPROFILE": str(self.home)})
        self.assertEqual(self.of(r, "shared"), [["shared", "ok", ".ack.md", ""]], r.stdout)

    def test_localhost_localdomain_is_no_host_of_the_user(self):
        # mutation: count localhost.localdomain as a private host
        self.ssh_config("Host box\n  HostName localhost.localdomain\n")
        d = self.shared_team()
        self.put(d, ".claude/rules/x.md", "Serve on localhost.localdomain.\n")
        r = self.at("check", cwd=d)
        self.assertEqual(self.of(r, "shared"), [["shared", "ok", ".ack.md", ""]], r.stdout)

    def test_default_directory_is_the_current_one(self):
        d = self.team()
        self.assertEqual(self.at("check", cwd=d).stdout, self.at("check", str(d)).stdout)

    def test_check_changes_nothing(self):
        d = self.team()
        before = sorted(str(p.relative_to(d)) for p in d.rglob("*") if ".git" not in p.parts)
        stat = {str(p): p.read_bytes() for p in d.rglob("*")
                if p.is_file() and ".git" not in p.parts}
        self.at("check", cwd=d)
        after = sorted(str(p.relative_to(d)) for p in d.rglob("*") if ".git" not in p.parts)
        self.assertEqual(before, after)
        for p, data in stat.items():
            self.assertEqual(pathlib.Path(p).read_bytes(), data)

    # ---- file forms

    def test_crlf_files_read_the_same(self):
        d = self.team()
        for p in list((d / ".claude" / "agents").glob("*.md")) + [
                d / "BOARD.md", d / "CLAUDE.md"]:
            data = p.read_bytes().replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            p.write_bytes(data)
        good = self.at("check", cwd=self.team(name="plain"))
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertEqual(r.stdout, good.stdout)

    def test_tab_indentation(self):
        d = self.team()
        self.agent(d, "reviewer", indent="\t")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.one(r, "readonly", "ok", "harbor-reviewer.md")

    # ---- the areas check of an admin folder (c36)

    def areas_check(self, d, text, nl="\n"):
        self.put(d, "AREAS", text, nl=nl)
        return self.at("check", cwd=d)

    def test_areas_rows_of_finished_teams_are_ok(self):
        d, a = self.admin()
        spaced = self.team(name="harbor area two")
        homed = self.team(name="harbor-machine")
        shutil.move(str(homed), str(self.home / "harbor machine"))
        self.git(self.home / "harbor machine", "update-ref", "refs/karr/board", "HEAD")
        (self.home / "harbor machine" / "BOARD.md").unlink()
        text = ("# the areas\n\n%s\toperations\tfile\n\n~/harbor machine\tmachine\tkarr\n"
                "# last\n%s\toperations\tfile\n" % (spaced, a))
        for nl in ("\n", "\r\n"):
            with self.subTest(nl=repr(nl)):
                r = self.areas_check(d, text, nl=nl)
                self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
                self.assertEqual(self.of(r, "areas"), [
                    ["areas", "ok", str(spaced), ""],
                    ["areas", "ok", "~/harbor machine", ""],
                    ["areas", "ok", str(a), ""],
                ], r.stdout)

    def test_areas_row_failures_are_missing(self):
        d, _a = self.admin()
        gone = self.work / "harbor-gone"
        plain = self.work / "harbor-plain"
        self.put(plain, ".claude/agents/harbor-worker.md", agent_text("harbor-worker"))
        self.put(plain, "BOARD.md", "# Board\n")
        inside = self.team(name="harbor-outer") / "inner"
        self.put(inside, ".claude/agents/harbor-worker.md", agent_text("harbor-worker"))
        self.put(inside, "BOARD.md", "# Board\n")
        noagent = self.team(name="harbor-noagent")
        shutil.rmtree(str(noagent / ".claude" / "agents"))
        noboard = self.team(name="harbor-noboard", board="none")
        norefs = self.team(name="harbor-norefs", board="none")
        cases = (("folder gone", gone, "file"), ("no repository", plain, "file"),
                 ("inside another repository", inside, "file"),
                 ("no agent file", noagent, "file"), ("file without BOARD.md", noboard, "file"),
                 ("karr without refs", norefs, "karr"))
        for label, folder, board in cases:
            with self.subTest(label=label):
                r = self.areas_check(d, "%s\toperations\t%s\n" % (folder, board))
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                row = self.one(r, "areas")
                self.assertEqual(row[1:3], ["missing", str(folder)], r.stdout)
                self.assertGreaterEqual(len(self.sentences(row[3])), 2, row)

    def test_a_malformed_areas_table_is_missing(self):
        d, a = self.admin()
        bad = {"two fields": "%s\toperations\n" % a,
               "unknown board word": "%s\toperations\ttrello\n" % a,
               "duplicate folder": "%s\toperations\tfile\n%s\tmachine\tfile\n" % (a, a)}
        for label, text in bad.items():
            with self.subTest(label=label):
                r = self.areas_check(d, text)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                row = self.one(r, "areas", "missing", "AREAS")
                self.assertGreaterEqual(len(self.sentences(row[3])), 2, row)

    def test_shape_hub_without_areas_is_missing(self):
        d = self.complete_team()
        self.put(d, ".claude/rules/harbor.md", "<!-- ack: shape=hub -->\nBe careful.\n")
        self.git(d, "add", "-A")
        self.git(d, "commit", "-q", "-m", "hub")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        row = self.one(r, "areas", "missing", "AREAS")
        self.assertGreaterEqual(len(self.sentences(row[3])), 2, row)

    def test_an_empty_areas_table_warns(self):
        d, _a = self.admin()
        r = self.areas_check(d, "# nothing yet\n\n")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.one(r, "areas", "warn", "AREAS")
        self.assertEqual(len(self.of(r, "areas")), 1, r.stdout)

    def test_a_team_without_areas_prints_no_areas_line(self):
        header = ("<!-- ack: shape=project manager=none board=file committer=main "
                  "outside_input=on headless=off -->\n")
        cases = (
            ("no header", None, None),
            ("a project header", ".claude/rules/harbor.md", header),
            ("a hub header in a .local file", ".claude/rules/.local.admin.md",
             "<!-- ack: shape=hub -->\n"),
            ("a hub header in an uncommitted file", ".claude/rules/uncommitted.md",
             "<!-- ack: shape=hub -->\n"),
        )
        for label, rel, text in cases:
            with self.subTest(label=label):
                d = self.complete_team(name="harbor " + str(len(label)))
                if rel:
                    self.put(d, rel, text + "Be careful.\n")
                    if label != "a hub header in an uncommitted file":
                        self.git(d, "add", "-f", "-A")
                        self.git(d, "commit", "-q", "-m", "rules")
                r = self.at("check", cwd=d)
                self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
                self.assertEqual(self.of(r, "areas"), [], r.stdout)

    def test_areas_check_judges_no_card_and_changes_nothing(self):
        d, a = self.admin()
        self.put(a, "BOARD.md", "")

        def listing():
            return {str(p): p.read_bytes() for base in (d, a) for p in base.rglob("*")
                    if p.is_file() and ".git" not in p.parts}
        before = listing()
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.one(r, "areas", "ok", str(a))
        self.assertEqual(listing(), before)

    # ---- one area, one home admin (c63)

    def home_team(self, name):
        """A complete team that lives directly in HOME (its name has a space)."""
        d = self.complete_team(name=name)
        dest = self.home / name
        shutil.move(str(d), str(dest))
        return dest

    def home_area(self, name):
        a = self.team(name=name)
        dest = self.home / name
        shutil.move(str(a), str(dest))
        return dest

    def list_area(self, admin, ref):
        self.put(admin, "AREAS", "%s\toperations\tfile\n" % ref)

    def names_admin(self, area, ref, nl="\n"):
        self.put(area, ".claude/rules/.local.admin.md",
                 "Work for another area: a card on the admin's board in `%s`.\n" % ref, nl=nl)

    def test_an_area_two_admins_list_warns_in_the_other_admin(self):
        x = self.home_team("adm x")
        y = self.home_team("adm y")
        a = self.home_area("area z")
        for admin in (x, y):
            self.list_area(admin, str(a))
        self.names_admin(a, str(x))
        rx = self.at("check", cwd=x)
        self.assertEqual(rx.returncode, 0, rx.stdout + rx.stderr)
        self.assertEqual(self.of(rx, "areas"), [["areas", "ok", str(a), ""]], rx.stdout)
        ry = self.at("check", cwd=y)
        self.assertEqual(ry.returncode, 0, ry.stdout + ry.stderr)  # a warn, like any other
        self.assertEqual(ry.stderr, "")
        row = self.one(ry, "areas", "warn", str(a))
        self.assertIn(str(x), row[3], row)
        self.assertEqual(len(self.of(ry, "areas")), 1, ry.stdout)

    def test_the_warn_works_with_tilde_forms_and_a_row_shown_as_written(self):
        x = self.home_team("adm x")
        y = self.home_team("adm y")
        a = self.home_area("area z")
        self.list_area(x, "~/area z")
        self.list_area(y, "~/area z")
        self.names_admin(a, "~/adm x")
        rx = self.at("check", cwd=x)
        self.assertEqual(self.of(rx, "areas"), [["areas", "ok", "~/area z", ""]], rx.stdout)
        ry = self.at("check", cwd=y)
        row = self.one(ry, "areas", "warn", "~/area z")
        self.assertIn("~/adm x", row[3], row)       # the folder as written, not resolved
        self.assertNotIn(str(x), row[3], row)

    def test_the_warn_reads_admin_md_with_crlf(self):
        x = self.home_team("adm x")
        y = self.home_team("adm y")
        a = self.home_area("area z")
        for admin in (x, y):
            self.list_area(admin, str(a))
        self.names_admin(a, str(x), nl="\r\n")
        ry = self.at("check", cwd=y)
        row = self.one(ry, "areas", "warn", str(a))
        self.assertIn(str(x), row[3], row)

    def test_no_warn_without_admin_md_or_when_it_names_this_admin(self):
        x = self.home_team("adm x")
        y = self.home_team("adm y")
        a = self.home_area("area z")
        for admin in (x, y):
            self.list_area(admin, str(a))
        r = self.at("check", cwd=x)
        self.assertEqual(self.of(r, "areas"), [["areas", "ok", str(a), ""]], r.stdout)
        for label, ref in (("absolute", str(x)), ("tilde", "~/adm x")):
            with self.subTest(label=label):
                self.names_admin(a, ref)
                r = self.at("check", cwd=x)
                self.assertEqual(self.of(r, "areas"), [["areas", "ok", str(a), ""]], r.stdout)

    def test_an_admin_md_naming_an_admin_that_does_not_list_the_area_stays_ok(self):
        x = self.home_team("adm x")
        y = self.home_team("adm y")
        a = self.home_area("area z")
        b = self.home_area("area w")
        self.list_area(x, str(a))
        self.list_area(y, str(b))
        self.names_admin(a, str(y))
        r = self.at("check", cwd=x)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.of(r, "areas"), [["areas", "ok", str(a), ""]], r.stdout)

    def test_a_missing_area_stays_missing_even_when_another_admin_lists_it(self):
        x = self.home_team("adm x")
        y = self.home_team("adm y")
        a = self.home_area("area z")
        shutil.rmtree(str(a / ".claude" / "agents"))
        for admin in (x, y):
            self.list_area(admin, str(a))
        self.names_admin(a, str(x))
        r = self.at("check", cwd=y)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.one(r, "areas", "missing", str(a))
        self.none(r, "areas", "warn")

    # ---- configured read-only patterns

    def test_purpose_specific_agents_need_no_standard_roster(self):
        d = self.team()
        shutil.rmtree(str(d / ".claude" / "agents"))
        self.agent(d, "api-contract")
        self.agent(d, "release-notes")
        self.put(d, "CLAUDE.md", "# harbor\n\nAgents: harbor-api-contract and "
                 "harbor-release-notes.\n")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.of(r, "roles"), [], r.stdout)
        self.assertEqual(self.of(r, "claude-md"), [["claude-md", "ok", "CLAUDE.md", ""]])

    def test_read_only_agent_without_disallowed_tools_warns(self):
        d = self.team()
        self.agent(d, "scout", tools="Edit")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        row = self.one(r, "readonly", "warn", "harbor-scout.md")
        self.assertIn("disallowedTools", row[3])
        self.one(r, "readonly", "ok", "harbor-reviewer.md")

    def test_read_only_agent_without_any_disallowed_tools_warns(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-reviewer.md", agent_text("harbor-reviewer"))
        r = self.at("check", cwd=d)
        self.one(r, "readonly", "warn", "harbor-reviewer.md")

    def test_disallowed_tools_as_block_list(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-reviewer.md",
                 "---\nname: harbor-reviewer\ndescription: x\ndisallowedTools:\n  - Edit\n"
                 "  - Write\nskills:\n  - harbor-core\n---\n")
        r = self.at("check", cwd=d)
        self.one(r, "readonly", "ok", "harbor-reviewer.md")

    def test_checker_and_coordinator_are_read_only_too(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-checker.md", agent_text("harbor-checker"))
        self.put(d, ".claude/agents/harbor-coordinator.md", agent_text("harbor-coordinator"))
        r = self.at("check", cwd=d)
        self.one(r, "readonly", "warn", "harbor-checker.md")
        self.one(r, "readonly", "warn", "harbor-coordinator.md")

    # ---- the leaf line (c77)

    def test_leaf_ok_when_disallowed_tools_name_agent(self):
        d = self.team()
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        for f in ("harbor-reviewer.md", "harbor-scout.md", "harbor-test-writer.md"):
            self.assertEqual(self.one(r, "leaf", "ok", f), ["leaf", "ok", f, ""])
        self.assertEqual(len(self.of(r, "leaf")), 3, r.stdout)

    def test_leaf_warns_without_agent_in_disallowed_tools(self):
        d = self.team()
        self.agent(d, "scout", tools="Edit, Write")
        r = self.at("check", cwd=d)
        row = self.one(r, "leaf", "warn", "harbor-scout.md")
        self.assertIn("Agent", row[3])
        self.assertIn("disallowedTools", row[3])
        self.assertEqual(len(self.sentences(row[3])), 2, row[3])
        self.one(r, "leaf", "ok", "harbor-reviewer.md")
        self.none(r, "leaf", "missing")

    def test_leaf_warns_without_any_disallowed_tools(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-test-writer.md", agent_text("harbor-test-writer"))
        r = self.at("check", cwd=d)
        self.one(r, "leaf", "warn", "harbor-test-writer.md")

    def test_leaf_reads_agent_in_a_block_list(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-reviewer.md",
                 "---\nname: harbor-reviewer\ndescription: x\ndisallowedTools:\n  - Edit\n"
                 "  - Write\n  - Agent\nskills:\n  - harbor-core\n---\n")
        r = self.at("check", cwd=d)
        self.one(r, "leaf", "ok", "harbor-reviewer.md")
        self.put(d, ".claude/agents/harbor-reviewer.md",
                 "---\nname: harbor-reviewer\ndescription: x\ndisallowedTools:\n  - Edit\n"
                 "  - Write\nskills:\n  - harbor-core\n---\n")
        r = self.at("check", cwd=d)
        self.one(r, "leaf", "warn", "harbor-reviewer.md")

    def test_leaf_agent_must_be_a_word(self):
        d = self.team()
        self.agent(d, "scout", tools="Edit, Write, SubAgent")
        r = self.at("check", cwd=d)
        self.one(r, "leaf", "warn", "harbor-scout.md")

    def test_leaf_covers_every_leaf_suffix(self):
        d = self.team()
        for role in ("researcher", "doc-writer", "adr-auditor", "release-manager"):
            self.put(d, ".claude/agents/harbor-%s.md" % role, agent_text("harbor-" + role))
        r = self.at("check", cwd=d)
        for role in ("researcher", "doc-writer", "adr-auditor", "release-manager"):
            self.one(r, "leaf", "warn", "harbor-%s.md" % role)

    def test_worker_and_coordinator_and_checker_get_no_leaf_line(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-coordinator.md", agent_text("harbor-coordinator"))
        self.put(d, ".claude/agents/harbor-checker.md", agent_text("harbor-checker"))
        r = self.at("check", cwd=d)
        self.assertEqual(sorted(x[2] for x in self.of(r, "leaf")),
                         ["harbor-reviewer.md", "harbor-scout.md", "harbor-test-writer.md"])

    def test_a_leaf_warn_alone_keeps_exit_zero(self):
        d = self.complete_team()
        self.agent(d, "reviewer", tools="Edit, Write")
        r = self.at("check", cwd=d)
        self.one(r, "leaf", "warn", "harbor-reviewer.md")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual([x[0] for x in self.rows(r) if x[1] == "missing"], [])

    # ---- the guard line (c79)

    def guard_run(self, settings=None, local=None, d=None):
        d = d or self.team()
        for rel in (".claude/settings.json", ".claude/settings.local.json"):
            if (d / rel).exists():
                (d / rel).unlink()
        if settings is not None:
            self.put(d, ".claude/settings.json", settings)
        if local is not None:
            self.put(d, ".claude/settings.local.json", local)
        r = self.at("check", cwd=d)
        self.assertEqual(len(self.of(r, "guard")), 1, r.stdout)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return r

    def test_guard_ok_with_a_deny_for_env_and_ssh(self):
        r = self.guard_run(GUARD_OK_SETTINGS)
        self.assertEqual(self.one(r, "guard"), ["guard", "ok", ".claude/settings.json", ""])

    def test_guard_ok_when_the_deny_is_in_the_local_file(self):
        r = self.guard_run("{}\n", GUARD_OK_SETTINGS)
        self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_warns_without_any_settings_file(self):
        r = self.guard_run()
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn(".env", row[3])
        self.assertIn(".ssh", row[3])

    def test_guard_warns_for_bypass_permissions_in_the_local_file_only(self):
        r = self.guard_run(GUARD_OK_SETTINGS,
                           '{"permissions": {"defaultMode": "bypassPermissions"}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.local.json")
        self.assertIn("bypassPermissions", row[3])

    def test_guard_warns_for_a_bash_wildcard(self):
        r = self.guard_run('{"permissions": {"allow": ["Bash(*)"], "deny": '
                           '["Read(.env)", "Read(~/.ssh/**)"], ' + ASK + '}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn("Bash(*)", row[3])

    def test_guard_warns_when_only_env_is_denied(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.env)"], ' + ASK + '}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn(".ssh", row[3])

    def test_guard_warns_when_only_ssh_is_denied(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(~/.ssh/**)"], ' + ASK + '}}\n')
        self.one(r, "guard", "warn", ".claude/settings.json")

    def test_guard_warns_when_the_rules_are_allowed_not_denied(self):
        r = self.guard_run('{"permissions": {"allow": ["Read(.env)", "Read(~/.ssh/**)"], ' + ASK + '}}\n')
        self.one(r, "guard", "warn", ".claude/settings.json")

    def test_guard_warns_when_the_rules_are_allowed_and_an_unrelated_deny_exists(self):
        # c81: "deny" somewhere plus the patterns somewhere is not a deny of them.
        r = self.guard_run('{"permissions": {"allow": ["Read(.env)", "Read(~/.ssh/**)"], '
                           '"deny": ["Read(*.pem)"], ' + ASK + '}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn("deny no reading of .env and ~/.ssh", row[3])

    def test_guard_warns_when_the_env_rule_is_a_negation(self):
        # c81: Read(!.env.example) keeps a file readable; it denies nothing.
        r = self.guard_run('{"permissions": {"deny": ["Read(!.env.example)", '
                           '"Read(~/.ssh/**)"], ' + ASK + '}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn("deny no reading of .env and ~/.ssh", row[3])

    def test_guard_ok_with_the_deny_list_of_team_guard_pretty_printed(self):
        r = self.guard_run(
            '{\n  "permissions": {\n    "deny": [\n'
            '      "Read(.env)", "Read(.env.*)", "Read(!.env.example)",\n'
            '      "Read(*.pem)", "Read(*.key)",\n'
            '      "Read(~/.ssh/**)", "Read(~/.aws/**)", "Read(~/.netrc)", "Read(~/.npmrc)"\n'
            '    ],\n    ' + ASK + '\n  }\n}\n')
        self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_ok_with_a_deny_array_before_an_allow_array(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "Read(~/.ssh/**)"], '
                           '"allow": ["Bash(ls)"], ' + ASK + '}}\n')
        self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_ok_with_the_deny_array_spread_over_lines(self):
        r = self.guard_run('{\n  "permissions": {\n    "allow": ["Bash(ls)"],\n'
                           '    "deny": [\n      "Read(.env)",\n      "Read(~/.ssh/**)"\n    ],\n'
                           '    ' + ASK + '\n  }\n}\n')
        self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_prints_one_line_for_several_findings(self):
        r = self.guard_run('{"permissions": {"allow": ["Bash(*)"]}}\n',
                           '{"permissions": {"defaultMode": "bypassPermissions"}}\n')
        row = self.one(r, "guard", "warn")
        self.assertEqual(row[2], ".claude/settings.json")
        for word in ("Bash(*)", "bypassPermissions", ".env"):
            self.assertIn(word, row[3])
        self.assertEqual(len(self.of(r, "guard")), 1)

    # ---- c82: the deny array is told from an allow array after it, at the top level only

    def test_guard_warns_when_a_deny_without_the_rules_comes_before_an_allow_with_them(self):
        # c82: the mirror of the deny-before-allow test: leaving the deny array must end it,
        # else the strings of the allow array count as deny rules.
        r = self.guard_run('{"permissions": {"deny": ["Read(*.pem)"], '
                           '"allow": ["Read(.env)", "Read(~/.ssh/**)"], ' + ASK + '}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn("deny no reading of .env and ~/.ssh", row[3])

    def test_guard_warns_when_the_rules_sit_in_a_nested_array_of_the_deny_array(self):
        # c82: strings count at the depth of the deny array only (mutation: any depth)
        r = self.guard_run('{"permissions": {"deny": ["Read(*.pem)", '
                           '["Read(.env)", "Read(~/.ssh/**)"]], ' + ASK + '}}\n')
        self.one(r, "guard", "warn", ".claude/settings.json")

    def test_guard_warns_when_the_key_deny_sits_deeper_than_the_permissions_keys(self):
        # c82: "deny" counts as a key of permissions only (mutation: the key at any depth)
        d = self.team()
        r = self.guard_run('{"permissions": {"allow": [{"deny": ["Read(.env)", '
                           '"Read(~/.ssh/**)"]}], ' + ASK + '}}\n', d=d)
        self.one(r, "guard", "warn", ".claude/settings.json")
        r = self.guard_run('{"permissions": {"other": {"deny": ["Read(.env)", '
                           '"Read(~/.ssh/**)"]}, ' + ASK + '}}\n', d=d)
        self.one(r, "guard", "warn", ".claude/settings.json")
        # deny as an object: an array inside it must not open the deny array for what follows
        r = self.guard_run('{"permissions": {"deny": {"x": [], "Read(.env)": 1, '
                           '"Read(~/.ssh/**)": 2}, ' + ASK + '}}\n', d=d)
        self.one(r, "guard", "warn", ".claude/settings.json")

    # ---- c83: the top-level permissions object, not the first one in the file

    def test_guard_warns_when_the_deny_sits_only_in_a_nested_permissions_object(self):
        d = self.team()
        r = self.guard_run('{"pluginConfigs": {"x": {"permissions": {"deny": '
                           '["Read(.env)", "Read(~/.ssh/**)"]}}}, '
                           '"permissions": {' + ASK + '}}\n', d=d)
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn("deny no reading of .env and ~/.ssh", row[3])
        # no top-level permissions object at all
        r = self.guard_run('{"pluginConfigs": {"x": {"permissions": {"deny": '
                           '["Read(.env)", "Read(~/.ssh/**)"], ' + ASK + '}}}}\n', d=d)
        self.one(r, "guard", "warn", ".claude/settings.json")

    def test_guard_ok_when_the_real_deny_follows_a_nested_permissions_object_without_one(self):
        r = self.guard_run('{"pluginConfigs": {"x": {"permissions": {"allow": ["Bash(ls)"]}}}, '
                           '"permissions": {"deny": ["Read(.env)", "Read(~/.ssh/**)"], '
                           + ASK + '}}\n')
        self.one(r, "guard", "ok", ".claude/settings.json")

    # ---- c84: .env and .ssh as file names, not as the start of a longer name

    def test_guard_warns_when_the_deny_names_only_envrc_and_sshd_config(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.envrc)", "Read(/etc/.sshd_config)"], '
                           + ASK + '}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn("deny no reading of .env and ~/.ssh", row[3])

    def test_guard_counts_these_forms_of_the_env_and_ssh_rules(self):
        d = self.team()
        for env_rule in ("Read(.env)", "Read(.env.*)", "Read(./.env)", "Read(**/.env)"):
            for ssh_rule in ("Read(~/.ssh/**)", "Read(~/.ssh)"):
                with self.subTest("%s + %s" % (env_rule, ssh_rule)):
                    r = self.guard_run('{"permissions": {"deny": ["%s", "%s"], %s}}\n'
                                       % (env_rule, ssh_rule, ASK), d=d)
                    self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_does_not_count_a_negation_beside_the_envrc_rule(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(!.env.example)", "Read(.envrc)", '
                           '"Read(~/.ssh/**)"], ' + ASK + '}}\n')
        self.one(r, "guard", "warn", ".claude/settings.json")

    # ---- c89: a glob that covers .env or .ssh counts as the rule again

    ENV_GLOBS = ("Read(.env*)", "Read(./.env*)", "Read(**/.env*)", "Read(*.env)", "Read(**/*.env)")
    SSH_GLOBS = ("Read(~/.ssh/**)", "Read(**/.ssh/*)", "Read(~/.ssh*)", "Read(**/.ssh*)")

    def test_guard_counts_every_glob_form_of_the_env_rule(self):
        d = self.team()
        for env_rule in self.ENV_GLOBS:
            with self.subTest(env_rule):
                r = self.guard_run('{"permissions": {"deny": ["%s", "Read(~/.ssh/**)"], %s}}\n'
                                   % (env_rule, ASK), d=d)
                self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_counts_every_glob_form_of_the_ssh_rule(self):
        d = self.team()
        for ssh_rule in self.SSH_GLOBS:
            with self.subTest(ssh_rule):
                r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "%s"], %s}}\n'
                                   % (ssh_rule, ASK), d=d)
                self.one(r, "guard", "ok", ".claude/settings.json")

    # c92: a single file below .ssh is not the folder rule; the rare forms stay warn
    def test_guard_warns_when_the_ssh_rule_names_one_file_below_the_folder(self):
        d = self.team()
        for ssh_rule in ("Read(~/.ssh/id_rsa)", "Read(~/.ssh/config)", "Read(**/.ssh/id_ed25519)"):
            with self.subTest(ssh_rule):
                r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "%s"], %s}}\n'
                                   % (ssh_rule, ASK), d=d)
                self.one(r, "guard", "warn", ".claude/settings.json")

    def test_guard_counts_the_folder_forms_of_the_ssh_rule(self):
        d = self.team()
        for ssh_rule in ("Read(~/.ssh)", "Read(~/.ssh/)", "Read(~/.ssh/*)", "Read(~/.ssh/**)",
                         "Read(~/.ssh*)", "Read(**/.ssh/**)"):
            with self.subTest(ssh_rule):
                r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "%s"], %s}}\n'
                                   % (ssh_rule, ASK), d=d)
                self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_warns_for_a_bare_read_glob_alone(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "Read(**)"], ' + ASK + '}}\n')
        self.one(r, "guard", "warn", ".claude/settings.json")

    def test_guard_warns_when_a_glob_rule_stands_beside_a_look_alike_name(self):
        d = self.team()
        for deny in ('"Read(.envrc)", "Read(~/.ssh/**)"', '"Read(.envrc)", "Read(**/.ssh*)"',
                     '"Read(.env*)", "Read(/etc/.sshd_config)"', '"Read(.env)", "Read(/etc/.sshd_config)"',
                     '"Read(!.env*)", "Read(~/.ssh/**)"', '"Read(.env)", "Read(!~/.ssh/**)"'):
            r = self.guard_run('{"permissions": {"deny": [%s], %s}}\n' % (deny, ASK), d=d)
            self.one(r, "guard", "warn", ".claude/settings.json")

    # ---- c88: the ask list

    def test_guard_warns_without_an_ask_list_and_names_both_sentences(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "Read(~/.ssh/**)"]}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn(GUARD_ASK_TEXT, row[3])
        self.assertNotIn("deny no reading", row[3])

    def test_guard_warns_for_an_empty_ask_list(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "Read(~/.ssh/**)"], '
                           '"ask": []}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn(GUARD_ASK_TEXT, row[3])

    def test_guard_ok_when_the_ask_list_is_in_the_local_file(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "Read(~/.ssh/**)"]}}\n',
                           '{"permissions": {' + ASK + '}}\n')
        self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_ok_when_the_ask_list_follows_the_deny_list_over_lines(self):
        r = self.guard_run('{\n  "permissions": {\n    "ask": [\n      "Bash(git push:*)"\n    ],\n'
                           '    "deny": ["Read(.env)", "Read(~/.ssh/**)"]\n  }\n}\n')
        self.one(r, "guard", "ok", ".claude/settings.json")

    def test_guard_does_not_count_an_ask_array_that_is_not_a_key_of_permissions(self):
        deny = '"deny": ["Read(.env)", "Read(~/.ssh/**)"]'
        d = self.team()
        for text in (
            '{"permissions": {%s, "other": {"ask": ["Bash(git push:*)"]}}}\n' % deny,
            '{"ask": ["Bash(git push:*)"], "permissions": {%s}}\n' % deny,
            '{"permissions": {"allow": [{"ask": ["Bash(git push:*)"]}], %s}}\n' % deny,
            '{"pluginConfigs": {"x": {"permissions": {"ask": ["Bash(git push:*)"]}}}, '
            '"permissions": {%s}}\n' % deny,
        ):
            r = self.guard_run(text, d=d)
            row = self.one(r, "guard", "warn", ".claude/settings.json")
            self.assertIn(GUARD_ASK_TEXT, row[3], text)

    def test_guard_does_not_count_the_word_ask_as_a_string_in_the_deny_list(self):
        r = self.guard_run('{"permissions": {"deny": ["Read(.env)", "Read(~/.ssh/**)", "ask", '
                           '"Bash(ask)"]}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        self.assertIn(GUARD_ASK_TEXT, row[3])

    def test_guard_says_the_ask_text_together_with_other_findings(self):
        r = self.guard_run('{"permissions": {"allow": ["Bash(*)"]}}\n')
        row = self.one(r, "guard", "warn", ".claude/settings.json")
        for word in ("Bash(*)", "deny no reading of .env and ~/.ssh", GUARD_ASK_TEXT):
            self.assertIn(word, row[3])

    # ---- c88: the homelab system agents are leaf roles

    def test_leaf_warns_for_every_homelab_system_agent_without_agent_in_disallowed_tools(self):
        d = self.team()
        for s in HOMELAB_SYSTEMS:
            self.put(d, ".claude/agents/lab-%s.md" % s, agent_text("lab-" + s))
        r = self.at("check", cwd=d)
        for s in HOMELAB_SYSTEMS:
            row = self.one(r, "leaf", "warn", "lab-%s.md" % s)
            self.assertIn("disallowedTools", row[3])

    def test_leaf_ok_for_every_homelab_system_agent_with_agent_in_disallowed_tools(self):
        d = self.team()
        for s in HOMELAB_SYSTEMS:
            self.put(d, ".claude/agents/lab-%s.md" % s, agent_text("lab-" + s, tools="Agent"))
        r = self.at("check", cwd=d)
        for s in HOMELAB_SYSTEMS:
            self.one(r, "leaf", "ok", "lab-%s.md" % s)
        self.none(r, "leaf", "warn")

    def test_leaf_leaves_a_lab_worker_unchecked(self):
        d = self.team()
        self.put(d, ".claude/agents/lab-worker.md", agent_text("lab-worker"))
        r = self.at("check", cwd=d)
        self.assertNotIn("lab-worker.md", [x[2] for x in self.of(r, "leaf")])
        self.none(r, "leaf", "warn")

    # ---- c97: the leaf line knows the ids and agent suffixes of the homelab catalog

    def catalog_names(self):
        text = (ROOT / "share" / "homelab" / "index.yaml").read_text()
        ids = set(re.findall(r"(?m)^  - \{id: ([a-z0-9-]+)", text))
        agents = set(re.findall(r"[{,] agent: ([a-z0-9-]+)", text))
        return ids, agents

    def catalog_leaf_agents(self):
        ids, agents = self.catalog_names()
        # a catalog that drops one of these breaks the test, not the check silently
        self.assertTrue({"truenas", "arr", "kubernetes"} <= ids, ids)
        self.assertTrue({"windows-host", "mac-containers"} <= agents, agents)
        self.assertNotIn("app", ids | agents)
        self.assertNotIn("worker", ids | agents)
        return ["lab-truenas", "lab-arr", "lab-kubernetes", "lab-windows-host",
                "lab-mac-containers"]

    def test_leaf_warns_for_a_catalog_id_or_agent_suffix_without_agent_in_disallowed_tools(self):
        names = self.catalog_leaf_agents()
        d = self.team()
        for n in names:
            self.put(d, ".claude/agents/%s.md" % n, agent_text(n))
        r = self.at("check", cwd=d)
        for n in names:
            row = self.one(r, "leaf", "warn", n + ".md")
            self.assertIn("disallowedTools", row[3])

    def test_leaf_ok_for_a_catalog_id_or_agent_suffix_with_agent_in_disallowed_tools(self):
        names = self.catalog_leaf_agents()
        d = self.team()
        for n in names:
            self.put(d, ".claude/agents/%s.md" % n, agent_text(n, tools="Agent"))
        r = self.at("check", cwd=d)
        for n in names:
            self.one(r, "leaf", "ok", n + ".md")
        self.none(r, "leaf", "warn")

    def test_leaf_leaves_an_app_worker_unchecked(self):
        self.catalog_leaf_agents()
        d = self.team()
        self.put(d, ".claude/agents/app-worker.md", agent_text("app-worker"))
        r = self.at("check", cwd=d)
        self.assertNotIn("app-worker.md", [x[2] for x in self.of(r, "leaf")])
        self.none(r, "leaf", "warn")

    # ---- check and OWNERS (c18)

    def test_check_reports_an_invalid_owners_map_as_missing(self):
        d = self.ownable_team()
        bad_maps = {
            "malformed row": "docs/ harbor-docs\n",
            "unknown owner": "docs/\tmissing-agent\n",
            "path outside repository": "../outside/\tharbor-docs\n",
            "duplicate normalized path": "docs/\tharbor-docs\ndocs//\tharbor-docs\n",
        }
        for label, owners in bad_maps.items():
            with self.subTest(label=label):
                self.put(d, "OWNERS", owners)
                r = self.at("check", cwd=d)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                row = self.one(r, "owners", "missing", "OWNERS")
                self.assertGreaterEqual(len([x for x in row[3].split(".") if x.strip()]), 2, row)
                self.assertEqual(r.stderr, "")

    def test_check_without_owners_warns_and_still_passes(self):
        d = self.ownable_team()
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.one(r, "owners", "warn", "OWNERS")
        self.none(r, "owners", "missing")

    def test_check_with_a_valid_owners_map_says_ok(self):
        d = self.ownable_team()
        self.put(d, "OWNERS", "src/\tharbor-worker\nREADME.md\tmain\n")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.one(r, "owners", "ok", "OWNERS")
        self.assertEqual([x for x in self.rows(r) if x[1] != "ok"], [])

    # ---- owner

    def test_owner_prefers_exact_and_longest_directory_rules(self):
        d = self.ownable_team()
        self.put(d, "OWNERS", "# paths are relative to this directory\n"
                 "src/\tharbor-worker\n"
                 "src/api/\tharbor-api\n"
                 "src/api/health.sh\tharbor-docs\n"
                 "README.md\tharbor-docs\n")
        r = self.owner(d, "src/api/new file.sh", "src/api/health.sh", "README.md")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.rows(r), [
            ["owner", "ok", "src/api/new file.sh", "harbor-api"],
            ["owner", "ok", "src/api/health.sh", "harbor-docs"],
            ["owner", "ok", "README.md", "harbor-docs"],
        ])
        self.assertEqual(r.stderr, "")

    def test_owner_reports_unknown_and_out_of_repository_paths(self):
        d = self.ownable_team()
        self.put(d, "OWNERS", "src/\tharbor-worker\n")
        r = self.owner(d, "unassigned.txt", "../other/file.txt")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        rows = self.rows(r)
        self.assertEqual([row[:2] for row in rows], [["owner", "missing"],
                                                       ["owner", "missing"]])
        self.assertEqual(rows[0][2], "unassigned.txt")
        self.assertEqual(rows[1][2], "../other/file.txt")
        self.assertEqual(r.stderr, "")

    def test_owner_accepts_planned_space_paths_and_crlf(self):
        d = self.ownable_team()
        self.put(d, "OWNERS", "drafts and notes/\tharbor-docs\r\n")
        r = self.owner(d, "drafts and notes/future page.md")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.rows(r), [["owner", "ok", "drafts and notes/future page.md",
                                         "harbor-docs"]])

    def test_owner_rejects_invalid_maps_before_resolving(self):
        d = self.ownable_team()
        bad_maps = {
            "duplicate normalized path": "docs/\tharbor-docs\ndocs//\tharbor-docs\n",
            "malformed row": "docs/ harbor-docs\n",
            "unknown owner": "docs/\tmissing-agent\n",
            "path outside repository": "../outside/\tharbor-docs\n",
        }
        for label, owners in bad_maps.items():
            with self.subTest(label=label):
                self.put(d, "OWNERS", owners)
                r = self.owner(d, "docs/future.md")
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                row = self.one(r, "owner", "missing", "OWNERS")
                self.assertGreaterEqual(len([sentence for sentence in row[3].split(".")
                                             if sentence.strip()]), 2, row)
                self.assertEqual(r.stderr, "")

    def test_owner_missing_map_and_child_directory_do_not_search_parents(self):
        d = self.ownable_team()
        r = self.owner(d, "README.md")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.one(r, "owner", "missing", "OWNERS")
        self.put(d, "OWNERS", "README.md\tharbor-docs\n")
        nested = d / "nested"
        nested.mkdir()
        r = self.owner(nested, "README.md")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.one(r, "owner", "missing", "OWNERS")

    def test_owner_uses_its_directory_as_the_relative_path_root(self):
        d = self.ownable_team()
        self.put(d, "OWNERS", "README.md\tharbor-docs\n")
        nested = d / "nested"
        nested.mkdir()
        r = self.owner(d, "README.md", cwd=nested)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.rows(r), [["owner", "ok", "README.md", "harbor-docs"]])
        r = self.at("owner", "--", "README.md", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.rows(r), [["owner", "ok", "README.md", "harbor-docs"]])

    def test_owner_is_read_only_and_needs_no_json_runtime(self):
        d = self.ownable_team()
        self.put(d, "OWNERS", "src/\tharbor-worker\n")
        before = {str(p.relative_to(d)): p.read_bytes() for p in d.rglob("*")
                  if p.is_file() and ".git" not in p.parts}
        for command in ("jq", "node", "nodejs", "python3", "python", "py"):
            self.fake(command, "#!/bin/sh\nexit 1\n")
        r = self.owner(d, "src/new.sh")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.rows(r), [["owner", "ok", "src/new.sh", "harbor-worker"]])
        after = {str(p.relative_to(d)): p.read_bytes() for p in d.rglob("*")
                 if p.is_file() and ".git" not in p.parts}
        self.assertEqual(after, before)
        self.assertEqual(r.stderr, "")

    def test_owner_rejects_drive_prefixed_rules_without_breaking_absolute_directory_use(self):
        d = self.ownable_team()
        bad_maps = {
            "drive relative": ("C:outside/\tmain\n", "C:outside/file.txt"),
            "dot drive relative": ("./C:outside/\tmain\n", "./C:outside/file.txt"),
            "drive absolute": ("C:/outside/\tmain\n", "C:/outside/file.txt"),
            "dot drive absolute": ("./C:/outside/\tmain\n", "./C:/outside/file.txt"),
        }
        for label, (owners, requested) in bad_maps.items():
            with self.subTest(label=label):
                self.put(d, "OWNERS", owners)
                r = self.owner(d, requested, env={"OSTYPE": "msys"})
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.one(r, "owner", "missing", "OWNERS")
                self.assertEqual(r.stderr, "")
        self.put(d, "OWNERS", "src/\tharbor-worker\n")
        r = self.owner(d, "src/in-root.sh", env={"OSTYPE": "msys"})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.rows(r), [["owner", "ok", "src/in-root.sh", "harbor-worker"]])

    # ---- rules

    def test_rules_missing(self):
        d = self.team()
        shutil.rmtree(str(d / ".claude" / "rules"))
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 1)
        self.one(r, "rules", "missing", ".claude/rules")

    def test_empty_rules_directory_is_missing(self):
        d = self.team()
        os.remove(str(d / ".claude" / "rules" / "harbor.md"))
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 1)
        self.one(r, "rules", "missing", ".claude/rules")

    def test_local_rule_file_counts(self):
        d = self.team()
        os.remove(str(d / ".claude" / "rules" / "harbor.md"))
        self.put(d, ".claude/rules/harbor.local.md", "x\n")
        r = self.at("check", cwd=d)
        self.one(r, "rules", "ok", ".claude/rules")

    # ---- board

    def test_board_from_karr_refs(self):
        d = self.team(board="karr")
        r = self.at("check", cwd=d)
        self.assertEqual(self.one(r, "board", "ok"), ["board", "ok", "karr", ""])

    def test_karr_wins_over_a_board_file(self):
        d = self.team()
        self.git(d, "update-ref", "refs/karr/board", "HEAD")
        r = self.at("check", cwd=d)
        self.one(r, "board", "ok", "karr")
        self.assertEqual(len(self.of(r, "board")), 1)

    def test_board_file_with_a_heading_missing(self):
        d = self.team()
        self.put(d, "BOARD.md", "# Board\n\n## Todo\n\n## Done\n")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        row = self.one(r, "board", "warn", "BOARD.md")
        self.assertIn("In progress", row[3])
        self.assertIn("Review", row[3])
        self.assertNotIn("Todo", row[3])

    def test_board_headings_any_level_any_case(self):
        d = self.team()
        self.put(d, "BOARD.md", "# TODO\n### in progress\n#### REVIEW\n# done\r\n")
        r = self.at("check", cwd=d)
        self.one(r, "board", "ok", "BOARD.md")

    def test_no_board_at_all(self):
        d = self.team(board="none")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 1)
        self.one(r, "board", "missing")

    # ---- claude-md

    def test_claude_md_missing(self):
        d = self.team()
        os.remove(str(d / "CLAUDE.md"))
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.one(r, "claude-md", "warn", "CLAUDE.md")

    def test_claude_md_that_leaves_an_agent_out(self):
        d = self.team()
        self.put(d, "CLAUDE.md", "# harbor\n\nharbor-scout and harbor-worker and harbor-reviewer.\n")
        r = self.at("check", cwd=d)
        row = self.one(r, "claude-md", "warn")
        self.assertIn("harbor-test-writer", row[3])
        self.assertEqual(len(self.of(r, "claude-md")), 1)

    # ---- git

    def test_no_repository(self):
        d = self.team()
        rmtree_force(str(d / ".git"))
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 1)
        self.one(r, "git", "missing", ".")

    def test_no_remote(self):
        d = self.team(remote=False)
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertEqual(self.of(r, "git"),
                         [["git", "warn", ".", "no remote: the history exists only on this machine"]])

    def test_claude_md_names_need_boundaries(self):
        d = self.team()
        self.put(d, "CLAUDE.md", "harbor-scout, harbor-worker-api, harbor-test-writer, "
                 "harbor-reviewer.\n")
        r = self.at("check", cwd=d)
        row = self.one(r, "claude-md", "warn")
        self.assertIn("harbor-worker", row[3])
        self.assertNotIn("harbor-scout", row[3])

    def test_claude_md_name_at_line_ends_and_in_backticks(self):
        d = self.team()
        self.put(d, "CLAUDE.md", "`harbor-scout`\r\n(harbor-worker)\r\nharbor-test-writer\n"
                 "x harbor-reviewer")
        r = self.at("check", cwd=d)
        self.one(r, "claude-md", "ok", "CLAUDE.md")

    def test_rules_count_only_markdown(self):
        d = self.team()
        os.remove(str(d / ".claude" / "rules" / "harbor.md"))
        self.put(d, ".claude/rules/notes.txt", "x\n")
        self.put(d, ".claude/rules/.DS_Store", "x\n")
        r = self.at("check", cwd=d)
        self.one(r, "rules", "missing", ".claude/rules")

    def test_bom_before_frontmatter(self):
        d = self.team()
        p = d / ".claude" / "agents" / "harbor-reviewer.md"
        p.write_bytes(b"\xef\xbb\xbf" + p.read_bytes())
        r = self.at("check", cwd=d)
        self.one(r, "readonly", "ok", "harbor-reviewer.md")

    def test_disallowed_tools_block_list_at_column_zero(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-reviewer.md",
                 "---\nname: harbor-reviewer\ndescription: x\ndisallowedTools:\n- Edit\n- Write\n"
                 "skills:\n- harbor-core\n---\n")
        r = self.at("check", cwd=d)
        self.one(r, "readonly", "ok", "harbor-reviewer.md")

    def test_board_headings_must_be_real_headings(self):
        d = self.team()
        self.put(d, "BOARD.md", "# Board\n\nTodo\n\nDone: nothing\n\n```\n# Review\n# In progress\n```\n"
                 "## Abandoned\n")
        r = self.at("check", cwd=d)
        row = self.one(r, "board", "warn", "BOARD.md")
        for w in ("Todo", "In progress", "Review", "Done"):
            self.assertIn(w, row[3])

    def test_board_heading_text_must_be_the_name_itself(self):
        d = self.team()
        self.put(d, "BOARD.md", "## Todo list\n## **In progress**\n## Review ##\n## Abandoned\n")
        r = self.at("check", cwd=d)
        row = self.one(r, "board", "warn", "BOARD.md")
        self.assertEqual(row[3], "no heading for: Todo, Done")

    def test_agents_below_subdirectories_are_read(self):
        d = self.team()
        os.remove(str(d / ".claude" / "agents" / "harbor-scout.md"))
        self.put(d, ".claude/agents/team/harbor-scout.md",
                 agent_text("harbor-scout", tools="Edit, Write"))
        r = self.at("check", cwd=d)
        self.one(r, "readonly", "ok", "team/harbor-scout.md")
        self.one(r, "claude-md", "ok", "CLAUDE.md")

    def test_local_prefix_is_stripped_from_the_file_name_only(self):
        d = self.team()
        self.put(d, ".claude/agents/.local.harbor-checker.md", agent_text("harbor-checker"))
        self.put(d, ".claude/agents/harbor-api.local.md", agent_text("harbor-api.local"))
        r = self.at("check", cwd=d)
        self.one(r, "readonly", "warn", ".local.harbor-checker.md")
        # the names CLAUDE.md must hold: ".local." is gone at the front, kept inside
        text = " | ".join(x[3] for x in self.of(r, "claude-md") if x[1] == "warn")
        self.assertIn("agent harbor-checker", text)
        self.assertIn("agent harbor-api.local", text)
        self.assertNotIn(".local.harbor-checker", text)

    def test_board_hash_without_space_is_no_heading(self):
        d = self.team()
        self.put(d, "BOARD.md", "# Todo\n# In progress\n#Review\n# Done\n")
        r = self.at("check", cwd=d)
        self.assertEqual(self.one(r, "board", "warn")[3], "no heading for: Review")

    def test_board_heading_may_be_indented_up_to_three_spaces(self):
        d = self.team()
        self.put(d, "BOARD.md", "   # Todo\n  ## In progress\n ### Review\n    # Done\n")
        r = self.at("check", cwd=d)
        self.assertEqual(self.one(r, "board", "warn")[3], "no heading for: Done")

    def test_symlinked_agent_file_is_an_agent(self):
        d = self.team()
        target = self.root / "shared" / "harbor-reviewer.md"
        target.parent.mkdir()
        target.write_text(agent_text("harbor-reviewer", tools="Edit, Write"))
        link = d / ".claude" / "agents" / "harbor-reviewer.md"
        os.remove(str(link))
        try:
            os.symlink(str(target), str(link))
        except (OSError, NotImplementedError):
            self.skipTest("no symlinks here")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout)
        self.one(r, "readonly", "ok", "harbor-reviewer.md")

    def test_dangling_symlink_is_a_missing_agent_line_only(self):
        d = self.team()
        link = d / ".claude" / "agents" / "harbor-gone.md"
        try:
            os.symlink(str(self.root / "nowhere.md"), str(link))
        except (OSError, NotImplementedError):
            self.skipTest("no symlinks here")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 1, r.stdout)
        # the agent line reports the dangling link; no other line counts or names it
        self.one(r, "agent", "missing", "harbor-gone.md")
        self.assertEqual([x for x in self.rows(r) if "harbor-gone" in x[2] and x[0] != "agent"], [])

    def test_only_symlinked_agents_are_not_reported_as_none(self):
        d = self.team()
        shutil.move(str(d / ".claude" / "agents"), str(self.root / "real-agents"))
        try:
            os.symlink(str(self.root / "real-agents"), str(d / ".claude" / "agents"))
        except (OSError, NotImplementedError):
            self.skipTest("no symlinks here")
        r = self.at("check", cwd=d)
        self.assertEqual([x[:3] for x in self.of(r, "readonly")],
                         [["readonly", "ok", "harbor-reviewer.md"],
                          ["readonly", "ok", "harbor-scout.md"]], r.stdout)

    # ---- directory argument, git

    def test_check_ignores_cdpath(self):
        d = self.team(name="proj")
        other = self.root / "elsewhere" / "proj"
        other.mkdir(parents=True)
        r = self.at("check", "proj", cwd=self.work, env={"CDPATH": str(other.parent)})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.one(r, "rules", "ok", ".claude/rules")

    def test_git_that_refuses_to_read_the_repository_names_its_reason(self):
        d = self.team()
        r = self.at("check", cwd=d, env={"GIT_TEST_ASSUME_DIFFERENT_OWNER": "1"})
        self.assertEqual(r.returncode, 1, r.stdout)
        row = self.one(r, "git", "missing", ".")
        self.assertTrue(row[3].startswith("git cannot read the repository: detected dubious "
                                          "ownership"), row)
        self.assertNotIn("fatal", r.stdout + r.stderr)

    # ---- the agent, skill and settings lines

    def sentences(self, text):
        return re.split(r"(?<=\.)\s+", text.strip())

    def test_lines_have_four_tab_separated_fields_and_come_first(self):
        d = self.team()
        r = self.at("check", cwd=d)
        lines = r.stdout.splitlines()
        for line in lines:
            self.assertEqual(line.count(TAB), 3, repr(line))
        self.assertEqual([x[0] for x in self.rows(r)],
                         ["agent"] * 4 + ["skill", "settings", "readonly", "readonly",
                                          "leaf", "leaf", "leaf", "guard", "rules",
                                          "board", "claude-md", "ack", "git"] + ["owners"])
        self.assertEqual(lines[4], "skill\tok\tharbor-core\t")

    def test_skills_as_block_list_inline_list_and_comma_text(self):
        d = self.team()
        for style in ("block", "inline"):
            self.agent(d, "worker", skills=("harbor-core", "other"), style=style)
            self.put(d, ".claude/skills/other/SKILL.md", "x\n")
            r = self.at("check", cwd=d)
            self.one(r, "skill", "ok", "other")
        self.put(d, ".claude/agents/harbor-worker.md",
                 "---\nname: harbor-worker\ndescription: x\nskills: harbor-core, \"other\"\n---\n")
        r = self.at("check", cwd=d)
        self.one(r, "skill", "ok", "other")
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_skill_listed_twice_has_one_line(self):
        d = self.team()
        self.assertEqual(len(self.of(self.at("check", cwd=d), "skill")), 1)

    def test_an_unknown_skill_is_missing_and_names_the_agent(self):
        d = self.team()
        self.agent(d, "worker", skills=("harbor-core", "no-such-skill"))
        r = self.at("check", cwd=d)
        row = self.one(r, "skill", "missing", "no-such-skill")
        self.assertIn("harbor-worker.md", row[3])
        self.assertEqual(r.returncode, 1, r.stdout)

    def test_a_skill_of_the_home_folder_resolves(self):
        d = self.team()
        self.agent(d, "worker", skills=("harbor-core", "mine"))
        self.put(self.home, ".claude/skills/mine/SKILL.md", "x\n")
        r = self.at("check", cwd=d)
        self.one(r, "skill", "ok", "mine")

    def test_a_plugin_skill_resolves_in_the_plugin_cache(self):
        d = self.team()
        self.agent(d, "worker", skills=("harbor-core", "plug:thing", "plug:gone", "nope:thing"))
        self.put(self.home, ".claude/plugins/cache/market/plug/1.2.3/skills/thing/SKILL.md", "x\n")
        r = self.at("check", cwd=d)
        self.one(r, "skill", "ok", "plug:thing")
        self.one(r, "skill", "missing", "plug:gone")
        self.one(r, "skill", "missing", "nope:thing")

    def test_a_briefing_block_in_an_agent_is_missing(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-worker.md",
                 "---\nname: harbor-worker\ndescription: x\nbriefing:\n  skills:\n"
                 "    - harbor-core\n---\n")
        r = self.at("check", cwd=d)
        row = self.one(r, "agent", "missing", "harbor-worker.md")
        self.assertIn("skills:", row[3])
        self.assertEqual(r.returncode, 1, r.stdout)

    def test_agent_without_frontmatter_name_or_description(self):
        d = self.team()
        self.put(d, ".claude/agents/harbor-worker.md", "no frontmatter at all\n")
        self.put(d, ".claude/agents/harbor-api.md", "---\ndescription: x\n---\n")
        self.put(d, ".claude/agents/harbor-docs.md", "---\nname: harbor-docs\n---\n")
        r = self.at("check", cwd=d)
        self.one(r, "agent", "missing", "harbor-worker.md")
        self.one(r, "agent", "missing", "harbor-api.md")
        self.one(r, "agent", "warn", "harbor-docs.md")

    def test_agent_lines_read_crlf_and_a_bom(self):
        d = self.team()
        self.agent(d, "worker", nl="\r\n", skills=("harbor-core", "no-such-skill"))
        p = d / ".claude" / "agents" / "harbor-worker.md"
        p.write_bytes(b"\xef\xbb\xbf" + p.read_bytes())
        r = self.at("check", cwd=d)
        self.one(r, "agent", "ok", "harbor-worker.md")
        self.one(r, "skill", "missing", "no-such-skill")

    def test_settings_without_a_file_is_ok(self):
        d = self.team()
        self.one(self.at("check", cwd=d), "settings", "ok", ".claude/settings.json")

    def test_settings_that_enable_the_retired_plugin_are_missing(self):
        d = self.team()
        for rel in (".claude/settings.json", ".claude/settings.local.json"):
            self.put(d, rel, '{"enabledPlugins": {"briefing@getty": true}}\n')
        r = self.at("check", cwd=d)
        self.one(r, "settings", "missing", ".claude/settings.json")
        self.one(r, "settings", "missing", ".claude/settings.local.json")
        self.assertEqual(r.returncode, 1, r.stdout)
        self.put(d, ".claude/settings.json", '{"enabledPlugins": {"skilletor@getty": true}}\n')
        r = self.at("check", cwd=d)
        self.one(r, "settings", "ok", ".claude/settings.json")

    def test_the_kit_reads_no_json_for_settings(self):
        d = self.team()
        self.put(d, ".claude/settings.json", "{not json")
        r = self.at("check", cwd=d)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.one(r, "settings", "ok", ".claude/settings.json")

    def test_no_script_of_the_kit_calls_jq_node_or_python(self):
        # the pattern itself, so a match that never fires cannot pass this test
        for bad in ("  jq -r . file", "x=$(node -e 1)", "python3 -c 'x'", "a | jq .",
                    "command -v python3", "type -P node", "ack_find_python", "exec py -3 x"):
            self.assertTrue(JSON_TOOL.search(bad), bad)
        for fine in ("echo nodes", "node-?*) n=1 ;;"):
            self.assertFalse(JSON_TOOL.search(fine), fine)
        files = [p for top in ("bin", "share") for p in sorted((ROOT / top).rglob("*"))
                 if p.is_file()]
        self.assertTrue(any(p.name == "ack-team" for p in files))
        hits = []
        for p in files:
            for n, line in enumerate(p.read_text(errors="replace").splitlines(), 1):
                code = line.strip()
                if code.startswith("#"):
                    continue
                if JSON_TOOL.search(code):
                    hits.append("%s:%d: %s" % (p.relative_to(ROOT), n, code))
        self.assertEqual(hits, [])
        # no Python name stands in code anywhere in bin/ and share/
        py = re.compile(r"(?<![\w.%$-])(?:python[0-9.]*|py)(?![\w-])")
        for bad in ('names="python3 python"', "x python3"):
            self.assertTrue(py.search(bad), bad)
        for fine in ("py-?*) n=1", "setup.py", "%spython%s"):
            self.assertFalse(py.search(fine), fine)
        # share/signals.yaml is data, not a script: it names languages (python) as tags
        # (share/activities.yaml likewise: topic data whose signals name the same tags)
        # (share/homelab/*.yaml and share/social-media/*.yaml likewise: catalog data)
        data = (ROOT / "share" / "signals.yaml", ROOT / "share" / "activities.yaml")
        catalogs = tuple((ROOT / "share" / t).resolve() for t in ("homelab", "social-media"))
        outside = []
        for p in files:
            if p in data or (p.suffix == ".yaml" and p.parent.resolve() in catalogs):
                continue
            for n, line in enumerate(p.read_text(errors="replace").splitlines(), 1):
                code = line.strip()
                if not code.startswith("#") and py.search(code):
                    outside.append("%s:%d: %s" % (p.relative_to(ROOT), n, code))
        self.assertEqual(outside, [])

    # ---- usage

    def test_directory_that_does_not_exist(self):
        r = self.at("check", str(self.root / "nowhere"))
        self.assertEqual(r.returncode, 2)
        self.assertEqual(r.stdout, "")
        err = r.stderr.splitlines()
        self.assertEqual(len(err), 2, r.stderr)
        self.assertTrue(all(l.startswith("ack-team: ") for l in err))

    def test_unknown_subcommand(self):
        r = self.at("build")
        self.assertEqual(r.returncode, 2)
        err = r.stderr.splitlines()
        self.assertEqual(len(err), 2, r.stderr)
        self.assertTrue(all(l.startswith("ack-team: ") for l in err))

    def test_no_subcommand(self):
        self.assertEqual(self.at().returncode, 2)

    def test_two_directories(self):
        self.assertEqual(self.at("check", str(self.work), str(self.work)).returncode, 2)

    def test_unknown_option(self):
        self.assertEqual(self.at("check", "--fix").returncode, 2)

    def test_help(self):
        r = self.at("--help")
        self.assertEqual(r.returncode, 0)
        self.assertIn("ack-team check", r.stdout)


if __name__ == "__main__":
    unittest.main()
