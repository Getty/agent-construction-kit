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

    # ---- c100 (hub review of debac7a) and c98: the homelab rows

    def probes(self):
        for rid, r in self.all_rows("homelab").items():
            p = r.get("probe")
            if isinstance(p, dict):
                for k, v in p.items():
                    if isinstance(v, str):
                        yield rid, k, v

    def header(self, name):
        """The leading comment lines of a homelab file, flattened to one line."""
        _, texts = self.load("homelab")
        lines = []
        for l in texts[name].splitlines():
            if not l.startswith("#"):
                break
            lines.append(l.lstrip("#").strip())
        return " ".join(x for x in lines if x)

    def group_headers(self):
        _, texts = self.load("homelab")
        return [n for n in sorted(texts) if n != "index.yaml"]

    def test_no_probe_carries_an_angle_bracket_placeholder(self):
        # c100: placeholders follow the header's $NAME convention (<alias>, <site>, <server folder>)
        for rid, k, v in self.probes():
            with self.subTest("%s.%s" % (rid, k)):
                self.assertNotRegex(v, r"<[A-Za-z][\w ]*>", "use a $NAME the user fills: " + v)

    def test_the_minio_probe_does_not_list_anything(self):
        # c100 P1: `mc ls` lists buckets, and the row's readonly is "no listing"
        row = self.all_rows("homelab")["minio"]
        probe = row.get("probe")
        self.assertTrue(isinstance(probe, dict) and probe, "minio keeps a probe")
        for k, v in probe.items():
            self.assertNotRegex(v, r"\bmc\s+ls\b", "minio probe.%s lists: %s" % (k, v))

    def test_no_ask_is_a_whole_tool_pattern_and_redfish_asks_for_the_destroying_ipmitool_forms(self):
        for rid, r in self.all_rows("homelab").items():
            for a in r.get("ask") or []:
                with self.subTest("%s %s" % (rid, a)):
                    self.assertNotRegex(a, r"^(?:Bash|PowerShell)\(ipmitool \*\)$", "name the destroying subcommands")
        ask = self.all_rows("homelab")["redfish"]["ask"]
        self.assertLessEqual(len(ask), 5)
        for sub in ("chassis power", "user", "mc reset", "raw"):
            with self.subTest(sub):
                self.assertTrue(any("ipmitool" in a and sub in a for a in ask), "redfish ask lacks ipmitool %s: %s" % (sub, ask))

    def test_hyperv_is_reached_over_ssh_not_powershell_remoting(self):
        reach = self.all_rows("homelab")["hyperv"]["reach"].lower()
        self.assertNotIn("remoting", reach)
        self.assertIn("ssh", reach)

    def test_portainer_readonly_is_unverified(self):
        # c100 P9: the Read-Only roles are Business Edition; none found for the Community Edition
        self.assertEqual(self.all_rows("homelab")["portainer"]["readonly"]["state"], "unverified")

    def test_checkmk_reach_names_the_api_path_of_2_4_and_older(self):
        reach = self.all_rows("homelab")["checkmk"]["reach"]
        self.assertIn("/api/1.0", reach)
        self.assertIn("2.4", reach)

    def test_inferred_marks_probes_and_asks_that_are_no_vendor_source(self):
        # c100 P7: a row may carry inferred: [probe] | [ask] | [probe, ask]
        rows = self.all_rows("homelab")
        for rid, r in rows.items():
            if "inferred" in r:
                with self.subTest(rid):
                    inf = r["inferred"]
                    self.assertTrue(isinstance(inf, list) and inf and set(inf) <= {"probe", "ask"}, inf)
        want = {"unraid": ["probe"], "synology": ["probe", "ask"], "node-red": ["probe", "ask"], "minecraft": ["ask"]}
        for rid, fields in want.items():
            for f in fields:
                with self.subTest("%s %s" % (rid, f)):
                    self.assertIn(f, rows[rid].get("inferred") or [], "%s: `inferred` must name %s" % (rid, f))
        for name in self.group_headers():
            with self.subTest(name):
                self.assertRegex(self.header(name), r"#?\s*inferred\b", "the header documents `inferred`")

    def test_no_probe_carries_a_secret_in_argv_or_curl_k_beside_a_curl_config(self):
        # c98: the secret stands in the file the user names, never in argv
        for rid, k, v in self.probes():
            with self.subTest("%s.%s" % (rid, k)):
                self.assertNotRegex(v, r"\s-u\s+\S*:\S+", "user:password in argv")
                self.assertNotRegex(v, r"\s-P\s*\S", "password in argv")
                if not v.lstrip().startswith("curl"):
                    self.assertNotRegex(v, r"\s-w\s", "-w takes a password")
                self.assertNotRegex(v, r"""-H\s+(["'])[^"']*\$""", "a $VAR inside -H is a secret in argv")
                if re.search(r"\scurl\b|^curl\b", v) and re.search(r"\s-[A-Za-z]*K\b|--config\b", v):
                    self.assertNotRegex(v, r"\s-[A-Za-z]*k[A-Za-z]*(?=\s)|--insecure", "-k beside a credential file")

    def probe_paragraph(self, name):
        m = re.search(r"\bprobe\s+\{unix, win\}:(.*?)(?=\bask\s)", self.header(name))
        self.assertIsNotNone(m, "%s: header has no probe paragraph" % name)
        return m.group(1)

    def probes_by_group(self):
        ids = dict((rid, []) for rid in self.all_rows("homelab"))
        for rid, _, v in self.probes():
            ids[rid].append(v)
        _, texts = self.load("homelab")
        return dict((n, [v for rid, vs in ids.items() for v in vs
                         if re.search(r"(?m)^\s*(?:-\s+id:\s*)?%s:?\s*$" % re.escape(rid), texts[n])])
                    for n in self.group_headers())

    def test_c103_a_curl_k_probe_without_a_config_has_a_cacert_way_in_the_header(self):
        grouped = self.probes_by_group()
        self.assertEqual(set(v for vs in grouped.values() for v in vs),
                         set(v for _, _, v in self.probes()), "every probe belongs to a group file")
        for name, probes in sorted(grouped.items()):
            bare = [v for v in probes
                    if re.search(r"\bcurl\b", v)
                    and re.search(r"\s(?:-[A-Za-z]*k[A-Za-z]*|--insecure)(?=\s)", v)
                    and not re.search(r"\s-[A-Za-z]*K\b|--config\b", v)]
            if bare:
                with self.subTest(name):
                    self.assertRegex(self.header(name), r"--cacert\s+<file>",
                                     "%s has `curl -k` with no config (%s): the header says how such a probe "
                                     "trusts a self-signed certificate" % (name, bare[0]))

    def test_c103_the_header_of_a_mc_stat_probe_says_it_names_metadata(self):
        hit = [n for n, probes in sorted(self.probes_by_group().items())
               if any(re.search(r"\bmc\s+stat\b", v) for v in probes)]
        self.assertEqual(hit, ["storage.yaml"], "minio's probe is `mc stat` of one object")
        for name in hit:
            self.assertRegex(self.probe_paragraph(name), r"(?i)\bmetadata\b",
                             "%s: a probe prints one object's metadata, not only names or a version" % name)

    def test_c104_no_probe_targets_this_machine(self):
        # the probe is run from here; inside `ssh <host> ...` localhost is that host
        for rid, k, v in self.probes():
            if v.startswith("ssh "):
                continue
            with self.subTest("%s.%s" % (rid, k)):
                self.assertNotRegex(v, r"(?i)://(?:localhost|127\.0\.0\.1)\b", "reaches nothing on a remote host: " + v)

    def test_wsl_ask_covers_unregister_for_powershell_too(self):
        ask = self.all_rows("homelab")["wsl"]["ask"]
        self.assertTrue(any(re.match(r"PowerShell\(wsl\.exe\s+--unregister", a) for a in ask), ask)
        self.assertLessEqual(len(ask), 5)

    def test_the_group_headers_name_both_bash_and_powershell_as_accepted_ask_patterns(self):
        for name in self.group_headers():
            with self.subTest(name):
                m = re.search(r"\bask\s+(.*?)(?=\btools\s+candidates)", self.header(name))
                self.assertIsNotNone(m, "header has no ask paragraph")
                self.assertIn("Bash(", m.group(1))
                self.assertIn("PowerShell(", m.group(1))

    def test_the_index_header_says_what_the_check_reads_and_what_a_split_does_to_agent(self):
        head = self.header("index.yaml")
        # c98: the check reads the `agent` values too, not only the ids
        self.assertNotIn("reads the ids below as text", head)
        self.assertRegex(head, r"ack-team check`? reads[^.]{0,80}`agent`")
        # c98: the example for "the user's words name it" is no catalog id
        ids = set(e["id"] for e in self.index("homelab")["entries"])
        for ex in re.findall(r"<lab>-([a-z0-9-]+)", head):
            self.assertNotIn(ex, ids, "the example <lab>-%s is a catalog id" % ex)
        # c100 P6: two entries with the same agent (Docker/Podman, Tailscale/Headscale)
        sentences = re.split(r"\.\s", head)
        self.assertTrue(any(re.search(r"(?i)same\s+`?agent`?", s) and "second" in s and "cut" in s and "own" in s
                            for s in sentences),
                        "the header lacks a sentence: same `agent`, the cut parts them, the second gets its own name from its id")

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
