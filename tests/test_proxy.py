import os
import time
import unittest

from fakeproxy import FakeProxy
from helpers import ROOT, Sandbox

CW = str(ROOT / "share" / "claude-with")
AP = str(ROOT / "bin" / "ack-proxy")
NT = os.name == "nt"

FAKE_PROXY = """#!/usr/bin/env bash
case "$1" in
  models) printf 'codex: gpt-5.6-sol,  gpt-5.6-terra , gpt-5.6-luna\\r\\nother: x, y\\n' ;;
  codex) [ -f "$HOME/auth-fails" ] && exit 1; exit 0 ;;
  serve) echo "$*" > "$HOME/serve-args"; echo "serve ran"; : > "$HOME/proxy-started" ;;
esac
exit 0
"""
FAKE_SYSTEMCTL = """#!/usr/bin/env bash
echo "$*" >> "$HOME/systemctl.log"
if [ -f "$HOME/fail-on" ]; then
  case " $* " in *" $(cat "$HOME/fail-on") "*) exit 1 ;; esac
fi
[ "$1 $2" = "--user start" ] && : > "$HOME/proxy-up"
exit 0
"""
UNIT = ".config/systemd/user/claude-code-proxy.service"


class ProxyTest(Sandbox):
    def setUp(self):
        super().setUp()
        self.env["ACK_UNAME"] = "Linux"
        self.fake("claude-code-proxy", FAKE_PROXY)
        # the commands probe the proxy over HTTP themselves: a listener of our own, on a port
        # of its own, so that nothing on the machine and no other run can be in the way
        self.listener = FakeProxy(self.home)
        self.addCleanup(self.listener.stop)
        self.port = self.listener.port
        self.env["ACK_OPENAI_PROXY_PORT"] = str(self.port)
        self.fake("systemctl", FAKE_SYSTEMCTL)

    def ap(self, *args, env=None):
        return self.run_cmd("bash", AP, *args, env=env)

    def cw(self, *args, env=None):
        return self.run_cmd("bash", CW, *args, env=env)

    def started(self):
        return (self.home / "proxy-started").exists()

    def systemctl_log(self):
        p = self.home / "systemctl.log"
        return p.read_text() if p.exists() else ""

    def test_models_lists_one_per_line(self):
        r = self.ap("models")
        self.assertEqual(r.stdout.splitlines(), ["gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna"])

    def test_check_slots_flags_the_unknown_model(self):
        r = self.ap("check-slots")
        self.assertEqual(r.returncode, 1, r.stderr)
        self.assertIn("FABLE_MODEL\tunknown\tgpt-6-astra", r.stdout)
        self.assertIn("OPUS_MODEL\tok\tgpt-5.6-sol", r.stdout)

    def test_launcher_starts_the_proxy_on_demand(self):
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(self.started())
        self.assertIn("ANTHROPIC_BASE_URL=http://127.0.0.1:%d" % self.port, r.stdout)

    def test_launcher_exits_5_without_the_binary(self):
        (self.fakebin / "claude-code-proxy").unlink()
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 5)
        self.assertIn("claude-code-proxy is not installed", r.stderr)
        self.assertNotIn("ARGV:", r.stdout)

    def test_reachable_proxy_is_not_started_again(self):
        self.write("proxy-started", "")
        (self.fakebin / "claude-code-proxy").unlink()
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("ARGV:", r.stdout)

    def test_existing_unit_is_started_via_systemctl(self):
        self.write(UNIT, "[Unit]\n")
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("--user start claude-code-proxy.service", self.systemctl_log())
        self.assertFalse(self.started())

    def test_failing_systemctl_start_falls_back_to_the_binary(self):
        self.write(UNIT, "[Unit]\n")
        self.write("fail-on", "start")
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(self.started())
        self.assertIn("could not start claude-code-proxy.service", r.stderr)
        self.assertNotIn("was started", r.stderr)

    def test_probe_ignores_http_proxy_variables(self):
        # a gateway that answers everything (502 pages included) must not be asked, or its
        # answer would count as the proxy's
        gateway = FakeProxy(self.home)
        self.addCleanup(gateway.stop)
        self.write("proxy-started", "")
        env = {"http_proxy": "http://127.0.0.1:%d" % gateway.port,
               "HTTP_PROXY": "http://127.0.0.1:%d" % gateway.port}
        rows = dict((l.split("\t")[0], l.split("\t")[1]) for l in self.ap("status", env=env).stdout.splitlines())
        self.assertEqual(rows["reachable"], "ok")
        self.assertEqual(gateway.paths, [])
        self.assertIn("/healthz", self.listener.paths)

    def test_start_is_detached_with_args_and_log(self):
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual((self.home / "serve-args").read_text().strip(),
                         "serve --no-monitor --port %d" % self.port)
        log = self.home / ".local/state/agent-construction-kit/proxy.log"
        self.assertIn("serve ran", log.read_text())

    def test_the_proxy_gets_no_key_and_a_private_log(self):
        self.fake("claude-code-proxy", FAKE_PROXY.replace('serve) ', 'serve) env > "$HOME/serve-env"; '))
        r = self.cw("--provider", "openai", "--", "x",
                    env={"ANTHROPIC_API_KEY": "sk-ant-INHERITED", "ANTHROPIC_AUTH_TOKEN": "t-INHERITED"})
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertNotIn("INHERITED", (self.home / "serve-env").read_text())
        if os.name != "nt":
            state = self.home / ".local/state/agent-construction-kit"
            self.assertEqual(os.stat(str(state)).st_mode & 0o777, 0o700)
            self.assertEqual(os.stat(str(state / "proxy.log")).st_mode & 0o777, 0o600)
            (state / "proxy.log").chmod(0o664)
            (self.home / "proxy-started").unlink()
            self.assertEqual(self.cw("--provider", "openai", "--", "x").returncode, 0)
            self.assertEqual(os.stat(str(state / "proxy.log")).st_mode & 0o777, 0o600)

    def test_big_log_is_started_afresh(self):
        log = self.write(".local/state/agent-construction-kit/proxy.log", "x" * 1100000)
        self.cw("--provider", "openai", "--", "x")
        self.assertLess(len(log.read_text()), 1000)

    def test_started_but_silent_proxy_is_exit_5_with_log_hint(self):
        self.fake("claude-code-proxy", FAKE_PROXY.replace(': > "$HOME/proxy-started"', ':'))
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 5)
        self.assertIn("nothing answers on port %d" % self.port, r.stderr)
        self.assertIn("proxy.log", r.stderr)
        self.assertNotIn("ARGV:", r.stdout)

    def test_silent_proxy_without_login_says_signed_in(self):
        self.fake("claude-code-proxy", FAKE_PROXY.replace(': > "$HOME/proxy-started"', ':'))
        self.write("auth-fails", "")
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 5)
        self.assertIn("The proxy is not signed in. Run: claude-code-proxy codex auth login", r.stderr)

    def test_ensure_command_failure(self):
        (self.fakebin / "claude-code-proxy").unlink()
        r = self.ap("ensure")
        self.assertEqual(r.returncode, 5)
        self.assertIn("claude-code-proxy is not installed", r.stderr)

    def test_unit_is_ignored_where_there_is_no_service_manager(self):
        self.write(UNIT, "[Unit]\n")
        self.env["ACK_UNAME"] = "Darwin"
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(self.started())
        self.assertEqual(self.systemctl_log(), "")

    def test_print_env_does_not_touch_the_proxy(self):
        r = self.cw("--provider", "openai", "--print-env")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(self.started())

    def test_service_install_refuses_foreign_unit(self):
        unit = self.write(UNIT, "[Unit]\nDescription=mine\n")
        r = self.ap("service", "install")
        self.assertEqual(r.returncode, 3)
        self.assertEqual(unit.read_text(), "[Unit]\nDescription=mine\n")
        self.assertEqual(self.systemctl_log(), "")
        self.assertEqual(self.ap("service", "remove").returncode, 3)
        self.assertTrue(unit.exists())

    @unittest.skipIf(NT, "a systemd user service exists on Linux only; on Windows the systemctl fakes are not reached through Bun.spawn (open, see the CI notes)")
    def test_service_install_failure_removes_the_new_unit(self):
        for step in ("daemon-reload", "enable"):
            self.write("fail-on", step)
            r = self.ap("service", "install")
            self.assertEqual(r.returncode, 7, step)
            self.assertIn(step, r.stderr)
            self.assertIn("on demand", r.stderr)
            self.assertFalse((self.home / UNIT).exists())

    @unittest.skipIf(NT, "a systemd user service exists on Linux only; on Windows the systemctl fakes are not reached through Bun.spawn (open, see the CI notes)")
    def test_service_install_failure_keeps_an_updated_unit(self):
        self.assertEqual(self.ap("service", "install").returncode, 0)
        self.write("fail-on", "enable")
        self.assertEqual(self.ap("service", "install").returncode, 7)
        self.assertTrue((self.home / UNIT).exists())

    @unittest.skipIf(NT, "a systemd user service exists on Linux only; on Windows the systemctl fakes are not reached through Bun.spawn (open, see the CI notes)")
    def test_service_remove_failure_keeps_the_unit(self):
        self.ap("service", "install")
        self.write("fail-on", "disable")
        r = self.ap("service", "remove")
        self.assertEqual(r.returncode, 7)
        self.assertNotIn("removed", r.stdout)
        self.assertTrue((self.home / UNIT).exists())

    @unittest.skipIf(os.name == "nt", "systemd units exist on Linux only; the unit holds a native path")
    def test_service_install_escapes_percent(self):
        pct = self.root / "bin%d"
        pct.mkdir()
        (pct / "claude-code-proxy").write_text(FAKE_PROXY)
        (pct / "claude-code-proxy").chmod(0o755)
        self.env["PATH"] = "%s:%s" % (pct, self.env["PATH"])
        (self.fakebin / "claude-code-proxy").unlink()
        self.assertEqual(self.ap("service", "install").returncode, 0)
        self.assertIn("ExecStart=%s/claude-code-proxy " % str(pct).replace("%", "%%"),
                      (self.home / UNIT).read_text())

    @unittest.skipIf(os.name == "nt", "systemd units exist on Linux only; the unit holds a native path")
    def test_service_install_quotes_and_escapes_the_binary_path(self):
        odd = self.root / 'we "q" \\b $HOME 1%'
        odd.mkdir()
        (odd / "claude-code-proxy").write_text(FAKE_PROXY)
        (odd / "claude-code-proxy").chmod(0o755)
        r = self.ap("service", "install", env={"ACK_PROXY_BIN": str(odd / "claude-code-proxy")})
        self.assertEqual(r.returncode, 0, r.stderr)
        want = '"%s/we \\"q\\" \\\\b $$HOME 1%%%%/claude-code-proxy"' % self.root
        self.assertIn("ExecStart=%s serve --no-monitor --port %d\n" % (want, self.port), (self.home / UNIT).read_text())

    def test_a_port_that_is_not_a_number_is_refused(self):
        for bad in ("1 --evil; x", "", "0", "65536", "08", "abc"):
            env = {"ACK_OPENAI_PROXY_PORT": bad}
            r = self.ap("service", "install", env=env)
            self.assertEqual(r.returncode, 2, bad)
            self.assertIn("PROXY_PORT", r.stderr)
            self.assertFalse((self.home / UNIT).exists(), bad)
            r = self.cw("--provider", "openai", "--", "x", env=env)
            self.assertEqual(r.returncode, 5, bad)
            self.assertIn("PROXY_PORT", r.stderr)
            self.assertNotIn("ARGV:", r.stdout)
            self.assertFalse(self.started(), bad)
        self.assertEqual(self.systemctl_log(), "")

    def test_dangling_symlink_at_the_unit_path_is_foreign(self):
        unit = self.home / UNIT
        unit.parent.mkdir(parents=True)
        try:
            unit.symlink_to(self.root / "nowhere")
        except (OSError, NotImplementedError):
            self.skipTest("no symlinks")
        self.assertEqual(self.ap("service", "install").returncode, 3)

    @unittest.skipIf(os.name == "nt", "systemd units exist on Linux only; the unit holds a native path")
    def test_service_install_and_update_and_remove(self):
        r = self.ap("service", "install")
        self.assertEqual(r.returncode, 0, r.stderr)
        unit = self.home / UNIT
        lines = unit.read_text().splitlines()
        self.assertEqual(lines[1], "# agent-construction-kit unit v1")
        self.assertIn("ExecStart=%s serve --no-monitor --port %d" % (self.fakebin / "claude-code-proxy", self.port), lines)
        self.assertIn("Restart=on-failure", lines)
        self.assertIn("WantedBy=default.target", lines)
        log = self.systemctl_log()
        self.assertIn("--user daemon-reload", log)
        self.assertIn("--user enable --now claude-code-proxy.service", log)
        self.assertEqual(self.ap("service", "install").returncode, 0)
        self.assertEqual([p.name for p in unit.parent.iterdir()], ["claude-code-proxy.service"])
        r = self.ap("service", "remove")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(unit.exists())
        self.assertIn("--user disable --now claude-code-proxy.service", self.systemctl_log())

    def test_service_is_exit_6_without_a_service_manager(self):
        self.env["ACK_UNAME"] = "Darwin"
        for action in ("install", "remove"):
            r = self.ap("service", action)
            self.assertEqual(r.returncode, 6)
            self.assertIn("no user service manager here; the wrapper starts the proxy on demand", r.stderr)
        self.assertEqual(self.systemctl_log(), "")
        self.assertFalse((self.home / UNIT).exists())

    def test_status_lines(self):
        r = self.ap("status")
        rows = [l.split("\t") for l in r.stdout.splitlines()]
        self.assertEqual([x[0] for x in rows], ["binary", "auth", "service", "reachable"])
        self.assertEqual(dict((x[0], x[1]) for x in rows),
                         {"binary": "ok", "auth": "ok", "service": "missing", "reachable": "missing"})
        self.write("auth-fails", "")
        r = self.ap("status")
        self.assertIn("auth\tmissing\t", r.stdout)

    def test_status_reachable_ok_for_the_proxy_health_answer(self):
        self.write("proxy-started", "")
        rows = dict((l.split("\t")[0], l.split("\t")[1]) for l in self.ap("status").stdout.splitlines())
        self.assertEqual(rows["reachable"], "ok")

    # ---- a foreign program on the proxy port (c26) -----------------------

    def test_ensure_refuses_a_port_another_program_answers(self):
        self.write("foreign", "")
        r = self.ap("ensure")
        self.assertEqual(r.returncode, 5, r.stdout + r.stderr)
        self.assertIn("another program", r.stderr)
        self.assertIn(str(self.port), r.stderr)
        self.assertIn("PROXY_PORT", r.stderr)
        self.assertFalse(self.started(), "the proxy was started on a taken port")

    def test_launcher_refuses_a_port_another_program_answers(self):
        self.write("foreign", "")
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 5, r.stdout + r.stderr)
        self.assertIn("another program", r.stderr)
        self.assertNotIn("ARGV:", r.stdout)
        self.assertFalse(self.started(), "the proxy was started on a taken port")

    def test_status_shows_a_foreign_answer_as_not_the_proxy(self):
        self.write("foreign", "")
        rows = dict((l.split("\t")[0], l.split("\t")[1]) for l in self.ap("status").stdout.splitlines())
        self.assertEqual(rows["reachable"], "missing")

    def test_check_slots_matches_whole_lines_only(self):
        r = self.ap("check-slots", env={"ACK_OPENAI_OPUS_MODEL": "gpt-5.6"})
        self.assertIn("OPUS_MODEL\tunknown\tgpt-5.6\n", r.stdout)

    @unittest.skipIf(NT, "a systemd user service exists on Linux only; on Windows the systemctl fakes are not reached through Bun.spawn (open, see the CI notes)")
    def test_status_with_a_unit_names_its_port(self):
        self.ap("service", "install")
        self.assertIn("service\tok\t", self.ap("status").stdout)
        self.assertIn("(port %d)" % self.port, self.ap("status").stdout)
        r = self.ap("status", env={"ACK_OPENAI_PROXY_PORT": "19999"})
        self.assertIn("service\tinfo\t", r.stdout)
        self.assertIn("19999", r.stdout)

    def test_failing_models_command_shows_its_first_stderr_line(self):
        self.fake("claude-code-proxy", '#!/usr/bin/env bash\necho boom >&2\nexit 3\n')
        r = self.ap("models")
        self.assertEqual(r.returncode, 5)
        self.assertIn("failed: boom", r.stderr)
        self.assertEqual(self.ap("check-slots").returncode, 5)

    @unittest.skipIf(os.name == "nt", "PATH entries and native paths differ on Windows")
    def test_service_install_refuses_a_relative_binary_path(self):
        rel = self.home / "rel"
        rel.mkdir()
        (rel / "claude-code-proxy").write_text(FAKE_PROXY)
        (rel / "claude-code-proxy").chmod(0o755)
        self.env["PATH"] = "rel:" + self.env["PATH"]
        r = self.run_cmd("bash", "-c", 'cd "$HOME" && exec bash "%s" service install' % AP)
        self.assertEqual(r.returncode, 5, r.stderr)
        self.assertIn("not absolute", r.stderr)
        self.assertFalse((self.home / UNIT).exists())

    def bounded(self, secs, *cmd):
        script = '. "%s/share/lib.sh"; ack_run_bounded %s %s; echo "rc=$?"' % (ROOT, secs, " ".join(cmd))
        t = time.time()
        r = self.run_cmd("bash", "-c", script)
        return r, time.time() - t

    def test_run_bounded_cuts_off_a_hung_command(self):
        r, took = self.bounded(1, "sleep", "30")
        self.assertIn("rc=124", r.stdout, r.stderr)
        self.assertLess(took, 6)

    def test_run_bounded_cuts_off_a_term_ignoring_command(self):
        self.fake("stubborn", "#!/usr/bin/env bash\ntrap '' TERM\nsleep 30\n")
        r, took = self.bounded(1, "stubborn")
        self.assertIn("rc=124", r.stdout, r.stderr)
        self.assertLess(took, 15)

    # ---- descendants of the bounded command ------------------------------

    FORKING = "#!/usr/bin/env bash\n%s &\necho $! > \"$HOME/grandchild.pid\"\nwait\n"

    def forking_fake(self, grandchild="sleep 30"):
        """A command that does not exec: it starts a grandchild, records its pid, waits."""
        self.fake("forking", self.FORKING % grandchild)
        pidfile = self.home / "grandchild.pid"
        self.addCleanup(self.reap_grandchild, pidfile)
        return pidfile

    def reap_grandchild(self, pidfile):
        import signal
        try:
            os.kill(int(pidfile.read_text().strip()), signal.SIGKILL)
        except (OSError, ValueError):
            pass

    def gone(self, pid, secs=3):
        end = time.time() + secs
        while time.time() < end:
            try:
                os.kill(pid, 0)
            except OSError:
                return True
            time.sleep(0.1)
        return False

    @unittest.skipIf(os.name == "nt", "process groups differ in Git for Windows; the fix is PID-only there")
    def test_run_bounded_timeout_leaves_no_grandchild(self):
        pidfile = self.forking_fake()
        r, took = self.bounded(1, "forking")
        self.assertIn("rc=124", r.stdout, r.stderr)
        self.assertLess(took, 15)
        pid = int(pidfile.read_text().strip())
        self.assertTrue(self.gone(pid), "grandchild %d survived the timeout" % pid)

    @unittest.skipIf(os.name == "nt", "process groups differ in Git for Windows; the fix is PID-only there")
    def test_run_bounded_term_leaves_no_grandchild(self):
        pidfile = self.forking_fake()
        script = '. "%s/share/lib.sh"; ack_run_bounded 30 forking' % ROOT
        rc, alive, _ = self.terminate_while_child_runs(["bash", "-c", script], pidfile)
        self.assertEqual(rc, 143)
        self.assertFalse(alive, "grandchild %s survived the TERM" % pidfile.read_text().strip())

    @unittest.skipIf(os.name == "nt", "process groups differ in Git for Windows; the fix is PID-only there")
    def test_run_bounded_kills_a_term_ignoring_grandchild(self):
        pidfile = self.forking_fake("( trap '' TERM; exec sleep 30 )")
        r, took = self.bounded(1, "forking")
        self.assertIn("rc=124", r.stdout, r.stderr)
        self.assertLess(took, 15)
        pid = int(pidfile.read_text().strip())
        self.assertTrue(self.gone(pid, 5), "TERM-ignoring grandchild %d survived the KILL" % pid)

    def test_ensure_command(self):
        r = self.ap("ensure")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(self.started())

    # ---- binary lookup outside PATH ------------------------------------

    def hide_on_path(self, where=".local/bin"):
        """Move the fake proxy from PATH to a directory under the sandbox HOME."""
        (self.fakebin / "claude-code-proxy").unlink()
        d = self.home / where
        d.mkdir(parents=True, exist_ok=True)
        (d / "claude-code-proxy").write_text(FAKE_PROXY)
        (d / "claude-code-proxy").chmod(0o755)
        return d / "claude-code-proxy"

    def test_status_finds_the_binary_in_local_bin(self):
        b = self.hide_on_path()
        r = self.ap("status")
        self.assertIn("binary\tok\t%s (not on PATH)\n" % self.shown(b), r.stdout)
        self.assertIn("auth\tok\t", r.stdout)

    def test_status_finds_the_binary_in_home_bin(self):
        b = self.hide_on_path("bin")
        self.assertIn("binary\tok\t%s (not on PATH)\n" % self.shown(b), self.ap("status").stdout)

    def test_status_on_path_has_no_suffix(self):
        line = [l for l in self.ap("status").stdout.splitlines() if l.startswith("binary")][0]
        self.assertTrue(line.startswith("binary\tok\t"), line)
        self.assertNotIn("not on PATH", line)

    def test_ensure_starts_a_binary_found_off_path(self):
        self.hide_on_path()
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertTrue(self.started())
        self.assertEqual(self.ap("models").stdout.splitlines()[0], "gpt-5.6-sol")

    def test_not_signed_in_names_the_full_path_off_path(self):
        b = self.hide_on_path()
        (b.parent / "claude-code-proxy").write_text(FAKE_PROXY.replace(': > "$HOME/proxy-started"', ':'))
        self.write("auth-fails", "")
        r = self.cw("--provider", "openai", "--", "x")
        self.assertEqual(r.returncode, 5)
        self.assertIn('The proxy is not signed in. Run: "%s" codex auth login' % self.shown(b), r.stderr)
        r = self.ap("status")
        self.assertIn('auth\tmissing\trun: "%s" codex auth login' % self.shown(b), r.stdout)

    def test_check_slots_login_hint_names_the_full_path_off_path(self):
        b = self.hide_on_path()
        (b.parent / "claude-code-proxy").write_text("#!/usr/bin/env bash\nexit 0\n")
        r = self.ap("check-slots")
        self.assertEqual(r.returncode, 5)
        self.assertIn('log in with: "%s" codex auth login' % self.shown(b), r.stderr)

    def test_proxy_bin_is_used(self):
        (self.fakebin / "claude-code-proxy").unlink()
        d = self.root / "elsewhere"
        d.mkdir()
        (d / "claude-code-proxy").write_text(FAKE_PROXY)
        (d / "claude-code-proxy").chmod(0o755)
        r = self.ap("status", env={"ACK_PROXY_BIN": str(d / "claude-code-proxy")})
        self.assertIn("binary\tok\t%s (not on PATH)\n" % (d / "claude-code-proxy"), r.stdout)

    def test_proxy_bin_that_is_not_executable_means_not_installed(self):
        for cmd in (("ensure",), ("models",), ("check-slots",)):
            r = self.ap(*cmd, env={"ACK_PROXY_BIN": "/nonexistent/claude-code-proxy"})
            self.assertEqual(r.returncode, 5, cmd)
            self.assertIn("claude-code-proxy is not installed", r.stderr)
        r = self.ap("status", env={"ACK_PROXY_BIN": "/nonexistent/claude-code-proxy"})
        self.assertIn("binary\tmissing\tACK_PROXY_BIN is /nonexistent/claude-code-proxy,"
                      " which is not an executable file\n", r.stdout)
        self.assertFalse(self.started())

    def test_status_without_any_binary_says_where_it_looked(self):
        (self.fakebin / "claude-code-proxy").unlink()
        r = self.ap("status")
        self.assertIn("binary\tmissing\tnot on PATH, in ~/.local/bin or in ~/bin\n", r.stdout)
        self.assertIn("auth\tmissing\tneeds claude-code-proxy\n", r.stdout)

    @unittest.skipIf(NT, "a systemd user service exists on Linux only; on Windows the systemctl fakes are not reached through Bun.spawn (open, see the CI notes)")
    def test_service_install_uses_the_binary_found_off_path(self):
        b = self.hide_on_path()
        self.assertEqual(self.ap("service", "install").returncode, 0)
        unit = (self.home / UNIT).read_text()
        self.assertIn('ExecStart="%s" serve --no-monitor --port %d' % (self.shown(b).replace("%", "%%"), self.port), unit)

    def test_check_slots_checks_the_small_model_slot(self):
        r = self.ap("check-slots", env={"ACK_OPENAI_SMALL_MODEL": "typo-model"})
        self.assertEqual(r.returncode, 1, r.stdout)
        self.assertIn("SMALL_MODEL\tunknown\ttypo-model\n", r.stdout)
        r = self.ap("check-slots")
        self.assertIn("SMALL_MODEL\tok\tgpt-5.6-luna\n", r.stdout)


if __name__ == "__main__":
    unittest.main()
