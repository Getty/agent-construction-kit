import re
import unittest

from helpers import ROOT

# c97: share/activities.yaml names the tags of share/signals.yaml and points at the two
# catalogs. Plain text reads, like tests/test_conversation.py: no PyYAML on CI's plain Python.
ACTIVITIES = ROOT / "share" / "activities.yaml"
SIGNALS = ROOT / "share" / "signals.yaml"


def topics():
    text = ACTIVITIES.read_text()
    return {m.group(1): m.group(0) for m in re.finditer(
        r"(?ms)^  - id: (\S+)\n.*?(?=^  - id: |\Z)", text)}


def signal_tags(block):
    listed = re.search(r"(?m)^    signals: \[(.*)\]", block).group(1)
    return [t.strip() for t in listed.split(",") if t.strip()]


class ActivitiesWiringTest(unittest.TestCase):
    def test_homelab_names_the_new_system_signals(self):
        tags = signal_tags(topics()["homelab"])
        for t in ("talos", "lima", "orbstack", "virtualbox", "apple-container", "immich",
                  "jellyfin", "terraform", "vagrant"):
            self.assertIn(t, tags)

    def test_every_listed_signal_is_a_tag_of_signals_yaml(self):
        known = set(re.findall(r"(?m)^\s+tag: (\S+)", SIGNALS.read_text()))
        for ident, block in topics().items():
            for t in signal_tags(block):
                self.assertIn(t, known, "%s: %s is no tag of signals.yaml" % (ident, t))

    def test_the_catalogs_are_named_as_sources_and_exist(self):
        found = topics()
        for topic in ("homelab", "social-media"):
            where = "share/%s/index.yaml" % topic
            self.assertRegex(found[topic], r"(?m)^      - \{[^}\n]*where: \"?%s\"?[^}\n]*\}$" % re.escape(where))
            self.assertTrue((ROOT / where).is_file(), where)
