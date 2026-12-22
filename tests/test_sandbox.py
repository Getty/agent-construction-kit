"""The sandbox of helpers.py leaves no ack-test-* folder under the temp dir (c102)."""
import os
import pathlib
import shutil
import signal
import subprocess
import sys
import tempfile
import unittest

from helpers import Sandbox

TESTS = str(pathlib.Path(__file__).resolve().parent)
RUN = """
import sys, time, unittest
sys.path.insert(0, sys.argv.pop(1))
from helpers import Sandbox
class Slow(Sandbox):
    def test_slow(self):
        print("in", flush=True)
        time.sleep(30)
unittest.main()
"""


class SandboxCleanupTest(unittest.TestCase):
    @unittest.skipIf(os.name == "nt", "POSIX signals")
    def test_a_run_that_is_interrupted_leaves_no_sandbox(self):
        for name in ("SIGTERM", "SIGINT", "SIGHUP"):
            with self.subTest(name):
                tmp = tempfile.mkdtemp(prefix="ack-leak-")
                self.addCleanup(shutil.rmtree, tmp, True)
                p = subprocess.Popen([sys.executable, "-c", RUN, TESTS], env=dict(os.environ, TMPDIR=tmp),
                                     text=True, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                     # a parent that ignores the signal must not decide the answer
                                     preexec_fn=lambda: signal.signal(signal.SIGHUP, signal.SIG_DFL))
                self.addCleanup(lambda p=p: p.poll() is None and p.kill())
                self.assertEqual(p.stdout.readline(), "in\n")
                p.send_signal(getattr(signal, name))
                p.communicate(timeout=20)
                self.assertNotEqual(p.returncode, 0)
                self.assertEqual(os.listdir(tmp), [])

    def test_read_only_entries_a_test_made_go_too(self):
        made = []

        class Locks(Sandbox):
            def test_lock(self):
                made.append(self.root)
                f = self.write("locked/file", "x", mode=0o400)
                f.parent.chmod(0o500)

        result = unittest.TestResult()
        Locks("test_lock").run(result)
        self.assertEqual((result.errors, result.failures), ([], []))
        left = made[0].exists()
        if left:   # so that the red run leaves nothing behind either
            (made[0] / "home dir" / "locked").chmod(0o700)
            shutil.rmtree(str(made[0]), True)
        self.assertFalse(left, "%s is still there" % made[0])


if __name__ == "__main__":
    unittest.main()
