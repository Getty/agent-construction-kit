"""ack-machine upgrade (c105): the daily update and its schedule, end to end through
bin/ack-machine on Linux. Everything runs in a sandbox: HOME and GETTY_HOME inside it, and
fakes for systemctl, loginctl, claude and skilletor that record their arguments, so no unit
is ever installed for real. The doctor's `upgrade` line is in test_doctor.py."""
import os
import shlex
import subprocess
import sys
import unittest

from helpers import ROOT, Sandbox, sandbox_env

AM = str(ROOT / "bin" / "ack-machine")

LINUX = sys.platform.startswith("linux")
SKIP = "the schedule is systemd's here: Linux only (macOS and Windows plans: Bun tests)"

FAKE_SYSTEMCTL = """#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$HOME/systemctl.calls"
if [ "$*" = "--user show-environment" ]; then
  [ -f "$HOME/no-systemd" ] && { echo "Failed to connect to bus: No medium found" >&2; exit 1; }
  echo "HOME=$HOME"
fi
case "$*" in
  "--user enable "*) [ -f "$HOME/enable-fails" ] && { echo "Failed to enable unit" >&2; exit 1; } ;;
esac
exit 0
"""

FAKE_LOGINCTL = """#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$HOME/loginctl.calls"
case "$1" in
  show-user) echo "Linger=$(cat "$HOME/linger" 2>/dev/null || echo no)" ;;
esac
exit 0
"""

FAKE_CLAUDE = """#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$HOME/claude.calls"
case "$*" in
  "--version") echo "2.1.0 (Claude Code)" ;;
  "auth status --json") cat "$HOME/auth.json" ;;
  "update") echo "Claude Code is up to date" ;;
  "plugin marketplace update") echo "Marketplaces updated" ;;
  "plugin list --json") cat "$HOME/plugins.json" ;;
  "plugin update "*) echo "Updated" ;;
esac
exit 0
"""

FAKE_SKILLETOR = """#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$HOME/skilletor.calls"
case "$1" in
  --version) echo "skilletor 1.2.3" ;;
  sync) echo "synced" ;;
esac
exit 0
"""

AUTH_OK = '{"loggedIn":true,"authMethod":"claude.ai","loginExpiresAt":"2099-01-01T00:00:00Z"}'
AUTH_OUT = '{"loggedIn":false,"authMethod":"none"}'

# The four files of the stable copy, in the plugin root and under GETTY_HOME/ack-upgrade.
COPY_FILES = ("bootstrap/getty-bun.sh", "bootstrap/getty-bun.ps1", "bootstrap/getty-bun.cmd",
              "dist/upgrade.js")


def block(stamp, *steps, result="ok"):
    """One block of upgrade.log: the timestamp line, the step lines, the last line."""
    return "%s\n%s\nupgrade: %s\n" % (stamp, "\n".join(steps), result)


OK_STEP = "ok      claude auth - logged in until 2099-01-01"


@unittest.skipUnless(LINUX, SKIP)
class UpgradeTestBase(Sandbox):
    def setUp(self):
        super().setUp()
        self.fake("systemctl", FAKE_SYSTEMCTL)
        self.fake("loginctl", FAKE_LOGINCTL)
        self.fake("claude", FAKE_CLAUDE)
        self.fake("skilletor", FAKE_SKILLETOR)
        self.write("auth.json", AUTH_OK)
        self.plugin_root = self.root / "installed-kit"
        self.install_plugin(COPY_FILES)
        # as inside a Claude session: the versioned plugin cache is on PATH
        self.cache_bin = self.home / ".claude" / "plugins" / "cache" / "getty" / "ack" / "1.0.0" / "bin"
        self.env["PATH"] = "%s:%s" % (self.cache_bin, self.env["PATH"])
        self.units = self.home / ".config" / "systemd" / "user"
        self.starter = self.stable / "bootstrap" / "getty-bun.sh"

    def install_plugin(self, files):
        """The folder `claude plugin list --json` names as the kit's installPath, holding
        `files` (content says which copy it is)."""
        for rel in files:
            p = self.plugin_root / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("# installed copy: %s\n" % rel)
        entries = ('{"id":"agent-construction-kit@getty","version":"2.0.0","scope":"user",'
                   '"enabled":true,"installPath":"%s"}' % self.plugin_root)
        self.write("plugins.json", "[%s]" % entries)

    def up(self, *args, env=None):
        return self.run_cmd("bash", AM, "upgrade", *args, env=env)

    def tsv(self, r, name):
        """The tab separated lines of stdout that start with name, split."""
        return [l.split("\t") for l in r.stdout.splitlines() if l.split("\t")[0] == name]

    def one(self, r, name):
        hits = self.tsv(r, name)
        self.assertEqual(len(hits), 1, "%s: want one line, stdout:\n%s\nstderr:\n%s" % (name, r.stdout, r.stderr))
        return hits[0]

    def calls(self, name):
        p = self.home / (name + ".calls")
        return p.read_text().splitlines() if p.exists() else []

    def write_units(self, time="04:00"):
        self.units.mkdir(parents=True, exist_ok=True)
        (self.units / "getty-bun-upgrade.service").write_text(
            "[Service]\nType=oneshot\nExecStart=/bin/sh %s run dist/upgrade.js\n" % self.starter)
        (self.units / "getty-bun-upgrade.timer").write_text(
            "[Timer]\nOnCalendar=*-*-* %s:00\nPersistent=true\n" % time)

    def write_log(self, text):
        self.log.parent.mkdir(parents=True, exist_ok=True)
        self.log.write_text(text)


