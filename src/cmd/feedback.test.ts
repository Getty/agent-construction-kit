import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { feedback, hostCandidate, publicHostName, Redactor, shellHosts, textHosts, type FeedbackOpts } from "./feedback.ts";

const root = join(import.meta.dir, "..", "..");
const posix = process.platform !== "win32";
const sandboxes: Sandbox[] = [];
afterEach(() => {
  for (const sb of sandboxes.splice(0)) sb.cleanup();
});

// Every kind of secret the export must hide; none of these values may reach the file.
const SECRETS = {
  anthropic: "sk-" + "ant-api03-DUMMYdummy0123456789abcdefXYZ",
  github: "ghp_" + "DUMMYdummy0123456789abcdefghijklmnopq",
  bearer: "dummyBearerValue1234567890",
  jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkdW1teSJ9.c2lnbmF0dXJlZHVtbXk",
  keyBody: "b3BlbnNzaC1rZXktdjEAAAAADUMMY",
  envKey: "mmx-dummy-value-123",
  jsonToken: "tok-dummy-456",
  password: "hunter2hunter2",
  secret: "s3cr3t-dummy-value",
  urlPass: "pa55word",
  urlUser: "alice",
};
const SECRET_TEXT = [
  `export MINIMAX_API_KEY=${SECRETS.envKey}`,
  `{"ANTHROPIC_AUTH_TOKEN": "${SECRETS.jsonToken}"}`,
  `DB_PASSWORD=${SECRETS.password} and CLIENT_SECRET: ${SECRETS.secret}`,
  `key ${SECRETS.anthropic} and ${SECRETS.github}`,
  `Authorization: Bearer ${SECRETS.bearer}`,
  `jwt ${SECRETS.jwt}`,
  `-----BEGIN OPENSSH PRIVATE KEY-----\n${SECRETS.keyBody}\n-----END OPENSSH PRIVATE KEY-----`,
  `git clone https://${SECRETS.urlUser}:${SECRETS.urlPass}@git.example.org/shop.git`,
].join("\n");

