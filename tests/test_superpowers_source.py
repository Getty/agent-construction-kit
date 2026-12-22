import json
import pathlib
import re
import unittest

from helpers import ROOT

SHORT_FORM = re.compile(r"marketplace\s+add\s+anthropics/")


def shipped_files():
    # c74: README.md and the eight docs/*.md it links (not docs/research, specs, superpowers, verification)
    files = [ROOT / "README.md", ROOT / "SETUP-PROVIDER.md", ROOT / "dist" / "ack.js"]
    files += [ROOT / "docs" / (n + ".md") for n in ("install", "teams", "examples", "machine", "skills",
                                                    "commands", "status", "feedback")]
    for sub in ("skills", "share", "src"):
        for p in sorted((ROOT / sub).rglob("*")):
            if p.is_file() and not p.name.endswith(".test.ts"):
                files.append(p)
    return [p for p in files if p.is_file()]


def next_section(text):
    """The lines of Changes under {{$NEXT}}, with their line numbers."""
    out, on = [], False
    for n, line in enumerate(text.splitlines(), 1):
        if line.startswith("{{$NEXT}}"):
            on = True
        elif on and re.match(r"^\S", line):
            break
        elif on:
            out.append((n, line))
    return out


class SuperpowersSourceTest(unittest.TestCase):
    def test_plugin_json_declares_no_superpowers_dependency_in_any_form(self):
        deps = json.loads((ROOT / ".claude-plugin" / "plugin.json").read_text())["dependencies"]
        for d in deps:
            name = d if isinstance(d, str) else d.get("name", "")
            self.assertFalse(name.startswith("superpowers"),
                             "plugin.json still depends on %r" % (d,))

    def test_plugin_json_keeps_the_skilletor_dependency(self):
        deps = json.loads((ROOT / ".claude-plugin" / "plugin.json").read_text())["dependencies"]
        names = [d if isinstance(d, str) else d.get("name", "") for d in deps]
        self.assertTrue(any(n.split("@")[0] == "skilletor" for n in names), names)

    def test_no_shipped_text_uses_the_github_short_form_of_marketplace_add(self):
        # owner/repo makes claude try SSH first; only the https address is allowed
        hits = []
        for p in shipped_files():
            for n, line in enumerate(p.read_text(encoding="utf-8", errors="replace").splitlines(), 1):
                if SHORT_FORM.search(line):
                    hits.append("%s:%d: %s" % (p.relative_to(ROOT), n, line.strip()[:120]))
        self.assertEqual(hits, [], "short form `marketplace add anthropics/` in:\n" + "\n".join(hits))

    def test_c71_the_skill_index_names_every_claude_marketplace_by_its_address(self):
        # `/plugin marketplace add owner/repo`, third-party collections too, tries SSH first
        text = (ROOT / "share" / "skill-index.yaml").read_text(encoding="utf-8")
        hits = ["%d: %s" % (n, m.group(0)) for n, line in enumerate(text.splitlines(), 1)
                for m in re.finditer(r"/plugin\s+marketplace\s+add\s+(?!https://)[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", line)]
        self.assertEqual(hits, [], "short form in share/skill-index.yaml:\n" + "\n".join(hits))

    def test_the_changes_next_section_does_not_use_the_short_form(self):
        hits = ["Changes:%d: %s" % (n, l.strip()) for n, l in
                next_section((ROOT / "Changes").read_text(encoding="utf-8"))
                if SHORT_FORM.search(l)]
        self.assertEqual(hits, [], "\n".join(hits))


if __name__ == "__main__":
    unittest.main()
