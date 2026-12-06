import re
import unittest

from helpers import ROOT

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
                elif name == "ANTHROPIC_API_KEY":
                    self.assertIn(value, ("''", ""), lang)
                else:
                    self.assertRegex(value, r"^'?<[A-Z_]+>'?$", "%s: %s=%s" % (lang, name, value))
            self.assertNotRegex(body, r"sk-|[A-Za-z0-9]{32}", lang)
            # without the variable the starter stops with a message, exit 1
            self.assertIn("<KEY_VAR> is not set in this terminal.", body, lang)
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


if __name__ == "__main__":
    unittest.main()