class ScheduleTest(UpgradeTestBase):
    def test_schedule_prints_copy_schedule_runs_and_log_lines(self):
        r = self.up("--schedule=05:30")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "copy"), ["copy", "written", str(self.stable)])
        self.assertEqual(self.one(r, "schedule"), ["schedule", "installed", "systemd", "05:30"])
        self.assertEqual(self.one(r, "runs"),
                         ["runs", "/bin/sh %s run dist/upgrade.js" % self.starter])
        self.assertEqual(self.one(r, "log"), ["log", str(self.log)])

    def test_the_default_time_is_four_in_the_morning(self):
        r = self.up("--schedule")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "schedule"), ["schedule", "installed", "systemd", "04:00"])
        self.assertIn("OnCalendar=*-*-* 04:00:00", (self.units / "getty-bun-upgrade.timer").read_text())

    def test_the_unit_files_hold_the_time_and_the_stable_starter(self):
        self.assertEqual(self.up("--schedule=05:30").returncode, 0)
        timer = (self.units / "getty-bun-upgrade.timer").read_text()
        service = (self.units / "getty-bun-upgrade.service").read_text()
        self.assertIn("OnCalendar=*-*-* 05:30:00", timer)
        exec_lines = [l for l in service.splitlines() if l.startswith("ExecStart=")]
        self.assertEqual(len(exec_lines), 1, service)
        self.assertEqual(exec_lines[0], "ExecStart=/bin/sh %s run dist/upgrade.js" % self.starter)

    def test_no_plugins_goes_into_the_scheduled_command(self):
        r = self.up("--no-plugins", "--schedule")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(self.one(r, "runs")[1].endswith("run dist/upgrade.js --no-plugins"), r.stdout)
        service = (self.units / "getty-bun-upgrade.service").read_text()
        self.assertIn("run dist/upgrade.js --no-plugins", service)

    def test_the_schedule_points_nowhere_the_next_plugin_update_or_bun_bump_breaks(self):
        r = self.up("--schedule")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        service = (self.units / "getty-bun-upgrade.service").read_text()
        # the plugin cache is on this run's PATH, so the PATH filter is what is tested here
        for name, text in (("ExecStart/Environment", service), ("runs line", self.one(r, "runs")[1])):
            self.assertNotIn("plugins/cache", text, name)
            self.assertNotIn(str(ROOT), text, name)
            self.assertNotIn("runtimes/bun", text, name)
            self.assertNotIn(str(self.plugin_root), text, name)
        for line in service.splitlines():
            if line.startswith(("ExecStart=", "Environment=")):
                self.assertNotIn("plugins/cache", line)
                self.assertNotIn("runtimes/bun", line)
        self.assertIn("ExecStart=/bin/sh %s" % (self.getty / "ack-upgrade"), service)

    def test_the_stable_folder_holds_the_four_files_of_the_running_plugin(self):
        self.assertEqual(self.up("--schedule").returncode, 0)
        for rel in COPY_FILES:
            src, dst = ROOT / rel, self.stable / rel
            self.assertTrue(dst.is_file(), "missing in the stable copy: %s" % rel)
            self.assertEqual(dst.read_bytes(), src.read_bytes(), rel)

    def test_systemctl_reloads_and_enables_the_timer_now(self):
        self.assertEqual(self.up("--schedule").returncode, 0)
        calls = self.calls("systemctl")
        self.assertIn("--user daemon-reload", calls)
        self.assertIn("--user enable --now getty-bun-upgrade.timer", calls)
        self.assertLess(calls.index("--user daemon-reload"),
                        calls.index("--user enable --now getty-bun-upgrade.timer"))

    def test_a_failed_enable_leaves_no_schedule_files_and_status_says_no(self):
        self.write("enable-fails", "")
        r = self.up("--schedule")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("--user enable --now getty-bun-upgrade.timer", self.calls("systemctl"))
        self.assertEqual(self.tsv(r, "schedule"), [], r.stdout)
        self.assertFalse((self.units / "getty-bun-upgrade.timer").exists())
        self.assertFalse((self.units / "getty-bun-upgrade.service").exists())
        status = self.up("--status")
        self.assertEqual(status.returncode, 0, status.stdout + status.stderr)
        self.assertEqual(self.one(status, "schedule")[1], "no", status.stdout)

    def test_a_failed_enable_puts_back_the_files_of_a_schedule_that_was_there_before(self):
        self.assertEqual(self.up("--schedule").returncode, 0)
        files = [self.units / ("getty-bun-upgrade." + ext) for ext in ("timer", "service")]
        before = [f.read_bytes() for f in files]
        self.write("enable-fails", "")
        r = self.up("--schedule=06:00")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual([f.read_bytes() for f in files], before, "the old time is back")
        self.assertEqual(self.one(self.up("--status"), "schedule")[1], "yes")

    def test_without_linger_the_hint_names_the_command_and_never_runs_it(self):
        self.write("linger", "no")
        r = self.up("--schedule")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertIn("loginctl enable-linger", r.stderr)
        self.assertEqual([c for c in self.calls("loginctl") if "enable-linger" in c], [])

    def test_with_linger_there_is_no_hint(self):
        self.write("linger", "yes")
        r = self.up("--schedule")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("enable-linger", r.stderr)

    def test_a_bad_time_is_a_usage_error_and_changes_nothing(self):
        for arg in ("--schedule=25:00", "--schedule=4:00", "--schedule=ab:cd", "--schedule="):
            with self.subTest(arg=arg):
                r = self.up(arg)
                self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
                self.assertNotIn("unknown subcommand", r.stderr)
                self.assertIn("HH:MM", r.stderr, "the usage error says what the time must look like")
                self.assertFalse(self.units.exists(), "no unit file for a bad time")
                self.assertFalse(self.stable.exists())

    def test_no_systemd_is_no_method_with_a_command_for_by_hand(self):
        self.write("no-systemd", "")
        r = self.up("--schedule")
        self.assertEqual(r.returncode, 3, r.stdout + r.stderr)
        row = self.one(r, "schedule")
        self.assertEqual(row[:2], ["schedule", "no-method"])
        self.assertTrue(row[2].strip(), "a reason")
        manual = self.one(r, "manual")
        self.assertEqual(manual[1], "/bin/sh %s run dist/upgrade.js" % self.starter)
        self.assertFalse((self.units / "getty-bun-upgrade.timer").exists())
        self.assertFalse((self.units / "getty-bun-upgrade.service").exists())
        self.assertEqual([c for c in self.calls("systemctl") if "enable" in c], [])
        # the command for a run by hand has to exist
        self.assertTrue(self.starter.is_file())
        self.assertTrue((self.stable / "dist" / "upgrade.js").is_file())

    def test_remove_and_status_take_no_other_option(self):
        for argv in (("--status", "--remove"), ("--status", "--schedule"), ("--status", "--no-plugins"),
                     ("--remove", "--schedule"), ("--remove", "--no-plugins")):
            with self.subTest(argv=argv):
                r = self.up(*argv)
                self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
                self.assertNotIn("unknown subcommand", r.stderr)
                self.assertIn(argv[0], r.stderr, "the usage error names the option")