// Every form a secret takes in a session of the kit; each secret part carries LEAK, which must not
// reach the file from a Bash, PowerShell, Write or Edit input, a result, the AI's text or a subagent.
const FORMS: string[] = [
  `export GLM_API_KEY="9f8e7d6c5b4a39281706f5e4d3c2b1a0.LEAKquotedexport"`,
  `export ZAI_TOKEN='LEAKsinglequoted123'`,
  `export MINIMAX_API_KEY=LEAKplainexport`,
  `{\n  "env": {\n    "MINIMAX_API_KEY": "LEAKwritejson456"\n  }\n}`,
  `curl -d '{"password":"LEAKcurljson789"}' https://api.example.com/login`,
  `mysql -u root -pLEAKmysqlp42 shopdb`,
  `curl -u admin:LEAKcurlu55 https://api.example.com/`,
  `tool --password LEAKpwspace321`,
  `tool --password=LEAKpweq654 --x-token=LEAKxtokeq`,
  `gh-tool --token=LEAKtokeq987`,
  `llm --api-key LEAKapikeyflag11`,
  `STRIPE_SECRET="LEAKeditenvquoted"`,
  `curl -H "Authorization: Bearer LEAKbearerinjson12345" https://x.example`,
  `curl -H "x-api-key: LEAKxapikey777" https://x.example`,
  `$env:ZAI_API_KEY = "LEAKpsenv1234"`,
  `< authorization: bearer LEAKlowerbearer12345678`,
  `Authorization: LEAKauthraw000111`,
  `Authorization: Token LEAKauthtoken222`,
  `Proxy-Authorization: Basic LEAKproxybasic333`,
  `-----BEGIN PGP PRIVATE KEY BLOCK-----\n\nlQOYBF LEAKpgpbody\n=abcd\n-----END PGP PRIVATE KEY BLOCK-----`,
  `LEAKsplitkeytail0AAAAB3NzaC1yc2EAAAADAQABAAABAQ\n-----END RSA PRIVATE KEY-----`,
  `DB_PASS=LEAKdbpass42\nSMTP_PASS=LEAKsmtppass43`,
  `ADMIN_PASSWORD=LEAKUPPERCASE99`,
  `note: SOME_TOKEN=LEAKafternote`,
  `cfg: {"name":"x","api_key":"LEAKafterpair"}`,
  `url: https://x.example API_KEY=LEAKafterurl`,
  `https://ho${""}oks.slack.com/services/T0001ABCD/B0002EFGH/LEAKslackhook0123456789`,
  `${"sk_" + "live_"}51LEAKstripeLiveKey000aaaBBBccc`,
  `    token: LEAKkubetoken0123`,
  `machine example.com login sam password LEAKnetrc777`,
  `aws_access_key_id = ASIALEAKTEMPKEY00012`,
  `aws_secret_access_key = wJalrXUtnFEMI/K7MDENG/LEAKawssecretKEY`,
  `POST https://api.telegram.org/bot123456789:AAH-LEAKtelegramTokenValue_abcdefghij/sendMessage`,
  `{"auths":{"registry.example.com":{"auth":"LEAKc2FtOmRvY2tlcg=="}}}`,
  `Cookie: session=LEAKcookie9876abc; theme=dark`,
  `Set-Cookie: sid=LEAKsetcookie42; Path=/`,
  `GET https://maps.example.com/api?key=LEAKquerykey123&x=1`,
  `DB_PASSWORD=LEAKsemiA;LEAKsemiB`,
  `APP_SECRET="LEAK spaced secret"`,
  `https://acct.blob.core.windows.net/c/f?sv=2022&sig=LEAKazuresig%2Babc`,
  `https://bucket.s3.amazonaws.com/f?X-Amz-Credential=LEAKamzcred&X-Amz-Signature=LEAKamzsig`,
  `sshpass -p LEAKsshpass1 ssh pve`,
  `echo x | docker login -p LEAKdockerp1 registry.example.com`,
  `PGPASSWORD=LEAKpgpassword1 psql`,
  `ya29.LEAKgoogleoauthaccesstoken0123456789`,
  `xapp-1-LEAKslackapptoken-0123456789`,
  `sk${""}-proj-LEAKopenaiprojkey0123456789abcdef`,
  `sk${""}-ant-api03-LEAKanthropicKey0123456789`,
  `gh${""}p_LEAKgithub0123456789abcdefghijklmnop`,
  `AK${""}IALEAKAKIA00000012`,
  `eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJMRUFLIn0.LEAKjwtsignature0`,
  `-----BEGIN OPENSSH PRIVATE KEY-----\nLEAKopensshbody\n-----END OPENSSH PRIVATE KEY-----`,
  `remote https://sam:LEAKurlpass@git.example.org/shop.git`,
  `hf${""}_LEAKhuggingface0123456789abcdefghij`,
  `{"command":"export X_API_KEY=\\"LEAKjsonescaped\\""}`,
  `{"content":"{\\"MINIMAX_API_KEY\\": \\"LEAKnestedjson\\"}"}`,
  `Author: Sam Smith <sam.smith.LEAK@firma.example>`,
  // review 2: any syntax joining a secret's name and its value, names with a suffix, keys without a name
  `[Environment]::SetEnvironmentVariable("OPENAI_API_KEY", "LEAKpssetenv01", "User")`,
  `setx ZAI_API_KEY LEAKsetx0001`,
  `Set-Item -Path Env:MINIMAX_API_KEY -Value LEAKsetitem01`,
  `ConvertTo-SecureString "LEAKsecstr01" -AsPlainText -Force`,
  `Invoke-RestMethod -Headers @{ Authorization = "LEAKpshashauth" } -Uri https://x.example`,
  `-Headers @{Authorization="token LEAKpshashtok"}`,
  `$env:API_KEY='LEAKpsnospace'`,
  `$password = "LEAKpsvar01"`,
  `set "DEEPSEEK_API_KEY=LEAKcmdset01"`,
  `my %cfg = (password => 'LEAKperlfat', user => 'shop');`,
  `'password' => 'LEAKphparrow',`,
  `:api_key => "LEAKrubysym"`,
  `apiKey := "LEAKgowalrus"`,
  `API_KEY ?= LEAKmakeq01`,
  `API_TOKEN := LEAKmakecolon`,
  `EXTRA_AUTH += LEAKmakeplus`,
  `env:\n  - name: OPENAI_API_KEY\n    value: LEAKk8svalue01`,
  `{"env":[{"name":"OPENAI_API_KEY","value":"LEAKnamevaluetext"}]}`,
  `OPENAI_API_KEY_2=LEAKsuffix01 API_KEY_PROD=LEAKsuffix02 GITHUB_TOKEN_RO=LEAKsuffix03`,
  `xAuthToken: LEAKcamelauth\nsessionCookie=LEAKcamelcookie\nPRIVATE_SIGNING=LEAKprivsign\nDB_PWD=LEAKdbpwd\nOAUTH_CREDENTIALS=LEAKoauthcred`,
  `CREATE USER shop WITH PASSWORD 'LEAKsqlcreate';`,
  `ALTER USER 'shop'@'%' IDENTIFIED BY 'LEAKsqlident';`,
  `redis-cli -a LEAKredis01 ping`,
  `gh secret set DEPLOY_TOKEN --body LEAKghbody01`,
  `db.lan:5432:shop:sam:LEAKpgpass01`,
  `password: correct LEAKhorse LEAKbattery`,
  `token: |\n  LEAKblockline1\n  LEAKblockline2\nnext: x`,
  `DB_PASSWORD='$ecretLEAKdollar'`,
  `DB_PASSWORD=%LEAKpercent`,
  `requirepass LEAKrequirepass`,
  `os.environ.setdefault("OPENAI_API_KEY", "LEAKsetdefault")`,
  `["--password", "LEAKargvtext"]`,
  `here is my key 9f8e7d6c5b4a39281706f5e4d3c2b1a0.LEAKzaipasted01`,
  `my fireworks key fw_LEAKfireworks0123456789abcd`,
  `gsk_LEAKgroq0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ`,
  `xai-LEAKxai0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ`,
  `tskey-auth-kLEAKtail0CNTRL-0123456789abcdefghijk`,
  `AGE-SECRET-KEY-1LEAKAGE0QQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQQ`,
  `dc${""}kr_pat_LEAKdocker0123456789abcdefg`,
  `py${""}pi-AgEIcHlwaS5vcmcLEAKpypi0123456789`,
  `https://discord.com/api/webhooks/123456789012345678/LEAKdiscordhook0123456789abcdef`,
  `pasted: Zq8LEAKx2Vb7Nw4Kp0Rt6Yh1Mc9Jd3Fs5`,
  `$ wg genkey\nLEAKwgKey0123456789abcdefghijklmnopqrstuvw=`,
  `PuTTY-User-Key-File-3: ssh-ed25519\nEncryption: none\nPrivate-Lines: 1\nAAAAILEAKputtyprivatebody0123456789\nPrivate-MAC: ab12`,
  `-----BEGIN OpenVPN Static key V1-----\nLEAKovpnstatic0123\n-----END OpenVPN Static key V1-----`,
  `{"claudeAiOauth":{"accessToken":"sk${""}-ant-oat01-LEAKoauthaccess0123456789","refreshToken":"sk${""}-ant-ort01-LEAKoauthrefresh0123456789"}}`,
  `{"tokens":{"id_token":"eyJhbGciOiJSUzI1NiJ9.eyJMRUFLIjoxfQ.LEAKcodexidtok","refresh_token":"rt_LEAKcodexrefresh0123"}}`,
  `//registry.npmjs.org/:_authToken=LEAKnpmrc0123`,
  `[Interface]\nPrivateKey = LEAKwgpriv0123456789abcdefghijklmnopqrstu=`,
  `openssl pkcs12 -export -passout pass:LEAKopensslpass`,
  `Server=db;User Id=sa;Password=LEAKconnstr;Database=shop`,
  `X-Auth-Token: LEAKxauthtok01\nPRIVATE-TOKEN: LEAKgitlabhdr01`,
];
// Structured tool inputs (MCP tools pass objects): a secret's name carries over to what is below it.
const STRUCT: [string, Rec][] = [
  ["mcp__http__request", { url: "https://x.example", headers: { Authorization: "LEAKmcpauthraw" } }],
  ["mcp__http__request", { headers: { Cookie: "sid=LEAKmcpcookie" } }],
  ["mcp__shell__run", { cmd: "mysql", args: ["--password", "LEAKargvpw"] }],
  ["mcp__shell__run", { cmd: "mysql", args: ["-u", "root", "-p", "LEAKargvp"] }],
  ["mcp__k8s__apply", { env: [{ name: "OPENAI_API_KEY", value: "LEAKnamevalue" }] }],
  ["mcp__vault__put", { token: { value: "LEAKnestedtok" } }],
  ["mcp__vault__put", { credentials: { u: "sam", p: "LEAKcredsobj", list: ["LEAKcredslist"] } }],
  ["mcp__cfg__set", { OPENAI_API_KEY_2: "LEAKinsuffix", pin: { PASSWORD: 73915824 } }],
  ["Agent", { prompt: "export ZAI_API_KEY=LEAKagentprompt then test", subagent_type: "ack-worker-scripts" }],
  ["WebFetch", { url: "https://api.example.com/v1?api_key=LEAKwebfetch", prompt: "x" }],
];
// secrets without the marker: each must be gone as well
const RAW = ["73915824", "LS0tLS1CRUdJTiBSU0EgUFJJVkFURSBLRVktLS0tLQpMRUFLa3ViZQ=="];
const RAW_FORMS = ["PASSWORD=73915824", "    client-key-data: LS0tLS1CRUdJTiBSU0EgUFJJVkFURSBLRVktLS0tLQpMRUFLa3ViZQ=="];
const ALL_FORMS = [...FORMS, ...RAW_FORMS];

