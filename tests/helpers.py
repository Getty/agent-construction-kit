import atexit
import os
import re
import pathlib
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import threading
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
FAKE_CLAUDE = ROOT / "tests" / "fake" / "claude"
FAKE_SKILLETOR = ROOT / "tests" / "fake" / "skilletor"


def sandbox_env(home, fakebin):
    """The environment every sandboxed child gets; reads os.environ at call time."""
    env = {"HOME": str(home), "PATH": "%s:/usr/bin:/bin" % fakebin}
    # The starter keeps Bun under GETTY_HOME; a sandbox HOME would download it per test.
    env["GETTY_HOME"] = os.environ.get("GETTY_HOME") or os.path.join(os.path.expanduser("~"), ".getty")
    if os.name == "nt":
        # Windows: the sandbox PATH is fakebin plus the host PATH (bash needs
        # its own directories), so isolation is weaker there, by necessity.
        env["PATH"] = "%s;%s" % (fakebin, os.environ["PATH"])
        for k in ("SYSTEMROOT", "SYSTEMDRIVE", "COMSPEC", "PATHEXT", "TEMP", "TMP", "PROCESSOR_ARCHITECTURE", "PROCESSOR_ARCHITEW6432", "PSModulePath", "ProgramData", "ProgramFiles", "ProgramFiles(x86)", "USERPROFILE", "LOCALAPPDATA", "APPDATA"):
            if k in os.environ:
                env[k] = os.environ[k]
    return env


# The sandboxes not removed yet: a run that is interrupted never gets to its cleanups.
_LIVE = set()


def remove_sandbox(root):
    """Remove a sandbox, read-only entries included; say on stderr when something stays."""
    shutil.rmtree(root, True)
    if os.path.lexists(root):
        def writable(path):
            if not os.path.islink(path):     # getty/runtimes links to the real folder
                try:
                    os.chmod(path, os.stat(path).st_mode | stat.S_IRWXU)
                except OSError:
                    pass
        writable(root)
        for d, dirs, files in os.walk(root):
            for name in dirs + files:
                writable(os.path.join(d, name))
        shutil.rmtree(root, True)
    if os.path.lexists(root):
        sys.stderr.write("\nsandbox not removed: %s\n" % root)
    else:
        _LIVE.discard(root)


def _remove_live():
    for root in list(_LIVE):
        remove_sandbox(root)


def _remove_and_die(signum, frame):
    signal.signal(signum, signal.SIG_DFL)
    _remove_live()
    os.kill(os.getpid(), signum)


atexit.register(_remove_live)     # also after Ctrl-C
if os.name != "nt" and threading.current_thread() is threading.main_thread():
    for _sig in (signal.SIGTERM, signal.SIGHUP):
        if signal.getsignal(_sig) == signal.SIG_DFL:
            signal.signal(_sig, _remove_and_die)