class FromTheCopyTest(UpgradeTestBase):
    def test_schedule_run_from_the_stable_copy_does_not_say_the_copy_was_written(self):
        self.assertEqual(self.up("--schedule").returncode, 0)
        before = {rel: os.stat(str(self.stable / rel)).st_ino for rel in COPY_FILES}
        r = self.run_cmd("sh", str(self.starter), "run", "dist/upgrade.js", "--schedule=06:00")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "schedule"), ["schedule", "installed", "systemd", "06:00"])
        # nothing was written: the files are the same ones
        self.assertEqual({rel: os.stat(str(self.stable / rel)).st_ino for rel in COPY_FILES}, before)
        self.assertNotIn(["copy", "written", str(self.stable)], self.tsv(r, "copy"), r.stdout)
        kept = self.one(r, "copy")
        self.assertEqual(kept[:2], ["copy", "kept"], r.stdout)
        self.assertTrue(kept[2].startswith(str(self.stable)), r.stdout)


class BlankGettyHomeTest(UpgradeTestBase):
    def test_a_blank_in_getty_home_keeps_the_starter_one_argument(self):
        getty = self.root / "getty home"
        getty.mkdir()
        os.symlink(str(self.getty / "runtimes"), str(getty / "runtimes"))
        env = {"GETTY_HOME": str(getty)}
        starter = str(getty / "ack-upgrade" / "bootstrap" / "getty-bun.sh")
        want = ["/bin/sh", starter, "run", "dist/upgrade.js"]
        r = self.up("--schedule", env=env)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(shlex.split(self.one(r, "runs")[1]), want)
        service = (self.units / "getty-bun-upgrade.service").read_text()
        execs = [l[len("ExecStart="):] for l in service.splitlines() if l.startswith("ExecStart=")]
        self.assertEqual([shlex.split(e) for e in execs], [want], service)
        # and the command runs as written
        run = self.run_cmd(*shlex.split(execs[0]), env=env)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
        self.assertIn("upgrade: ok", (getty / "logs" / "upgrade.log").read_text())


