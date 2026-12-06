import re
import unittest

from helpers import ROOT
from test_skill import REFS, README, read, squash

try:
    import yaml
except ImportError:          # CI's plain Python has no PyYAML; the text checks below still run
    yaml = None

# share/skill-index.yaml: checked outside skill collections, plain data for the AI, read by
# no program. These tests keep its shape: a pin, a licence, the way in and topics for every
# entry, topics that the overview or the index itself defines, and the texts that point at it.
INDEX = ROOT / "share" / "skill-index.yaml"
ACTIVITIES = ROOT / "share" / "activities.yaml"
FORMS = ("skills-dir", "plugin-subdirs", "root-dirs", "nested")
CI = ROOT / ".github" / "workflows" / "ci.yml"
RULE = ("a task an agent of the plan has to do that neither the model alone, the harness's "
        "built-in skills, the user's own sources nor Getty/skills cover well")
SKILL_LINE = re.compile(r'(?m)^      - \{name: ([a-z0-9-]+), topic: ([a-z-]+), use: "[^"]+", '
                        r'lines: (\d+), bytes: (\d+)(?:, note: "[^"]+")?\}$')


def section(text, key):
    """The block of a top-level key, up to the next top-level key."""
    m = re.search(r"(?ms)^%s:\n(.*?)(?=^\S|\Z)" % re.escape(key), text)
    return m.group(1) if m else ""


def collections():
    """id -> the text of its entry."""
    parts = re.split(r"(?m)^  - id: ", section(read(INDEX), "collections"))[1:]
    return {p.split("\n", 1)[0].strip(): p for p in parts}


def skill_names(text):
    return [m[0] for m in SKILL_LINE.findall(text)]


def index_topics():
    return {m.group(1): m.group(0) for m in
            re.finditer(r"(?m)^  - \{id: ([a-z-]+), .*\}$", section(read(INDEX), "topics"))}


def overview_topics():
    return set(re.findall(r"(?m)^  - id: (\S+)", read(ACTIVITIES)))