/** The home folder as Git Bash writes it: /c/Users/... for C:\Users\...; unchanged elsewhere. */
const gitBash = (p: string): string => p.replace(/^([A-Za-z]):[\\/]/, (_m, d: string) => `/${d.toLowerCase()}/`).replaceAll("\\", "/");
/** Every way the home folder can stand in a transcript or in the JSON of a tool input. */
const homeForms = (h: string): string[] => [h, h.replaceAll("\\", "/"), h.replaceAll("/", "\\"), JSON.stringify(h).slice(1, -1), gitBash(h)];

type Rec = Record<string, unknown>;

class Transcripts {
  constructor(readonly sb: Sandbox) {}
  get projects(): string {
    return join(this.sb.home, ".claude", "projects");
  }
  /** One session file in a project folder; records get sessionId, cwd and version. */
  session(id: string, cwd: string, recs: Rec[], project = "-proj"): void {
    const lines = recs.map((r) => JSON.stringify({ sessionId: id, cwd, version: "2.1.332", ...r }));
    this.sb.write(join("home dir", ".claude", "projects", project, `${id}.jsonl`), lines.join("\n") + "\n");
  }
  subagent(id: string, agent: string, recs: Rec[], project = "-proj"): void {
    const lines = recs.map((r) => JSON.stringify({ sessionId: id, agentId: agent, isSidechain: true, ...r }));
    this.sb.write(join("home dir", ".claude", "projects", project, id, "subagents", `agent-${agent}.jsonl`), lines.join("\n") + "\n");
    this.sb.write(join("home dir", ".claude", "projects", project, id, "subagents", `agent-${agent}.meta.json`), JSON.stringify({ agentType: "ack-scout" }));
  }
}

const user = (text: unknown, ts: string, extra: Rec = {}): Rec => ({ type: "user", timestamp: ts, message: { role: "user", content: text }, ...extra });
const ai = (content: unknown[], ts: string, model = "claude-opus-5-5"): Rec => ({ type: "assistant", timestamp: ts, message: { role: "assistant", model, content } });
const say = (text: string) => ({ type: "text", text });
const call = (name: string, input: Rec, id = "toolu_1") => ({ type: "tool_use", id, name, input });
const result = (text: string, ts: string, id = "toolu_1"): Rec => user([{ type: "tool_result", tool_use_id: id, content: text }], ts);
const command = (name: string) => `<command-message>agent-construction-kit:${name}</command-message>\n<command-name>/agent-construction-kit:${name}</command-name>`;

async function run(sb: Sandbox, args: string[], more: Partial<FeedbackOpts> = {}, env: Record<string, string> = {}) {
  let out = "";
  let err = "";
  const code = await feedback(args, sb.env({ USER: "tester", ...env }), { out: (t) => (out += t), err: (t) => (err += t) }, {
    root,
    doctorText: async () => `platform\tok\tlinux x86_64\nkit-data\tinfo\tnot installed in ${sb.home}/.local/share/agent-construction-kit\n`,
    hostname: "tester-laptop",
    now: () => new Date("2026-12-06T03:00:00Z"),
    ...more,
  });
  const lines = out.split("\n").filter(Boolean).map((l) => l.split("\t"));
  return { code, out, err, lines };
}

function written(r: { lines: string[][] }): { path: string; text: string } {
  const f = r.lines.find((l) => l[0] === "file");
  expect(f).toBeDefined();
  return { path: f![1]!, text: readFileSync(f![1]!, "utf8") };
}

function setup(): { sb: Sandbox; t: Transcripts } {
  const sb = new Sandbox();
  sandboxes.push(sb);
  return { sb, t: new Transcripts(sb) };
}

describe("ack-feedback list", () => {
  test("only sessions that ran a command of the kit, newest first, with folder and first message", async () => {
    const { sb, t } = setup();
    t.session("aaaaaaaa-1111", join(sb.home, "shop"), [
      user(command("agent-setup"), "2026-12-01T10:00:00Z"),
      user("I run a small shop", "2026-12-01T10:01:00Z"),
    ]);
    t.session("bbbbbbbb-2222", sb.home, [user("hello", "2026-12-05T09:00:00Z"), ai([call("Skill", { skill: "agent-construction-kit:agent-machine" })], "2026-12-05T09:00:05Z")]);
    t.session("cccccccc-3333", sb.home, [user("just a chat", "2026-12-06T01:00:00Z")]);
    t.session("dddddddd-4444", sb.home, [user(command("agent-feedback"), "2026-12-06T02:00:00Z")]);
    const r = await run(sb, ["list"]);
    expect(r.code).toBe(0);
    expect(r.lines.map((l) => [l[0], l[1], l[2], l[3], l[4]])).toEqual([
      ["session", "bbbbbbbb-2222", "2026-12-05 09:00", "~", "agent-machine"],
      ["session", "aaaaaaaa-1111", "2026-12-01 10:01", "~/shop", "agent-setup"],
    ]);
    expect(r.lines[0]![5]).toBe("hello");
    expect(r.lines[1]![5]).toBe("/agent-construction-kit:agent-setup");
  });
  test("no session: none, exit 1", async () => {
    const { sb } = setup();
    const r = await run(sb, ["list"]);
    expect(r.code).toBe(1);
    expect(r.lines[0]![0]).toBe("none");
  });
  test("CLAUDE_CONFIG_DIR is where the transcripts are", async () => {
    const { sb } = setup();
    sb.write("cfg/projects/-p/eeeeeeee-5555.jsonl", JSON.stringify({ type: "user", sessionId: "eeeeeeee-5555", cwd: sb.home, timestamp: "2026-12-02T00:00:00Z", message: { role: "user", content: command("agent-tune") } }) + "\n");
    const r = await run(sb, ["list"], {}, { CLAUDE_CONFIG_DIR: join(sb.root, "cfg") });
    expect(r.lines.map((l) => l[1])).toEqual(["eeeeeeee-5555"]);
  });
  test("a usage error is exit 2 with the usage line", async () => {
    const { sb } = setup();
    for (const a of [[], ["nope"], ["write", "--max-kb"], ["write", "--max-kb", "x"], ["write", "--max-kb", "15"]]) {
      const r = await run(sb, a);
      expect(r.code).toBe(2);
      expect(r.err).toContain("usage: ack-feedback list | write [--no-hosts] [--max-kb N] [SESSION...]");
    }
  });
});