class RemoveTest(UpgradeTestBase):
    def test_remove_takes_units_and_stable_copy_away_and_keeps_the_log(self):
        self.assertEqual(self.up("--schedule").returncode, 0)
        self.write_log(block("2026-12-01T04:00:00.000Z", OK_STEP))
        r = self.up("--remove")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "schedule"), ["schedule", "removed", "systemd"])
        self.assertEqual(self.one(r, "copy"), ["copy", "removed", str(self.stable)])
        self.assertFalse((self.units / "getty-bun-upgrade.timer").exists())
        self.assertFalse((self.units / "getty-bun-upgrade.service").exists())
        self.assertFalse(self.stable.exists())
        self.assertTrue(self.log.is_file())
        self.assertIn("disable --now getty-bun-upgrade.timer", " ".join(self.calls("systemctl")))

    def test_a_second_remove_finds_nothing_and_still_exits_0(self):
        self.assertEqual(self.up("--schedule").returncode, 0)
        self.assertEqual(self.up("--remove").returncode, 0)
        r = self.up("--remove")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "schedule"), ["schedule", "absent", "systemd"])
        self.assertEqual(self.one(r, "copy"), ["copy", "absent", str(self.stable)])

    def test_remove_with_nothing_ever_set_up_is_absent_not_an_error(self):
        r = self.up("--remove")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "schedule")[1], "absent")
        self.assertEqual(self.one(r, "copy")[1], "absent")