class SkillIndexTest(unittest.TestCase):
    @unittest.skipUnless(yaml, "PyYAML is not installed")
    def test_the_index_is_valid_yaml_and_the_text_view_matches(self):
        data = yaml.safe_load(read(INDEX))
        self.assertEqual(sorted(c["id"] for c in data["collections"]), sorted(collections()))
        self.assertEqual(sorted(t["id"] for t in data["topics"]), sorted(index_topics()))
        self.assertIn(RULE, data["rule"])
        self.assertEqual(sorted(p["id"] for p in data["pointers"]), ["claude-dnd-skill", "music-composition-skills"])
        for p in data["pointers"]:
            self.assertEqual(set(p), {"id", "source", "pin", "license", "gap", "why-not"}, p["id"])
        for c in data["collections"]:
            self.assertEqual(len(c["skills"]), len(SKILL_LINE.findall(collections()[c["id"]])), c["id"])
            for s in c["skills"]:
                self.assertEqual(set(s) - {"note"}, {"name", "topic", "use", "lines", "bytes"}, c["id"])

    def test_every_entry_has_a_pin_a_licence_a_way_in_and_skills_with_topics(self):
        found = collections()
        self.assertGreaterEqual(len(found), 9)
        for ident, text in found.items():
            source = re.search(r"(?m)^    source: (https://github\.com/[\w.-]+/[\w.-]+)$", text)
            self.assertTrue(source, "%s: no source" % ident)
            pin = re.search(r"(?m)^    pin: \{sha: ([0-9a-f]+), date: \d{4}-\d\d-\d\d(?:, tag: \S+)?\}$", text)
            self.assertTrue(pin, "%s: no pin" % ident)
            self.assertRegex(pin.group(1), r"^[0-9a-f]{40}$", ident)
            self.assertRegex(text, r'(?m)^    license: "[^"]+"$', ident)
            form = re.search(r"(?m)^    form: (\S+)$", text).group(1)
            self.assertIn(form, FORMS, ident)
            # the way in is the link of the read commit, never a moving branch
            self.assertRegex(text, r"(?m)^      add: %s/tree/%s$" % (re.escape(source.group(1)), pin.group(1)),
                             ident)
            # path names exactly the listed skill folders, so `skilletor available` offers only
            # what the index lists (a whole collection would bring unread and unsafe skills)
            path = re.search(r"(?m)^      path: \[(\S.*)\]$", text)
            self.assertTrue(path, "%s: no path" % ident)
            folders = [f.strip() for f in path.group(1).split(",")]
            self.assertEqual(sorted(f.rsplit("/", 1)[-1] for f in folders), sorted(skill_names(text)),
                             "%s: path is not the listed skill folders" % ident)
            if form == "skills-dir":
                self.assertEqual([f for f in folders if not re.match(r"^skills/[a-z0-9-]+$", f)], [], ident)
            for key in ("plugin", "risks", "skills"):
                self.assertRegex(text, r"(?m)^    %s:" % key, "%s lacks %s" % (ident, key))
            self.assertRegex(text, r'(?m)^      - "', "%s: no risk line" % ident)
            skills = SKILL_LINE.findall(text)
            self.assertTrue(skills, "%s: no skill" % ident)
            self.assertEqual(len(skills), len(re.findall(r"(?m)^      - \{name: ", text)),
                             "%s: a skill line out of shape" % ident)

    def test_every_topic_is_one_of_the_overview_or_of_the_index(self):
        own, overview = index_topics(), overview_topics()
        self.assertLessEqual({"marketing", "product", "science", "office-admin", "notes", "leadership",
                              "creative"}, set(own))
        self.assertFalse(set(own) & overview, "an index topic shadows a topic of activities.yaml")
        for ident, line in own.items():
            # one line names the user's work that points at it, so an agent per activity can follow
            self.assertRegex(line, r'name: "[^"]+", points: "[^"]+"', ident)
        used = set()
        names = []
        for ident, text in collections().items():
            for name, topic, lines, size in SKILL_LINE.findall(text):
                self.assertIn(topic, set(own) | overview, "%s/%s: unknown topic %s" % (ident, name, topic))
                self.assertGreater(int(lines), 0)
                self.assertGreater(int(size), 0)
                used.add(topic)
                names.append(name)
        self.assertEqual(set(own) - used, set(), "an index topic no skill points at")
        self.assertEqual(len(names), len(set(names)), "the index lists a skill name twice")

    def test_same_names_name_one_source_to_prefer(self):
        found = collections()
        listed = section(read(INDEX), "same-names")
        # review B-N1: `propose:` read as an order to offer these seven; `prefer:` names a choice
        rows = re.findall(r"(?m)^  - \{name: ([a-z0-9-]+), in: \[(.*)\], prefer: ([a-z0-9-]+)\}$", listed)
        self.assertTrue(rows)
        self.assertEqual(len(rows), len(re.findall(r"(?m)^  - ", listed)), "a same-names row out of shape")
        self.assertNotIn("propose:", read(INDEX))
        for name, where, prefer in rows:
            self.assertIn(prefer, found, name)
            self.assertGreaterEqual(len(where.split(",")), 2, name)
            # only a name of the read selection: prefer points at the collection that lists it
            self.assertIn(name, skill_names(found[prefer]), "%s: not in the skills of %s" % (name, prefer))
        # since `path` keeps the second name out, the table is for a source added without it
        head = squash("\n".join(l.lstrip("# ") for l in read(INDEX).splitlines() if l.startswith("#")))
        self.assertIn("take it from the collection in `prefer`, which lists it; with the listed `path` "
                      "no second source offers the name, so this holds for a source added without `path`",
                      head)
        # knowledge-work-plugins keeps content-strategy under small-business, not marketing
        self.assertIn("content-strategy, in: [marketingskills, knowledge-work-plugins/small-business]", listed)

    def test_a_directory_is_a_place_to_browse_with_no_skills(self):
        parts = re.split(r"(?m)^  - id: ", section(read(INDEX), "directories"))[1:]
        self.assertTrue(parts)
        for text in parts:
            ident = text.split("\n", 1)[0].strip()
            self.assertRegex(text, r"(?m)^    source: https://github\.com/\S+$", ident)
            self.assertRegex(text, r"(?m)^    pin: \{sha: [0-9a-f]{40}, date: \d{4}-\d\d-\d\d\}$", ident)
            self.assertNotRegex(text, r"(?m)^    skills:", ident)
            use = squash(text)
            self.assertIn("every find gets the full checks of skill-search.md and its own yes", use, ident)
            self.assertIn("only github.com links count", use, ident)

    def test_a_pointer_is_named_never_installed_from_the_index(self):
        parts = re.split(r"(?m)^  - id: ", section(read(INDEX), "pointers"))[1:]
        self.assertEqual(sorted(p.split("\n", 1)[0].strip() for p in parts),
                         ["claude-dnd-skill", "music-composition-skills"])
        for text in parts:
            ident = text.split("\n", 1)[0].strip()
            self.assertRegex(text, r"(?m)^    source: https://github\.com/\S+$", ident)
            self.assertRegex(text, r"(?m)^    pin: \{sha: [0-9a-f]{40}, date: \d{4}-\d\d-\d\d(?:, tag: \S+)?\}$", ident)
            for key in ("license", "gap", "why-not"):
                self.assertRegex(text, r'(?m)^    %s: "[^"]+"$' % key, "%s lacks %s" % (ident, key))
            self.assertNotRegex(text, r"(?m)^    (?:skills|install):", ident)
        head = squash("\n".join(l.lstrip("# ") for l in read(INDEX).splitlines() if l.startswith("#")))
        self.assertIn("never installed from here", head)

    def test_creative_skills_carry_their_conditions(self):
        found = collections()
        for ident in ("screenwriting-skills", "baoyu-skills", "generative-media-skills", "pattern-making-skill"):
            self.assertIn(ident, found)
        self.assertIn("body in Chinese; the user cannot read what the agent is told",
                      squash(found["screenwriting-skills"]))
        baoyu = squash(found["baoyu-skills"])
        self.assertIn("propose only where an image backend is there (Codex imagegen or an image key of the user)",
                      baoyu)
        self.assertIn("its own bun or npx scripts, not getty-bun", baoyu)

    def test_the_head_says_what_the_index_is_and_is_not(self):
        head = squash("\n".join(l.lstrip("# ") for l in read(INDEX).splitlines() if l.startswith("#")))
        for words in ("a list of checked candidates at a pin, never a promise",
                      "check freshness and licence again", "nothing without the user's yes",
                      "skill-search.md", "never globally"):
            self.assertIn(words, head)
        text = read(INDEX)
        self.assertFalse(re.search(r"[^\x00-\x7f]", text), "the index is plain ASCII")
        self.assertNotIn("/home/", text)
        # the rule is data too, not only a comment a weak model skips
        self.assertRegex(text, r'(?m)^rule: "[^"]+"$')
        rule = squash(re.search(r'(?m)^rule: "([^"]+)"$', text).group(1))
        for words in (RULE, "No gap, no proposal", "never a topic's whole list", "usually none to two per agent"):
            self.assertIn(words, rule)
        # the probe measured the narrowed sources (path = the listed folders)
        self.assertRegex(head, r"skilletor available offered (\d+) skills, exactly the (\1) listed")
        self.assertNotIn("the user's own skills (Getty/skills", squash(text))
        # review B-L1: the index's topics read as more activities to offer in the talk
        self.assertIn("the index's topics are no activities to offer; they only sort the reserve", head)
        self.assertNotIn("an activity the user confirms may get an agent of its own", head)
        # review B-N2: without path, the root-dirs and nested sources offered nothing either
        self.assertIn("pattern-making 1, and no skill from the plugin-subdirs, root-dirs and nested ones",
                      head)
        self.assertIn("and a plugin-subdirs, root-dirs or nested one nothing", head)
        # example-skills brings doc-coauthoring, internal-comms and webapp-testing (and more)
        self.assertIn("example-skills@anthropic-agent-skills", squash(collections()["anthropics-skills"]))

    def test_a_skill_is_proposed_only_for_a_gap(self):
        # no candy store: the index is a reserve, a proposal names the gap it fills
        rule = RULE
        search = squash(read(REFS / "skill-search.md").partition("## Search and rate")[2].partition("\n## ")[0])
        head = squash("\n".join(l.lstrip("# ") for l in read(INDEX).splitlines() if l.startswith("#")))
        for text in (search, head):
            for words in (rule, "No gap, no proposal", "never a topic's whole list",
                          "usually none to two per agent", "a reserve to look a gap up in, not a list to offer",
                          "nothing here knows NDA triage, so"):
                self.assertIn(words.replace("`", ""), text.replace("`", ""))
        self.assertIn("Install only the skills that fill a named gap", read(REFS / "skill-search.md"))
        reuse = read(README).partition("## Reusing skills")[2].partition("\n## ")[0]
        for text in (read(REFS / "skill-search.md"), read(INDEX), read(ACTIVITIES), reuse):
            # a pointer by topic reads as a shopping list to a weak model
            self.assertNotRegex(squash(text), r"(?i)skills (?:the topic really needs|of its topic)\b|"
                                              r"worth checking for this topic|Propose few, not many|"
                                              r"\bby topic\b|worth proposing|skill-index\.yaml, topic|"
                                              r"\(docx, xlsx, pdf, pptx\) and more")
        self.assertIn("only for a gap no other source fills", squash(reuse))
        for line in re.findall(r"(?m)^ +- \{name: \"skill index.*$", read(ACTIVITIES)):
            self.assertIn('where: "<check for a named gap only: share/skill-index.yaml>"', line)

    def test_the_texts_point_at_the_index(self):
        search = squash(read(REFS / "skill-search.md").partition("## Search and rate")[2].partition("\n## ")[0])
        self.assertIn("`share/skill-index.yaml`", search)
        # after the user's own sources, before the sources of the topics
        self.assertLess(search.index("`skilletor available`"), search.index("`share/skill-index.yaml`"))
        self.assertLess(search.index("`share/skill-index.yaml`"), search.index("`share/activities.yaml`"))
        # a plain copy instead of skilletor: the same checks and yes, the notice goes along
        trust = squash(read(REFS / "skill-search.md").partition("## Trust and freshness")[2].partition("\n## ")[0])
        for words in ("may take a plain copy of the skill folder at that pinned commit",
                      "after the same checks and the user's yes", "the user's own copy (no updates",
                      "the collection's licence file (the root LICENSE where the folder has none)",
                      "a source line (repository, commit) go with it",
                      "CC BY-NC-SA also wants the author, a link to the licence and what was changed",
                      "A file the skill points at outside its folder comes with neither"):
            self.assertIn(words, trust)
        search = squash(read(REFS / "skill-search.md"))
        self.assertIn("a source added from the index offers only what the index lists", search)
        # review B-L2: skilletor 0.11.0 takes the folders on `add` (`--path`, repeatable); no hand edit
        # of skilletor.json, which a weak model skips (mutation: bring back "by hand")
        head = squash("\n".join(l.lstrip("# ") for l in read(INDEX).splitlines() if l.startswith("#")))
        for text in (search, head):
            self.assertIn("`skilletor add <id> <add> --path <dir> --path <dir> ... --project`", text)
            self.assertNotIn("by hand", text)
        self.assertNotIn("skilletor.json", head)    # skill-search.md still checks the pin there
        self.assertIn("../../CONNECTORS.md outside their folder, which neither skilletor nor a copy",
                      squash(read(INDEX)))
        overview = read(ACTIVITIES)
        self.assertIn("share/skill-index.yaml", overview)
        reuse = squash(read(README).partition("## Reusing skills")[2].partition("\n## ")[0])
        self.assertIn("share/skill-index.yaml", reuse)
        for repo in ("coreyhaines31/marketingskills", "phuryn/pm-skills", "K-Dense-AI/scientific-agent-skills",
                     "anthropics/knowledge-work-plugins", "anthropics/skills", "obsidianmd/obsidian-skills",
                     "deanpeters/Product-Manager-Skills", "alirezarezvani/claude-skills", "wondelai/skills",
                     "jtydhr88/screenwriting-skills", "JimLiu/baoyu-skills", "calesthio/generative-media-skills",
                     "adriendelmas/pattern-making-skill", "VoltAgent/awesome-agent-skills"):
            self.assertIn(repo, reuse)

    def test_ci_runs_the_yaml_check(self):
        # without PyYAML the parse test is skipped; CI installs it so a broken flow line fails there
        self.assertRegex(read(CI), r"(?m)^\s+(?:- )?run: python -m pip install pyyaml$")


if __name__ == "__main__":
    unittest.main()
