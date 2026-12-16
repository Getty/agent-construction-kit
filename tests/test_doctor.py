import datetime
import os
import re
import shutil
import subprocess
import sys
import time
import unittest

from helpers import FAKE_SKILLETOR, ROOT, Sandbox

NT = os.name == "nt"

AD = str(ROOT / "bin" / "ack-doctor")
AW = str(ROOT / "bin" / "ack-wrappers")
VERSION = (ROOT / "share" / "VERSION").read_text().strip()

FAKE_CLAUDE = """#!/usr/bin/env bash
[ -f "$HOME/claude-fails" ] && { echo "boom" >&2; exit 1; }
case "$*" in
  "--version") echo "9.9.9 (Claude Code)" ;;
  "plugin list") cat "$HOME/plugins.txt" ;;
  "plugin marketplace list") cat "$HOME/marketplaces.txt" ;;
esac
exit 0
"""

STATUS = {"enabled": "\u2714 enabled", "disabled": "\u2718 disabled"}


def plugin_blocks(*entries, nl="\n"):
    """The text of `claude plugin list`: one block per (id, scope, status) entry; a status
    of None leaves the Status line out."""
    text = "Installed plugins:" + nl + nl
    for ident, scope, status in entries:
        text += "  \u276f %s%s    Version: 1.0.0%s    Scope: %s%s" % (ident, nl, nl, scope, nl)
        if status is not None:
            text += "    Status: %s%s" % (STATUS.get(status, status), nl)
        text += nl
    return text


SP = "superpowers@claude-plugins-official"


def good_plugins(nl="\n"):
    return plugin_blocks(("skilletor@getty", "user", "enabled"), (SP, "user", "enabled"), nl=nl)


