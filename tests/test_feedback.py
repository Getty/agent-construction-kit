import json
import os
import re
import stat
import unittest

from helpers import ROOT, Sandbox

AF = str(ROOT / "bin" / "ack-feedback")
NT = os.name == "nt"

# Dummy secrets of every kind the export hides; none may reach the file.
SECRETS = {
    "anthropic": "sk-" "ant-api03-DUMMYdummy0123456789abcdefXYZ",
    "github": "ghp_" "DUMMYdummy0123456789abcdefghijklmnopq",
    "bearer": "dummyBearerValue1234567890",
    "jwt": "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkdW1teSJ9.c2lnbmF0dXJlZHVtbXk",
    "key-body": "b3BlbnNzaC1rZXktdjEAAAAADUMMY",
    "env-key": "mmx-dummy-value-123",
    "json-token": "tok-dummy-456",
    "password": "hunter2hunter2",
    "url-password": "pa55word",
}
SECRET_TEXT = "\n".join([
    "export MINIMAX_API_KEY=%s" % SECRETS["env-key"],
    '{"ANTHROPIC_AUTH_TOKEN": "%s"}' % SECRETS["json-token"],
    "DB_PASSWORD=%s" % SECRETS["password"],
    "keys %s %s" % (SECRETS["anthropic"], SECRETS["github"]),
    "Authorization: Bearer %s" % SECRETS["bearer"],
    "jwt %s" % SECRETS["jwt"],
    "-----BEGIN OPENSSH PRIVATE KEY-----\n%s\n-----END OPENSSH PRIVATE KEY-----" % SECRETS["key-body"],
    "git clone https://alice:%s@git.example.org/shop.git" % SECRETS["url-password"],
    "hosts 192.0.2.10 and nas-b",
])

# Secrets in the forms a session of the kit carries them, each with LEAK in the secret part;
# they go into tool inputs (Bash, PowerShell, Write, Edit), results, the AI's text and a subagent.
FORMS = [
    'export GLM_API_KEY="9f8e7d6c5b4a39281706f5e4d3c2b1a0.LEAKquotedexport"',
    "export ZAI_TOKEN='LEAKsinglequoted123'",
    'export MINIMAX_API_KEY=LEAKplainexport',
    '{\n  "env": {\n    "MINIMAX_API_KEY": "LEAKwritejson456"\n  }\n}',
    'curl -d \'{"password":"LEAKcurljson789"}\' https://api.example.com/login',
    "mysql -u root -pLEAKmysqlp42 shopdb",
    "curl -u admin:LEAKcurlu55 https://api.example.com/",
    "tool --password LEAKpwspace321 --api-key LEAKapikeyflag11",
    "tool --password=LEAKpweq654 --token=LEAKtokeq987",
    'STRIPE_SECRET="LEAKeditenvquoted"',
    'curl -H "Authorization: Bearer LEAKbearerinjson12345" https://x.example',
    '$env:ZAI_API_KEY = "LEAKpsenv1234"',
    "< authorization: bearer LEAKlowerbearer12345678",
    "Cookie: session=LEAKcookie9876abc",
    "-----BEGIN PGP PRIVATE KEY BLOCK-----\n\nlQOYBF LEAKpgpbody\n-----END PGP PRIVATE KEY BLOCK-----",
    "LEAKsplitkeytail0AAAAB3NzaC1yc2EAAAADAQABAAABAQ\n-----END RSA PRIVATE KEY-----",
    "DB_PASS=LEAKdbpass42 ADMIN_PASSWORD=LEAKUPPERCASE99",
    "note: SOME_TOKEN=LEAKafternote",
    "https://hooks.sl" "ack.com/services/T0001ABCD/B0002EFGH/LEAKslackhook0123456789",
    "sk_" "live_51LEAKstripeLiveKey000aaaBBBccc ASIALEAKTEMPKEY00012 ya29.LEAKgoogleoauthaccesstoken0123",
    "machine example.com login sam password LEAKnetrc777",
    "sshpass -p LEAKsshpass1 ssh pve",
    '{"auths":{"registry.example.com":{"auth":"LEAKc2FtOmRvY2tlcg=="}}}',
    "GET https://maps.example.com/api?key=LEAKquerykey123&sig=LEAKsig1",
    "Author: Sam <sam.smith.LEAK@firma.example>",
    # review 2: any syntax joining a secret's name and its value, names with a suffix, keys without a name
    '[Environment]::SetEnvironmentVariable("OPENAI_API_KEY", "LEAKpssetenv01", "User")',
    "setx ZAI_API_KEY LEAKsetx0001",
    "Set-Item -Path Env:MINIMAX_API_KEY -Value LEAKsetitem01",
    'ConvertTo-SecureString "LEAKsecstr01" -AsPlainText -Force',
    'Invoke-RestMethod -Headers @{ Authorization = "LEAKpshashauth" } -Uri https://x.example',
    "my %cfg = (password => 'LEAKperlfat', user => 'shop');",
    "'password' => 'LEAKphparrow',",
    'apiKey := "LEAKgowalrus"',
    "API_KEY ?= LEAKmakeq01",
    "env:\n  - name: OPENAI_API_KEY\n    value: LEAKk8svalue01",
    "OPENAI_API_KEY_2=LEAKsuffix01 API_KEY_PROD=LEAKsuffix02 GITHUB_TOKEN_RO=LEAKsuffix03",
    "CREATE USER shop WITH PASSWORD 'LEAKsqlcreate'; ALTER USER x IDENTIFIED BY 'LEAKsqlident';",
    "redis-cli -a LEAKredis01 ping",
    "password: correct LEAKhorse LEAKbattery",
    "DB_PASSWORD='$ecretLEAKdollar'",
    "here is my key 9f8e7d6c5b4a39281706f5e4d3c2b1a0.LEAKzaipasted01",
    "my fireworks key fw_LEAKfireworks0123456789abcd",
    "gsk_LEAKgroq0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ",
    "tskey-auth-kLEAKtail0CNTRL-0123456789abcdefghijk",
    "AGE-SECRET-KEY-1LEAKAGE0QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ",
    "https://discord.com/api/webhooks/123456789012345678/LEAKdiscordhook0123456789abcdef",
    "pasted: Zq8LEAKx2Vb7Nw4Kp0Rt6Yh1Mc9Jd3Fs5",
    "PuTTY-User-Key-File-3: ssh-ed25519\nPrivate-Lines: 1\nAAAAILEAKputtyprivatebody0123456789\nPrivate-MAC: ab12",
    "[Interface]\nPrivateKey = LEAKwgpriv0123456789abcdefghijklmnopqrstu=",
]

