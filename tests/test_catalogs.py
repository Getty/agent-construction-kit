import datetime
import ipaddress
import json
import re

import unittest

from helpers import ROOT, Sandbox

# c94, c95: the two catalogs share/homelab/ and share/social-media/ are plain data for the
# AI. These tests keep their schema: the index and the group files agree, every row has
# the fields its kind needs, and no text carries a star count, a real address or the law
# named twice. PyYAML is not on CI's plain Python, so tests/yaml2json.ts parses the files
# with Bun's YAML reader on the kit's own getty-bun starter (the way the other tests run
# the commands); nothing here skips.
STARTER = ROOT / "bootstrap" / "getty-bun.sh"
ID = re.compile(r"^[a-z0-9-]+$")
DATE = re.compile(r"^\d{4}-\d\d-\d\d$")
TOOL_RULE = re.compile(r"^(?:Bash|PowerShell)\(.+\)$")
SSH_DOOR = re.compile(r"^(?:Bash|PowerShell)\(ssh[ :]")
IPV4 = re.compile(r"(?<![\w.])(\d{1,3}(?:\.\d{1,3}){3})(?![\w.]*\w)")
STARS = re.compile(r"(?i)\d+\s*(?:k\s*)?stars?\b")
DOC_NET = ipaddress.ip_network("192.0.2.0/24")
TOPICS = ("homelab", "social-media")

_cache = {}


def files(topic):
    return sorted((ROOT / "share" / topic).glob("*.yaml"))


def valid_date(v):
    if not isinstance(v, str) or not DATE.match(v):
        return False
    try:
        datetime.date.fromisoformat(v)
    except ValueError:
        return False
    return True


def nonempty_str(v):
    return isinstance(v, str) and v.strip() != ""


def keys_anywhere(node):
    if isinstance(node, dict):
        for k, v in node.items():
            yield k
            for x in keys_anywhere(v):
                yield x
    elif isinstance(node, list):
        for v in node:
            for x in keys_anywhere(v):
                yield x


