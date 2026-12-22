import os
import subprocess
import unittest

from helpers import ROOT, Sandbox

AR = str(ROOT / "bin" / "ack-repo")
NT = os.name == "nt"
TAB = "\t"
MIB = 1024 * 1024

# c124: `ack-repo evidence [--skip PATH]... [DIR]`, the signals read after the user's yes to
# "What you read". Plan: agent-developer/docs/briefs/2026-12-15-ack-evidence-and-inspect-scope.plan.md,
# section B. The data boundaries, each with the change of the code that turns its test red, are
# listed in the report of the card; the comment above each group names its boundary.
#
# Choices of the test writer (not the maintainer's), where the plan is silent:
#  - quotes around a YAML scalar or list item are not part of a `ci` VALUE (`"3.11"` -> 3.11);
#  - the 200-character cut applies to values longer than 200 and ends in `...`;
#  - a token is redacted only when it starts with a prefix (`task-runner` is no `sk-` token);
#  - the cap of 40 is counted over `run` lines alone in the tests (a mix is left to the worker);
#  - an identity set in the repository's own config counts as `set` (what `git config` answers);
#  - the environment identity (GIT_AUTHOR_NAME) is no configured identity: only `git config` counts;
#  - `read` lists only the order-free set of files; the test compares it as a set.

ORDER = ["evidence", "check", "run", "identity", "authors", "contributing", "license",
         "ci", "prefix", "read", "skipped", "partial"]

IDENT_NAME = "Ident-Name-QX7"
IDENT_MAIL = "ident-qx7@example.invalid"


def ln(text, needle, nth=1):
    """The 1-based number of the NTH line of TEXT that contains NEEDLE."""
    seen = 0
    for i, line in enumerate(text.split("\n"), 1):
        if needle in line:
            seen += 1
            if seen == nth:
                return i
    raise AssertionError("no line with %r in the fixture" % needle)


WORKFLOW_A = """name: ci
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        os: [ubuntu-latest, macos-latest]
        python-version: ["3.11", "3.12"]
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - name: Build
        run: |
          # a comment
          npm run build

          npm test
      - run: echo done
  win:
    runs-on: ${{ matrix.os }}
    strategy:
      matrix:
        os:
          - windows-latest
          - ubuntu-22.04
        node-version:
          - 18
          - 20
        other-version: 7
        node-version-file: .nvmrc
    steps:
      - name: x
        run: make test
"""

WORKFLOW_B = """name: lint
on: [pull_request]
jobs:
  lint:
    runs-on: macos-14
    steps:
      - run: bun run lint
"""

GITLAB = """image: python:3.12
before_script:
  - pip install -r requirements.txt
stages: [test]
unit:
  image: node:20
  script:
    - pytest
    - make check
after_script:
  - echo cleanup
"""

WOODPECKER = """steps:
  build:
    image: golang:1.22
    commands:
      - go test ./...
      - go vet ./...
"""

WOODPECKER_DIR = """steps:
  - name: lint
    image: alpine:3
    commands:
      - sh lint.sh
"""