class DoctorTest(Sandbox):
    def setUp(self):
        super().setUp()
        self.fake("claude", FAKE_CLAUDE)
        self.plugins()
        self.marketplaces()

    def plugins(self, *ids, disabled=(), sp=True):
        """The claude plugin list; superpowers (a requirement) is in it unless sp is False."""
        if sp and not any(i.startswith("superpowers@") for i in ids):
            ids += (SP,)
        self.write("plugins.txt", plugin_blocks(*[
            (i, "user", "disabled" if i in disabled else "enabled") for i in ids]))

    def marketplaces(self, *names):
        text = "Configured marketplaces:\n\n"
        for n in names:
            text += "  ❯ %s\n    Source: GitHub (x/%s)\n\n" % (n, n)
        self.write("marketplaces.txt", text)

    def good(self):
        self.plugins("skilletor@getty", "superpowers@claude-plugins-official")
        self.marketplaces("getty")

    def doc(self, env=None, cwd=None):
        return self.run_cmd("bash", AD, env=env, cwd=cwd)

    def lines(self, r):
        return dict((l.split("\t")[0], l.split("\t")[1:]) for l in r.stdout.splitlines())

    def test_all_present_is_exit_0(self):
        self.good()
        r = self.doc()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("plugin:skilletor\tok\t", r.stdout)
        self.assertNotIn("briefing", r.stdout)
        self.assertIn("marketplace:getty\tok\t", r.stdout)
        self.assertIn("claude\tok\t", r.stdout)
        self.assertIn("plugin:superpowers\tok\t", r.stdout)

    def test_superpowers_missing_is_exit_1_with_the_install_command(self):
        self.plugins("skilletor@getty", sp=False)
        self.marketplaces("getty")
        r = self.doc()
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn("plugin:superpowers\tmissing\t", r.stdout)
        self.assertIn("run: claude plugin install superpowers@claude-plugins-official\n", r.stdout)

    def sp_line(self, r):
        return [l for l in r.stdout.splitlines() if l.startswith("plugin:superpowers\t")][0]

    def test_superpowers_missing_names_the_install_command_and_the_https_marketplace_url(self):
        self.plugins("skilletor@getty", sp=False)
        self.marketplaces("getty")        # claude-plugins-official is not configured
        r = self.doc()
        self.assertEqual(r.returncode, 1, r.stdout)
        line = self.sp_line(r)
        self.assertIn("plugin:superpowers\tmissing\t", line)
        self.assertIn("claude plugin install superpowers@claude-plugins-official", line)
        self.assertIn("https://github.com/anthropics/claude-plugins-official.git", line)
        self.assertNotIn("add anthropics/", r.stdout)

    def test_superpowers_from_claude_plugins_official_enabled_is_ok(self):
        self.plugins("skilletor@getty", "superpowers@claude-plugins-official")
        self.marketplaces("getty")
        r = self.doc()
        self.assertIn("plugin:superpowers\tok\t", r.stdout)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_superpowers_from_anthropic_plugin_directory_enabled_is_ok_without_a_move_hint(self):
        self.plugins("skilletor@getty", "superpowers@anthropic-plugin-directory")
        self.marketplaces("getty")
        r = self.doc()
        self.assertIn("plugin:superpowers\tok\t", r.stdout)
        self.assertEqual(r.returncode, 0, r.stdout)
        line = self.sp_line(r)
        self.assertNotIn("claude-plugins-official", line)
        self.assertNotIn("uninstall", line)

    def test_two_enabled_superpowers_from_different_marketplaces_warn_and_name_both(self):
        self.plugins("skilletor@getty", "superpowers@claude-plugins-official",
                     "superpowers@anthropic-plugin-directory")
        self.marketplaces("getty")
        r = self.doc()
        line = self.sp_line(r)
        self.assertIn("plugin:superpowers\twarn\t", line)
        self.assertIn("superpowers@claude-plugins-official", line)
        self.assertIn("superpowers@anthropic-plugin-directory", line)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_superpowers_installed_but_disabled_warns_without_saying_it_does_not_load(self):
        self.plugins("skilletor@getty", SP, disabled=(SP,))
        self.marketplaces("getty")
        r = self.doc()
        line = self.sp_line(r)
        self.assertIn("plugin:superpowers\twarn\t", line)
        self.assertNotIn("does not load", line)

    def test_superpowers_missing_in_codex_is_a_warning_and_hermes_is_checked_when_they_are_installed(self):
        self.good()
        self.fake("codex", "#!/usr/bin/env bash\n"
                  '[ "$*" = "plugin list --json" ] && echo \'{"installed":[{"name":"briefing","enabled":true}],"available":[]}\'\n')
        self.fake("hermes", "#!/usr/bin/env bash\n"
                  '[ "$*" = "plugins list --json" ] && echo \'[{"name":"superpowers","status":"enabled"}]\'\n')
        r = self.doc()
        self.assertEqual(r.returncode, 0, r.stdout)    # a warning on Codex and Hermes, never a stop
        self.assertIn("plugin:superpowers:codex\twarn\t", r.stdout)
        self.assertIn("brainstorming runs much worse in codex", r.stdout)
        self.assertIn("codex plugin add superpowers@openai-curated-remote", r.stdout)
        self.assertIn("plugin:superpowers:hermes\tok\t", r.stdout)

    def test_codex_and_hermes_not_installed_are_info_not_errors(self):
        self.good()
        r = self.doc()
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("plugin:superpowers:codex\tinfo\t", r.stdout)
        self.assertIn("plugin:superpowers:hermes\tinfo\t", r.stdout)

    # c127: `ack-doctor --setup` is for /agent-setup, which never repairs another host.
    def other_hosts(self):
        """A fake codex and hermes that write a marker file when they are run."""
        self.good()
        for name, body in (("codex", '[ "$*" = "plugin list --json" ] && echo \'{"installed":[{"name":"briefing","enabled":true}],"available":[]}\''),
                           ("hermes", '[ "$*" = "plugins list --json" ] && echo \'[{"name":"other","status":"enabled"}]\'')):
            self.fake(name, '#!/usr/bin/env bash\n: > "$HOME/%s-called"\n%s\n' % (name, body))

    def test_setup_drops_the_codex_and_hermes_lines_and_never_runs_them(self):
        self.other_hosts()
        r = self.run_cmd("bash", AD, "--setup")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("plugin:superpowers:codex", r.stdout)
        self.assertNotIn("plugin:superpowers:hermes", r.stdout)
        self.assertIn("plugin:superpowers\tok\t", r.stdout)
        self.assertFalse((self.home / "codex-called").exists(), "codex was run with --setup")
        self.assertFalse((self.home / "hermes-called").exists(), "hermes was run with --setup")

    def test_without_setup_the_other_host_lines_stay_with_their_run_command(self):
        self.other_hosts()
        r = self.doc()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue((self.home / "codex-called").exists())
        self.assertTrue((self.home / "hermes-called").exists())
        self.assertRegex(r.stdout, r"plugin:superpowers:codex\twarn\t.*run: codex plugin add superpowers@openai-curated-remote")
        self.assertRegex(r.stdout, r"plugin:superpowers:hermes\twarn\t.*run: hermes plugins install obra/superpowers --enable")

    def test_setup_keeps_every_other_line_and_the_exit_code(self):
        self.other_hosts()
        for plugins, code in ((("skilletor@getty",), 0), ((), 1)):
            self.plugins(*plugins)
            self.marketplaces("getty")
            plain, setup = self.doc(), self.run_cmd("bash", AD, "--setup")
            self.assertEqual((plain.returncode, setup.returncode), (code, code), plain.stdout + setup.stdout)
            keep = lambda r: [l for l in r.stdout.splitlines()
                              if not l.startswith(("plugin:superpowers:codex\t", "plugin:superpowers:hermes\t"))]
            self.assertEqual(keep(setup), keep(plain))

    def test_an_unknown_option_is_a_usage_error_exit_2(self):
        self.other_hosts()
        for args in (("--bogus",), ("--setup", "--bogus"), ("setup",)):
            r = self.run_cmd("bash", AD, *args)
            self.assertEqual(r.returncode, 2, "%s: %s%s" % (args, r.stdout, r.stderr))
            self.assertEqual(r.stdout, "")
            self.assertIn("ack-doctor: ", r.stderr)
            self.assertIn(args[-1], r.stderr)

    def test_missing_required_plugin_is_exit_1(self):
        self.plugins()
        self.marketplaces("getty")
        r = self.doc()
        self.assertEqual(r.returncode, 1)
        self.assertIn("plugin:skilletor\tmissing\t", r.stdout)

    def test_missing_marketplace_is_exit_1(self):
        self.plugins("skilletor@getty")
        self.marketplaces("other")
        r = self.doc()
        self.assertEqual(r.returncode, 1)
        self.assertIn("marketplace:getty\tmissing\t", r.stdout)

    def test_only_the_marketplace_getty_counts(self):
        # 0.11.0 is listed in the marketplace getty; a name that only starts with it is another one
        self.plugins("skilletor@getty")
        self.marketplaces("getty")
        r = self.doc()
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("marketplace:getty\tok\tmarketplace getty is configured\n", r.stdout)
        self.marketplaces("getty-mirror")
        r = self.doc()
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn("marketplace:getty\tmissing\t", r.stdout)

    def test_disabled_plugin_is_warn(self):
        self.plugins("skilletor@getty", disabled=("skilletor@getty",))
        self.marketplaces("getty")
        r = self.doc()
        self.assertEqual(r.returncode, 0)
        self.assertIn("plugin:skilletor\twarn\t", r.stdout)

    def listed(self, text, sp=True):
        if sp and "superpowers@" not in text:
            nl = "\r\n" if "\r\n" in text else "\n"
            text += plugin_blocks((SP, "user", "enabled"), nl=nl).split(nl + nl, 1)[1]
        self.write("plugins.txt", text)
        self.marketplaces("getty")
        return self.doc()

    def test_a_plugin_enabled_in_one_of_several_scopes_is_ok(self):
        # any enabled scope counts, whichever order the blocks come in
        for order in (("disabled", "enabled"), ("enabled", "disabled")):
            with self.subTest(order):
                r = self.listed(plugin_blocks(
                    ("skilletor@getty", "project", order[0]), ("skilletor@getty", "user", order[1])))
                self.assertIn("plugin:skilletor\tok\t", r.stdout)
                self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_plugin_disabled_in_every_scope_is_a_warning(self):
        r = self.listed(plugin_blocks(
            ("skilletor@getty", "project", "disabled"), ("skilletor@getty", "user", "disabled")))
        self.assertIn("plugin:skilletor\twarn\t", r.stdout)
        self.assertEqual(r.returncode, 0)

    def test_a_block_without_a_recognisable_status_counts_as_disabled(self):
        for label, status in (("no Status line", None), ("unknown word", "pending"),
                              ("empty", "")):
            with self.subTest(label):
                r = self.listed(plugin_blocks(("skilletor@getty", "user", status)))
                self.assertIn("plugin:skilletor\twarn\t", r.stdout)

    def test_a_status_belongs_to_its_own_block_only(self):
        # the block of superpowers has no Status line; the enabled one above it is not
        # inherited, and the last block (no line after it) is closed at the end of the text
        r = self.listed(plugin_blocks(("skilletor@getty", "user", "enabled"),
                                      ("superpowers@getty", "user", None)))
        self.assertIn("plugin:skilletor\tok\t", r.stdout)
        self.assertIn("plugin:superpowers\twarn\t", r.stdout)

    def test_crlf_in_the_plugin_list_is_read_the_same(self):
        r = self.listed(good_plugins(nl="\r\n"))
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("plugin:skilletor\tok\t", r.stdout)
        self.assertNotIn("\r", r.stdout)

    def test_a_longer_id_does_not_satisfy_a_shorter_name(self):
        r = self.listed(plugin_blocks(("skilletor-extra@getty", "user", "enabled")))
        self.assertIn("plugin:skilletor\tmissing\t", r.stdout)
        self.assertEqual(r.returncode, 1)

    def test_a_status_word_in_another_line_is_not_the_status(self):
        r = self.listed("Installed plugins:\n\n  \u276f skilletor@getty\n"
                        "    Description: enabled in every scope\n"
                        "    Status: \u2718 disabled\n\n")
        self.assertIn("plugin:skilletor\twarn\t", r.stdout)

    def test_a_long_plugin_list_is_read(self):
        entries = [("p%d@m" % i, "user", "enabled") for i in range(300)]
        entries += [("skilletor@getty", "user", "enabled")]
        r = self.listed(plugin_blocks(*entries))
        self.assertEqual(r.returncode, 0, r.stdout)
        self.assertIn("plugin:skilletor\tok\t", r.stdout)

    @unittest.skipIf(NT, "the Windows stop of a bash child tree takes about 30 s here; the timeout path itself is covered on Linux and macOS (open)")
    def test_version_timeout_skips_plugin_calls(self):
        self.fake("claude", "#!/usr/bin/env bash\n"
                  'echo "$*" >> "$HOME/calls"\n'
                  '[ "$*" = "--version" ] && exec sleep 30\nexit 0\n')
        import time
        t = time.time()
        r = self.doc()
        self.assertLess(time.time() - t, 25)
        calls = (self.home / "calls").read_text().splitlines()
        self.assertEqual(calls, ["--version"])
        self.assertIn("claude\twarn\t", r.stdout)
        self.assertIn("plugin:skilletor\twarn\tcould not ask claude", r.stdout)
        self.assertEqual(r.returncode, 0)

    def test_a_signal_during_a_bounded_call_stops_the_child_and_leaves_nothing(self):
        if os.name == "nt":
            self.skipTest("POSIX signals")
        self.fake("claude", "#!/usr/bin/env bash\n"
                  '[ "$*" = "--version" ] && { echo $$ > "$HOME/claude.pid"; exec sleep 30; }\nexit 0\n')
        rc, alive, left = self.terminate_while_child_runs(["bash", AD], self.home / "claude.pid")
        self.assertEqual(rc, 143)
        self.assertFalse(alive, "claude --version still runs")
        self.assertEqual(left, [])

    def test_claude_failing_is_warn_not_missing(self):
        self.write("claude-fails", "")
        r = self.doc()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        req = "could not ask claude, so this required line is not counted as missing; run the check again\n"
        opt = "could not ask claude; run the check again\n"
        for name in ("marketplace:getty", "plugin:skilletor"):
            self.assertIn("%s\twarn\t%s" % (name, req), r.stdout)
        for name in ("plugin:mattpocock-skills",):
            self.assertIn("%s\twarn\t%s" % (name, opt), r.stdout)
        self.assertIn("plugin:superpowers\twarn\t%s" % req, r.stdout)

    def test_claude_not_found_is_exit_1(self):
        r = self.doc(env={"ACK_CLAUDE_BIN": str(self.root / "no-such-claude")})
        self.assertEqual(r.returncode, 1)
        self.assertIn("claude\tmissing\t", r.stdout)

    def test_session_model_reports_host_but_no_token(self):
        self.good()
        r = self.doc(env={"ANTHROPIC_MODEL": "gpt-5.6-sol",
                          "ANTHROPIC_BASE_URL": "http://127.0.0.1:18765",
                          "ANTHROPIC_AUTH_TOKEN": "k-secret"})
        self.assertIn("session-model\tinfo\tgpt-5.6-sol via 127.0.0.1\n", r.stdout)
        self.assertNotIn("k-secret", r.stdout + r.stderr)

    def test_session_model_strips_credentials_port_and_path(self):
        self.good()
        r = self.doc(env={"ANTHROPIC_BASE_URL": "http://user:pw@host.example:1/x?y=z"})
        self.assertIn("session-model\tinfo\tdefault via host.example\n", r.stdout)

    def test_session_model_host_with_slash_in_password(self):
        self.good()
        r = self.doc(env={"ANTHROPIC_BASE_URL": "http://user:S3/CRET@host:1/x"})
        self.assertIn("session-model\tinfo\tdefault via host\n", r.stdout)
        self.assertNotIn("S3", r.stdout + r.stderr)
        self.assertNotIn("CRET", r.stdout + r.stderr)

    def test_session_model_default(self):
        self.good()
        r = self.doc()
        self.assertIn("session-model\tinfo\tdefault\n", r.stdout)

    def test_not_a_repo_is_info_not_failure(self):
        self.good()
        r = self.doc(cwd=str(self.root),
                     env={"GIT_CEILING_DIRECTORIES": str(self.root.parent)})
        self.assertEqual(r.returncode, 0)
        self.assertIn("repo\tinfo\t", r.stdout)

    def test_repo_remotes_without_credentials(self):
        self.good()
        repo = self.root / "work"
        repo.mkdir()
        git = lambda *a: subprocess.run(["git"] + list(a), cwd=str(repo), env=dict(
            os.environ, HOME=str(self.home)), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        git("init", "-q")
        git("remote", "add", "origin", "https://user:token123@example.com/a/b.git")
        r = self.doc(cwd=str(repo))
        self.assertIn("repo\tok\torigin https://example.com/a/b.git", r.stdout)
        self.assertNotIn("token123", r.stdout + r.stderr)
        self.assertNotIn("user:", r.stdout)

    def remote_detail(self, url):
        repo = self.root / "work"
        repo.mkdir(exist_ok=True)
        git = lambda *a: subprocess.run(["git"] + list(a), cwd=str(repo), env=dict(
            os.environ, HOME=str(self.home)), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        git("init", "-q")
        git("remote", "add", "origin", url)
        r = self.doc(cwd=str(repo))
        self.assertNotIn("S3CRET", r.stdout + r.stderr)
        return [l for l in r.stdout.splitlines() if l.startswith("repo\t")][0]

    def test_remote_credentials_in_odd_urls(self):
        self.good()
        for i, (url, want) in enumerate((
                ("https://user:pa/S3CRET@host.example/o/r.git", "origin https://host.example/o/r.git"),
                ("https://host.example/o/r.git?token=S3CRET", "origin https://host.example/o/r.git"),
                ("https://host.example/o/r.git#S3CRET", "origin https://host.example/o/r.git"),
                ("https://x-access-token:S3CRET@host.example/o/r.git", "origin https://host.example/o/r.git"),
                ("git@host.example:o/r.git", "origin git@host.example:o/r.git"))):
            if i:
                import shutil
                shutil.rmtree(str(self.root / "work"))
            self.assertEqual(self.remote_detail(url), "repo\tok\t" + want, url)

    def test_repo_without_remote(self):
        self.good()
        repo = self.root / "work"
        repo.mkdir()
        subprocess.run(["git", "init", "-q"], cwd=str(repo), env=dict(
            os.environ, HOME=str(self.home)), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        r = self.doc(cwd=str(repo))
        self.assertIn("repo\tinfo\tno remote\n", r.stdout)

    def plugin_copy(self):
        """A copy of the plugin (bin/, share/, the starter and the bundle) whose files a test may change."""
        plugin = self.root / "plugin"
        for d in ("bin", "share", "bootstrap", "dist"):   # the shims run dist/ack.js through the starter
            shutil.copytree(str(ROOT / d), str(plugin / d))
        return plugin

    STALE = "kit-data\twarn\tthe starters' copy in %s is older than the plugin; the setup can refresh it\n"

    def test_kit_data_is_warn_when_the_plugin_changed_after_install(self):
        self.good()
        plugin = self.plugin_copy()
        aw, ad = str(plugin / "bin" / "ack-wrappers"), str(plugin / "bin" / "ack-doctor")
        data = self.home / ".local" / "share" / "agent-construction-kit"
        r = self.run_cmd("bash", aw, "install", "minimax", "--dir", str(self.fakebin))
        self.assertEqual(r.returncode, 0, r.stderr)
        r = self.run_cmd("bash", ad)
        self.assertIn("kit-data\tok\tup to date in %s\n" % self.shown(data), r.stdout)
        conf = plugin / "share" / "providers" / "minimax.conf"
        conf.write_text(conf.read_text() + "# a fixed model name\n")
        r = self.run_cmd("bash", ad)
        self.assertIn(self.STALE % self.shown(data), r.stdout)
        self.assertEqual(r.returncode, 0)
        self.assertEqual(self.run_cmd("bash", aw, "install", "minimax", "--dir", str(self.fakebin)).returncode, 0)
        self.assertIn("kit-data\tok\t", self.run_cmd("bash", ad).stdout)

    def test_kit_data_without_a_checksum_is_warn(self):
        self.good()
        r = self.run_cmd("bash", AW, "install", "minimax", "--dir", str(self.fakebin))
        self.assertEqual(r.returncode, 0, r.stderr)
        data = self.home / ".local" / "share" / "agent-construction-kit"
        self.assertIn("kit-data\tok\t", self.doc().stdout)
        (data / ".ack-sum").unlink()
        r = self.doc()
        self.assertIn(self.STALE % self.shown(data), r.stdout)
        self.assertEqual(r.returncode, 0)

    def test_kit_data_checksum_ignores_file_modes_and_the_copy(self):
        self.good()
        plugin = self.plugin_copy()
        aw, ad = str(plugin / "bin" / "ack-wrappers"), str(plugin / "bin" / "ack-doctor")
        self.assertEqual(self.run_cmd("bash", aw, "install", "kimi", "--dir", str(self.fakebin)).returncode, 0)
        (plugin / "share" / "VERSION").chmod(0o600)
        (self.home / ".local" / "share" / "agent-construction-kit" / "VERSION").write_text("edited\n")
        self.assertIn("kit-data\tok\t", self.run_cmd("bash", ad).stdout)

    def test_kit_data_is_warn_when_the_starter_or_the_bundle_changed_after_install(self):
        self.good()
        for rel, comment in (("bootstrap/getty-bun.sh", "\n# changed\n"), ("dist/ack.js", "\n// changed\n")):
            with self.subTest(rel):
                plugin = self.plugin_copy()
                aw, ad = str(plugin / "bin" / "ack-wrappers"), str(plugin / "bin" / "ack-doctor")
                data = self.home / ".local" / "share" / "agent-construction-kit"
                self.assertEqual(self.run_cmd("bash", aw, "install", "kimi", "--dir", str(self.fakebin)).returncode, 0)
                self.assertIn("kit-data\tok\tup to date", self.run_cmd("bash", ad).stdout)
                with open(str(plugin / rel), "a") as f:
                    f.write(comment)
                self.assertIn(self.STALE % self.shown(data), self.run_cmd("bash", ad).stdout)
                self.assertEqual(self.run_cmd("bash", aw, "install", "kimi", "--dir", str(self.fakebin)).returncode, 0)
                self.assertIn("kit-data\tok\tup to date", self.run_cmd("bash", ad).stdout)
                shutil.rmtree(str(plugin))
                shutil.rmtree(str(data))

    def test_kit_data_not_installed_is_info_and_not_created(self):
        self.good()
        r = self.doc()
        self.assertIn("kit-data\tinfo\t", r.stdout)
        self.assertFalse((self.home / ".local").exists())
        self.assertFalse((self.home / ".config").exists())

    def test_wrappers_are_listed(self):
        self.good()
        r = self.run_cmd("bash", AW, "install", "minimax", "--dir", str(self.fakebin))
        self.assertEqual(r.returncode, 0, r.stderr)
        self.fake("claude_with_kimi", "#!/bin/sh\necho mine\n")
        out = self.doc().stdout
        self.assertIn("wrapper:minimax\tok\t", out)
        self.assertIn("claude_with_minimax", out)
        self.assertIn("wrapper:kimi\tinfo\t", out)
        self.assertNotIn("wrapper:ollama", out)
        self.assertIn("wrapper-dir\tok\t", out)

    def test_a_setup_starter_is_warn_and_install_replaces_it(self):
        # SETUP-PROVIDER.md has the AI write claude_with_<name> before the kit is there; doctor
        # names it, so /agent-machine installs the kit's (mutation: drop the doctor line)
        self.good()
        self.fake("claude_with_zai", "#!/usr/bin/env bash\n# agent-construction-kit setup-provider v1 provider=zai\nexec claude \"$@\"\n")
        out = self.doc().stdout
        self.assertIn("wrapper:zai\twarn\t", out)
        self.assertIn("claude_with_zai (the starter from the setup guide; ack-wrappers install replaces it)", out)
        self.assertNotIn("wrapper:zai\tinfo", out)

    def test_wrapper_dir_off_path_is_warn(self):
        self.good()
        out = self.doc().stdout
        self.assertIn("wrapper-dir\twarn\t", out)
        self.assertIn("is not on PATH; the setup can add it to PATH\n", out)

    def test_optional_tools(self):
        self.good()
        self.fake("karr", "#!/bin/sh\n")
        out = self.doc().stdout
        self.assertIn("tool:karr\tok\t", out)
        self.assertIn("tool:claude-code-proxy\tinfo\t", out)
        self.assertIn("tool:uvx\tinfo\tneeded only for the MiniMax MCP server\n", out)

    def test_proxy_binary_outside_path_is_found(self):
        self.good()
        b = self.home / ".local" / "bin" / "claude-code-proxy"
        b.parent.mkdir(parents=True)
        b.write_text("#!/bin/sh\n")
        b.chmod(0o755)
        out = self.doc().stdout
        self.assertIn("tool:claude-code-proxy\tok\t%s (not on PATH)\n" % self.shown(b), out)

    def test_proxy_binary_on_path_has_no_suffix(self):
        self.good()
        self.fake("claude-code-proxy", "#!/bin/sh\n")
        out = self.doc().stdout
        self.assertIn("tool:claude-code-proxy\tok\t%s\n" % self.shown(self.fakebin / "claude-code-proxy"), out)

    def test_proxy_bin_variable_decides(self):
        self.good()
        self.fake("claude-code-proxy", "#!/bin/sh\n")
        out = self.doc(env={"ACK_PROXY_BIN": "/nonexistent/claude-code-proxy"}).stdout
        self.assertIn("tool:claude-code-proxy\tinfo\tnot installed (optional)\n", out)

    def test_platform_line_is_first(self):
        self.good()
        r = self.doc()
        first = r.stdout.splitlines()[0].split("\t")
        self.assertEqual(first[:2], ["platform", "ok"])

    def test_platform_names(self):
        self.good()
        # the Windows branch calls cygpath; it runs for real on Windows CI
        for uname, want in (("Linux", "linux"), ("Darwin", "macos")):
            r = self.doc(env={"ACK_UNAME": uname})
            self.assertTrue(r.stdout.startswith("platform\tok\t%s " % want), r.stdout)

    def test_every_line_has_three_tab_separated_columns(self):
        self.good()
        for l in self.doc().stdout.splitlines():
            cols = l.split("\t")
            self.assertEqual(len(cols), 3, l)
            self.assertIn(cols[1], ("ok", "missing", "warn", "info"), l)


class RuntimeTest(Sandbox):
    """skilletor, the plugin's command: ok with a version, warn when --version does not
    answer, missing (and exit 1) when absent. The shared sandbox puts a fake in fakebin; a
    test that wants it absent removes it."""

    NAMES = ("skilletor",)

    def setUp(self):
        super().setUp()
        self.fake("claude", FAKE_CLAUDE)
        # everything else is in order, so the exit code speaks of the command only
        self.write("plugins.txt", good_plugins())
        self.write("marketplaces.txt", "Configured marketplaces:\n\n  \u276f getty\n"
                   "    Source: GitHub (x/getty)\n\n")

    def line(self, r, name):
        hits = [l.split("\t") for l in r.stdout.splitlines() if l.startswith(name + "\t")]
        self.assertEqual(len(hits), 1, r.stdout)
        return hits[0]

    def doc(self, env=None):
        return self.run_cmd("bash", AD, env=env)

    def test_the_command_is_ok_with_its_version(self):
        r = self.doc()
        s = self.line(r, "runtime:skilletor")
        self.assertEqual(s[1], "ok")
        self.assertIn("skilletor 1.2.3", s[2])
        self.assertNotIn("runtime:briefing", r.stdout)

    def test_the_old_node_and_python_lines_are_gone(self):
        r = self.doc()
        self.assertNotIn("runtime:node", r.stdout)
        self.assertNotIn("runtime:python", r.stdout)

    def test_a_version_on_a_crlf_line_is_read_without_the_cr(self):
        self.fake("skilletor", "#!/bin/sh\nprintf 'skilletor 5.5.5\\r\\n'\n")
        row = self.line(self.doc(), "runtime:skilletor")
        self.assertEqual(row[1], "ok")
        self.assertNotIn("\r", row[2])
        self.assertIn("skilletor 5.5.5", row[2])

    def test_a_command_that_does_not_answer_version_is_a_warning(self):
        r = self.doc(env={"FAKE_SKILLETOR_VERSION_EXIT": "3"})
        row = self.line(r, "runtime:skilletor")
        self.assertEqual(row[1], "warn", r.stdout)
        self.assertIn("--version", row[2])
        self.assertIn("skilletor: cannot start (fake failure)", row[2])   # first stderr line
        self.assertNotIn("second stderr line", row[2])
        self.assertIn("claude plugin update skilletor@getty", row[2])
        # a warning does not turn the exit code
        self.assertEqual(r.returncode, self.doc().returncode)

    def test_a_command_that_answers_with_nothing_is_a_warning(self):
        self.fake("skilletor", "#!/bin/sh\nexit 0\n")
        self.assertEqual(self.line(self.doc(), "runtime:skilletor")[1], "warn")

    def test_the_warn_text_ends_with_the_reload_advice(self):
        row = self.line(self.doc(env={"FAKE_SKILLETOR_VERSION_EXIT": "3"}), "runtime:skilletor")
        self.assertTrue(row[2].endswith("claude plugin update skilletor@getty, then run /reload-plugins."),
                        row[2])

    def test_a_failure_that_names_a_missing_program_says_to_install_it(self):
        err = "skilletor: Node.js is required but was not found on PATH"
        self.fake("skilletor", "#!/bin/sh\necho '%s' >&2\necho 'second stderr line' >&2\nexit 127\n" % err)
        r = self.doc()
        row = self.line(r, "runtime:skilletor")
        self.assertEqual(row[1], "warn", r.stdout)       # still a warning, exit code unchanged
        self.assertIn(err, row[2])                         # the error text stays
        self.assertNotIn("second stderr line", row[2])
        self.assertIn("Install Node.js and run this again", row[2])
        self.assertNotIn("claude plugin update", row[2])
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_project_or_local_scoped_only_enabled_plugin_is_not_taken_for_enabled_here(self):
        self.assertEqual(self.doc().returncode, 0, "the baseline must be green")
        for scope in ("project", "local"):
            with self.subTest(scope=scope):
                self.write("plugins.txt", plugin_blocks(("skilletor@getty", scope, "enabled")))
                (self.fakebin / "skilletor").unlink()
                r = self.doc()
                row = self.line(r, "runtime:skilletor")
                self.assertEqual(row[1], "missing", r.stdout)
                self.assertIn("enabled only in a project scope", row[2])
                self.assertIn("claude plugin enable skilletor", row[2])
                self.assertIn("user scope", row[2])
                self.assertIn("this project", row[2])
                self.assertNotIn("claude plugin update", row[2])
                self.assertEqual(r.returncode, 1, r.stdout)
                # the plugin line stays ok (a plugin enabled somewhere counts) but says where
                pl = self.line(r, "plugin:skilletor")
                self.assertEqual(pl[1], "ok", r.stdout)
                self.assertIn("project", pl[2])
                shutil.copy(str(FAKE_SKILLETOR), str(self.fakebin / "skilletor"))
                (self.fakebin / "skilletor").chmod(0o755)

    def test_a_user_scoped_enabled_plugin_keeps_the_update_advice_next_to_a_project_one(self):
        (self.fakebin / "skilletor").unlink()
        self.write("plugins.txt", plugin_blocks(
            ("skilletor@getty", "project", "enabled"), ("skilletor@getty", "user", "enabled")))
        row = self.line(self.doc(), "runtime:skilletor")
        self.assertIn("is installed and enabled but its command was not found", row[2])
        self.assertIn("claude plugin update skilletor@getty", row[2])
        self.assertNotIn("project scope", row[2])

    # the advice of a command that is not on PATH follows the state of its plugin
    ABSENT = {
        "enabled": ("is installed and enabled but its command was not found on PATH",
                    "claude plugin update %s@getty", ("claude plugin install", "claude plugin enable")),
        "disabled": ("is installed but disabled", "claude plugin enable %s",
                     ("claude plugin install", "claude plugin update")),
        "absent": ("is not installed", "claude plugin install %s@getty",
                   ("claude plugin enable", "claude plugin update")),
        "unknown": ("was not found on PATH", "claude plugin update %s@getty (or claude plugin install %s@getty)",
                    ("claude plugin enable",)),
    }

    def plugin_state(self, name, state):
        entries = []
        if state in ("enabled", "disabled"):
            entries.append((name + "@getty", "user", state))
        # superpowers stays installed: the exit code is the plugin's under test alone
        self.write("plugins.txt", plugin_blocks(*entries, (SP, "user", "enabled")))
        if state == "unknown":
            self.write("claude-fails", "")     # the plugin list cannot be asked

    @unittest.skipIf(os.name == "nt", "the Windows host keeps its own PATH, which may hold the plugins")
    def test_an_absent_command_is_missing_and_the_advice_follows_the_plugin_state(self):
        self.assertEqual(self.doc().returncode, 0, "the baseline must be green")
        name = "skilletor"
        for state, (why, how, never) in self.ABSENT.items():
            with self.subTest(name=name, state=state):
                self.plugin_state(name, state)
                (self.fakebin / name).unlink()
                r = self.doc()
                row = self.line(r, "runtime:" + name)
                self.assertEqual(row[1], "missing", r.stdout)
                self.assertIn("%s %s" % (name, why), row[2])
                self.assertIn("agent team", row[2])
                self.assertIn(how.replace("%s", name), row[2])
                for other_advice in never:
                    self.assertNotIn(other_advice, row[2])
                self.assertTrue(row[2].endswith(", then run /reload-plugins."), row[2])
                # missing is what turns the exit code
                self.assertEqual(r.returncode, 1, r.stdout)
                shutil.copy(str(FAKE_SKILLETOR), str(self.fakebin / name))
                (self.fakebin / name).chmod(0o755)
                (self.home / "claude-fails").unlink(missing_ok=True)
                self.write("plugins.txt", good_plugins())


@unittest.skipUnless(sys.platform.startswith("linux"), "the schedule is read from systemd's unit files: Linux only")
class UpgradeLineTest(Sandbox):
    """The `upgrade` line (c105, c110): ok, info or warn; never missing, never in the exit code."""

    def setUp(self):
        super().setUp()
        self.fake("claude", FAKE_CLAUDE)
        # everything else is in order, so the exit code speaks of the line only
        self.write("plugins.txt", good_plugins())
        self.write("marketplaces.txt", "Configured marketplaces:\n\n  \u276f getty\n"
                   "    Source: GitHub (x/getty)\n\n")
        self.units = self.home / ".config" / "systemd" / "user"
        # recording fakes: on Linux the doctor reads the unit files and never asks a manager
        # (a slow call). A call lands in "<name>.calls".
        for tool in ("systemctl", "launchctl"):
            self.fake(tool, '#!/usr/bin/env bash\nprintf \'%%s\\n\' "$*" >> "$HOME/%s.calls"\nexit 1\n' % tool)

    def doc(self):
        return self.run_cmd("bash", AD)

    def row(self, r):
        hits = [l.split("\t") for l in r.stdout.splitlines() if l.startswith("upgrade\t")]
        self.assertEqual(len(hits), 1, r.stdout + r.stderr)
        self.assertEqual(len(hits[0]), 3, hits[0])
        return hits[0]

    def schedule(self, hours_ago=None):
        self.units.mkdir(parents=True, exist_ok=True)
        files = (self.units / "getty-bun-upgrade.service", self.units / "getty-bun-upgrade.timer")
        files[0].write_text("[Service]\nExecStart=/bin/sh x run dist/upgrade.js\n")
        files[1].write_text("[Timer]\nOnCalendar=*-*-* 04:00:00\n")
        if hours_ago is not None:  # the set-up time the doctor reads is the files' mtime
            then = time.time() - hours_ago * 3600
            for f in files:
                os.utime(str(f), (then, then))

    def last_run(self, *steps, result="ok", hours_ago=1):
        when = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=hours_ago)
        stamp = when.strftime("%Y-%m-%dT%H:%M:%S.000Z")
        self.log.parent.mkdir(parents=True, exist_ok=True)
        self.log.write_text("%s\n%s\nupgrade: %s\n" % (stamp, "\n".join(steps), result))
        return stamp[:10]

    def test_no_schedule_is_info_that_does_not_turn_the_exit_code(self):
        baseline = self.doc()
        row = self.row(baseline)
        self.assertEqual(row[1], "info", baseline.stdout)
        self.assertIn("ack-machine upgrade --schedule", row[2])
        self.assertEqual(baseline.returncode, 0, baseline.stdout)

    def test_the_doctor_never_calls_systemctl_or_launchctl_on_linux(self):
        # without a schedule (where a probe would ask the manager), then with one
        self.assertEqual(self.row(self.doc())[1], "info")
        self.schedule()
        self.last_run("ok      claude auth - x")
        self.assertEqual(self.row(self.doc())[1], "ok")
        for tool in ("systemctl", "launchctl"):
            called = self.home / (tool + ".calls")
            self.assertFalse(called.exists(), "the doctor called %s: %s" % (tool, called.read_text() if called.exists() else ""))

    def test_no_schedule_stays_info_whatever_the_log_says(self):
        # a run by hand that failed, warned or is ancient is no reason to warn: no schedule is the user's no
        cases = {
            "failed": lambda: self.last_run("failed  claude update - network unreachable", result="FAILED"),
            "warned": lambda: self.last_run("warn    claude auth - login expires 2026-12-10; run: claude auth login",
                                            result="ok with warnings"),
            "500 hours old": lambda: self.last_run("ok      claude auth - x", hours_ago=500),
        }
        for name, setup in cases.items():
            with self.subTest(name):
                day = setup()
                r = self.doc()
                row = self.row(r)
                self.assertEqual(row[1], "info", r.stdout)
                self.assertIn("ack-machine upgrade --schedule", row[2])
                self.assertIn(day, row[2])  # the result still shows in the detail
                self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_schedule_set_up_over_48_hours_ago_that_never_ran_is_a_warning(self):
        # also the unit files a failed `systemctl enable` left behind (c106)
        self.schedule(hours_ago=72)
        r = self.doc()
        row = self.row(r)
        self.assertEqual(row[1], "warn", r.stdout)
        self.assertIn("48 hours", row[2])
        self.assertIn("ack-machine upgrade --status", row[2])
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_schedule_set_up_a_day_ago_that_never_ran_is_ok(self):
        self.schedule(hours_ago=24)
        self.assertEqual(self.row(self.doc())[1], "ok")

    def test_a_failed_run_is_read_under_a_getty_home_with_a_blank(self):
        # the log below a GETTY_HOME with a space is found: a blank path read as two would give `ok`
        spaced = self.root / "get ty"
        spaced.mkdir()
        os.symlink(str(self.getty / "runtimes"), str(spaced / "runtimes"))
        self.env["GETTY_HOME"] = str(spaced)
        self.log = spaced / "logs" / "upgrade.log"
        self.schedule()
        day = self.last_run("failed  claude update - network unreachable", result="FAILED")
        row = self.row(self.doc())
        self.assertEqual(row[1], "warn", row)
        self.assertIn(day, row[2])
        self.assertIn("claude update", row[2])

    def test_a_schedule_without_a_run_yet_is_ok(self):
        self.schedule()
        row = self.row(self.doc())
        self.assertEqual(row[1], "ok", row)

    def test_a_schedule_and_a_recent_good_run_is_ok_with_its_date(self):
        self.schedule()
        day = self.last_run("ok      claude auth - logged in until 2099-01-01", hours_ago=2)
        row = self.row(self.doc())
        self.assertEqual(row[1], "ok", row)
        self.assertIn(day, row[2])

    def test_a_run_with_warnings_is_a_warning_with_the_login_text(self):
        self.schedule()
        day = self.last_run("warn    claude auth - login expires 2026-12-10; run: claude auth login",
                            "ok      claude update - up to date", result="ok with warnings")
        r = self.doc()
        row = self.row(r)
        self.assertEqual(row[1], "warn", row)
        self.assertIn(day, row[2])
        self.assertIn("claude auth", row[2])
        self.assertIn("login expires 2026-12-10", row[2])
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_failed_run_is_a_warning_with_the_failed_step(self):
        self.schedule()
        day = self.last_run("ok      claude auth - logged in until 2099-01-01",
                            "failed  claude update - network unreachable", result="FAILED")
        r = self.doc()
        row = self.row(r)
        self.assertEqual(row[1], "warn", row)
        self.assertIn(day, row[2])
        self.assertIn("claude update", row[2])
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_good_run_older_than_48_hours_is_a_warning(self):
        self.schedule()
        self.last_run("ok      claude auth - logged in until 2099-01-01", hours_ago=72)
        self.assertEqual(self.row(self.doc())[1], "warn")

    def test_a_good_run_a_day_old_is_still_ok(self):
        self.schedule()
        self.last_run("ok      claude auth - logged in until 2099-01-01", hours_ago=24)
        self.assertEqual(self.row(self.doc())[1], "ok")

    def test_it_is_never_missing_and_never_the_exit_code(self):
        good = self.doc().returncode
        cases = {
            "nothing": lambda: None,
            "stale schedule": lambda: self.schedule(hours_ago=72),
            "failed run": lambda: (self.schedule(), self.last_run("failed  claude update - x", result="FAILED")),
            "old run": lambda: self.last_run("ok      claude auth - x", hours_ago=500),
        }
        for name, setup in cases.items():
            with self.subTest(name):
                setup()
                r = self.doc()
                self.assertIn(self.row(r)[1], ("ok", "info", "warn"), r.stdout)
                self.assertEqual(r.returncode, good, r.stdout)


if __name__ == "__main__":
    unittest.main()