class Catalogs(Sandbox):
    def load(self, topic):
        """(index, {group: file data}, {file name: raw text}); parsed once per run."""
        if topic not in _cache:
            paths = files(topic)
            self.assertTrue(paths, "share/%s/ has no *.yaml file. Write index.yaml and the group files." % topic)
            argv = ["bash", STARTER.as_posix(), "run", "tests/yaml2json.ts"] + [p.as_posix() for p in paths]
            r = self.run_cmd(*argv)
            self.assertEqual(r.returncode, 0, "yaml2json failed: %s" % r.stderr)
            parsed = json.loads(r.stdout)
            data = {pathlib_name(k): v for k, v in parsed.items()}
            texts = {p.name: p.read_text(encoding="utf-8", errors="replace") for p in paths}
            _cache[topic] = (data, texts)
        data, texts = _cache[topic]
        return data, texts

    def index(self, topic):
        data, _ = self.load(topic)
        self.assertIn("index.yaml", data, "share/%s/index.yaml is missing. Write it." % topic)
        idx = data["index.yaml"]
        self.assertIsInstance(idx, dict, topic)
        self.assertIsInstance(idx.get("groups"), list, "%s: groups" % topic)
        self.assertIsInstance(idx.get("entries"), list, "%s: entries" % topic)
        return idx

    def rows(self, topic):
        """{group id: [rows]}, from the group files named by the index."""
        data, _ = self.load(topic)
        out = {}
        for g in self.index(topic)["groups"]:
            f = data.get("%s.yaml" % g["id"])
            self.assertIsNotNone(f, "%s: group %s has no file %s.yaml" % (topic, g["id"], g["id"]))
            self.assertIsInstance(f, dict, "%s/%s.yaml" % (topic, g["id"]))
            self.assertIsInstance(f.get("entries"), list, "%s/%s.yaml: entries" % (topic, g["id"]))
            out[g["id"]] = f["entries"]
        return out

    def all_rows(self, topic):
        return {r["id"]: r for rows in self.rows(topic).values() for r in rows}

    # ---- both topics: the form

    def test_both_catalogs_have_index_and_group_files_in_the_form(self):
        for topic in TOPICS:
            with self.subTest(topic):
                data, _ = self.load(topic)
                idx = self.index(topic)
                group_ids = [g["id"] for g in idx["groups"]]
                for g in idx["groups"]:
                    self.assertTrue(ID.match(g.get("id", "")), g)
                    self.assertTrue(nonempty_str(g.get("name")), g)
                self.assertEqual(len(group_ids), len(set(group_ids)), "group ids repeat")
                self.rows(topic)
                extra = sorted(set(data) - {"index.yaml"} - set("%s.yaml" % g for g in group_ids))
                self.assertEqual(extra, [], "files that are no group's file")

    def test_index_entries_have_unique_ids_and_the_fields_every_entry_needs(self):
        for topic in TOPICS:
            with self.subTest(topic):
                idx = self.index(topic)
                groups = set(g["id"] for g in idx["groups"])
                ids = [e.get("id") for e in idx["entries"]]
                self.assertEqual(len(ids), len(set(ids)), "ids repeat in the %s index" % topic)
                self.assertTrue(ids, "no entry")
                for e in idx["entries"]:
                    with self.subTest(e.get("id")):
                        self.assertTrue(isinstance(e.get("id"), str) and ID.match(e["id"]), e)
                        self.assertTrue(nonempty_str(e.get("name")), e)
                        self.assertIn(e.get("group"), groups, e)
                        w = e.get("words")
                        self.assertTrue(isinstance(w, list) and w and all(nonempty_str(x) for x in w), e)

    def test_every_index_entry_has_exactly_one_row_in_its_group_file_and_no_row_is_extra(self):
        for topic in TOPICS:
            with self.subTest(topic):
                idx = self.index(topic)
                rows = self.rows(topic)
                for group, rs in rows.items():
                    with self.subTest(group):
                        in_file = [r.get("id") for r in rs]
                        expect = [e["id"] for e in idx["entries"] if e["group"] == group]
                        self.assertEqual(sorted(in_file), sorted(expect))
                        self.assertEqual(len(in_file), len(set(in_file)), "a row repeats")

    # ---- homelab rows

    def test_homelab_rows_have_reach_damage_probe_and_readonly(self):
        for rid, r in self.all_rows("homelab").items():
            with self.subTest(rid):
                self.assertTrue(nonempty_str(r.get("reach")), "reach")
                self.assertTrue(nonempty_str(r.get("damage")), "damage")
                probe = r.get("probe")
                self.assertTrue(isinstance(probe, dict) and probe, "probe is a mapping with unix and/or win")
                self.assertTrue(set(probe) <= {"unix", "win"}, "probe keys %s" % sorted(probe))
                self.assertTrue(all(nonempty_str(v) for v in probe.values()), "probe values")
                ro = r.get("readonly")
                self.assertIsInstance(ro, dict, "readonly")
                state = ro.get("state")
                self.assertIn(state, ("documented", "unverified", "none"), "readonly.state")
                if state in ("documented", "unverified"):
                    self.assertTrue(nonempty_str(ro.get("name")), "readonly.name")
                if state in ("none", "unverified"):
                    self.assertTrue(nonempty_str(ro.get("how")), "readonly.how")

    def test_homelab_ask_is_at_most_five_bash_or_powershell_patterns_and_never_ssh(self):
        for rid, r in self.all_rows("homelab").items():
            with self.subTest(rid):
                ask = r.get("ask")
                self.assertIsInstance(ask, list, "ask")
                self.assertLessEqual(len(ask), 5, "ask")
                for a in ask:
                    self.assertTrue(isinstance(a, str) and TOOL_RULE.match(a), a)
                    self.assertFalse(SSH_DOOR.match(a), "the ssh door is once per lab: %s" % a)

    def test_homelab_tools_have_kind_by_checked_and_a_getty_skill_names_its_source(self):
        for rid, r in self.all_rows("homelab").items():
            with self.subTest(rid):
                tools = r.get("tools")
                self.assertIsInstance(tools, list, "tools")
                for t in tools:
                    self.assertIn(t.get("kind"), ("cli", "mcp", "skill"), t)
                    self.assertIn(t.get("by"), ("vendor", "third", "getty"), t)
                    self.assertTrue(valid_date(t.get("checked")), t)
                    self.assertTrue(nonempty_str(t.get("source")), t)
                    if t["kind"] == "skill":
                        self.assertEqual(t["source"], "Getty/skills", t)
                        self.assertTrue(nonempty_str(t.get("name")), t)

    def test_homelab_with_cut_and_platform_name_what_exists(self):
        idx = self.index("homelab")
        ids = set(e["id"] for e in idx["entries"])
        for e in idx["entries"]:
            with self.subTest(e["id"]):
                if "with" in e:
                    self.assertIn(e["with"], ids, "with")
                if "platform" in e:
                    self.assertIn(e["platform"], ("windows", "macos"), "platform")
        for rid, r in self.all_rows("homelab").items():
            with self.subTest(rid):
                if "with" in r:
                    self.assertIn(r["with"], ids, "with")
                if "platform" in r:
                    self.assertIn(r["platform"], ("windows", "macos"), "platform")
                if "cut" in r:
                    apart = r["cut"].get("apart")
                    self.assertTrue(isinstance(apart, list) and apart, "cut.apart")
                    for a in apart:
                        self.assertIn(a, ids, "cut.apart")

    # ---- social media

    def test_social_index_kinds_and_families_agree_both_ways(self):
        idx = self.index("social-media")
        by_id = dict((e["id"], e) for e in idx["entries"])
        for e in idx["entries"]:
            with self.subTest(e["id"]):
                self.assertIn(e.get("kind"), ("platform", "family", "task", "access"), e)
                if "family" in e:
                    fam = by_id.get(e["family"])
                    self.assertIsNotNone(fam, "family %s does not exist" % e["family"])
                    self.assertEqual(fam["kind"], "family", e["family"])
                    self.assertIn(e["id"], fam.get("members", []), "the family does not list it")
                if "members" in e:
                    self.assertEqual(e["kind"], "family", "members only on a family")
                    for m in e["members"]:
                        self.assertIn(m, by_id, "member %s does not exist" % m)
                        self.assertEqual(by_id[m].get("family"), e["id"], "member %s names no such family" % m)

    def test_social_platform_and_family_rows_have_automation_skill_gates_checked(self):
        idx = self.index("social-media")
        kinds = dict((e["id"], e["kind"]) for e in idx["entries"])
        access = set(i for i, k in kinds.items() if k == "access")
        for rid, r in self.all_rows("social-media").items():
            if kinds[rid] not in ("platform", "family"):
                continue
            with self.subTest(rid):
                a = r.get("automation")
                self.assertIsInstance(a, dict, "automation")
                self.assertTrue(nonempty_str(a.get("rule")), "automation.rule")
                self.assertTrue(valid_date(a.get("as_of")), "automation.as_of")
                s = r.get("skill")
                if s != "none":
                    self.assertIsInstance(s, dict, "skill is none or a mapping")
                    self.assertEqual(s.get("source"), "Getty/skills", "skill.source")
                    self.assertTrue(nonempty_str(s.get("name")), "skill.name")
                g = r.get("gates")
                self.assertTrue(isinstance(g, list) and g, "gates")
                self.assertTrue(valid_date(r.get("checked")), "checked")
                if "via" in r:
                    self.assertIn(r["via"], access, "via")

    def test_social_task_rows_have_a_threshold_and_the_browser_machine_row_its_skill(self):
        idx = self.index("social-media")
        kinds = dict((e["id"], e["kind"]) for e in idx["entries"])
        rows = self.all_rows("social-media")
        for rid, r in rows.items():
            if kinds[rid] == "task":
                with self.subTest(rid):
                    self.assertTrue(nonempty_str(r.get("threshold")), "threshold")
        self.assertEqual(kinds.get("browser-machine"), "access", "browser-machine is an access entry")
        self.assertEqual(rows["browser-machine"].get("skill"),
                         {"source": "Getty/skills", "name": "browser-machine"})

    # ---- both topics: what no text may carry

    def test_no_star_counts_in_either_catalog(self):
        for topic in TOPICS:
            data, texts = self.load(topic)
            for name, node in data.items():
                with self.subTest("%s/%s" % (topic, name)):
                    self.assertNotIn("stars", [str(k).lower() for k in keys_anywhere(node)])
                    self.assertEqual(STARS.findall(texts[name]), [])

    def test_examples_use_documentation_addresses_only(self):
        for topic in TOPICS:
            _, texts = self.load(topic)
            for name, text in texts.items():
                with self.subTest("%s/%s" % (topic, name)):
                    bad = []
                    for m in IPV4.findall(text):
                        try:
                            ok = m == "127.0.0.1" or ipaddress.ip_address(m) in DOC_NET
                        except ValueError:
                            ok = False
                        if not ok:
                            bad.append(m)
                    self.assertEqual(bad, [], "use 192.0.2.x for examples (127.0.0.1 is allowed)")

    def test_eu_ai_act_stands_once_in_the_social_index_and_nowhere_else(self):
        for topic in TOPICS:
            _, texts = self.load(topic)
            for name, text in texts.items():
                with self.subTest("%s/%s" % (topic, name)):
                    n = text.count("eu-ai-act")
                    if (topic, name) == ("social-media", "index.yaml"):
                        self.assertEqual(n, 1, "the index names the law once")
                    else:
                        self.assertEqual(n, 0)


def pathlib_name(p):
    return p.replace("\\", "/").rsplit("/", 1)[-1]


if __name__ == "__main__":
    unittest.main()