class EvidenceBase(Sandbox):
    def setUp(self):
        super().setUp()
        self.gitconfig = self.root / "gitconfig"
        self.gitconfig.write_text("")
        # no GIT_AUTHOR_*: the identity tests need a machine that has none
        self.env.update({"GIT_CONFIG_GLOBAL": str(self.gitconfig), "GIT_CONFIG_NOSYSTEM": "1"})
        self.work = self.root / "work"
        self.work.mkdir()

    # ---- helpers -----------------------------------------------------------

    def ar(self, *args, cwd=None, env=None):
        return self.run_cmd("bash", AR, *args, cwd=str(cwd) if cwd else None, env=env)

    def git(self, cwd, *args):
        full = dict(os.environ)
        full.update(self.env)
        r = subprocess.run(["git"] + list(args), cwd=str(cwd), env=full, text=True,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout.strip()

    def commit(self, d, msg="c", name="Init Author", mail="init@example.invalid", files=None):
        for rel, text in (files or {"README": msg + "\n"}).items():
            self.put(d, rel, text)
            self.git(d, "add", rel)
        self.git(d, "-c", "user.name=" + name, "-c", "user.email=" + mail, "commit", "-q", "-m", msg)

    def proj(self, name="proj", commit=True):
        d = self.work / name
        d.mkdir()
        self.git(d, "init", "-q")
        self.git(d, "symbolic-ref", "HEAD", "refs/heads/main")
        if commit:
            self.commit(d)
        return d

    def put(self, d, rel, text="x\n"):
        p = d / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        with open(str(p), "w", newline="") as f:
            f.write(text)
        return p

    def ev(self, d, *opts, cwd=None, env=None):
        r = self.ar("evidence", *(list(opts) + ([str(d)] if d is not None else [])), cwd=cwd, env=env)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r

    def rows(self, r):
        return [l.split(TAB) for l in r.stdout.splitlines()]

    def of(self, r, key):
        return [x for x in self.rows(r) if x[0] == key]

    def declared(self, r, key):
        """The (FILE:LINE, VALUE) pairs of the declared lines of KEY, sorted."""
        return sorted((x[2], x[3]) for x in self.of(r, key) if x[1] == "declared")

    def two_lines(self, r):
        lines = r.stderr.splitlines()
        self.assertEqual(len(lines), 2, r.stderr)
        self.assertTrue(all(l.startswith("ack-repo: ") for l in lines), r.stderr)
        self.assertNotIn("fatal:", r.stderr)
        self.assertNotIn("unknown subcommand", r.stderr, "the subcommand does not exist yet")
        return lines

    def absent(self, r, *words):
        for w in words:
            self.assertNotIn(w, r.stdout + r.stderr)

    def same(self, a, b):
        return os.path.normcase(os.path.realpath(str(a))) == os.path.normcase(os.path.realpath(str(b)))

    def symlink_or_skip(self, link, target):
        try:
            os.symlink(str(target), str(link))
        except (OSError, NotImplementedError, AttributeError):
            self.skipTest("this platform cannot make a symbolic link here")


# ---------------------------------------------------------------------------
# the shape: every key, every status, the order
# ---------------------------------------------------------------------------

class ShapeTest(EvidenceBase):
    def test_nothing_found_prints_every_unknown_and_no(self):
        d = self.proj()
        r = self.ev(d)
        self.assertEqual(r.stdout.splitlines(), [
            "evidence" + TAB + self.shown(d),
            "check" + TAB + "unknown" + TAB + "-" + TAB + "-",
            "identity" + TAB + "observed" + TAB + "user.name" + TAB + "missing",
            "identity" + TAB + "observed" + TAB + "user.email" + TAB + "missing",
            "authors" + TAB + "observed" + TAB + "git" + TAB + "1",
            "contributing" + TAB + "observed" + TAB + "-" + TAB + "no",
            "license" + TAB + "observed" + TAB + "-" + TAB + "no",
            "ci" + TAB + "unknown" + TAB + "-" + TAB + "-",
            "prefix" + TAB + "unknown" + TAB + "-" + TAB + "-",
        ], r.stdout)

    def test_a_filled_repository_prints_the_keys_in_the_plan_order(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "demo", "scripts": {"test": "bun test"}}\n')
        self.put(d, ".github/workflows/ci.yml", WORKFLOW_A)
        self.put(d, "LICENSE", "text\n")
        self.put(d, "CONTRIBUTING.md", "text\n")
        big = d / ".github" / "workflows" / "huge.yml"
        big.write_text("# " + "x" * (MIB + 10) + "\n")
        self.put(d, ".github/workflows/many.yml", "jobs:\n  a:\n    steps:\n" +
                 "".join("      - run: s%02d\n" % i for i in range(45)))
        r = self.ev(d, "--skip", "docs")
        keys = [x[0] for x in self.rows(r)]
        for k in ORDER:
            self.assertIn(k, keys, "no %s line in\n%s" % (k, r.stdout))
        ranks = [ORDER.index(k) for k in keys]
        self.assertEqual(ranks, sorted(ranks), "keys out of order:\n" + r.stdout)
        self.assertEqual(keys[0], "evidence")

    def test_every_line_has_four_fields_except_the_three_that_have_fewer(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "demo", "scripts": {"test": "bun test"}}\n')
        self.put(d, ".github/workflows/ci.yml", WORKFLOW_A)
        r = self.ev(d, "--skip", "docs")
        width = {"evidence": 2, "read": 2, "skipped": 3, "partial": 3}
        for x in self.rows(r):
            self.assertEqual(len(x), width.get(x[0], 4), x)
            if len(x) == 4 and x[0] != "evidence":
                self.assertIn(x[1], ("declared", "observed", "unknown"), x)

    def test_statuses_declared_observed_unknown_by_key(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "demo", "scripts": {"test": "bun test"}}\n')
        self.put(d, ".github/workflows/ci.yml", "jobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: make\n")
        self.put(d, "LICENSE", "x\n")
        r = self.ev(d)
        status = {}
        for x in self.rows(r):
            if len(x) == 4 and x[0] != "evidence":
                status.setdefault(x[0], set()).add(x[1])
        self.assertEqual(status["check"], {"declared"})
        self.assertEqual(status["run"], {"declared"})
        self.assertEqual(status["ci"], {"declared"})
        self.assertEqual(status["prefix"], {"declared"})
        self.assertEqual(status["identity"], {"observed"})
        self.assertEqual(status["authors"], {"observed"})
        self.assertEqual(status["license"], {"observed"})
        self.assertEqual(status["contributing"], {"observed"})

    def test_dir_defaults_to_the_current_directory(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "cwd-name"}\n')
        r = self.ev(None, cwd=d)
        self.assertTrue(self.same(self.of(r, "evidence")[0][1], d), r.stdout)
        self.assertEqual([x[3] for x in self.of(r, "prefix")], ["cwd-name"])

    def test_the_evidence_line_names_the_folder_as_shown(self):
        d = self.proj("with space dir")
        r = self.ev(d)
        self.assertEqual(self.of(r, "evidence"), [["evidence", self.shown(d)]])

    @unittest.skipUnless(NT, "drive-letter forms exist on Windows only")
    def test_on_windows_the_evidence_line_has_forward_slashes_and_a_drive(self):
        d = self.proj()
        r = self.ev(d)
        line = self.of(r, "evidence")[0][1]
        self.assertRegex(line, r"^[A-Za-z]:/")
        self.assertNotIn("\\", line)

    def test_dir_only_and_not_recursive(self):
        top = self.proj()
        self.put(top, "package.json", '{"name": "top-name"}\n')
        self.put(top, "sub/package.json", '{"name": "sub-name"}\n')
        self.put(top, "sub/LICENSE", "x\n")
        self.put(top, "sub/.github/workflows/ci.yml", "jobs:\n  a:\n    steps:\n      - run: sub-run-cmd\n")
        r = self.ev(top)
        self.assertEqual([x[3] for x in self.of(r, "prefix")], ["top-name"])
        self.absent(r, "sub-name", "sub-run-cmd")
        r = self.ev(top / "sub")
        self.assertEqual([x[3] for x in self.of(r, "prefix")], ["sub-name"])
        self.assertEqual(self.of(r, "license"), [["license", "observed", "LICENSE", "yes"]])

    def test_the_run_changes_nothing_and_runs_no_project_code(self):
        d = self.proj()
        self.put(d, "Makefile", "test:\n\ttouch ran-make-marker\n")
        self.put(d, "package.json", '{"name": "n", "scripts": {"test": "touch ran-npm-marker", '
                 '"postinstall": "touch ran-install-marker", "pretest": "touch ran-pre-marker"}}\n')
        self.put(d, ".github/workflows/ci.yml", "jobs:\n  a:\n    steps:\n      - run: touch ran-ci-marker\n")
        before = sorted(os.listdir(str(d)))
        status = self.git(d, "status", "--porcelain", "-uall")
        r = self.ev(d)
        self.assertEqual(sorted(os.listdir(str(d))), before)
        self.assertEqual(self.git(d, "status", "--porcelain", "-uall"), status)
        self.assertFalse(any("marker" in n for n in os.listdir(str(d))))
        self.assertIn(["check", "declared", "Makefile:1", "make test"], self.rows(r))


# ---------------------------------------------------------------------------
# check, run, ci: what the files declare, with FILE:LINE
# ---------------------------------------------------------------------------

class CheckTest(EvidenceBase):
    def test_package_json_scripts_test_and_check_with_the_line_of_the_key(self):
        d = self.proj()
        text = ('{\n  "name": "demo",\n  "scripts": {\n    "build": "tsc",\n'
                '    "test": "bun test",\n    "check": "tsc --noEmit && bun test"\n  }\n}\n')
        self.put(d, "package.json", text)
        r = self.ev(d)
        self.assertEqual(self.declared(r, "check"), sorted([
            ("package.json:%d" % ln(text, '"test"'), "bun test"),
            ("package.json:%d" % ln(text, '"check"'), "tsc --noEmit && bun test")]))
        self.assertEqual(self.declared(r, "check")[0][0].split(":")[1].isdigit(), True)
        self.assertEqual(self.of(r, "check")[0][1], "declared")
        self.assertNotIn(["check", "unknown", "-", "-"], self.rows(r))
        self.assertNotIn("tsc", [v for _, v in self.declared(r, "check")])   # the build script is no check

    def test_the_line_numbers_are_the_literal_ones(self):
        d = self.proj()
        self.put(d, "package.json", '{\n  "scripts": {\n    "test": "t1"\n  }\n}\n')
        r = self.ev(d)
        self.assertIn(["check", "declared", "package.json:3", "t1"], self.rows(r))

    def test_makefile_target_test_and_check_name_make_test(self):
        d = self.proj()
        text = ".PHONY: test\nCC := gcc\nbuild:\n\tgcc x.c\n\ntest check:\n\t./run-tests\n"
        self.put(d, "Makefile", text)
        r = self.ev(d)
        n = ln(text, "test check:")
        self.assertEqual(self.declared(r, "check"),
                         [("Makefile:%d" % n, "make check"), ("Makefile:%d" % n, "make test")])

    def test_a_makefile_without_a_test_target_is_no_check(self):
        d = self.proj()
        self.put(d, "Makefile", ".PHONY: test\ntest := 1\ntesting:\n\techo x\nbuild:\n\techo test:\n")
        r = self.ev(d)
        self.assertEqual(self.of(r, "check"), [["check", "unknown", "-", "-"]])

    def test_only_a_check_target(self):
        d = self.proj()
        self.put(d, "GNUmakefile", "check:\n\techo\n")
        r = self.ev(d)
        self.assertEqual(self.declared(r, "check"), [("GNUmakefile:1", "make check")])

    def test_makefile_wins_over_gnumakefile_and_only_one_is_read(self):
        d = self.proj()
        self.put(d, "Makefile", "test:\n\techo m\n")
        self.put(d, "GNUmakefile", "check:\n\techo g\n")
        r = self.ev(d)
        self.assertEqual(self.declared(r, "check"), [("Makefile:1", "make test")])
        self.assertEqual([x[1] for x in self.of(r, "read") if "akefile" in x[1].lower()], ["Makefile"])

    def test_a_script_other_than_test_and_check_is_no_check_line(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "n", "scripts": {"lint": "eslint .", "build": "tsc", "pretest": "x"}}\n')
        r = self.ev(d)
        self.assertEqual(self.of(r, "check"), [["check", "unknown", "-", "-"]])
        self.absent(r, "eslint")


class RunTest(EvidenceBase):
    def test_github_run_lines_one_line_values_and_blocks_with_their_own_numbers(self):
        d = self.proj()
        self.put(d, ".github/workflows/a.yml", WORKFLOW_A)
        r = self.ev(d)
        f = ".github/workflows/a.yml:%d"
        want = sorted([
            (f % ln(WORKFLOW_A, "- run: npm ci"), "npm ci"),
            (f % ln(WORKFLOW_A, "npm run build"), "npm run build"),
            (f % ln(WORKFLOW_A, "          npm test"), "npm test"),
            (f % ln(WORKFLOW_A, "- run: echo done"), "echo done"),
            (f % ln(WORKFLOW_A, "run: make test"), "make test"),
        ])
        self.assertEqual(self.declared(r, "run"), want, r.stdout)
        self.assertNotIn("a comment", r.stdout)
        for x in self.of(r, "run"):
            self.assertNotIn(x[3], ("", "|", ">"), x)

    def test_run_block_line_numbers_are_literal(self):
        d = self.proj()
        self.put(d, ".github/workflows/b.yml", "jobs:\n  a:\n    steps:\n      - run: |\n          one\n\n          # c\n          two\n")
        r = self.ev(d)
        self.assertEqual(self.declared(r, "run"), [(".github/workflows/b.yml:5", "one"), (".github/workflows/b.yml:8", "two")])

    def test_folded_run_block_lines_count_like_a_literal_block(self):
        d = self.proj()
        self.put(d, ".github/workflows/b.yml", "jobs:\n  a:\n    steps:\n      - run: >\n          alpha\n          beta\n      - run: after\n")
        r = self.ev(d)
        self.assertEqual([v for _, v in self.declared(r, "run")], ["alpha", "beta", "after"])

    def test_gitlab_script_before_script_after_script(self):
        d = self.proj()
        self.put(d, ".gitlab-ci.yml", GITLAB)
        r = self.ev(d)
        f = ".gitlab-ci.yml:%d"
        self.assertEqual(self.declared(r, "run"), sorted([
            (f % ln(GITLAB, "pip install"), "pip install -r requirements.txt"),
            (f % ln(GITLAB, "pytest"), "pytest"),
            (f % ln(GITLAB, "make check"), "make check"),
            (f % ln(GITLAB, "echo cleanup"), "echo cleanup")]))

    def test_woodpecker_commands_in_the_file_and_in_the_folder(self):
        d = self.proj()
        self.put(d, ".woodpecker.yml", WOODPECKER)
        self.put(d, ".woodpecker/lint.yaml", WOODPECKER_DIR)
        r = self.ev(d)
        self.assertEqual(self.declared(r, "run"), sorted([
            (".woodpecker.yml:%d" % ln(WOODPECKER, "go test"), "go test ./..."),
            (".woodpecker.yml:%d" % ln(WOODPECKER, "go vet"), "go vet ./..."),
            (".woodpecker/lint.yaml:%d" % ln(WOODPECKER_DIR, "sh lint.sh"), "sh lint.sh")]))

    def test_several_ci_files_each_keep_their_own_file_and_line(self):
        d = self.proj()
        self.put(d, ".github/workflows/a.yml", WORKFLOW_A)
        self.put(d, ".github/workflows/b.yaml", WORKFLOW_B)
        self.put(d, ".gitlab-ci.yml", GITLAB)
        self.put(d, ".woodpecker.yml", WOODPECKER)
        r = self.ev(d)
        files = {x[2].rsplit(":", 1)[0] for x in self.of(r, "run")}
        self.assertEqual(files, {".github/workflows/a.yml", ".github/workflows/b.yaml", ".gitlab-ci.yml", ".woodpecker.yml"})
        self.assertIn((".github/workflows/b.yaml:%d" % ln(WORKFLOW_B, "bun run lint"), "bun run lint"), self.declared(r, "run"))
        self.assertEqual(len(self.declared(r, "run")), 5 + 1 + 4 + 2)
        cifiles = {x[2].rsplit(":", 1)[0] for x in self.of(r, "ci") if x[1] == "declared"}
        self.assertEqual(cifiles, {".github/workflows/a.yml", ".github/workflows/b.yaml", ".gitlab-ci.yml", ".woodpecker.yml"})

    def test_a_workflow_that_is_not_yml_or_yaml_is_not_read(self):
        d = self.proj()
        self.put(d, ".github/workflows/notes.txt", "jobs:\n  a:\n    steps:\n      - run: txt-run-cmd\n")
        self.put(d, ".github/workflows/sub/deep.yml", "jobs:\n  a:\n    steps:\n      - run: deep-run-cmd\n")
        r = self.ev(d)
        self.absent(r, "txt-run-cmd", "deep-run-cmd")
        self.assertEqual(self.of(r, "read"), [])


class CiTest(EvidenceBase):
    def test_runs_on_matrix_os_and_version_keys_with_their_lines(self):
        d = self.proj()
        self.put(d, ".github/workflows/a.yml", WORKFLOW_A)
        r = self.ev(d)
        f = ".github/workflows/a.yml:%d"
        inline_os = f % ln(WORKFLOW_A, "os: [ubuntu-latest")
        py = f % ln(WORKFLOW_A, "python-version:")
        want = sorted([
            (f % ln(WORKFLOW_A, "runs-on: ubuntu-latest"), "runs-on=ubuntu-latest"),
            (inline_os, "os=ubuntu-latest"), (inline_os, "os=macos-latest"),
            (py, "python-version=3.11"), (py, "python-version=3.12"),
            (f % ln(WORKFLOW_A, "- windows-latest"), "os=windows-latest"),
            (f % ln(WORKFLOW_A, "- ubuntu-22.04"), "os=ubuntu-22.04"),
            (f % ln(WORKFLOW_A, "- 18"), "node-version=18"),
            (f % ln(WORKFLOW_A, "- 20"), "node-version=20"),
            (f % ln(WORKFLOW_A, "other-version: 7"), "other-version=7"),
        ])
        self.assertEqual(self.declared(r, "ci"), want, r.stdout)

    def test_a_runs_on_expression_is_no_platform(self):
        d = self.proj()
        self.put(d, ".github/workflows/a.yml", "jobs:\n  a:\n    runs-on: ${{ matrix.os }}\n    steps:\n      - run: x\n")
        r = self.ev(d)
        self.assertEqual(self.of(r, "ci"), [["ci", "unknown", "-", "-"]])
        self.absent(r, "matrix.os")

    def test_a_key_that_only_starts_with_version_or_ends_in_file_is_no_version(self):
        d = self.proj()
        self.put(d, ".github/workflows/a.yml", "jobs:\n  a:\n    steps:\n      - with:\n          node-version-file: .nvmrc\n          version: 3\n")
        r = self.ev(d)
        self.assertEqual(self.of(r, "ci"), [["ci", "unknown", "-", "-"]])

    def test_gitlab_and_woodpecker_images(self):
        d = self.proj()
        self.put(d, ".gitlab-ci.yml", GITLAB)
        self.put(d, ".woodpecker.yml", WOODPECKER)
        self.put(d, ".woodpecker/lint.yaml", WOODPECKER_DIR)
        r = self.ev(d)
        self.assertEqual(self.declared(r, "ci"), sorted([
            (".gitlab-ci.yml:%d" % ln(GITLAB, "image: python"), "image=python:3.12"),
            (".gitlab-ci.yml:%d" % ln(GITLAB, "image: node"), "image=node:20"),
            (".woodpecker.yml:%d" % ln(WOODPECKER, "image:"), "image=golang:1.22"),
            (".woodpecker/lint.yaml:%d" % ln(WOODPECKER_DIR, "image:"), "image=alpine:3")]))

    def test_no_ci_file_is_ci_unknown_and_never_a_claim_that_it_ran(self):
        d = self.proj()
        r = self.ev(d)
        self.assertEqual(self.of(r, "ci"), [["ci", "unknown", "-", "-"]])
        self.assertEqual(self.of(r, "run"), [])


# ---------------------------------------------------------------------------
# prefix: the manifests
# ---------------------------------------------------------------------------

class PrefixTest(EvidenceBase):
    def prefixes(self, d, *opts):
        return self.declared(self.ev(d, *opts), "prefix")

    def test_package_json_name_drops_an_npm_scope_and_is_kebab(self):
        d = self.proj()
        text = '{\n  "name": "@acme/Web_UI",\n  "version": "1.0.0"\n}\n'
        self.put(d, "package.json", text)
        self.assertEqual(self.prefixes(d), [("package.json:%d" % ln(text, '"name"'), "web-ui")])

    def test_pyproject_project_name_and_poetry_name(self):
        d = self.proj("a")
        text = '[build-system]\nname = "wrong"\n\n[project]\nversion = "1"\nname = "My_Project"\n\n[tool.black]\nname = "also-wrong"\n'
        self.put(d, "pyproject.toml", text)
        self.assertEqual(self.prefixes(d), [("pyproject.toml:%d" % ln(text, 'name = "My_Project"'), "my-project")])
        e = self.proj("b")
        text = '[tool.poetry]\nname = "poet-app"\n'
        self.put(e, "pyproject.toml", text)
        self.assertEqual(self.prefixes(e), [("pyproject.toml:2", "poet-app")])

    def test_cargo_package_name(self):
        d = self.proj()
        text = '[package]\nname = "my_crate"\nversion = "0.1.0"\n\n[dependencies]\nname = "wrong"\n'
        self.put(d, "Cargo.toml", text)
        self.assertEqual(self.prefixes(d), [("Cargo.toml:2", "my-crate")])

    def test_go_mod_module_last_element_and_a_trailing_major_version(self):
        d = self.proj("a")
        self.put(d, "go.mod", "module github.com/acme/Widget/v2\n\ngo 1.22\n")
        self.assertEqual(self.prefixes(d), [("go.mod:1", "widget")])
        e = self.proj("b")
        self.put(e, "go.mod", "// c\nmodule example.com/tool\n")
        self.assertEqual(self.prefixes(e), [("go.mod:2", "tool")])
        f = self.proj("c")
        self.put(f, "go.mod", "module github.com/acme/v2tool\n")
        self.assertEqual(self.prefixes(f), [("go.mod:1", "v2tool")])

    def test_dist_ini_name_before_the_first_section(self):
        d = self.proj()
        self.put(d, "dist.ini", "author = X\nname = Foo-Bar-Baz\n\n[GatherDir]\nname = not-this\n")
        self.assertEqual(self.prefixes(d), [("dist.ini:2", "foo-bar-baz")])

    def test_several_manifests_give_several_lines_and_the_scanner_picks_none(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "alpha"}\n')
        self.put(d, "pyproject.toml", '[project]\nname = "beta"\n')
        r = self.ev(d)
        got = self.declared(r, "prefix")
        self.assertEqual(sorted(v for _, v in got), ["alpha", "beta"])
        self.assertEqual(sorted(f.split(":")[0] for f, _ in got), ["package.json", "pyproject.toml"])
        self.assertNotIn(["prefix", "unknown", "-", "-"], self.rows(r))

    def test_the_same_name_twice_is_still_two_lines(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "same"}\n')
        self.put(d, "Cargo.toml", '[package]\nname = "same"\n')
        self.assertEqual(len(self.prefixes(d)), 2)

    def test_no_manifest_is_prefix_unknown(self):
        d = self.proj()
        self.put(d, "README.md", "# Name Of The Project\n")
        self.assertEqual(self.of(self.ev(d), "prefix"), [["prefix", "unknown", "-", "-"]])

    def test_a_manifest_without_a_name_is_prefix_unknown(self):
        d = self.proj()
        self.put(d, "package.json", '{"scripts": {}}\n')
        self.put(d, "Cargo.toml", "[package]\nversion = \"1\"\n")
        self.assertEqual(self.of(self.ev(d), "prefix"), [["prefix", "unknown", "-", "-"]])


# ---------------------------------------------------------------------------
# package.json: empty, `{}`, invalid
# ---------------------------------------------------------------------------

class PackageJsonTest(EvidenceBase):
    def test_an_empty_package_json_is_skipped_as_not_valid_json(self):
        d = self.proj()
        self.put(d, "package.json", "")
        self.assertEqual(os.path.getsize(str(d / "package.json")), 0)
        r = self.ev(d)
        self.assertIn(["skipped", "package.json", "not valid JSON"], self.rows(r))
        self.assertEqual(self.of(r, "prefix"), [["prefix", "unknown", "-", "-"]])
        self.assertEqual(self.of(r, "check"), [["check", "unknown", "-", "-"]])

    def test_an_invalid_package_json_gives_nothing(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "broken-name-q", "scripts": {"test": "broken-test-q"')
        r = self.ev(d)
        self.assertIn(["skipped", "package.json", "not valid JSON"], self.rows(r))
        self.absent(r, "broken-name-q", "broken-test-q")
        self.assertEqual(self.of(r, "prefix"), [["prefix", "unknown", "-", "-"]])

    def test_an_empty_object_is_read_and_gives_no_line(self):
        d = self.proj()
        self.put(d, "package.json", "{}\n")
        r = self.ev(d)
        self.assertIn(["read", "package.json"], self.rows(r))
        self.assertEqual(self.of(r, "skipped"), [])
        self.assertEqual(self.of(r, "prefix"), [["prefix", "unknown", "-", "-"]])
        self.assertEqual(self.of(r, "check"), [["check", "unknown", "-", "-"]])

    def test_an_invalid_package_json_does_not_hide_the_other_manifests(self):
        d = self.proj()
        self.put(d, "package.json", "{")
        self.put(d, "Cargo.toml", '[package]\nname = "still-read"\n')
        r = self.ev(d)
        self.assertEqual([x[3] for x in self.of(r, "prefix")], ["still-read"])


# ---------------------------------------------------------------------------
# CRLF
# ---------------------------------------------------------------------------

class CrlfTest(EvidenceBase):
    FILES = {
        ".github/workflows/a.yml": WORKFLOW_A,
        ".gitlab-ci.yml": GITLAB,
        ".woodpecker.yml": WOODPECKER,
        "package.json": '{\n  "name": "@x/crlf-name",\n  "scripts": {\n    "test": "bun test"\n  }\n}\n',
        "pyproject.toml": '[project]\nname = "crlf-py"\n',
        "Cargo.toml": '[package]\nname = "crlf-rs"\n',
        "go.mod": "module example.com/crlf-go/v3\n",
        "dist.ini": "name = Crlf-Perl\n[GatherDir]\n",
        "Makefile": "build:\n\techo\ntest:\n\techo\n",
    }

    def test_crlf_files_give_the_same_lines_as_lf_files(self):
        lf = self.proj("lf")
        crlf = self.proj("crlf")
        for rel, text in self.FILES.items():
            self.put(lf, rel, text)
            p = crlf / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(text.replace("\n", "\r\n").encode())
        a = self.ev(lf)
        b = self.ev(crlf)
        self.assertNotIn("\r", b.stdout)
        strip = lambda r: [x for x in self.rows(r) if x[0] != "evidence"]
        self.assertEqual(sorted(strip(a)), sorted(strip(b)))
        self.assertGreater(len(self.of(a, "run")), 10)
        self.assertEqual(len(self.of(a, "prefix")), 5)
        self.assertIn(["check", "declared", "Makefile:3", "make test"], self.rows(b))
        self.assertIn("go.mod:1", [x[2] for x in self.of(b, "prefix")])
        self.assertEqual(sorted(x[3] for x in self.of(b, "prefix")),
                         ["crlf-go", "crlf-name", "crlf-perl", "crlf-py", "crlf-rs"])


# ---------------------------------------------------------------------------
# boundary: no link is ever followed
# ---------------------------------------------------------------------------

class LinkTest(EvidenceBase):
    def outside(self, name, text):
        p = self.home / name
        p.write_text(text)
        return p

    def test_a_package_json_link_to_a_file_outside_is_skipped_and_never_read(self):
        d = self.proj()
        out = self.outside("outside.json", '{"name": "leaked-name-xyz", "scripts": {"test": "leaked-test-cmd"}}\n')
        self.symlink_or_skip(d / "package.json", out)
        r = self.ev(d)
        self.assertIn(["skipped", "package.json", "link"], self.rows(r))
        self.absent(r, "leaked")
        self.assertNotIn(["read", "package.json"], self.rows(r))
        self.assertEqual(self.of(r, "prefix"), [["prefix", "unknown", "-", "-"]])

    def test_a_link_to_a_file_inside_the_folder_is_not_followed_either(self):
        d = self.proj()
        self.put(d, "real.json", '{"name": "inner-leak-xyz"}\n')
        self.symlink_or_skip(d / "package.json", d / "real.json")
        r = self.ev(d)
        self.assertIn(["skipped", "package.json", "link"], self.rows(r))
        self.absent(r, "inner-leak")

    def test_a_dangling_link_is_skipped_as_a_link(self):
        d = self.proj()
        self.symlink_or_skip(d / "package.json", d / "does-not-exist.json")
        r = self.ev(d)
        self.assertIn(["skipped", "package.json", "link"], self.rows(r))

    def test_a_workflow_that_is_a_link_is_skipped(self):
        d = self.proj()
        out = self.outside("wf.yml", "jobs:\n  a:\n    runs-on: leaked-os\n    steps:\n      - run: leaked-run-cmd\n")
        (d / ".github" / "workflows").mkdir(parents=True)
        self.symlink_or_skip(d / ".github" / "workflows" / "ci.yml", out)
        r = self.ev(d)
        self.assertIn(["skipped", ".github/workflows/ci.yml", "link"], self.rows(r))
        self.absent(r, "leaked")

    def test_a_folder_on_the_way_that_is_a_link_is_skipped(self):
        d = self.proj()
        o = self.home / "outside-github"
        (o / "workflows").mkdir(parents=True)
        (o / "workflows" / "ci.yml").write_text("jobs:\n  a:\n    steps:\n      - run: leaked-dir-cmd\n")
        (o / "CONTRIBUTING.md").write_text("leaked-contrib\n")
        self.symlink_or_skip(d / ".github", o)
        r = self.ev(d)
        self.absent(r, "leaked")
        links = [x for x in self.of(r, "skipped") if x[2] == "link"]
        self.assertTrue(links and all(x[1].startswith(".github") for x in links), r.stdout)
        self.assertEqual(self.of(r, "run"), [])
        self.assertNotIn(["contributing", "observed", ".github/CONTRIBUTING.md", "yes"], self.rows(r))


    def test_a_license_or_contributing_link_counts_by_name_and_is_not_followed(self):
        d = self.proj()
        out = self.outside("outside.txt", "leaked-license-text\n")
        self.symlink_or_skip(d / "LICENSE", out)
        self.symlink_or_skip(d / "CONTRIBUTING.md", d / "does-not-exist")
        r = self.ev(d)
        self.assertEqual(self.of(r, "license"), [["license", "observed", "LICENSE", "yes"]])
        self.assertEqual(self.of(r, "contributing"),
                         [["contributing", "observed", "CONTRIBUTING.md", "yes"]])
        self.absent(r, "leaked")


# ---------------------------------------------------------------------------
# boundary: --skip
# ---------------------------------------------------------------------------

class SkipTest(EvidenceBase):
    def filled(self, name="proj"):
        d = self.proj(name)
        self.put(d, "docs/CONTRIBUTING.md", "docs-contrib-text\n")
        self.put(d, "private/secret-name-file.txt", "x\n")
        self.put(d, ".github/workflows/ci.yml", "jobs:\n  a:\n    runs-on: gh-os-q\n    steps:\n      - run: gh-run-cmd-q\n")
        self.put(d, ".github/CONTRIBUTING.md", "x\n")
        self.put(d, "package.json", '{"name": "pkg-name-q", "scripts": {"test": "pkg-test-q"}}\n')
        return d

    def test_control_without_skip_the_files_are_found(self):
        r = self.ev(self.filled())
        self.assertIn(["contributing", "observed", "docs/CONTRIBUTING.md", "yes"], self.rows(r))
        self.assertEqual(self.of(r, "skipped"), [])

    def test_skip_a_folder_reads_and_names_nothing_below_it(self):
        r = self.ev(self.filled(), "--skip", "docs")
        self.assertEqual(self.of(r, "skipped"), [["skipped", "docs", "excluded"]])
        self.assertNotIn("docs/CONTRIBUTING.md", r.stdout)
        self.absent(r, "docs-contrib-text")
        self.assertNotIn(["contributing", "observed", "docs/CONTRIBUTING.md", "yes"], self.rows(r))
        self.assertIn(["contributing", "observed", ".github/CONTRIBUTING.md", "yes"], self.rows(r))

    def test_skip_a_folder_that_holds_a_file_the_scan_would_not_read_names_no_file_in_it(self):
        r = self.ev(self.filled(), "--skip", "private")
        self.assertEqual(self.of(r, "skipped"), [["skipped", "private", "excluded"]])
        self.absent(r, "secret-name-file")

    def test_skip_is_case_blind(self):
        for i, form in enumerate(("DOCS", "Docs")):
            r = self.ev(self.filled("d%d" % i), "--skip", form)
            self.assertEqual(self.of(r, "skipped"), [["skipped", form, "excluded"]], form)
            self.absent(r, "docs/CONTRIBUTING", "docs-contrib-text")
            self.assertNotIn(["read", "docs/CONTRIBUTING.md"], self.rows(r))
        r = self.ev(self.filled("pv"), "--skip", "PRIVATE")
        self.assertEqual(self.of(r, "skipped"), [["skipped", "PRIVATE", "excluded"]])
        self.absent(r, "secret-name-file")

    def test_skip_forms_dot_slash_trailing_slash_backslash(self):
        d = self.filled()
        for form, shown in (("docs/", "docs"), ("./docs", "docs"), ("docs\\", "docs"),
                            (".github\\workflows", ".github/workflows"), ("./.github/workflows/", ".github/workflows")):
            r = self.ev(d, "--skip", form)
            sk = self.of(r, "skipped")
            self.assertEqual(len(sk), 1, (form, r.stdout))
            self.assertEqual(sk[0][2], "excluded")
            self.assertIn(sk[0][1], (shown, "./" + shown), form)
            self.assertNotIn("\\", sk[0][1])
            self.assertFalse(sk[0][1].endswith("/"), sk)
        r = self.ev(d, "--skip", "docs\\")
        self.assertNotIn("docs/CONTRIBUTING.md", r.stdout)
        r = self.ev(d, "--skip", ".github\\workflows")
        self.assertEqual(self.of(r, "run"), [])
        self.absent(r, "gh-run-cmd-q", "gh-os-q")
        self.assertEqual(self.of(r, "ci"), [["ci", "unknown", "-", "-"]])

    def test_skip_a_file_and_skip_several_one_line_each_in_the_order_given(self):
        d = self.filled()
        r = self.ev(d, "--skip", "package.json", "--skip", "docs", "--skip", "nothing/here")
        self.assertEqual(self.of(r, "skipped"), [
            ["skipped", "package.json", "excluded"], ["skipped", "docs", "excluded"],
            ["skipped", "nothing/here", "excluded"]])
        self.absent(r, "pkg-name-q", "pkg-test-q")
        self.assertNotIn(["read", "package.json"], self.rows(r))
        self.assertEqual(self.of(r, "prefix"), [["prefix", "unknown", "-", "-"]])

    def test_skip_a_name_only_file_hides_it_from_the_license_line(self):
        # finding 1 of the review: a per-file --skip must hide a file that is only named, never
        # read; with no other license file the line says `observed - no` (the plan's no-file form).
        # Turns red when found() stops asking the exclusion (`|| this.excluded(r)` removed).
        for i, form in enumerate(("LICENSE", "license")):
            d = self.proj("lic%d" % i)
            self.put(d, "LICENSE", "text\n")
            r = self.ev(d, "--skip", form)
            self.assertEqual(self.of(r, "skipped"), [["skipped", form, "excluded"]], form)
            self.assertEqual(self.of(r, "license"), [["license", "observed", "-", "no"]], form)
            self.assertNotIn("LICENSE", r.stdout.replace("skipped" + TAB + form, ""), form)

    def test_skip_a_name_only_file_in_a_folder_hides_it_from_the_contributing_line(self):
        for i, form in enumerate(("docs/CONTRIBUTING.md", "DOCS/contributing.md")):
            r = self.ev(self.filled("c%d" % i), "--skip", form)
            self.assertEqual(self.of(r, "skipped"), [["skipped", form, "excluded"]], form)
            self.assertNotIn(["contributing", "observed", "docs/CONTRIBUTING.md", "yes"], self.rows(r), form)
            self.assertIn(["contributing", "observed", ".github/CONTRIBUTING.md", "yes"], self.rows(r), form)

    def test_skip_the_only_contributing_file_leaves_contributing_no(self):
        d = self.proj("only-contrib")
        self.put(d, "docs/CONTRIBUTING.md", "x\n")
        r = self.ev(d, "--skip", "docs/CONTRIBUTING.md")
        self.assertEqual(self.of(r, "contributing"), [["contributing", "observed", "-", "no"]])
        self.assertEqual(self.of(r, "skipped"), [["skipped", "docs/CONTRIBUTING.md", "excluded"]])
        self.assertEqual(r.stdout.count("CONTRIBUTING"), 1, r.stdout)

    def test_skip_does_not_touch_a_neighbouring_name_with_the_same_start(self):
        d = self.filled()
        self.put(d, "docs-extra/CONTRIBUTING.md", "x\n")
        r = self.ev(d, "--skip", "doc")
        self.assertIn(["contributing", "observed", "docs/CONTRIBUTING.md", "yes"], self.rows(r))

    def test_skip_before_or_after_the_folder(self):
        d = self.filled()
        a = self.ar("evidence", "--skip", "docs", str(d))
        b = self.ar("evidence", str(d), "--skip", "docs")
        self.assertEqual(a.returncode, 0, a.stderr)
        self.assertEqual(b.returncode, 0, b.stderr)
        self.assertEqual(a.stdout, b.stdout)

    def test_an_absolute_skip_is_a_usage_error(self):
        d = self.filled()
        r = self.ar("evidence", "--skip", str(d / "docs"), str(d))
        self.assertEqual(r.returncode, 2, r.stdout)
        self.assertEqual(r.stdout, "")
        self.two_lines(r)
        r = self.ar("evidence", "--skip", "/docs", str(d))
        self.assertEqual(r.returncode, 2)
        self.two_lines(r)

    def test_a_skip_that_leaves_the_folder_is_a_usage_error(self):
        d = self.filled()
        for bad in ("..", "../x", "docs/../../x", "docs\\..\\..\\x"):
            r = self.ar("evidence", "--skip", bad, str(d))
            self.assertEqual(r.returncode, 2, bad)
            self.assertEqual(r.stdout, "", bad)
            self.two_lines(r)

    @unittest.skipUnless(NT, "a drive letter is an absolute path on Windows only")
    def test_on_windows_a_drive_path_is_an_absolute_skip(self):
        d = self.filled()
        for bad in ("C:\\docs", "C:/docs", "D:docs"):
            r = self.ar("evidence", "--skip", bad, str(d))
            self.assertEqual(r.returncode, 2, bad)
            self.two_lines(r)

    def test_a_skip_without_its_value_is_a_usage_error(self):
        d = self.filled()
        r = self.ar("evidence", str(d), "--skip")
        self.assertEqual(r.returncode, 2)
        self.two_lines(r)


# ---------------------------------------------------------------------------
# boundary: identity, authors (never a value, never a name)
# ---------------------------------------------------------------------------

class IdentityTest(EvidenceBase):
    def ident(self, r):
        return {x[2]: x[3] for x in self.of(r, "identity")}

    def test_both_set(self):
        self.gitconfig.write_text("[user]\n\tname = %s\n\temail = %s\n" % (IDENT_NAME, IDENT_MAIL))
        r = self.ev(self.proj())
        self.assertEqual(self.ident(r), {"user.name": "set", "user.email": "set"})
        self.assertEqual([x[:2] for x in self.of(r, "identity")], [["identity", "observed"]] * 2)
        self.absent(r, IDENT_NAME, IDENT_MAIL, "qx7", "QX7")

    def test_name_only(self):
        self.gitconfig.write_text("[user]\n\tname = %s\n" % IDENT_NAME)
        r = self.ev(self.proj())
        self.assertEqual(self.ident(r), {"user.name": "set", "user.email": "missing"})
        self.absent(r, IDENT_NAME, "QX7")

    def test_email_only(self):
        self.gitconfig.write_text("[user]\n\temail = %s\n" % IDENT_MAIL)
        r = self.ev(self.proj())
        self.assertEqual(self.ident(r), {"user.name": "missing", "user.email": "set"})
        self.absent(r, IDENT_MAIL, "qx7")

    def test_none(self):
        r = self.ev(self.proj())
        self.assertEqual(self.ident(r), {"user.name": "missing", "user.email": "missing"})

    def test_an_identity_in_the_repository_config_counts(self):
        d = self.proj()
        self.git(d, "config", "user.name", IDENT_NAME)
        self.git(d, "config", "user.email", IDENT_MAIL)
        r = self.ev(d)
        self.assertEqual(self.ident(r), {"user.name": "set", "user.email": "set"})
        self.absent(r, IDENT_NAME, IDENT_MAIL)

    def test_the_value_never_appears_anywhere_even_in_a_failing_or_skipped_run(self):
        self.gitconfig.write_text("[user]\n\tname = %s\n\temail = %s\n" % (IDENT_NAME, IDENT_MAIL))
        d = self.proj()
        self.put(d, "package.json", "{")
        r = self.ar("evidence", str(d), "--skip", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(["skipped", "x", "excluded"], self.rows(r))
        self.assertIn(["skipped", "package.json", "not valid JSON"], self.rows(r))
        self.absent(r, IDENT_NAME, IDENT_MAIL)
        r = self.ar("evidence", str(d), "--skip", "..")
        self.assertEqual(r.returncode, 2)
        self.two_lines(r)
        self.absent(r, IDENT_NAME, IDENT_MAIL)

    def test_an_environment_identity_is_no_config(self):
        # GIT_AUTHOR_NAME is not a configured identity; the scanner asks git config only
        d = self.proj()
        r = self.ev(d, env={"GIT_AUTHOR_NAME": IDENT_NAME, "GIT_AUTHOR_EMAIL": IDENT_MAIL,
                            "GIT_COMMITTER_NAME": IDENT_NAME, "GIT_COMMITTER_EMAIL": IDENT_MAIL})
        self.assertEqual(self.ident(r), {"user.name": "missing", "user.email": "missing"})
        self.absent(r, IDENT_NAME, IDENT_MAIL)


class IdentityUnknownTest(EvidenceBase):
    def broken(self, d):
        # a global config git cannot parse: `git config --get` then exits 128, not 1. The
        # repository is made first, since the same malformed file also breaks `git init`.
        self.gitconfig.write_text("[user\nbroken\n")

    def test_identity_is_unknown_when_git_cannot_answer(self):
        d = self.proj()
        self.broken(d)
        r = self.ev(d)
        self.assertEqual(self.of(r, "identity"), [
            ["identity", "unknown", "user.name", "-"],
            ["identity", "unknown", "user.email", "-"]], r.stdout)

    def test_identity_missing_without_a_value_stays_observed_missing(self):
        # the contrast: exit 1 (no such key) is an answer, not a failure
        r = self.ev(self.proj())
        self.assertEqual(self.of(r, "identity"), [
            ["identity", "observed", "user.name", "missing"],
            ["identity", "observed", "user.email", "missing"]])


class ConfigCommandTest(EvidenceBase):
    """The repository's own config must not make the scanner run a command (finding 2)."""

    def trapped(self):
        d = self.proj()
        self.marker = self.root / "marker-ran"
        hook = self.root / "mon.sh"
        hook.write_text('#!/bin/sh\necho ran > "%s"\nexit 1\n' % self.shown(self.marker))
        hook.chmod(0o755)
        self.git(d, "config", "core.fsmonitor", '"%s"' % self.shown(hook))
        return d

    def test_the_trap_works_for_a_plain_git_status(self):
        d = self.trapped()
        self.git(d, "status", "--porcelain")
        self.assertTrue(self.marker.exists(), "the fixture does not run the command: the tests below prove nothing")

    def test_inspect_does_not_run_a_command_the_repository_config_names(self):
        d = self.trapped()
        self.put(d, "a/one.txt")
        self.put(d, "two.txt")
        r = self.ar("inspect", str(d))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(self.marker.exists(), "inspect ran core.fsmonitor from the repository's config")
        self.assertIn(["dirty", "2"], self.rows(r))

    def test_evidence_does_not_run_a_command_the_repository_config_names(self):
        d = self.trapped()
        self.put(d, "two.txt")
        self.ev(d)
        self.assertFalse(self.marker.exists(), "evidence ran core.fsmonitor from the repository's config")


class EarlyGitTest(EvidenceBase):
    """c126: the git questions before the read consent run nothing the repository's config
    names and write nothing into it. Each trap has a guard that a plain git springs it."""

    def stale(self, p):
        """Same content, another mtime: git has to read the file again."""
        t = os.stat(str(p)).st_mtime - 3600
        os.utime(str(p), (t, t))

    def filtered(self, key, required=False, name="proj", driver="trap"):
        d = self.proj(name, commit=False)
        self.commit(d, "one", files={".gitattributes": "*.dat filter=%s\n" % driver, "a.dat": "data\n"})
        self.marker = self.root / ("marker-" + name)
        hook = self.root / (name + ".sh")
        body = "cat" if key == "clean" else "exit 1"
        with open(str(hook), "w", newline="") as f:
            f.write('echo ran >> "%s"\n%s\n' % (self.shown(self.marker), body))
        self.git(d, "config", "filter.%s.%s" % (driver, key), 'sh "%s"' % self.shown(hook))
        if required:
            self.git(d, "config", "filter.%s.required" % driver, "true")
        self.stale(d / "a.dat")
        return d

    def inspect_without_the_filter(self, d):
        self.put(d, "new.txt")
        r = self.ar("inspect", str(d))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(self.marker.exists(), "inspect ran a filter from the repository's config")
        # the unchanged a.dat is not dirty, the new file is
        self.assertIn(["dirty", "1"], self.rows(r))

    def test_the_filter_traps_work_for_a_plain_git_status(self):
        for key in ("clean", "process"):
            with self.subTest(key=key):
                d = self.filtered(key, name=key)
                # not self.git: a process filter that only exits makes git status fail
                subprocess.run(["git", "status", "--porcelain"], cwd=str(d), env=dict(os.environ, **self.env),
                               stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                self.assertTrue(self.marker.exists(), "the fixture runs no filter: the tests prove nothing")

    def test_inspect_does_not_run_a_clean_filter(self):
        self.inspect_without_the_filter(self.filtered("clean"))

    def test_inspect_does_not_run_a_process_filter(self):
        self.inspect_without_the_filter(self.filtered("process"))

    def test_inspect_does_not_run_a_required_clean_filter_and_still_counts(self):
        # as git-lfs sets it: with `required`, a filter that is merely emptied makes git fail
        self.inspect_without_the_filter(self.filtered("clean", required=True))

    def test_the_trap_of_a_filter_name_with_an_equals_sign_works_for_a_plain_git_status(self):
        d = self.filtered("clean", driver="a=b")
        self.git(d, "status", "--porcelain")
        self.assertTrue(self.marker.exists(), "the fixture runs no filter: the test proves nothing")

    def test_inspect_does_not_run_a_clean_filter_whose_name_holds_an_equals_sign(self):
        # `-c filter.a=b.clean=` is split at the first `=`, so it overrides nothing
        self.inspect_without_the_filter(self.filtered("clean", driver="a=b"))

    def filtered_submodule(self):
        """A repository with a submodule whose own config names a clean filter, and a
        stat-dirty tracked file inside it."""
        src = self.proj("modsrc", commit=False)
        self.commit(src, "one", files={".gitattributes": "*.dat filter=trap\n", "a.dat": "data\n"})
        d = self.proj("top")
        added = subprocess.run(["git", "-c", "protocol.file.allow=always", "submodule", "add", "-q",
                                self.shown(src), "mod"], cwd=str(d), env=dict(os.environ, **self.env),
                               text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if added.returncode != 0:
            self.skipTest("git cannot add a local submodule here: " + added.stderr.strip())
        self.git(d, "-c", "user.name=Init Author", "-c", "user.email=init@example.invalid",
                 "commit", "-q", "-m", "add mod")
        self.marker = self.root / "marker-submodule"
        hook = self.root / "submodule.sh"
        with open(str(hook), "w", newline="") as f:
            f.write('echo ran >> "%s"\ncat\n' % self.shown(self.marker))
        self.git(d / "mod", "config", "filter.trap.clean", 'sh "%s"' % self.shown(hook))
        self.stale(d / "mod" / "a.dat")
        return d

    def test_the_submodule_trap_works_for_a_plain_git_status(self):
        d = self.filtered_submodule()
        self.git(d, "status", "--porcelain")
        self.assertTrue(self.marker.exists(), "the fixture runs no filter: the test proves nothing")

    def test_inspect_does_not_run_a_clean_filter_from_a_submodules_config(self):
        # the top repository's status starts a status inside the submodule, with its config
        self.inspect_without_the_filter(self.filtered_submodule())

    def test_init_own_does_not_run_fsmonitor_when_it_lists_tracked_files(self):
        d = self.proj("parent")
        self.marker = self.root / "marker-fsmonitor"
        hook = self.root / "mon.sh"
        with open(str(hook), "w", newline="") as f:
            f.write('#!/bin/sh\necho ran > "%s"\nexit 1\n' % self.shown(self.marker))
        hook.chmod(0o755)
        self.git(d, "config", "core.fsmonitor", '"%s"' % self.shown(hook))
        sub = d / "sub"
        self.put(sub, "notes.txt")
        self.git(sub, "ls-files")
        self.assertTrue(self.marker.exists(), "the fixture does not run the command: this proves nothing")
        self.marker.unlink()
        r = self.ar("init", "--own", str(sub))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual([x[1] for x in self.of(r, "git")], ["created"])
        self.assertFalse(self.marker.exists(), "init --own ran core.fsmonitor from the parent's config")

    def test_inspect_does_not_write_the_index(self):
        d = self.proj("plain")
        index = d / ".git" / "index"
        self.stale(d / "README")
        before = index.read_bytes()
        r = self.ar("inspect", str(d))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn(["dirty", "0"], self.rows(r))
        self.assertEqual(index.read_bytes(), before, "inspect refreshed the index")
        # the guard: a plain status does write it here
        self.git(d, "status", "--porcelain")
        self.assertNotEqual(index.read_bytes(), before, "the fixture does not make git write")


class AuthorsTest(EvidenceBase):
    A = ("Author-One-ZQ1", "author-one-zq1@example.invalid")
    B = ("Author-Two-ZQ2", "author-two-zq2@example.invalid")

    def test_two_authors_are_counted_and_never_named(self):
        d = self.proj("p", commit=False)
        self.commit(d, "one", *self.A)
        self.commit(d, "one-b", *self.A, files={"b": "b\n"})
        self.commit(d, "two", *self.B, files={"c": "c\n"})
        r = self.ev(d)
        self.assertEqual(self.of(r, "authors"), [["authors", "observed", "git", "2"]])
        self.absent(r, "ZQ1", "ZQ2", "zq1", "zq2", "Author-")

    def test_one_author_with_many_commits_is_one(self):
        d = self.proj("p", commit=False)
        for i in range(3):
            self.commit(d, "c%d" % i, *self.A, files={"f%d" % i: "x\n"})
        self.assertEqual(self.of(self.ev(d), "authors"), [["authors", "observed", "git", "1"]])

    def test_mailmap_applies(self):
        d = self.proj("p", commit=False)
        self.commit(d, "one", *self.A)
        self.commit(d, "two", *self.B, files={"c": "c\n"})
        self.put(d, ".mailmap", "%s <%s> %s <%s>\n" % (self.A[0], self.A[1], self.B[0], self.B[1]))
        r = self.ev(d)
        self.assertEqual(self.of(r, "authors"), [["authors", "observed", "git", "1"]])
        self.absent(r, "ZQ1", "ZQ2")

    def test_zero_commits_is_observed_zero(self):
        d = self.proj("p", commit=False)
        r = self.ev(d)
        self.assertEqual(self.of(r, "authors"), [["authors", "observed", "git", "0"]])
        self.assertEqual(r.stderr, "")

    def test_not_a_repository_is_unknown_and_exit_zero(self):
        d = self.work / "plain"
        d.mkdir()
        self.put(d, "package.json", '{"name": "plain-name"}\n')
        self.gitconfig.write_text("[user]\n\tname = %s\n\temail = %s\n" % (IDENT_NAME, IDENT_MAIL))
        r = self.ev(d)
        self.assertEqual(self.of(r, "authors"), [["authors", "unknown", "-", "-"]])
        self.assertEqual([x[3] for x in self.of(r, "prefix")], ["plain-name"])
        self.assertEqual(self.of(r, "evidence"), [["evidence", self.shown(d)]])
        self.absent(r, IDENT_NAME, IDENT_MAIL)

    def test_the_history_of_a_subfolder_is_the_history_of_the_repository(self):
        d = self.proj("p", commit=False)
        self.commit(d, "one", *self.A, files={"sub/a": "a\n"})
        self.commit(d, "two", *self.B, files={"sub/b": "b\n"})
        r = self.ev(d / "sub")
        self.assertEqual(self.of(r, "authors"), [["authors", "observed", "git", "2"]])


# ---------------------------------------------------------------------------
# boundary: the home folder, a missing folder, usage
# ---------------------------------------------------------------------------

class RefusalTest(EvidenceBase):
    def test_the_home_folder_is_refused_with_the_two_line_error(self):
        self.put(self.home, "package.json", '{"name": "home-name-q"}\n')
        self.put(self.home, "LICENSE", "x\n")
        for r in (self.ar("evidence", str(self.home)), self.ar("evidence", cwd=self.home)):
            self.assertEqual(r.returncode, 2, r.stdout)
            self.assertEqual(r.stdout, "")
            self.assertIn("home folder", self.two_lines(r)[0])
            self.absent(r, "home-name-q")

    def test_the_home_folder_kept_in_git_is_refused_too(self):
        self.git(self.home, "init", "-q")
        r = self.ar("evidence", str(self.home))
        self.assertEqual(r.returncode, 2)
        self.assertEqual(r.stdout, "")
        self.two_lines(r)

    def test_a_folder_below_the_home_folder_is_no_home(self):
        d = self.home / "proj"
        d.mkdir()
        r = self.ar("evidence", str(d))
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_a_missing_folder_and_a_file_are_usage_errors(self):
        f = self.put(self.work, "file.txt")
        for target in (str(self.work / "nope"), str(f)):
            r = self.ar("evidence", target)
            self.assertEqual(r.returncode, 2, target)
            self.assertEqual(r.stdout, "")
            self.two_lines(r)

    def test_an_unknown_option_is_a_usage_error(self):
        d = self.proj()
        r = self.ar("evidence", "--bogus", str(d))
        self.assertEqual(r.returncode, 2)
        self.assertEqual(r.stdout, "")
        self.assertIn("--bogus", self.two_lines(r)[0])

    def test_two_folders_are_a_usage_error(self):
        a = self.proj("a")
        b = self.proj("b")
        r = self.ar("evidence", str(a), str(b))
        self.assertEqual(r.returncode, 2)
        self.two_lines(r)


# ---------------------------------------------------------------------------
# boundary: values (redaction, control characters, the cut)
# ---------------------------------------------------------------------------

class ValueTest(EvidenceBase):
    SECRET = "SeCrEt4242"

    def run_values(self, d):
        return [v for _, v in self.declared(self.ev(d), "run")]

    def wf(self, d, *cmds):
        self.put(d, ".github/workflows/x.yml", "jobs:\n  a:\n    steps:\n" + "".join("      - run: %s\n" % c for c in cmds))

    def test_userinfo_of_a_url_in_a_run_line_is_removed(self):
        d = self.proj()
        self.wf(d, "git clone https://u:ghp_%s@github.com/o/r.git" % self.SECRET,
                "curl https://glpat-%s@gitlab.com/o/r" % self.SECRET)
        r = self.ev(d)
        self.absent(r, self.SECRET, "u:ghp_", "@github.com", "@gitlab.com")
        self.assertEqual([v for _, v in self.declared(r, "run")],
                         ["git clone https://github.com/o/r.git", "curl https://gitlab.com/o/r"])

    def test_every_token_prefix_is_redacted(self):
        d = self.proj()
        prefixes = ["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_", "glpat-", "sk-", "xox"]
        for i, p in enumerate(prefixes):
            self.put(d, ".github/workflows/w%d.yml" % i,
                     "jobs:\n  a:\n    steps:\n      - run: echo %s%s\n" % (p, self.SECRET))
        r = self.ev(d)
        self.absent(r, self.SECRET)
        vals = [v for _, v in self.declared(r, "run")]
        self.assertEqual(vals, ["echo <redacted>"] * len(prefixes), vals)

    def test_a_word_that_only_contains_a_prefix_is_not_a_token(self):
        d = self.proj()
        self.wf(d, "make task-runner", "echo ask-me", "echo ghost_town")
        self.assertEqual(self.run_values(d), ["make task-runner", "echo ask-me", "echo ghost_town"])

    def test_a_token_in_a_package_script_and_a_makefile_check_is_redacted_too(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "n", "scripts": {"test": "curl -H glpat-%s https://x.invalid"}}\n' % self.SECRET)
        r = self.ev(d)
        self.absent(r, self.SECRET)
        self.assertIn("curl -H <redacted> https://x.invalid", [x[3] for x in self.of(r, "check")])

    def test_tabs_and_control_characters_become_one_space(self):
        d = self.proj()
        self.put(d, "package.json", '{"scripts": {"test": "a\\tb\\u0001c\\u001bd"}}\n')
        r = self.ev(d)
        self.assertEqual([x[3] for x in self.of(r, "check")], ["a b c d"])
        for x in self.rows(r):
            self.assertEqual(len(x), {"evidence": 2, "read": 2, "skipped": 3, "partial": 3}.get(x[0], 4), x)
        self.assertNotRegex(r.stdout, r"[\x00-\x08\x0b-\x1f\x7f]")

    def test_a_value_over_200_characters_is_cut_and_ends_in_dots(self):
        d = self.proj()
        self.put(d, "package.json", '{"scripts": {"test": "%s", "check": "%s"}}\n' % ("x" * 250, "y" * 200))
        r = self.ev(d)
        vals = {x[3][0]: x[3] for x in self.of(r, "check")}
        self.assertEqual(vals["y"], "y" * 200)
        long = vals["x"]
        self.assertTrue(long.endswith("..."), long)
        self.assertTrue(190 <= len(long) <= 203, len(long))
        self.assertNotIn("x" * 205, long)

    def test_one_extra_character_over_200_is_cut(self):
        d = self.proj()
        self.put(d, "package.json", '{"scripts": {"test": "%s"}}\n' % ("z" * 201))
        v = self.of(self.ev(d), "check")[0][3]
        self.assertTrue(v.endswith("..."), v)
        self.assertLessEqual(len(v), 203)


# ---------------------------------------------------------------------------
# boundary: size, cap, unreadable
# ---------------------------------------------------------------------------

class LimitTest(EvidenceBase):
    def test_a_file_over_one_mib_is_skipped_as_too_large_and_one_of_exactly_one_mib_is_read(self):
        d = self.proj()
        head = "jobs:\n  a:\n    steps:\n      - run: %s\n"
        big = head % "big-run-cmd"
        pad = "#" * (MIB + 1 - len(big.encode()) - 1) + "\n"
        (d / ".github" / "workflows").mkdir(parents=True)
        (d / ".github" / "workflows" / "big.yml").write_bytes((big + pad).encode())
        self.assertEqual(os.path.getsize(str(d / ".github" / "workflows" / "big.yml")), MIB + 1)
        ok = head % "edge-run-cmd"
        pad = "#" * (MIB - len(ok.encode()) - 1) + "\n"
        (d / ".github" / "workflows" / "edge.yml").write_bytes((ok + pad).encode())
        self.assertEqual(os.path.getsize(str(d / ".github" / "workflows" / "edge.yml")), MIB)
        r = self.ev(d)
        self.assertIn(["skipped", ".github/workflows/big.yml", "too large"], self.rows(r))
        self.assertNotIn(["read", ".github/workflows/big.yml"], self.rows(r))
        self.absent(r, "big-run-cmd")
        self.assertIn(["read", ".github/workflows/edge.yml"], self.rows(r))
        self.assertEqual([v for _, v in self.declared(r, "run")], ["edge-run-cmd"])

    def test_a_package_json_over_one_mib_is_skipped_not_parsed(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "huge-name-q", "pad": "%s"}\n' % ("p" * (MIB + 5)))
        r = self.ev(d)
        self.assertIn(["skipped", "package.json", "too large"], self.rows(r))
        self.absent(r, "huge-name-q")

    def wf45(self, d, name, n):
        self.put(d, ".github/workflows/" + name, "jobs:\n  a:\n    steps:\n" + "".join("      - run: s%02d\n" % i for i in range(n)))

    def test_more_than_forty_run_lines_in_one_workflow_are_cut_and_counted(self):
        d = self.proj()
        self.wf45(d, "many.yml", 45)
        self.wf45(d, "few.yml", 3)
        r = self.ev(d)
        many = [x for x in self.of(r, "run") if ".github/workflows/many.yml:" in x[2]]
        few = [x for x in self.of(r, "run") if ".github/workflows/few.yml:" in x[2]]
        self.assertEqual(len(many), 40, r.stdout)
        self.assertEqual([x[3] for x in many], ["s%02d" % i for i in range(40)])
        self.assertEqual(len(few), 3)
        self.assertEqual(self.of(r, "partial"), [["partial", ".github/workflows/many.yml", "5"]])
        self.assertNotIn("s44", r.stdout)

    def test_exactly_forty_run_lines_have_no_partial_line(self):
        d = self.proj()
        self.wf45(d, "forty.yml", 40)
        r = self.ev(d)
        self.assertEqual(len(self.of(r, "run")), 40)
        self.assertEqual(self.of(r, "partial"), [])
        self.wf45(d, "forty.yml", 41)
        r = self.ev(d)
        self.assertEqual(self.of(r, "partial"), [["partial", ".github/workflows/forty.yml", "1"]])

    def test_the_cap_of_a_run_block_counts_its_lines(self):
        d = self.proj()
        self.put(d, ".github/workflows/blk.yml", "jobs:\n  a:\n    steps:\n      - run: |\n" +
                 "".join("          line%02d\n" % i for i in range(50)))
        r = self.ev(d)
        self.assertEqual(len(self.of(r, "run")), 40)
        self.assertEqual(self.of(r, "partial"), [["partial", ".github/workflows/blk.yml", "10"]])

    @unittest.skipIf(NT or (hasattr(os, "geteuid") and os.geteuid() == 0), "needs a mode the user cannot read, and a user that is not root")
    def test_an_unreadable_file_is_skipped_as_unreadable(self):
        d = self.proj()
        p = self.put(d, "package.json", '{"name": "locked-name-q"}\n')
        p.chmod(0)
        self.addCleanup(p.chmod, 0o644)
        r = self.ev(d)
        self.assertIn(["skipped", "package.json", "unreadable"], self.rows(r))
        self.absent(r, "locked-name-q")


# ---------------------------------------------------------------------------
# boundary: contributing and license are names only
# ---------------------------------------------------------------------------

class NamesOnlyTest(EvidenceBase):
    def test_contributing_and_license_files_by_name_only(self):
        d = self.proj()
        self.put(d, "LICENSE", "LICENSE-BODY-QQ7 and a contributor name\n")
        self.put(d, "LICENCE.txt", "LICENCE-BODY-QQ7\n")
        self.put(d, "COPYING", "COPYING-BODY-QQ7\n")
        self.put(d, "CONTRIBUTING.md", "CONTRIB-BODY-QQ7\n")
        self.put(d, ".github/CONTRIBUTING.md", "GH-CONTRIB-BODY-QQ7\n")
        self.put(d, "docs/CONTRIBUTING.rst", "DOCS-CONTRIB-BODY-QQ7\n")
        self.put(d, "docs/LICENSE", "not in the license list: docs is no place for it\n")
        r = self.ev(d)
        self.assertEqual(sorted(x[2] for x in self.of(r, "license")), ["COPYING", "LICENCE.txt", "LICENSE"])
        self.assertEqual({x[1] for x in self.of(r, "license")}, {"observed"})
        self.assertEqual({x[3] for x in self.of(r, "license")}, {"yes"})
        self.assertEqual(sorted(x[2] for x in self.of(r, "contributing")),
                         [".github/CONTRIBUTING.md", "CONTRIBUTING.md", "docs/CONTRIBUTING.rst"])
        self.absent(r, "QQ7", "contributor name")
        reads = [x[1] for x in self.of(r, "read")]
        self.assertEqual(reads, [])
        for name in ("LICENSE", "CONTRIBUTING", "COPYING", "LICENCE"):
            self.assertFalse([n for n in reads if name in n], reads)

    def test_the_license_name_in_a_subfolder_is_no_license_line(self):
        d = self.proj()
        self.put(d, "sub/LICENSE", "x\n")
        r = self.ev(d)
        self.assertEqual(self.of(r, "license"), [["license", "observed", "-", "no"]])
        self.assertEqual(self.of(r, "contributing"), [["contributing", "observed", "-", "no"]])

    def test_a_license_that_is_a_link_is_never_read(self):
        d = self.proj()
        o = self.home / "outside-license"
        o.write_text("OUTSIDE-LICENSE-BODY\n")
        self.symlink_or_skip(d / "LICENSE", o)
        r = self.ev(d)
        self.absent(r, "OUTSIDE-LICENSE-BODY")
        self.assertNotIn(["read", "LICENSE"], self.rows(r))


class ReadLinesTest(EvidenceBase):
    def test_read_names_exactly_the_files_whose_text_was_read(self):
        d = self.proj()
        for rel, text in {
                "package.json": '{"name": "n"}\n', "pyproject.toml": '[project]\nname = "p"\n',
                "Makefile": "test:\n\techo\n", ".gitlab-ci.yml": GITLAB, ".woodpecker/lint.yaml": WOODPECKER_DIR,
                ".github/workflows/ci.yml": WORKFLOW_B, "LICENSE": "x\n", "CONTRIBUTING.md": "x\n",
                "README.md": "# readme-body-q\n", "src/main.py": "main-body-q\n", "go.mod.bak": "module bak\n"}.items():
            self.put(d, rel, text)
        r = self.ev(d)
        reads = [x[1] for x in self.of(r, "read")]
        self.assertEqual(sorted(reads), sorted(["package.json", "pyproject.toml", "Makefile", ".gitlab-ci.yml",
                                                ".woodpecker/lint.yaml", ".github/workflows/ci.yml"]))
        self.assertEqual(len(reads), len(set(reads)), "one line per file")
        self.absent(r, "readme-body-q", "main-body-q", "module bak")

    def test_no_file_read_no_read_line(self):
        r = self.ev(self.proj())
        self.assertEqual(self.of(r, "read"), [])

    def test_a_skipped_file_is_not_a_read_file(self):
        d = self.proj()
        self.put(d, "package.json", '{"name": "n"}\n')
        r = self.ev(d, "--skip", "package.json")
        self.assertEqual(self.of(r, "read"), [])


if __name__ == "__main__":
    unittest.main()
