import { afterEach, describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { doctorHosts, feedback, hostCandidate, publicHostName, Redactor, shellHosts, textHosts, type FeedbackOpts } from "./feedback.ts";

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
  // review 3: public data that is no cover, an AWS secret with /, homelab programs and their password flags
  `-----BEGIN PGP PUBLIC KEY BLOCK-----\n\nmQINBGF0aXN0aGlzaXNhcHVibGlja2V5Ym9keQ\n\nand then LEAKpgpNoEnd9Xk2mQ7rT4vW8yZ1`,
  `-----BEGIN PGP PUBLIC KEY BLOCK-----\nComment: LEAKpgpComment9Xk2mQ7rT4vW8yZ1aB\n\nmQINBGF0\n-----END PGP PUBLIC KEY BLOCK-----`,
  `wJalrXUtnFEMI/K7MDENG/bPxRfiCYLEAKawsKEY`,
  `network={\n  ssid="home"\n  psk="LEAKwifipsk01"\n}`,
  `mosquitto_pub -h broker -u sam -P LEAKmqtt01 -t x -m y`,
  `ipmitool -I lanplus -H 10.0.0.5 -U ADMIN -P LEAKipmi01 power status`,
  `htpasswd -b -c /etc/nginx/.htpasswd sam LEAKhtpasswd01`,
  `htpasswd -nb sam LEAKhtpasswdn01`,
  `snmpwalk -v2c -c LEAKsnmpcommunity 192.168.1.1`,
  `snmpget -v3 -l authPriv -u sam -a SHA -A LEAKsnmpauth01 -x AES -X LEAKsnmppriv01 nas.lan sysName.0`,
  `rocommunity LEAKrocommunity01 192.168.1.0/24`,
  `printf 'sam:LEAKchpasswd01' | sudo chpasswd`,
  `echo "root:LEAKchpasswd02" | chpasswd`,
  `smbclient //nas/share -U sam%LEAKsmbclient01`,
  `zip -P LEAKzippass01 out.zip f; 7z a -pLEAKsevenzip01 out.7z f`,
  `lftp -u sam,LEAKlftp01 ftp.example.com`,
  `xfreerdp /u:sam /p:LEAKrdp01 /v:pc`,
  `wpa_passphrase HomeNet LEAKwpapass01`,
  `mongosh -u sam -p LEAKmongo01 shop`,
  `the password is LEAKproseen01 for the router`,
  `Das Passwort ist LEAKprosede01, bitte merken.`,
];
// review 3: one fixture per known prefix whose rest is plain (no digit) or short, so that only the prefix's own
// rule can hide it and the catch-all for long tokens cannot. The prefixes stand split in the source, else
// GitHub's push protection takes the fixtures for real keys.
const PREFIXED: string[] = [
  `sk${""}-LEAKopenaiplainrest`,
  `sk${""}_live_LEAKstripelive`,
  `rk${""}_test_LEAKstriperestr`,
  `gh${""}p_LEAKgithubclassicplain`,
  `gh${""}o_LEAKgithuboauthplainx`,
  `gh${""}u_LEAKgithubuserplainxx`,
  `gh${""}s_LEAKgithubserverplainx`,
  `gh${""}r_LEAKgithubrefreshplain`,
  `github${""}_pat_LEAKfinegrainedplain`,
  `gl${""}pat-LEAKgitlabpersonalxx`,
  `xo${""}xb-LEAKslackbotplain`,
  `xa${""}pp-LEAKslackappplain`,
  `AK${""}IALEAKXXXXXXXXXXXX`,
  `AS${""}IALEAKYYYYYYYYYYYY`,
  `AI${""}zaLEAK${"x".repeat(31)}`,
  `ya${""}29.LEAKgoogleoauthplainx`,
  `hf${""}_LEAK${"h".repeat(26)}`,
  `np${""}m_LEAK${"n".repeat(32)}`,
  `fw${""}_LEAKfireworks`,
  `gs${""}k_LEAKgroqplainx`,
  `dc${""}kr_pat_LEAKdockerhub`,
  `gl${""}sa_LEAKgrafanasvc`,
  `sh${""}pat_LEAKshopifyapp`,
  `wh${""}sec_LEAKsvixhook`,
  `r8${""}_LEAKreplicatex`,
  `lsv2${""}_pt_LEAKlangsmith`,
  `lsv2${""}_sk_LEAKlangsmith`,
  `xa${""}i-LEAKxaiplainrest`,
  `pp${""}lx-LEAKperplexityplain`,
  `nv${""}api-LEAKnvidiaplainrest`,
  `py${""}pi-LEAKpypiuploadplain`,
  `ts${""}key-LEAKtailscale`,
  `AGE-SECRET${""}-KEY-1LEAK${"Q".repeat(20)}`,
  `${"0123456789abcdef".repeat(2)}.LEAKzhipux`,
  `bot${"123456789"}:LEAK${"t".repeat(26)}`,
  `ey${""}JLEAKhead.eyJLEAKbody.LEAKsigpart`,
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
  ["mcp__shell__run", { cmd: "ipmitool", args: ["-H", "10.0.0.5", "-P", "LEAKargvipmi"] }],
  ["mcp__shell__run", { command: "/usr/bin/mosquitto_pub", args: ["-u", "sam", "-P", "LEAKargvmqtt"] }],
  ["mcp__shell__run", { cmd: "snmpwalk", args: ["-v2c", "-c", "LEAKargvsnmp", "192.0.2.1"] }],
];
// secrets without the marker: each must be gone as well
const RAW = ["73915824", "LS0tLS1CRUdJTiBSU0EgUFJJVkFURSBLRVktLS0tLQpMRUFLa3ViZQ=="];
const RAW_FORMS = ["PASSWORD=73915824", "    client-key-data: LS0tLS1CRUdJTiBSU0EgUFJJVkFURSBLRVktLS0tLQpMRUFLa3ViZQ=="];
const ALL_FORMS = [...FORMS, ...RAW_FORMS, ...PREFIXED];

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