describe("ack-feedback write", () => {
  function kitSession(t: Transcripts, sb: Sandbox): void {
    t.session("aaaaaaaa-1111", join(sb.home, "dev", "shop"), [
      user(command("agent-setup"), "2026-12-05T10:00:00Z"),
      user("Base directory for this skill: /x\n# Agent setup ...", "2026-12-05T10:00:01Z", { isMeta: true }),
      ai([say("Hello tester, I will look around."), call("Bash", { command: `ls ${sb.home}/dev; ssh pve-d uptime` })], "2026-12-05T10:00:05Z"),
      result(`shop\n${SECRET_TEXT}\nconnect 192.0.2.10 and 2001:db8::1 nas-b.lan`, "2026-12-05T10:00:06Z"),
      user(`<system-reminder>private CLAUDE.md text</system-reminder>my notes are in ${sb.home}/notes on tester-laptop`, "2026-12-05T10:01:00Z"),
      ai([say("Done.")], "2026-12-05T10:01:05Z", "MiniMax-M3.1-Flash"),
    ]);
    t.subagent("aaaaaaaa-1111", "a1", [ai([say(`scout found ${SECRETS.github}`)], "2026-12-05T10:00:30Z", "claude-sonnet-5-5")]);
    sb.write("home dir/.ssh/config", "Host nas-b\n  HostName nas-b.lan\nHost *\n  User tester\n");
  }

  test("no secret of any kind reaches the file; each is <hidden:KIND>, counted", async () => {
    const { sb, t } = setup();
    kitSession(t, sb);
    const r = await run(sb, ["write"]);
    expect(r.code).toBe(0);
    const { path, text } = written(r);
    for (const [k, v] of Object.entries(SECRETS)) expect(text, k).not.toContain(v);
    for (const h of homeForms(sb.home)) expect(text, h).not.toContain(h);
    expect(text).not.toMatch(/\btester\b/);
    for (const host of ["pve-d", "nas-b", "192.0.2.10", "2001:db8::1", "tester-laptop"]) expect(text, host).not.toContain(host);
    expect(text).not.toContain("private CLAUDE.md text");
    for (const kind of ["private-key", "token", "jwt", "secret", "url-credentials", "user", "host", "ip"]) expect(text, kind).toContain(`<hidden:${kind}>`);
    expect(text).toContain("~/dev/shop");
    expect(text).toContain("git.example.org/shop.git");
    expect(path.startsWith(join(sb.home, "ack-feedback-2026-12-06-aaaaaaaa"))).toBe(true);
    if (posix) expect(statSync(path).mode & 0o777).toBe(0o600); // Windows: the home folder's ACL, no mode
    const hidden = new Map(r.lines.filter((l) => l[0] === "hidden").map((l) => [l[1]!, Number(l[2])]));
    for (const kind of ["private-key", "token", "jwt", "secret", "url-credentials", "home", "user", "host", "ip"]) expect(hidden.get(kind) ?? 0, kind).toBeGreaterThan(0);
    expect(r.lines.find((l) => l[0] === "file")![2]).toBe(String(Buffer.byteLength(text)));
  });
  test("the header names kit, Claude Code, system, models and the ack-doctor lines; the session is in order", async () => {
    const { sb, t } = setup();
    kitSession(t, sb);
    const { text } = written(await run(sb, ["write"]));
    expect(text).toStartWith("# agent-construction-kit feedback export\n");
    expect(text).toContain("<!-- ack-feedback: schema=1 -->");
    expect(text).toContain("- Claude Code: 2.1.332");
    expect(text).toContain("- models: MiniMax-M3.1-Flash, claude-opus-5-5, claude-sonnet-5-5");
    expect(text).toContain("platform\tok\tlinux x86_64");
    expect(text).toContain("not installed in ~/.local/share/agent-construction-kit");
    const order = ["user\n\n/agent-construction-kit:agent-setup", "I will look around.", "#### tool: Bash", "#### result", "my notes are in", "Done.", "Subagent ack-scout", "scout found"].map((w) => text.indexOf(w));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text).toContain("(the text of a skill was loaded; left out)");
    expect(text).toContain("e-mail addresses");
    expect(text).toContain("A user name shorter than three letters");
    expect(text).toContain("The names of tools and subagents stay");
    expect(text).toContain("real names of people");
  });
  test("--no-hosts keeps host names and addresses, never the secrets", async () => {
    const { sb, t } = setup();
    kitSession(t, sb);
    const r = await run(sb, ["write", "--no-hosts"]);
    const { text } = written(r);
    for (const host of ["pve-d", "192.0.2.10", "2001:db8::1"]) expect(text).toContain(host);
    for (const v of Object.values(SECRETS)) expect(text).not.toContain(v);
    expect(r.lines.some((l) => l[0] === "hidden" && (l[1] === "host" || l[1] === "ip"))).toBe(false);
  });
  test("only ssh config names and host-like names are hidden as hosts; plain words and services stay", async () => {
    const { sb, t } = setup();
    t.session("cccccccc-3333", sb.home, [
      user(command("agent-setup"), "2026-12-05T10:00:00Z"),
      ai([call("Bash", { command: 'ssh bob@windows uptime; python3 -c "run([\'ssh\', \'-J\', \'jump\', \'all\'])"; ssh build01 true; git clone git@git.corp-x.de:a/b.git' })], "2026-12-05T10:00:01Z"),
      result("windows by all jump bob; pikachu up; replace_pikachu; work-gh and server; build01 ok; nas.lan printer.local sb.home self.home", "2026-12-05T10:00:02Z"),
    ]);
    sb.write("home dir/.ssh/config", "Host pikachu\n  HostName 192.168.1.7\nHost work-gh\n  HostName github.com\nHost server\n  HostName 192.168.1.8\n");
    const r = await run(sb, ["write"]);
    const { text } = written(r);
    const body = text.slice(text.indexOf("## Session"));
    expect(body).toContain("<hidden:host> up; replace_pikachu; work-gh and server; <hidden:host> ok; <hidden:host> <hidden:host> sb.home self.home");
    expect(body).toContain("windows by all jump bob;");
    expect(body).toContain("ssh bob@windows uptime");
    expect(body).toContain("git@<hidden:host>:a/b.git");
  });
  test("the session is chosen by id or prefix; the default is the newest; an unknown one is exit 2", async () => {
    const { sb, t } = setup();
    t.session("aaaaaaaa-1111", sb.home, [user(command("agent-setup"), "2026-12-01T10:00:00Z"), user("older one", "2026-12-01T10:00:01Z")]);
    t.session("bbbbbbbb-2222", sb.home, [user(command("agent-machine"), "2026-12-04T10:00:00Z"), user("newer one", "2026-12-04T10:00:01Z")]);
    let r = await run(sb, ["write"]);
    expect(r.lines.filter((l) => l[0] === "session").map((l) => l[1])).toEqual(["bbbbbbbb-2222"]);
    expect(written(r).text).toContain("newer one");
    expect(written(r).text).not.toContain("older one");
    r = await run(sb, ["write", "aaaa"]);
    expect(written(r).text).toContain("older one");
    r = await run(sb, ["write", "aaaaaaaa-1111", "bbbb"]);
    expect(r.lines.filter((l) => l[0] === "session").map((l) => l[1])).toEqual(["aaaaaaaa-1111", "bbbbbbbb-2222"]);
    r = await run(sb, ["write", "zzzz"]);
    expect(r.code).toBe(2);
    expect(r.err).toContain("ack-feedback: no session of the kit starts with zzzz.");
  });
  test("a second export the same day gets a new name; nothing is overwritten", async () => {
    const { sb, t } = setup();
    kitSession(t, sb);
    const a = written(await run(sb, ["write"])).path;
    const b = written(await run(sb, ["write"])).path;
    expect(a).not.toBe(b);
    expect(b).toEndWith("-aaaaaaaa-2.md");
    expect(readdirSync(sb.home).filter((n) => n.startsWith("ack-feedback-"))).toHaveLength(2);
  });
  test("the size limit cuts visibly; long results and inputs are shortened with a note", async () => {
    const { sb, t } = setup();
    const many: Rec[] = [user(command("agent-setup"), "2026-12-05T10:00:00Z")];
    const long = Array.from({ length: 200 }, (_, i) => `line ${i} ${"x".repeat(50)}`).join("\n");
    for (let i = 0; i < 60; i++) {
      many.push(ai([call("Read", { file_path: "a".repeat(2000) }, `t${i}`)], `2026-12-05T10:${String(i).padStart(2, "0")}:00Z`));
      many.push(result(long, `2026-12-05T10:${String(i).padStart(2, "0")}:01Z`, `t${i}`));
    }
    t.session("aaaaaaaa-1111", sb.home, many);
    const r = await run(sb, ["write", "--max-kb", "16"]);
    expect(r.code).toBe(0);
    const { text } = written(r);
    expect(Buffer.byteLength(text)).toBeLessThanOrEqual(16 * 1024);
    expect(text).toContain("[cut: the export reached its limit of 16 KB;");
    expect(text).toMatch(/\[\.\.\. \d+ more lines cut\]/);
    expect(text).toContain("[... input cut]");
    expect(r.lines.find((l) => l[0] === "cut")).toBeDefined();
  });
  test("no session of the kit: exit 1, nothing written", async () => {
    const { sb } = setup();
    const r = await run(sb, ["write"]);
    expect(r.code).toBe(1);
    expect(readdirSync(sb.home).filter((n) => n.startsWith("ack-feedback-"))).toEqual([]);
  });
});