class StatusTest(UpgradeTestBase):
    def test_status_without_schedule_and_log(self):
        r = self.up("--status")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "schedule")[1], "no")
        last = self.one(r, "last-run")
        self.assertEqual(last[1:3], ["none", "-"], r.stdout)
        self.assertEqual(self.one(r, "log"), ["log", str(self.log)])

    def test_status_changes_nothing(self):
        self.up("--status")
        self.assertFalse(self.stable.exists())
        self.assertFalse(self.units.exists())
        self.assertFalse(self.log.exists())
        self.assertEqual(self.calls("claude"), [])
        self.assertEqual([c for c in self.calls("systemctl") if "enable" in c or "daemon" in c], [])

    def test_status_reads_the_schedule_from_the_unit_files(self):
        self.write_units("05:30")
        row = self.one(self.up("--status"), "schedule")
        self.assertEqual(row, ["schedule", "yes", "systemd", "05:30"])

    def test_status_says_no_method_where_there_is_no_systemd(self):
        self.write("no-systemd", "")
        r = self.up("--status")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.one(r, "schedule")[1], "no-method")

    def test_last_run_ok(self):
        self.write_units()
        self.write_log(block("2026-12-05T04:00:01.000Z", OK_STEP,
                             "ok      claude update - up to date"))
        last = self.one(self.up("--status"), "last-run")
        self.assertEqual(last[1], "ok")
        self.assertTrue(last[2].startswith("2026-12-05"), last)

    def test_last_run_ok_with_warnings_names_the_login_warning(self):
        self.write_units()
        self.write_log(block("2026-12-06T04:00:01.000Z",
                             "warn    claude auth - login expires 2026-12-10; run: claude auth login",
                             "ok      claude update - up to date", result="ok with warnings"))
        last = self.one(self.up("--status"), "last-run")
        self.assertEqual(last[1], "warn", last)
        self.assertTrue(last[2].startswith("2026-12-06"), last)
        self.assertIn("claude auth", last[3])
        self.assertIn("login expires 2026-12-10", last[3])
        self.assertNotIn("claude update", last[3])   # an ok step is no detail

    def test_last_run_failed_names_the_failed_step(self):
        self.write_units()
        self.write_log(block("2026-12-06T04:00:02.000Z", OK_STEP,
                             "failed  claude update - network unreachable",
                             "ok      skilletor sync - synced", result="FAILED"))
        last = self.one(self.up("--status"), "last-run")
        self.assertEqual(last[1], "failed", last)
        self.assertTrue(last[2].startswith("2026-12-06"), last)
        self.assertIn("claude update", last[3])
        self.assertNotIn("skilletor sync", last[3])

    def test_only_the_last_block_counts(self):
        self.write_units()
        failed = block("2026-12-03T04:00:00.000Z", "failed  claude update - boom", result="FAILED")
        ok = block("2026-12-04T04:00:00.000Z", OK_STEP)
        self.write_log(failed + ok)
        last = self.one(self.up("--status"), "last-run")
        self.assertEqual(last[1], "ok", last)
        self.assertTrue(last[2].startswith("2026-12-04"), last)
        self.write_log(ok + failed)
        last = self.one(self.up("--status"), "last-run")
        self.assertEqual(last[1], "failed", last)
        self.assertTrue(last[2].startswith("2026-12-03"), last)


class ScheduledRunTest(UpgradeTestBase):
    """The command the timer starts, as systemd starts it: no GETTY_HOME in its environment
    (a unit carries none), HOME the user's. Where the log and the refreshed copy go is then
    decided by the stable copy's own place, not by ~/.getty."""

    def start_like_systemd(self, command):
        env = dict(self.env)
        env.pop("GETTY_HOME")
        # the starter finds its Bun under HOME/.getty/runtimes when GETTY_HOME is unset; the
        # real runtimes are linked in, as Sandbox does for the custom one
        real = sandbox_env(self.home, self.fakebin)["GETTY_HOME"]
        os.makedirs(os.path.join(real, "runtimes"), exist_ok=True)
        (self.home / ".getty").mkdir()
        os.symlink(os.path.join(real, "runtimes"), str(self.home / ".getty" / "runtimes"))
        return subprocess.run(shlex.split(command), env=env, cwd=str(self.home), text=True,
                              stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE)

    def test_a_custom_getty_home_keeps_the_log_and_the_refreshed_copy_with_the_stable_copy(self):
        r = self.up("--schedule")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        command = self.one(r, "runs")[1]
        self.assertIn(str(self.getty), command)
        self.assertNotIn(str(self.home / ".getty"), command)
        run = self.start_like_systemd(command)
        self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
        # the log: under the custom GETTY_HOME, where --status looks for it
        self.assertTrue(self.log.is_file(), "no log in %s: %s%s" % (self.log, run.stdout, run.stderr))
        self.assertIn("upgrade: ok", self.log.read_text())
        status = self.up("--status")
        self.assertEqual(self.one(status, "last-run")[1], "ok", status.stdout)
        # the copy: refreshed in place from the installed plugin
        for rel in COPY_FILES:
            self.assertEqual((self.stable / rel).read_text(), "# installed copy: %s\n" % rel, rel)
        # and nothing of it below the HOME the unit gets
        self.assertFalse((self.home / ".getty" / "logs").exists(), "a log below ~/.getty")
        self.assertFalse((self.home / ".getty" / "ack-upgrade").exists(), "a copy below ~/.getty")