class Sandbox(unittest.TestCase):
    """Fresh HOME (with a space in its name) and a fakebin dir in front of PATH."""

    def setUp(self):
        # realpath: on Windows the long name (runneradmin, not RUNNER~1), the one git and the port print
        self.root = pathlib.Path(os.path.realpath(tempfile.mkdtemp(prefix="ack-test-")))
        _LIVE.add(str(self.root))
        self.addCleanup(remove_sandbox, str(self.root))
        self.home = self.root / "home dir"
        self.fakebin = self.root / "fakebin"
        self.home.mkdir()
        self.fakebin.mkdir()
        shutil.copy(str(FAKE_CLAUDE), str(self.fakebin / "claude"))
        (self.fakebin / "claude").chmod(0o755)
        # The plugin's command ack-doctor looks for; a test that wants it absent deletes
        # it from fakebin.
        shutil.copy(str(FAKE_SKILLETOR), str(self.fakebin / "skilletor"))
        (self.fakebin / "skilletor").chmod(0o755)
        self.env = sandbox_env(self.home, self.fakebin)
        self.getty = self.root / "getty"
        self.stable = self.getty / "ack-upgrade"
        self.log = self.getty / "logs" / "upgrade.log"
        if os.name != "nt":
            self._own_getty_home()

    def _own_getty_home(self):
        """GETTY_HOME inside the sandbox: the stable copy, the upgrade log and the schedule's
        files must never be the real ones, since ack-doctor reads the real log (a machine
        dependent `upgrade` line) and ack-machine writes there. The starter keeps Bun under
        GETTY_HOME/runtimes, so that folder links to the real one instead of a download per
        test; the real folder is made first where it does not exist yet (a fresh CI runner),
        else the link dangles and the starter's `mkdir -p` fails. The starter's lock and slot
        files then land there, as in any run. Not on Windows: a link needs rights there, and
        no test of the update runs there."""
        real = self.env["GETTY_HOME"]
        os.makedirs(os.path.join(real, "runtimes"), exist_ok=True)
        self.getty.mkdir()
        os.symlink(os.path.join(real, "runtimes"), str(self.getty / "runtimes"))
        self.env["GETTY_HOME"] = str(self.getty)

    def run_cmd(self, *argv, env=None, input=None, cwd=None):
        full = dict(self.env)
        full.update(env or {})
        argv = self._launchable(argv, full["PATH"])
        if os.name == "nt" and os.path.basename(argv[0]).lower() == "bash.exe":
            argv = self._quoted(argv)   # only MSYS programs; cmd.exe parses differently
        try:
            return subprocess.run(argv, env=full, input=input, text=True, cwd=cwd,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        except OSError as e:
            return subprocess.CompletedProcess(argv, 127, "", str(e))

    @staticmethod
    def _quoted(argv):
        """One Windows command line with every argument in double quotes.

        The MSYS runtime globs and brace-expands unquoted arguments that come
        from a native program ("MODEL=${X}" would arrive as "MODEL=$X"), and
        Python only quotes arguments that contain whitespace.
        """
        def q(a):
            a = re.sub(r'(\\*)"', lambda m: m.group(1) * 2 + '\\"', a)
            a = re.sub(r'(\\+)$', lambda m: m.group(1) * 2, a)
            return '"%s"' % a
        return " ".join(q(a) for a in argv)

    @staticmethod
    def _launchable(argv, path):
        """Resolve argv[0] on the sandbox PATH; on Windows run scripts via Git's bash."""
        argv = list(argv)
        if os.name != "nt":
            hit = shutil.which(argv[0], path=path)
            return [hit] + argv[1:] if hit else argv
        git = shutil.which("git")
        bash = str(pathlib.Path(git).parent.parent / "bin" / "bash.exe") if git else ""
        if not os.path.isfile(bash):
            bash = shutil.which("bash") or "bash"
        if argv[0] == "bash":
            return [bash] + argv[1:]
        for d in path.split(os.pathsep):
            hit = pathlib.Path(d) / argv[0]
            if not d:
                continue
            if hit.is_file():
                if hit.suffix.lower() in (".exe", ".com"):
                    return [str(hit)] + argv[1:]
                return [bash, str(hit)] + argv[1:]
            exe = pathlib.Path(d) / (argv[0] + ".exe")
            if exe.is_file():
                return [str(exe)] + argv[1:]
        return argv

    def shown(self, p):
        """The path as the commands print it: Windows shows C:/Users/... (forward
        slashes, the way git names a folder), everywhere else it is the path itself."""
        p = pathlib.Path(p)
        if os.name != "nt":
            return str(p)
        return p.as_posix()

    def terminate_while_child_runs(self, argv, pidfile, env=None, sig=None):
        """Start argv, wait until a child wrote its pid to pidfile, send sig (default
        SIGTERM) to argv's process; return (exit code, child pid, temp dir entries).
        TMPDIR is a fresh folder, so what the run leaves behind is easy to see."""
        import signal
        import time
        tmp = self.root / "tmpdir"
        tmp.mkdir(exist_ok=True)
        full = dict(self.env, TMPDIR=str(tmp))
        full.update(env or {})
        argv = self._launchable(argv, full["PATH"])
        p = subprocess.Popen(argv, env=full, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             stdin=subprocess.DEVNULL)
        self.addCleanup(lambda: p.poll() is None and p.kill())
        end = time.time() + 20
        while not (pidfile.exists() and pidfile.read_text().strip()) and time.time() < end:
            time.sleep(0.05)
        child = int(pidfile.read_text().strip())

        def reap():
            try:
                os.kill(child, signal.SIGKILL)
            except OSError:
                pass
        self.addCleanup(reap)
        p.send_signal(sig or signal.SIGTERM)
        p.communicate(timeout=20)
        end = time.time() + 5
        alive = True
        while alive and time.time() < end:
            try:
                os.kill(child, 0)
                time.sleep(0.05)
            except OSError:
                alive = False
        return p.returncode, alive, sorted(x.name for x in tmp.iterdir())

    def fake(self, name, script):
        p = self.fakebin / name
        with open(str(p), "w", newline="") as f:
            f.write(script)
        p.chmod(0o755)
        return p

    def write(self, relpath, text, mode=0o644):
        p = self.home / relpath
        p.parent.mkdir(parents=True, exist_ok=True)
        with open(str(p), "w", newline="") as f:
            f.write(text)
        p.chmod(mode)
        return p

