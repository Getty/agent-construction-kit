import os
import re
import unittest

from helpers import ROOT, Sandbox

# SETUP-PROVIDER.md step 3 has the AI write claude_with_<name> itself, from a template in the
# text (Getty, 2026-12-06: the guide builds the same starter /agent-machine builds later).
# ack-wrappers knows such a file by its line 2 and replaces it; the key stays in the variable.
GUIDE = ROOT / "SETUP-PROVIDER.md"
WRAPPERS = ROOT / "src" / "cmd" / "wrappers.ts"
MARK = "agent-construction-kit setup-provider v1"


def blocks(lang):
    return re.findall(r"^```%s\n(.*?)^```" % lang, GUIDE.read_text(encoding="utf-8"), re.S | re.M)


class SetupProviderStarter(unittest.TestCase):
    def test_one_template_per_platform_with_the_kits_mark_on_line_two(self):
        # mutation: drop the mark, move it to line 3, or rename it on one side only
        self.assertIn('const SETUP_MARK = "%s";' % MARK, WRAPPERS.read_text(encoding="utf-8"))
        for lang, first, comment, last in (("bash", "#!/usr/bin/env bash", "#", 'exec claude "$@"'),
                                           ("bat", "@echo off", "rem", "claude %*")):
            found = blocks(lang)
            self.assertEqual(len(found), 1, "SETUP-PROVIDER.md: one %s template" % lang)
            lines = found[0].splitlines()
            self.assertEqual(lines[0], first)
            self.assertEqual(lines[1], "%s %s provider=<name>" % (comment, MARK))
            self.assertEqual(lines[-1], last)

    def test_the_templates_name_the_variable_never_a_key(self):
        # every value is a <DEFINITION> placeholder, the key variable or empty: nothing a person
        # could paste a key into (mutation: write a literal token, or the key itself, into a line)
        for lang, pattern, token in (
                ("bash", r"^export ([A-Z_]+)=(.*)$", '"$<KEY_VAR>"'),
                ("bat", r'^set "([A-Z_]+)=(.*)"$', "%<KEY_VAR>%")):
            body = blocks(lang)[0]
            pairs = re.findall(pattern, body, re.M)
            self.assertGreater(len(pairs), 10, lang)
            for name, value in pairs:
                if name == "ANTHROPIC_AUTH_TOKEN":
                    self.assertEqual(value, token, lang)
                elif name == "ACK_STARTER":
                    self.assertIn(value, ("'claude_with_<name>'", "claude_with_<name>"), lang)
                elif name == "ANTHROPIC_API_KEY":
                    self.assertIn(value, ("''", ""), lang)
                else:
                    self.assertRegex(value, r"^'?<[A-Z_]+>'?$", "%s: %s=%s" % (lang, name, value))
            self.assertNotRegex(body, r"sk-|[A-Za-z0-9]{32}", lang)
            # without the variable and the key file the starter stops with a message, exit 1
            self.assertIn("no key: <KEY_VAR> is not set and", body, lang)
            self.assertRegex(body, r"exit (/b )?1\n", lang)

    def test_the_long_start_line_is_gone(self):
        # the person no longer types a line of twelve variables before every start
        text = GUIDE.read_text(encoding="utf-8")
        self.assertEqual(blocks("sh"), [])
        self.assertEqual(blocks("powershell"), [])
        self.assertNotIn("$env:ANTHROPIC_", text)
        self.assertNotRegex(text, r"(?m)^ANTHROPIC_[A-Z_]+='.*\\$")
        self.assertNotIn("long line", text)
        self.assertIn("They go on typing `claude_with_<name>`", " ".join(text.split()))

    def test_the_starter_names_itself_for_the_session(self):
        # crosscheck fix 1, B1: the session's AI tells a restart with the starter, not with claude
        # (mutation: drop the line from one template, or the advice in step 5)
        self.assertIn("export ACK_STARTER='claude_with_<name>'", blocks("bash")[0])
        self.assertIn('set "ACK_STARTER=claude_with_<name>"', blocks("bat")[0])
        flat = " ".join(GUIDE.read_text(encoding="utf-8").split())
        self.assertIn("always start with `claude_with_<name>`, never with plain `claude`", flat)

    def test_a_person_can_make_the_file_when_the_ai_cannot(self):
        # review A-M1: a chat cannot write files; A-L1: the folder is the kit's, not wherever
        # claude lies (mutation: drop a step of the manual way, or point at `command -v claude`)
        # crosscheck fix 2: the manual way moved into the help file the guide links (L8)
        more = ROOT / "docs" / "setup-provider-more.md"
        flat = " ".join((GUIDE.read_text(encoding="utf-8") + more.read_text(encoding="utf-8")).split())
        self.assertIn('"Without file access"', " ".join(GUIDE.read_text(encoding="utf-8").split()))
        for words in ("Cannot write files yourself", "which holds no key",
                      "`mkdir -p ~/.local/bin`", "`chmod +x ~/.local/bin/claude_with_<name>`",
                      '`mkdir "%USERPROFILE%\\.local\\bin"`', '"All files (*.*)"',
                      "`claude_with_<name>.cmd.txt`, which does not start",
                      "the folder that `/agent-machine` takes later",
                      "never the folder of a `claude` that npm or a version manager"):
            self.assertIn(words, flat, words)
        self.assertNotIn("the folder the Claude Code installer put `claude` into", flat)