describe("ack-feedback write: every form of a secret, wherever it stands", () => {
  function leakySession(t: Transcripts, sb: Sandbox): void {
    const recs: Rec[] = [user(command("agent-setup"), "2026-12-05T10:00:00Z")];
    const sub: Rec[] = [];
    const env = join(sb.home, "dev", "shop", ".env");
    ALL_FORMS.forEach((f, i) => {
      const ts = `2026-12-05T10:${String(Math.floor(i / 60) + 1).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}Z`;
      recs.push(ai([call("Bash", { command: f, description: "set it" }, `b${i}`)], ts));
      recs.push(result(f, ts, `b${i}`));
      recs.push(ai([call("PowerShell", { command: f }, `p${i}`)], ts));
      recs.push(ai([call("Write", { file_path: env, content: f }, `w${i}`)], ts));
      recs.push(ai([call("Edit", { file_path: env, old_string: "X=1", new_string: `X=1\n${f}` }, `e${i}`)], ts));
      recs.push(ai([call("MultiEdit", { file_path: env, edits: [{ old_string: "X=1", new_string: f }] }, `m${i}`)], ts));
      recs.push(ai([say(`Here it is:\n${f}\nDone.`)], ts));
      recs.push(user(`mine is ${f}`, ts));
      sub.push(ai([call("Bash", { command: f }, `s${i}`)], ts, "claude-haiku-4-5"));
      sub.push(result(f, ts, `s${i}`));
    });
    STRUCT.forEach(([name, input], i) => {
      recs.push(ai([call(name, input, `st${i}`)], "2026-12-05T10:59:00Z"));
      recs.push(result("done", "2026-12-05T10:59:01Z", `st${i}`));
    });
    recs.push(ai([call("Bash", { command: `ls ${sb.home}/dev; cd ${gitBash(sb.home)}/dev` }, "h1")], "2026-12-05T11:00:00Z"));
    recs.push(result(`${JSON.stringify({ cwd: sb.home })}\n${gitBash(sb.home)}/dev`, "2026-12-05T11:00:01Z", "h1"));
    t.session("aaaaaaaa-1111", join(sb.home, "dev", "shop"), recs);
    t.subagent("aaaaaaaa-1111", "a1", sub);
  }

  for (const hosts of [true, false]) {
    test(`no LEAK in the file${hosts ? "" : " with --no-hosts"}; nothing was cut, so every form was looked at`, async () => {
      const { sb, t } = setup();
      leakySession(t, sb);
      const r = await run(sb, hosts ? ["write"] : ["write", "--no-hosts"]);
      expect(r.code).toBe(0);
      const { text } = written(r);
      expect(text).not.toContain("[cut:");
      expect(text).not.toContain("[... input cut]");
      expect(text.split("#### tool: Write").length - 1).toBe(ALL_FORMS.length);
      expect(text.split("##### tool: Bash").length - 1).toBe(ALL_FORMS.length);
      const leaks = text.split("\n").filter((l) => /LEAK/.test(l));
      expect(leaks).toEqual([]);
      for (const v of RAW) expect(text, v).not.toContain(v);
      for (const [name] of STRUCT) expect(text).toContain(`tool: ${name}`); // tool names stay
      for (const h of homeForms(sb.home)) expect(text, h).not.toContain(h);
      for (const kind of ["email", "private-key", "token", "secret", "url-credentials", "jwt"]) expect(text, kind).toContain(`<hidden:${kind}>`);
    });
  }
});