describe("ack-feedback header", () => {
  test("c132: an exported GIT_DIR does not steer the kit's version", async () => {
    const { sb, t } = setup();
    t.session("aaaaaaaa-1111", join(sb.home, "shop"), [user(command("agent-setup"), "2026-12-01T10:00:00Z")]);
    const git = (dir: string, ...a: string[]) =>
      expect(Bun.spawnSync(["git", "-c", "user.name=T", "-c", "user.email=t@example.invalid", "-C", dir, ...a], { env: sb.env({ PATH: process.env["PATH"] }) as Record<string, string> }).exitCode).toBe(0);
    const made = (name: string): string => {
      sb.write(`${name}/x`, "x");
      const d = join(sb.root, name);
      git(d, "init", "-q");
      git(d, "add", "x");
      git(d, "commit", "-q", "-m", "first");
      git(d, "tag", `tag-of-${name}`);
      return d;
    };
    const kit = made("kit");
    const other = made("other");
    const r = await run(sb, ["write", "aaaaaaaa"], { root: kit }, { PATH: process.env["PATH"]!, GIT_DIR: join(other, ".git"), GIT_WORK_TREE: other });
    expect(r.err).toBe("");
    expect(written(r).text).toContain("- kit: tag-of-kit (git)");
  });
});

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
      // the folder as the session recorded it, the home folder as ~: on Windows with backslashes
      ["session", "aaaaaaaa-1111", "2026-12-01 10:01", join("~", "shop"), "agent-setup"],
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
    expect(text).toContain(`- folder: ${join("~", "dev", "shop")}\n`); // Windows: ~\dev\shop, as the session wrote it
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
      result("windows by all jump bob; nimbus up; replace_nimbus; work-gh and server; build01 ok; nas.lan printer.local sb.home self.home", "2026-12-05T10:00:02Z"),
    ]);
    sb.write("home dir/.ssh/config", "Host nimbus\n  HostName 192.168.1.7\nHost work-gh\n  HostName github.com\nHost server\n  HostName 192.168.1.8\n");
    const r = await run(sb, ["write"]);
    const { text } = written(r);
    const body = text.slice(text.indexOf("## Session"));
    expect(body).toContain("<hidden:host> up; replace_nimbus; work-gh and server; <hidden:host> ok; <hidden:host> <hidden:host> sb.home self.home");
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
  test("review 3: the hidden counts are what the file holds; a part cut away is not counted, a marker in a session is none", async () => {
    const { sb, t } = setup();
    const lines = Array.from({ length: 40 }, (_, i) => `API_TOKEN_${i}=value${i}x in ${sb.home}/x by tester`).join("\n");
    t.session("aaaaaaaa-1111", sb.home, [
      user(command("agent-setup"), "2026-12-05T10:00:00Z"),
      ai([call("Bash", { command: "cat .env" })], "2026-12-05T10:00:01Z"),
      result(lines, "2026-12-05T10:00:02Z"),
      ai([say("<hidden:secret> stood in the last export")], "2026-12-05T10:00:03Z"),
    ]);
    const r = await run(sb, ["write"]);
    const { text } = written(r);
    const hidden = new Map(r.lines.filter((l) => l[0] === "hidden").map((l) => [l[1]!, Number(l[2])]));
    const inFile = (k: string) => text.split(`<hidden:${k}>`).length - 1;
    expect(text).toContain("[... 25 more lines cut]");
    expect(hidden.get("secret")).toBe(15);
    expect(inFile("secret")).toBe(16);
    expect(text).toContain("- secret: 15\n");
    for (const k of ["token", "user", "email", "host", "ip", "private-key", "jwt", "url-credentials"]) expect(hidden.get(k) ?? 0, k).toBe(inFile(k));
  });
  test("review 3: hosts from the ack-doctor lines and from ssh in any text; dynamic DNS names; the user before a hidden host", async () => {
    const { sb, t } = setup();
    t.session("cccccccc-3333", sb.home, [
      user(command("agent-setup"), "2026-12-05T10:00:00Z"),
      user("I ran ssh sam@vps.corp-x.de uptime, then ssh -J gw.corp-x.de app01", "2026-12-05T10:00:01Z"),
      ai([say("Open https://vps.corp-x.de/admin and https://box42.myfritz.net:8443/ and nas.tail1a2b.ts.net; the repo is on git.corp-x.de; scp f ops@203.0.113.7:/tmp/")], "2026-12-05T10:00:02Z"),
    ]);
    const r = await run(sb, ["write"], { doctorText: async () => "platform\tok\tlinux x86_64\nrepo\tok\torigin https://git.corp-x.de/shop/app.git\n" });
    const { text } = written(r);
    for (const h of ["vps.corp-x.de", "gw.corp-x.de", "app01", "box42.myfritz.net", "nas.tail1a2b.ts.net", "git.corp-x.de", "ops@", "203.0.113.7"]) expect(text, h).not.toContain(h);
    expect(text).toContain("repo\tok\torigin https://<hidden:host>/shop/app.git");
    expect(text).toContain("scp f <hidden:user>@<hidden:ip>:/tmp/");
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
    expect(red("asked for the wifi password: abc. Build it now").out).toBe("asked for the wifi password: <hidden:secret>. Build it now");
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
    expect(shellHosts("ssh -J jump bob@windows uptime; scp a.txt pve-d:/tmp")).toEqual(["jump", "windows", "pve-d"]);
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
  test("review 3: a PGP block covers only its base64 lines, not its armor headers or text after it; data: only images and fonts", () => {
    const tok = "Xk9Lm2Pq7Rs4Tu1Vw8Yz3Ab6Cd";
    const head = "-----BEGIN PGP PUBLIC KEY BLOCK-----";
    // no END line: the base64 lines stay, the text after them is looked at
    expect(red(`${head}\n\nmQINBGF0aXN0aGlzaXNhcHVibGlja2V5Ym9keQ\n\nand then ${tok}`).out).toBe(`${head}\n\nmQINBGF0aXN0aGlzaXNhcHVibGlja2V5Ym9keQ\n\nand then <hidden:token>`);
    expect(red(`${head}\nmQINBGF0\nthen ${tok} more`).out).toBe(`${head}\nmQINBGF0\nthen <hidden:token> more`);
    // an armor header is allowed, its value is looked at; also JSON-escaped
    const armored = `${head}\nVersion: GnuPG v2\nComment: ${tok}\n\nmQINBGF0\n=Ab3C\n-----END PGP PUBLIC KEY BLOCK-----`;
    expect(red(armored).out).toBe(armored.replace(tok, "<hidden:token>"));
    expect(red(armored.replaceAll("\n", "\\n")).out).toBe(armored.replaceAll("\n", "\\n").replace(tok, "<hidden:token>"));
    const json = "eyJhcGlLZXkiOiJzay1wcm9qLWFiY2RlZjAxMjM0NTY3ODkifQ==";
    expect(red(`data:application/json;base64,${json}`).out).toBe("data:application/json;base64,<hidden:token>");
    expect(red(`data:text/plain;base64,${json}`).out).toBe("data:text/plain;base64,<hidden:token>");
    const font = `data:font/woff2;base64,d09GMgABAAAAAAKMAA0AAAAABpQAAAI2AAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGh4bIBwqBmAAPBEICoMkgnUL`;
    expect(red(font).out).toBe(font);
  });
  test("review 3: an AWS secret with / is one token; paths stay", () => {
    expect(red("wJalrXUtnFEMI/K7MDENG/bPxRfiCYzzzaws1Qab").out).toBe("<hidden:token>");
    expect(red("aws s3 cp x s3://b --secret Zx9alrXUtnFEMI/K7MDENG/bPxRfiCY1Qab and more").out).toBe("aws s3 cp x s3://b --secret <hidden:secret> and more");
    const paths = ["repos/Getty/skills/contents/skills/agent0/SKILL", "repos/Getty/briefing/actions/runs/44272082930/artifacts", "src/cmd/feedback.test.ts", "/usr/lib/x86_64-linux-gnu/libLLVM17x.so"];
    for (const t of paths) expect(red(t, false).out, t).toBe(t);
  });
  test("review 3: each known prefix is hidden by its own rule", () => {
    for (const t of PREFIXED) {
      const out = red(`seen ${t} here`, false).out;
      expect(out, t).not.toContain("LEAK");
      expect(out, t).toMatch(/^seen \S*<hidden:(?:token|jwt)> here$/);
    }
  });
  test("review 3: passwords of homelab programs, psk and community, a password named in a sentence", () => {
    for (const [t, want] of [
      ["mosquitto_pub -h broker -u sam -P x1y2 -t t", "mosquitto_pub -h broker -u sam -P <hidden:secret> -t t"],
      ["ipmitool -I lanplus -U ADMIN -P x1y2 power status", "ipmitool -I lanplus -U ADMIN -P <hidden:secret> power status"],
      ["htpasswd -b -c /etc/nginx/.htpasswd sam x1y2", "htpasswd -b -c /etc/nginx/.htpasswd sam <hidden:secret>"],
      ["htpasswd -nb sam x1y2 > f", "htpasswd -nb sam <hidden:secret> > f"],
      ["mosquitto_passwd -b /etc/mosquitto/pw sam x1y2", "mosquitto_passwd -b /etc/mosquitto/pw sam <hidden:secret>"],
      ["htpasswd -c /etc/nginx/.htpasswd sam", "htpasswd -c /etc/nginx/.htpasswd sam"],
      ["snmpwalk -v2c -c x1y2 192.0.2.1", "snmpwalk -v2c -c <hidden:secret> 192.0.2.1"],
      ["snmpget -v3 -u sam -A x1y2 -X x3y4 nas sysName.0", "snmpget -v3 -u sam -A <hidden:secret> -X <hidden:secret> nas sysName.0"],
      ["printf 'sam:x1y2' | sudo chpasswd", "printf 'sam:<hidden:secret>' | sudo chpasswd"],
      ['chpasswd <<< "sam:x1y2"', 'chpasswd <<< "sam:<hidden:secret>"'],
      ["smbclient //nas/share -U sam%x1y2", "smbclient //nas/share -U sam%<hidden:secret>"],
      ["zip -P x1y2 out.zip f", "zip -P <hidden:secret> out.zip f"],
      ["7z a -px1y2 out.7z f", "7z a -p<hidden:secret> out.7z f"],
      ["lftp -u sam,x1y2 ftp.example.com", "lftp -u sam,<hidden:secret> ftp.example.com"],
      ["xfreerdp /u:sam /p:x1y2 /v:pc", "xfreerdp /u:sam /p:<hidden:secret> /v:pc"],
      ["wpa_passphrase HomeNet x1y2", "wpa_passphrase HomeNet <hidden:secret>"],
      ['  psk="x1y2"', "  psk=<hidden:secret>"],
      ["rocommunity x1y2 192.0.2.0/24", "rocommunity <hidden:secret> 192.0.2.0/24"],
      ["the password is x1y2 for the router", "the password is <hidden:secret> for the router"],
      ["Das Passwort ist x1y2, bitte merken.", "Das Passwort ist <hidden:secret>, bitte merken."],
      ["the password is correct", "the password is correct"],
    ] as const)
      expect(red(t, false).out, t).toBe(want);
    const r = new Redactor({ home: "/home/tester", user: "tester", hosts: false, hostNames: [] });
    expect(r.input({ cmd: "ipmitool", args: ["-H", "h", "-P", "x1", "-p", "623"] })).toBe('{"cmd":"ipmitool","args":["-H","h","-P","<hidden:secret>","-p","623"]}');
    expect(r.input({ command: "/usr/bin/snmpwalk", args: ["-c", "x1"] })).toBe('{"command":"/usr/bin/snmpwalk","args":["-c","<hidden:secret>"]}');
  });
  test("review 3: session ids, camelCase names with session in them, Python's key=, a test helper's pass are no secrets", () => {
    const keep = [
      '{"stop_reason":"end_turn","session_id":"2775c2ca-88d2-4e33-87d7-60c6747db92e"}',
      "type: project\n  originSessionId: e873ddde-2247-4f84-9e15-527db0caf191",
      "totalSessions: 12, firstSessionDate: 2026-11-01",
      "Starting sessions from a session: the hub asks",
      "- **Session:** it ran 17 s.",
      "[DEBUG] session.start: raised (surface none), session-start 39.1 ms",
      "x-session-id: 2775c2ca-88d2-4e33-87d7-60c6747db92e",
      "sorted(paths, key=lambda p: p.name) and max(xs, key=len) and xs.sort(key=str.lower)",
      "answers, `key=value` pairs",
      '  pass "skill file exists after link"',
      "# pass: STARTER-MARKER-X in stdout, fallback.log empty",
    ];
    for (const t of keep) expect(red(t, false).out, t).toBe(t);
    for (const [t, want] of [
      ["session_id=abc123def456", "session_id=<hidden:secret>"],
      ["JSESSIONID=Zx81abcdef", "JSESSIONID=<hidden:secret>"],
      ["sessionToken: x1", "sessionToken: <hidden:secret>"],
      ["key=abc123", "key=<hidden:secret>"],
      ["f(key=abc123, x)", "f(key=<hidden:secret>, x)"],
      ['pass "hunter2"', "pass <hidden:secret>"],
      ["HEROKU_API_KEY=2775c2ca-88d2-4e33-87d7-60c6747db92e", "HEROKU_API_KEY=<hidden:secret>"],
    ] as const)
      expect(red(t, false).out, t).toBe(want);
    const r = new Redactor({ home: "/home/tester", user: "tester", hosts: false, hostNames: [] });
    expect(r.input({ sessionId: "2775c2ca-88d2-4e33-87d7-60c6747db92e", session_id: "2775c2ca-88d2-4e33-87d7-60c6747db92e", session_token: "x1" })).toBe(
      '{"sessionId":"2775c2ca-88d2-4e33-87d7-60c6747db92e","session_id":"2775c2ca-88d2-4e33-87d7-60c6747db92e","session_token":"<hidden:secret>"}',
    );
  });
  test("review 3: jump hosts, dynamic DNS and tailnet names, git remotes of ack-doctor, the user before a hidden host", () => {
    expect(shellHosts("ssh -J sam@bastion.corp-x.de:2222,hop-2 app01 uptime")).toEqual(["bastion.corp-x.de", "hop-2", "app01"]);
    expect(shellHosts("ssh -Jgw01 a; ssh -o ProxyJump=gw02 b; ssh -oProxyJump=gw03 c")).toEqual(["gw01", "a", "gw02", "b", "gw03", "c"]);
    for (const h of ["box42.myfritz.net", "nas.tail1a2b.ts.net", "home-x.duckdns.org", "box.dyndns.org", "pi.ddns.net", "ha.ui.nabu.casa"]) {
      expect(hostCandidate(h, "url"), h).toBe(true);
      expect(hostCandidate(h, "text"), h).toBe(true);
    }
    expect(hostCandidate("myfritz.net", "text")).toBe(false);
    expect(textHosts("open https://box42.myfritz.net:8443/ and ping home-x.duckdns.org or nas.tail1a2b.ts.net")).toEqual([
      "box42.myfritz.net",
      "home-x.duckdns.org",
      "nas.tail1a2b.ts.net",
    ]);
    expect(doctorHosts("platform\tok\tlinux\nrepo\tok\torigin https://git.corp-x.de/shop/app.git, backup sam@nas-b:repos/app.git, gh https://github.com/o/r\n")).toEqual([
      "git.corp-x.de",
      "nas-b",
    ]);
    expect(red("scp f sam@203.0.113.7:/tmp/ and ssh root@10.0.0.5 and pi@nas-b and ops@nas-b", true, ["nas-b"]).out).toBe(
      "scp f <hidden:user>@<hidden:ip>:/tmp/ and ssh root@<hidden:ip> and pi@<hidden:host> and <hidden:user>@<hidden:host>",
    );
    expect(red("scp f sam@203.0.113.7:/tmp/", false).out).toBe("scp f sam@203.0.113.7:/tmp/");
  });
});