# Structured tool inputs (MCP tools pass objects): a secret's name carries over to what is below it.
STRUCT = [
    ("mcp__http__request", {"url": "https://x.example", "headers": {"Authorization": "LEAKmcpauthraw"}}),
    ("mcp__http__request", {"headers": {"Cookie": "sid=LEAKmcpcookie"}}),
    ("mcp__shell__run", {"cmd": "mysql", "args": ["--password", "LEAKargvpw"]}),
    ("mcp__k8s__apply", {"env": [{"name": "OPENAI_API_KEY", "value": "LEAKnamevalue"}]}),
    ("mcp__vault__put", {"token": {"value": "LEAKnestedtok"}}),
]


def git_bash(p):
    """C:\\Users\\x as Git Bash writes it, /c/Users/x; a POSIX path unchanged."""
    m = re.match(r"^([A-Za-z]):[\\/]", p)
    if m:
        p = "/%s/%s" % (m.group(1).lower(), p[3:])
    return p.replace("\\", "/")


def home_forms(h):
    """Every way the home folder can stand in a transcript or in the JSON of a tool input."""
    return {h, h.replace("\\", "/"), h.replace("/", "\\"), json.dumps(h)[1:-1], git_bash(h)}


class FeedbackTest(Sandbox):
    """ack-feedback: the kit's sessions from fake transcripts in a sandbox home."""

    def setUp(self):
        super().setUp()
        self.env["USER"] = "tester"

    def session(self, sid, records, cwd=None):
        d = self.home / ".claude" / "projects" / "-proj"
        d.mkdir(parents=True, exist_ok=True)
        with open(str(d / ("%s.jsonl" % sid)), "w", newline="") as f:
            for r in records:
                r = dict({"sessionId": sid, "cwd": cwd or str(self.home), "version": "2.1.332"}, **r)
                f.write(json.dumps(r) + "\n")

    @staticmethod
    def user(text, ts):
        return {"type": "user", "timestamp": ts, "message": {"role": "user", "content": text}}

    @staticmethod
    def ai(blocks, ts, model="claude-opus-5-5"):
        return {"type": "assistant", "timestamp": ts,
                "message": {"role": "assistant", "model": model, "content": blocks}}

    @staticmethod
    def command(name):
        return ("<command-message>agent-construction-kit:%s</command-message>\n"
                "<command-name>/agent-construction-kit:%s</command-name>" % (name, name))

    def kit_session(self, sid="aaaaaaaa-1111", ts="2026-12-05T10:00:0%dZ"):
        self.session(sid, [
            self.user(self.command("agent-setup"), ts % 0),
            self.ai([{"type": "text", "text": "Looking around, tester."},
                     {"type": "tool_use", "id": "t1", "name": "Bash",
                      "input": {"command": "ssh pve-d uptime; ls %s/dev" % self.home}}], ts % 1),
            self.user([{"type": "tool_result", "tool_use_id": "t1", "content": SECRET_TEXT}], ts % 2),
        ])
        self.write(".ssh/config", "Host nas-b\n  HostName 192.0.2.20\n")

    def leaky_session(self, sid="dddddddd-4444"):
        env = str(self.home / "dev" / "shop" / ".env")
        recs = [self.user(self.command("agent-setup"), "2026-12-05T10:00:00Z")]
        sub = []
        for i, f in enumerate(FORMS):
            ts = "2026-12-05T10:01:%02dZ" % i
            for tool, inp in (("Bash", {"command": f}), ("PowerShell", {"command": f}),
                              ("Write", {"file_path": env, "content": f}),
                              ("Edit", {"file_path": env, "old_string": "X=1", "new_string": "X=1\n" + f})):
                tid = "%s%d" % (tool, i)
                recs.append(self.ai([{"type": "tool_use", "id": tid, "name": tool, "input": inp}], ts))
                recs.append(self.user([{"type": "tool_result", "tool_use_id": tid, "content": f}], ts))
            recs.append(self.ai([{"type": "text", "text": "Set:\n%s" % f}], ts))
            sub.append(self.ai([{"type": "tool_use", "id": "s%d" % i, "name": "Bash", "input": {"command": f}}], ts))
        for i, (tool, inp) in enumerate(STRUCT):
            recs.append(self.ai([{"type": "tool_use", "id": "st%d" % i, "name": tool, "input": inp}],
                                "2026-12-05T10:01:59Z"))
        home = str(self.home)
        recs.append(self.ai([{"type": "tool_use", "id": "h1", "name": "Bash",
                              "input": {"command": "ls %s/dev; cd %s/dev" % (home, git_bash(home))}}],
                            "2026-12-05T10:02:00Z"))
        recs.append(self.user([{"type": "tool_result", "tool_use_id": "h1",
                                "content": "%s\n%s/dev" % (json.dumps({"cwd": home}), git_bash(home))}],
                              "2026-12-05T10:02:01Z"))
        self.session(sid, recs)
        d = self.home / ".claude" / "projects" / "-proj" / sid / "subagents"
        d.mkdir(parents=True, exist_ok=True)
        with open(str(d / "agent-a1.jsonl"), "w", newline="") as fh:
            for r in sub:
                fh.write(json.dumps(r) + "\n")

    def run_fb(self, *args):
        return self.run_cmd("bash", AF, *args)

    def rows(self, r):
        return [l.split("\t") for l in r.stdout.splitlines()]

    def test_list_names_the_kit_sessions_only(self):
        self.kit_session()
        self.session("bbbbbbbb-2222", [self.user("a plain chat", "2026-12-06T01:00:00Z")])
        r = self.run_fb("list")
        self.assertEqual(r.returncode, 0, r.stderr)
        rows = self.rows(r)
        self.assertEqual([x[:5] for x in rows],
                         [["session", "aaaaaaaa-1111", "2026-12-05 10:00", "~", "agent-setup"]])

    def test_no_session_is_exit_1(self):
        r = self.run_fb("list")
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertEqual(self.rows(r)[0][0], "none")

    def test_usage_error_is_exit_2(self):
        r = self.run_fb()
        self.assertEqual(r.returncode, 2)
        self.assertIn("usage: ack-feedback list | write", r.stderr)

    def test_write_hides_every_secret_and_says_what(self):
        self.kit_session()
        r = self.run_fb("write")
        self.assertEqual(r.returncode, 0, r.stderr)
        rows = self.rows(r)
        f = [x for x in rows if x[0] == "file"][0]
        path = f[1]
        self.assertTrue(os.path.basename(path).startswith("ack-feedback-"), path)
        self.assertEqual(os.path.dirname(os.path.realpath(path)), os.path.realpath(str(self.home)))
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        self.assertEqual(int(f[2]), len(text.encode("utf-8")))
        for kind, value in SECRETS.items():
            self.assertNotIn(value, text, kind)
        for value in ("pve-d", "nas-b", "192.0.2.10"):
            self.assertNotIn(value, text)
        for h in home_forms(str(self.home)):
            self.assertNotIn(h, text)
        self.assertIsNone(re.search(r"\btester\b", text))
        self.assertIn("<!-- ack-feedback: schema=1 -->", text)
        self.assertIn("### ack-doctor", text)
        self.assertIn("names of tools and subagents stay", text)
        self.assertIn("real names of people", text)
        hidden = {x[1]: int(x[2]) for x in rows if x[0] == "hidden"}
        for kind in ("private-key", "token", "jwt", "secret", "url-credentials", "home", "user", "host", "ip"):
            self.assertGreater(hidden.get(kind, 0), 0, kind)
        if not NT:
            self.assertEqual(stat.S_IMODE(os.stat(path).st_mode), 0o600)

    def test_no_secret_form_leaks_from_inputs_results_text_or_subagents(self):
        self.leaky_session()
        for args in (("write",), ("write", "--no-hosts")):
            r = self.run_fb(*args)
            self.assertEqual(r.returncode, 0, r.stderr)
            path = [x for x in self.rows(r) if x[0] == "file"][0][1]
            with open(path, encoding="utf-8") as fh:
                text = fh.read()
            self.assertNotIn("[cut:", text)
            self.assertNotIn("[... input cut]", text)
            self.assertEqual(text.count("#### tool: Edit"), len(FORMS))
            self.assertEqual(text.count("##### tool: Bash"), len(FORMS))
            self.assertEqual([l for l in text.splitlines() if "LEAK" in l], [], args)
            for tool, _ in STRUCT:
                self.assertIn("tool: %s" % tool, text)  # tool names stay
            for h in home_forms(str(self.home)):
                self.assertNotIn(h, text, args)

    def test_no_hosts_keeps_names_and_addresses(self):
        self.kit_session()
        r = self.run_fb("write", "--no-hosts")
        path = [x for x in self.rows(r) if x[0] == "file"][0][1]
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        self.assertIn("pve-d", text)
        self.assertIn("192.0.2.10", text)
        for value in SECRETS.values():
            self.assertNotIn(value, text)

    def test_plain_words_and_public_data_stay(self):
        pgp = ("-----BEGIN PGP PUBLIC KEY BLOCK-----\n\n"
               "mQINBGYqZ0ABEADQv8Kp3Rz7XyLm2Wn4Tb6Hc9Ve1Jf5Ug8Sa0Dk3Ql7Mx2Nz4Pv6Rw\n"
               "-----END PGP PUBLIC KEY BLOCK-----")
        img = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQ"
        self.session("eeeeeeee-5555", [
            self.user(self.command("agent-setup"), "2026-12-05T10:00:00Z"),
            self.ai([{"type": "tool_use", "id": "t1", "name": "Bash",
                      "input": {"command": "ssh bob@windows uptime; ssh pikachu true"}}], "2026-12-05T10:00:01Z"),
            self.user([{"type": "tool_result", "tool_use_id": "t1",
                        "content": "windows by all bob; pikachu up; work-gh ok\n%s\n%s" % (pgp, img)}],
                      "2026-12-05T10:00:02Z"),
        ])
        self.write(".ssh/config", "Host pikachu\n  HostName 192.0.2.7\nHost work-gh\n  HostName github.com\n")
        r = self.run_fb("write")
        self.assertEqual(r.returncode, 0, r.stderr)
        path = [x for x in self.rows(r) if x[0] == "file"][0][1]
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
        self.assertIn("windows by all bob; <hidden:host> up; work-gh ok", text)
        self.assertIn("ssh bob@windows uptime", text)
        self.assertNotIn("pikachu", text)
        self.assertIn(pgp, text)
        self.assertIn(img, text)

    def test_the_size_limit_cuts_visibly(self):
        recs = [self.user(self.command("agent-machine"), "2026-12-05T10:00:00Z")]
        for i in range(80):
            recs.append(self.ai([{"type": "text", "text": ("answer %d " % i) + "y" * 900}],
                                "2026-12-05T10:%02d:00Z" % (i % 60)))
        self.session("cccccccc-3333", recs)
        r = self.run_fb("write", "--max-kb", "24")
        self.assertEqual(r.returncode, 0, r.stderr)
        rows = self.rows(r)
        path = [x for x in rows if x[0] == "file"][0][1]
        self.assertLessEqual(os.path.getsize(path), 24 * 1024)
        self.assertTrue([x for x in rows if x[0] == "cut"], r.stdout)
        with open(path, encoding="utf-8") as fh:
            self.assertIn("[cut: the export reached its limit of 24 KB;", fh.read())

    def test_an_unknown_session_is_exit_2(self):
        self.kit_session()
        r = self.run_fb("write", "zzzz")
        self.assertEqual(r.returncode, 2)
        self.assertIn("no session of the kit starts with zzzz", r.stderr)


if __name__ == "__main__":
    unittest.main()