def render(lang):
    """The template filled in for a provider acme: every other <...> becomes v."""
    body = blocks(lang)[0]
    body = body.replace("<name>", "acme").replace("<KEY_VAR>", "ACME_API_KEY")
    return re.sub(r"<[A-Z_]+>", "v", body)


# Dummy keys, split so that no scanner takes the source for a real key.
KEY_VAR = "ACME" + "_API_KEY"
FROM_VAR = "acme-" + "from-var-1"
FROM_FILE = "acme-" + "from-file-2"


class SetupProviderStarterRuns(Sandbox):
    """Crosscheck round 2, S3: the templates read the key as the kit's starter does: the variable
    first, else its line in ~/.config/agent-construction-kit/<name>.env; checked, never printed.
    POSIX runs the bash template (bash 3.2 on macOS), Windows the cmd template."""

    def setUp(self):
        super().setUp()
        self.win = os.name == "nt"
        for name in ("claude",):
            p = self.fakebin / name
            if p.exists():
                p.unlink()
        if self.win:
            self.fake("claude.cmd", "@echo off\r\n"
                      "if \"%ANTHROPIC_AUTH_TOKEN%\"==\"%FAKE_EXPECT%\" (echo token-ok) else (echo token-bad)\r\n"
                      "echo starter=%ACK_STARTER% base=%ANTHROPIC_BASE_URL% custom=[%ANTHROPIC_CUSTOM_HEADERS%]\r\n")
            self.starter = self.fakebin / "claude_with_acme.cmd"
            with open(str(self.starter), "w", newline="") as f:
                f.write(render("bat").replace("\n", "\r\n"))
        else:
            self.fake("claude", "#!/bin/sh\n"
                      "if [ \"$ANTHROPIC_AUTH_TOKEN\" = \"$FAKE_EXPECT\" ]; then echo token-ok; else echo token-bad; fi\n"
                      "echo \"starter=$ACK_STARTER base=$ANTHROPIC_BASE_URL custom=[$ANTHROPIC_CUSTOM_HEADERS]\"\n")
            self.starter = self.fake("claude_with_acme", render("bash"))

    def start(self, env=None, expect=""):
        full = dict(env or {})
        full["FAKE_EXPECT"] = expect
        full.setdefault("ANTHROPIC_CUSTOM_HEADERS", "x-old: 1")
        if self.win:
            return self.run_cmd(os.environ.get("COMSPEC", "cmd.exe"), "/d", "/c", str(self.starter), env=full)
        return self.run_cmd("bash", str(self.starter), env=full)

    def key_file(self, text, base=None):
        path = (base or self.home / ".config") / "agent-construction-kit" / "acme.env"
        path.parent.mkdir(parents=True, exist_ok=True)
        with open(str(path), "w", newline="") as f:
            f.write(text)
        return path

    def assertStarted(self, r, key):
        self.assertEqual(r.returncode, 0, r.stderr)
        lines = r.stdout.splitlines()
        self.assertEqual(lines[0], "token-ok", r.stdout)
        # the terminal's own values are cleared, the template's set (mutation: drop the clearing)
        self.assertEqual(lines[1], "starter=claude_with_acme base=v custom=[]")
        self.assertNotIn(key, r.stdout + r.stderr)

    def test_the_variable_comes_first(self):
        self.key_file("%s=%s\n" % (KEY_VAR, FROM_FILE))
        self.assertStarted(self.start({KEY_VAR: FROM_VAR}, expect=FROM_VAR), FROM_VAR)

    def test_else_the_line_in_the_key_file(self):
        self.key_file("%s=%s\n" % (KEY_VAR, FROM_FILE))
        self.assertStarted(self.start(expect=FROM_FILE), FROM_FILE)

    def test_the_key_file_as_a_person_writes_it(self):
        # a comment, an earlier line, export, quotes, CRLF: the last assignment counts, as in the kit
        self.key_file("# acme\r\n%s=old-one\r\nOTHER_KEY=x\r\nexport %s=\"%s\"\r\n" % (KEY_VAR, KEY_VAR, FROM_FILE))
        self.assertStarted(self.start(expect=FROM_FILE), FROM_FILE)

    def test_trailing_blanks_and_a_comment_after_the_key_are_no_part_of_it(self):
        self.key_file("%s=%s   # mine, from the provider's page\n" % (KEY_VAR, FROM_FILE))
        self.assertStarted(self.start(expect=FROM_FILE), FROM_FILE)

    def test_xdg_config_home_moves_the_file_as_for_the_kit(self):
        xdg = self.root / "xdg config"
        self.key_file("%s=%s\n" % (KEY_VAR, FROM_FILE), base=xdg)
        self.assertStarted(self.start({"XDG_CONFIG_HOME": str(xdg)}, expect=FROM_FILE), FROM_FILE)

    def test_without_a_key_it_stops_and_names_variable_and_file(self):
        for text in (None, "OTHER_KEY=%s\n" % FROM_FILE, "%s=\n" % KEY_VAR):
            if text is not None:
                self.key_file(text)
            r = self.start()
            self.assertEqual(r.returncode, 1, (text, r.stdout, r.stderr))
            self.assertEqual(r.stdout, "")
            err = r.stderr.splitlines()
            self.assertEqual(len(err), 2, r.stderr)
            self.assertIn("claude_with_acme: no key: %s is not set and " % KEY_VAR, err[0])
            self.assertIn("acme.env has no line %s=..." % KEY_VAR, err[0])
            self.assertIn("step 2 of SETUP-PROVIDER.md", err[1])
            self.assertNotIn(FROM_FILE, r.stderr)


if __name__ == "__main__":
    unittest.main()