describe("ack-feedback write: who speaks", () => {
  test("a tool call without text of its own stands under an assistant heading, not under the user's words", async () => {
    const { sb, t } = setup();
    t.session("bbbbbbbb-2222", sb.home, [
      user(command("agent-machine"), "2026-12-05T10:00:00Z"),
      ai([say("Checking.")], "2026-12-05T10:00:01Z"),
      ai([call("Bash", { command: "uname -a" })], "2026-12-05T10:00:02Z"),
      result("Linux", "2026-12-05T10:00:03Z"),
      user("go on", "2026-12-05T10:00:10Z"),
      ai([call("Agent", { prompt: "look" }, "toolu_2")], "2026-12-05T10:00:11Z"),
    ]);
    const { text } = written(await run(sb, ["write"]));
    const body = text.slice(text.indexOf("## Session"));
    expect(body.match(/^### .* assistant/gm)?.length).toBe(2);
    expect(body).toContain("### 2026-12-05 10:00:01 assistant (claude-opus-5-5)\n\nChecking.\n\n#### tool: Bash");
    expect(body).toContain("### 2026-12-05 10:00:10 user\n\ngo on\n\n### 2026-12-05 10:00:11 assistant (claude-opus-5-5)\n\n#### tool: Agent");
  });
});

describe("Redactor", () => {
  const red = (text: string, hosts = true, extra: string[] = []) => {
    const r = new Redactor({ home: "/home/tester", user: "tester", hosts, hostNames: extra });
    return { out: r.text(text), counts: r.counts };
  };
  test("names that only mention a key stay; values that look like secrets go", () => {
    expect(red("KEY_VAR=DEEPSEEK_API_KEY MAX_OUTPUT_TOKENS=8192 API_KEY=${KEY}").out).toBe("KEY_VAR=DEEPSEEK_API_KEY MAX_OUTPUT_TOKENS=8192 API_KEY=${KEY}");
    expect(red("ZAI_API_KEY=abc.def-123").out).toBe("ZAI_API_KEY=<hidden:secret>");
    expect(red('password: "hunter2"').out).toBe("password: <hidden:secret>");
    expect(red("https://x.example/cb?token=abcdef123&page=2").out).toBe("https://x.example/cb?token=<hidden:secret>&page=2");
    // a value in a code span ends at its backtick; the prose after it stays
    expect(red("with `DEPLOY_TOKEN=dpl_live_8f7a6b`. Shall I?").out).toBe("with `DEPLOY_TOKEN=<hidden:secret>`. Shall I?");
  });
  test("the home path in every form, the user name as a word only", () => {
    expect(red("/home/tester/dev and /home/tester and tester's testers").out).toBe("~/dev and ~ and <hidden:user>'s testers");
  });
  test("an unterminated private key block is hidden to the end of the text", () => {
    expect(red("before\n-----BEGIN RSA PRIVATE KEY-----\nMIIabc\n").out).toBe("before\n<hidden:private-key>");
  });
  test("addresses: IPv4, IPv6, but not loopback, versions or times", () => {
    expect(red("10.1.2.3 fe80::1 127.0.0.1 ::1 2.1.332 12:34:56 a::b::c").out).toBe("<hidden:ip> <hidden:ip> 127.0.0.1 ::1 2.1.332 12:34:56 a::b::c");
    expect(red("10.1.2.3", false).out).toBe("10.1.2.3");
  });
  test("a pair with a harmless name does not swallow the secret pair after it", () => {
    expect(red("note: SOME_TOKEN=abc123").out).toBe("note: SOME_TOKEN=<hidden:secret>");
    expect(red('$env:ZAI_API_KEY = "abc123"').out).toBe("$env:ZAI_API_KEY = <hidden:secret>");
    expect(red('cfg: {"name":"x","api_key":"abc123"}').out).toBe('cfg: {"name":"x","api_key":<hidden:secret>}');
  });
  test("a secret name hides its value to the end of the word, with ; inside; a trailing comma stays", () => {
    expect(red("DB_PASSWORD=semiA;semiB next").out).toBe("DB_PASSWORD=<hidden:secret> next");
    expect(red("{token: abc123, page: 2}").out).toBe("{token: <hidden:secret>, page: 2}");
  });
  test("tool input: each string on its own, a field with a secret name whole, JSON only afterwards", () => {
    const r = new Redactor({ home: "/home/tester", user: "tester", hosts: false, hostNames: [] });
    expect(r.input({ command: 'curl -H "x-api-key: abc123" https://x', password: "hunter2", n: { auth: "c2Ft", "client-key-data": "LS0t" }, keep: "x" })).toBe(
      '{"command":"curl -H \\"x-api-key: <hidden:secret>\\" https://x","password":"<hidden:secret>","n":{"auth":"<hidden:secret>","client-key-data":"<hidden:secret>"},"keep":"x"}',
    );
    expect(r.input({ command: "export MINIMAX_API_KEY=plain1" })).toBe('{"command":"export MINIMAX_API_KEY=<hidden:secret>"}');
  });
  test("names and values that only name something stay", () => {
    expect(red("PWD=/home/tester/dev max_tokens: 8192 --password-stdin -u bob").out).toBe("PWD=~/dev max_tokens: 8192 --password-stdin -u bob");
    expect(red('Authorization: Bearer <token> and {"Authorization":"Bearer ${CRAWL_TOKEN}"}').out).toBe('Authorization: Bearer <token> and {"Authorization":"Bearer ${CRAWL_TOKEN}"}');
    expect(red("git@github.com:org/shop.git and https://github.com/org/shop").out).toBe("git@github.com:org/shop.git and https://github.com/org/shop");
    expect(red("PASSWORD=12345 ADMIN_PASSWORD=ABCDEF99").out).toBe("PASSWORD=<hidden:secret> ADMIN_PASSWORD=<hidden:secret>");
  });
  test("e-mail addresses are hidden always", () => {
    expect(red("Author: Sam Smith <sam.smith@firma.example>", false).out).toBe("Author: Sam Smith <<hidden:email>>");
  });
  test("a Windows home: every slash form, JSON-escaped, Git Bash, any case; the user name in any case", () => {
    const w = (t: string) => new Redactor({ home: "C:/Users/Sam", user: "Sam", hosts: false, hostNames: [] }).text(t);
    expect(w("C:/Users/Sam/z C:\\Users\\Sam\\y c:\\users\\sam\\x C:\\\\Users\\\\Sam\\\\dev /c/Users/Sam/dev /C/users/sam")).toBe("~/z ~\\y ~\\x ~\\\\dev ~/dev ~");
    expect(w("whoami -> desktop\\sam")).toBe("whoami -> desktop\\<hidden:user>");
  });
  test("a secret's name hides its value whatever joins them", () => {
    for (const [t, want] of [
      ["my %cfg = (password => 'x1', user => 'shop');", "my %cfg = (password => <hidden:secret>, user => 'shop');"],
      ['apiKey := "x1"', "apiKey := <hidden:secret>"],
      ["API_KEY ?= x1", "API_KEY ?= <hidden:secret>"],
      ["EXTRA_TOKEN += x1", "EXTRA_TOKEN += <hidden:secret>"],
      ["setx ZAI_API_KEY x1", "setx ZAI_API_KEY <hidden:secret>"],
      ['[Environment]::SetEnvironmentVariable("OPENAI_API_KEY", "x1", "User")', '[Environment]::SetEnvironmentVariable("OPENAI_API_KEY", <hidden:secret>, "User")'],
      ["Set-Item -Path Env:MINIMAX_API_KEY -Value x1", "Set-Item -Path Env:MINIMAX_API_KEY -Value <hidden:secret>"],
      ['Invoke-RestMethod -Headers @{ Authorization = "x1" }', 'Invoke-RestMethod -Headers @{ Authorization = "<hidden:token>" }'],
      ["- name: OPENAI_API_KEY\n  value: x1", "- name: OPENAI_API_KEY\n  value: <hidden:secret>"],
      ["CREATE USER shop WITH PASSWORD 'x1';", "CREATE USER shop WITH PASSWORD <hidden:secret>;"],
      ["ALTER USER shop IDENTIFIED BY 'x1';", "ALTER USER shop IDENTIFIED BY <hidden:secret>;"],
      ["redis-cli -a x1 ping", "redis-cli -a <hidden:secret> ping"],
      ["OPENAI_API_KEY_2=x1 GITHUB_TOKEN_RO=x2 xAuthToken: x3", "OPENAI_API_KEY_2=<hidden:secret> GITHUB_TOKEN_RO=<hidden:secret> xAuthToken: <hidden:secret>"],
    ] as const)
      expect(red(t).out, t).toBe(want);
  });
  test("after : and other spaced joins the value runs to the end of the line; a quoted one to its quote", () => {
    expect(red("password: correct horse battery").out).toBe("password: <hidden:secret>");
    expect(red("token: |\n  line1\n  line2\nnext: x").out).toBe("token: <hidden:secret>\nnext: x");
    expect(red('{"api_key": "a b", "model": "m"}').out).toBe('{"api_key": <hidden:secret>, "model": "m"}');
    expect(red("{token: abc123, page: 2}").out).toBe("{token: <hidden:secret>, page: 2}");
    // in a sentence the value ends with the sentence
    expect(red("asked in the hub session: abc. Build it now").out).toBe("asked in the hub session: <hidden:secret>. Build it now");
  });
  test("only a variable reference stays; a quoted literal is a value", () => {
    expect(red("API_KEY=$KEY API_KEY=${KEY} API_KEY=%KEY% TOKEN=<your token> KEY_VAR=HF_TOKEN").out).toBe("API_KEY=$KEY API_KEY=${KEY} API_KEY=%KEY% TOKEN=<your token> KEY_VAR=HF_TOKEN");
    expect(red("DB_PASSWORD='$ecret' DB_PASSWORD=%cret").out).toBe("DB_PASSWORD=<hidden:secret> DB_PASSWORD=<hidden:secret>");
  });
  test("a long token without a name is hidden; ids, hashes, paths and words stay", () => {
    expect(red("pasted Zq8Kx2Vb7Nw4Kp0Rt6Yh1Mc9Jd3Fs5 and fw_abcdefghijklmnop12").out).toBe("pasted <hidden:token> and <hidden:token>");
    expect(red('{"text":"line\\nZq8Kx2Vb7Nw4Kp0Rt6Yh1Mc9Jd3Fs5"}').out).toBe('{"text":"line\\n<hidden:token>"}');
    const keep = [
      "commit 4f6a2d8c03b74f6a2d8c03b74f6a2d8c03b74f6a",
      "id 01a213aa-3839-7c52-9e1b-4f6a2d8c03b7",
      "toolu_01ABxq2JgVjYzadMGztJdK1g msg_011ChSBETHjKJyxPWatAh7ny",
      "~/.codex/sessions/2026/11/25/rollout-2026-11-25T17-04-12-01a213aa-3839-7c52-9e1b-4f6a2d8c03b7.jsonl",
      "repos/Getty/agent-bun-runtime/actions/runs/46040193580/jobs",
      "System.Security.Cryptography.SHA256 cfWorkerProvider-B9jJP0v5.d.cts",
      "fixtures-Linux-X64-e0883fccc628d8b277b767c6415f3fd6fbb9972f75464a756fd9c092ab804dcf",
      "cacheCreationEphemeral5mInputTokens",
      "model Qwen3-Coder-480B-A35B-Instruct",
      "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEYQCIAWlw8Dc8RABxv60KXzGNNdRzN1ql62sAHBG25j",
    ];
    for (const t of keep) expect(red(t, false).out, t).toBe(t);
  });
  test("words that only contain a secret word, counts of tokens, types, file names stay", () => {
    const keep = ["Author: Sam", "SessionStart: startup", "Tests passed: 25", "max_tokens: 8192 MAX_OUTPUT_TOKENS=8192", "key: string; token?: string | null", "src/session.rs:42: fn open", "the token expired"];
    for (const t of keep) expect(red(t, false).out, t).toBe(t);
  });
  test("structured input: the secret name carries into objects and arrays; argv flags; name and value", () => {
    const r = new Redactor({ home: "/home/tester", user: "tester", hosts: false, hostNames: [] });
    expect(r.input({ headers: { Authorization: "Bearer x", Accept: "json" } })).toBe('{"headers":{"Authorization":"<hidden:secret>","Accept":"json"}}');
    expect(r.input({ token: { value: "x", list: ["y"] }, keep: "z" })).toBe('{"token":{"value":"<hidden:secret>","list":["<hidden:secret>"]},"keep":"z"}');
    expect(r.input({ cmd: "mysql", args: ["-u", "root", "-p", "x", "--password", "y"] })).toBe('{"cmd":"mysql","args":["-u","root","-p","<hidden:secret>","--password","<hidden:secret>"]}');
    expect(r.input({ cmd: "ssh", args: ["-p", "2222", "host"] })).toBe('{"cmd":"ssh","args":["-p","2222","host"]}');
    expect(r.input({ env: [{ name: "OPENAI_API_KEY", value: "x" }, { name: "MODEL", value: "m" }] })).toBe('{"env":[{"name":"OPENAI_API_KEY","value":"<hidden:secret>"},{"name":"MODEL","value":"m"}]}');
    expect(r.input({ max_tokens: 8192, pin: { PASSWORD: 1234 } })).toBe('{"max_tokens":8192,"pin":{"PASSWORD":"<hidden:secret>"}}');
  });
  test("a Windows 8.3 short home and key blocks of PuTTY and OpenVPN", () => {
    const w = new Redactor({ home: "C:/Users/Sam Smith", user: "Sam Smith", hosts: false, hostNames: [] });
    expect(w.text("TEMP=C:\\Users\\SAMSMI~1\\AppData\\Local\\Temp")).toBe("TEMP=~\\AppData\\Local\\Temp");
    expect(red("Private-Lines: 1\nAAAAIbody\nPrivate-MAC: ab12\nafter").out).toBe("<hidden:private-key>\nafter");
    expect(red("-----BEGIN OpenVPN Static key V1-----\nabc\n-----END OpenVPN Static key V1-----").out).toBe("<hidden:private-key>");
  });
  test("host names given are whole names only; public service hosts stay", () => {
    expect(red("ssh nas-b; nas-backup; https://api.minimax.io and http://nas:5000/x", true, ["nas-b", "nas"]).out).toBe("ssh <hidden:host>; nas-backup; https://api.minimax.io and http://<hidden:host>:5000/x");
    // whole words: not inside an identifier; common words and services never, even when given
    expect(red(String.raw`"cd x\ntester"`, false).out).toBe(String.raw`"cd x\n<hidden:user>"`);
    expect(red(String.raw`net use \\nas\share`, true, ["nas"]).out).toBe(String.raw`net use \\<hidden:host>\share`);
    expect(red(String.raw`{"command":"x\nnas y\tnas"}`, true, ["nas"]).out).toBe(String.raw`{"command":"x\n<hidden:host> y\t<hidden:host>"}`);
    expect(red("replace_nas nas_x nas", true, ["nas", "windows", "github", "server", "by"]).out).toBe("replace_nas nas_x <hidden:host>");
    expect(red("ssh by windows on github and server", true, ["windows", "github", "server", "by", "github.com"]).out).toBe("ssh by windows on github and server");
  });
  test("a host name enters only from ssh config or when it looks like a host", () => {
    // ssh config aliases and HostNames: any name but a common word or a service
    for (const h of ["nas", "pve", "gw", "nas-b.lan", "build01.example-corp.de"]) expect(hostCandidate(h, "config"), h).toBe(true);
    for (const h of ["server", "home", "windows", "pi", "github", "github.com", "ssh.dev.azure.com", "git.sr.ht", "localhost", "192.168.1.10"]) expect(hostCandidate(h, "config"), h).toBe(false);
    // in a session: no plain word, whatever the position
    for (const h of ["bob", "windows", "github", "by", "all", "host", "shipped", "signals", "user", "jump"]) expect(hostCandidate(h, "target"), h).toBe(false);
    for (const h of ["pve-d", "nas01", "build.example-corp.de", "nas-b.lan"]) expect(hostCandidate(h, "target"), h).toBe(true);
    expect(hostCandidate("docs.example.com", "url")).toBe(false);
    expect(hostCandidate("printer.local", "text")).toBe(true);
    expect(hostCandidate("notes.txt", "target")).toBe(false);
    // code that reads like a .home or .local name, and the example domains, are no host
    for (const h of ["sb.home", "self.home", "process.env.HOME", "src.local", "o.home"]) expect(hostCandidate(h, "text"), h).toBe(false);
    for (const h of ["example.com", "git.example.org", "host.example", "db.test"]) expect(hostCandidate(h, "target"), h).toBe(false);
    expect(hostCandidate("router.home", "text")).toBe(true);
    expect(publicHostName("gitlab.com")).toBe(true);
    expect(publicHostName("github-briefing")).toBe(true);
    expect(publicHostName("nas.lan")).toBe(false);
    expect(shellHosts("ssh -J jump bob@windows uptime; scp a.txt pve-d:/tmp")).toEqual(["windows", "pve-d"]);
    expect(textHosts("see http://pve-d:8006, https://docs.bun.sh/x, git@git.example-corp.de:shop.git, git@github.com:o/r, nas-b.lan. and settings.local.json, ~/.local/x")).toEqual([
      "pve-d",
      "git.example-corp.de",
      "nas-b.lan",
    ]);
    // a name right after an escaped newline in code or JSON text
    expect(textHosts(String.raw`echo "x\nnas-b.lan\ngit@git.corp-x.de:a"`)).toEqual(["git.corp-x.de", "nas-b.lan"]);
  });
  test("the catch-all leaves public keys and inline images alone; private keys still go", () => {
    const body = "mQINBGYqZ0ABEADQv8Kp3Rz7XyLm2Wn4Tb6Hc9Ve1Jf5Ug8Sa0Dk3Ql7Mx2Nz4Pv6Rw\nYb9Tc1Ud3Ve5Wf7Xg9Yh2Zi4Aj6Bk8Cl0Dm2En4Fo6Gp8Hq0Ir2Js4Kt6Lu8Mv0Nw2\n=Ab3C";
    const pgp = `-----BEGIN PGP PUBLIC KEY BLOCK-----\nComment: Bun signing key\n\n${body}\n-----END PGP PUBLIC KEY BLOCK-----`;
    expect(red(pgp).out).toBe(pgp);
    const pgpJson = pgp.replaceAll("\n", "\\n");
    expect(red(pgpJson).out).toBe(pgpJson);
    const ssh = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIK3x9Yb2Zq7Wm4Rt8Lp1Hn6Vc0Jd5Sf2Gk9Ue3Ox7Ma sam@laptop";
    expect(red(ssh, false).out).toBe(ssh);
    const ecdsa = "ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTYAAAAIbmlzdHAyNTYAAABBBK9x2Yb7Zq3Wm";
    expect(red(ecdsa).out).toBe(ecdsa);
    const img = "logo=data:image/svg%2bxml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMCAxMCI+PC9zdmc+";
    expect(red(img).out).toBe(img);
    expect(red('<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==">').out).not.toContain("hidden");
    // a key after the public data, or outside it, still goes; a private block is not public data
    expect(red(`${img} then Xk9Lm2Pq7Rs4Tu1Vw8Yz3Ab6Cd`).out).toBe(`${img} then <hidden:token>`);
    expect(red("-----BEGIN PGP PUBLIC KEY BLOCK-----\n\nmQINBGY=\n-----END PGP PUBLIC KEY BLOCK-----\nXk9Lm2Pq7Rs4Tu1Vw8Yz3Ab6Cd").out).toContain("\n<hidden:token>");
    expect(red("-----BEGIN PGP PRIVATE KEY BLOCK-----\n\nlQdGBGYqZ0ABEADQv8Kp3Rz7XyLm2Wn4\n-----END PGP PRIVATE KEY BLOCK-----").out).toBe("<hidden:private-key>");
  });
});