class RunTest(UpgradeTestBase):
    def stage_old_copy(self):
        for rel in COPY_FILES:
            p = self.stable / rel
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("# old copy: %s\n" % rel)

    def test_a_run_passes_the_core_output_through_and_logs_it(self):
        self.stage_old_copy()
        r = self.up()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        for want in ("ok      claude auth - logged in until 2099-01-01", "upgrade: ok"):
            self.assertIn(want, r.stdout.splitlines())
        self.assertTrue(self.log.is_file(), "the log goes under GETTY_HOME/logs")
        logged = self.log.read_text()
        self.assertIn("upgrade: ok", logged)
        self.assertIn("claude auth", logged)
        calls = self.calls("claude")
        self.assertIn("update", calls)
        self.assertIn("plugin update agent-construction-kit@getty --scope user", calls)
        self.assertIn("sync --scope user", self.calls("skilletor"))

    def test_a_run_ends_with_a_copy_line(self):
        self.stage_old_copy()
        r = self.up()
        self.assertEqual(self.one(r, "copy")[1], "refreshed", r.stdout)
        self.assertEqual(r.stdout.splitlines()[-1].split("\t")[0], "copy", "the copy line comes after the core's lines")

    def test_the_copy_is_refreshed_from_the_installed_plugin(self):
        self.stage_old_copy()
        self.assertEqual(self.up().returncode, 0)
        for rel in COPY_FILES:
            self.assertEqual((self.stable / rel).read_text(), "# installed copy: %s\n" % rel, rel)
        leftovers = [p.name for d in (self.stable, self.stable / "bootstrap", self.stable / "dist")
                     for p in d.iterdir() if p.is_file() and p.name not in
                     [os.path.basename(f) for f in COPY_FILES]]
        self.assertEqual(leftovers, [], "no temp file stays behind")

    def test_the_copy_comes_from_the_enabled_user_scope_entry_not_a_disabled_or_project_one(self):
        self.stage_old_copy()
        roots = {}
        entries = []
        for name, scope, enabled in (("disabled", "user", "false"), ("project", "project", "true"),
                                     ("wanted", "user", "true")):
            root = self.root / ("kit-" + name)
            roots[name] = root
            for rel in COPY_FILES:
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text("# %s kit: %s\n" % (name, rel))
            entries.append('{"id":"agent-construction-kit@getty","version":"2.0.0","scope":"%s",'
                           '"enabled":%s,"installPath":"%s"}' % (scope, enabled, root))
        self.write("plugins.json", "[%s]" % ",".join(entries))
        r = self.up()
        self.assertEqual(self.one(r, "copy")[1], "refreshed", r.stdout)
        for rel in COPY_FILES:
            self.assertEqual((self.stable / rel).read_text(), "# wanted kit: %s\n" % rel, rel)

    def test_an_older_kit_without_the_bundle_keeps_the_copy(self):
        self.stage_old_copy()
        self.install_plugin(COPY_FILES[:3])
        (self.plugin_root / "dist" / "upgrade.js").unlink()
        r = self.up()
        self.assertEqual(r.returncode, 0, "a failed refresh is never the exit code: " + r.stdout + r.stderr)
        row = self.one(r, "copy")
        self.assertEqual(row[1], "kept", r.stdout)
        self.assertTrue(row[2].strip(), "it says why")
        for rel in COPY_FILES:
            self.assertEqual((self.stable / rel).read_text(), "# old copy: %s\n" % rel, rel)

    def test_a_lapsed_login_is_a_warning_the_run_goes_on(self):
        self.stage_old_copy()
        self.write("auth.json", AUTH_OUT)
        r = self.up()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertTrue(any(l.startswith("warn    claude auth - not logged in") for l in r.stdout.splitlines()), r.stdout)
        self.assertIn("upgrade: ok with warnings", r.stdout.splitlines())
        self.assertIn("update", self.calls("claude"))

    def test_the_exit_code_is_the_cores(self):
        self.stage_old_copy()
        self.fake("claude", FAKE_CLAUDE.replace('"update") echo "Claude Code is up to date" ;;',
                                                '"update") echo "no network" >&2; exit 1 ;;'))
        r = self.up()
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn("upgrade: FAILED", r.stdout.splitlines())
        self.assertEqual(self.one(r, "copy")[0], "copy")


if __name__ == "__main__":
    unittest.main()
