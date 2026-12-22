// @bun
// src/upgrade.ts
import { basename as basename2, dirname as dirname3 } from "path";

// src/cmd/console-io.ts
import { existsSync, writeSync } from "fs";
import { join } from "path";

// src/lib/errors.ts
class AckError extends Error {
  lines;
  code;
  constructor(lines, code = 2) {
    super(lines.join(`
`));
    this.name = "AckError";
    this.lines = lines;
    this.code = code;
  }
}
// src/lib/env.ts
import { homedir } from "os";
function homeOf(env) {
  const h = env["HOME"] || env["USERPROFILE"] || homedir();
  return process.platform === "win32" ? h.replaceAll("\\", "/") : h;
}
var GIT_REPO_VARS = new Set(["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY"]);
// src/lib/cksum.ts
var TABLE = (() => {
  const t = [];
  for (let i = 0;i < 256; i++) {
    let c = i << 24;
    for (let k = 0;k < 8; k++)
      c = c & 2147483648 ? c << 1 ^ 79764919 : c << 1;
    t.push(c >>> 0);
  }
  return t;
})();
// src/lib/provider.ts
var ACK_KNOWN_KEYS = "DESCRIPTION KEY_VAR KEY_FILE KEY_FILE_VAR KEY_REQUIRED AUTH_TOKEN API_KEY_EMPTY UNTESTED PREFLIGHT PROXY_PORT BARE MCP_CONFIG BASE_URL MODEL OPUS_MODEL SONNET_MODEL HAIKU_MODEL FABLE_MODEL OPUS_MODEL_NAME SONNET_MODEL_NAME HAIKU_MODEL_NAME FABLE_MODEL_NAME SMALL_MODEL SUBAGENT_MODEL CO_AUTHORED_BY API_TIMEOUT_MS CONTEXT_WINDOW MAX_CONTEXT_TOKENS AUTOCOMPACT_PCT MAX_OUTPUT_TOKENS MAX_THINKING_TOKENS EFFORT_LEVEL MAX_TOOL_CHAR_BUDGET TOOL_SEARCH DISABLE_NONESSENTIAL_TRAFFIC DISABLE_EXPERIMENTAL_BETAS UNKNOWN_MODEL_WINDOW".split(" ");
var ACK_CLEAR_VARS = "ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_CUSTOM_HEADERS CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_FOUNDRY".split(" ");
// src/cmd/console-io.ts
function shareOf(root) {
  return existsSync(join(root, "share", "providers")) ? join(root, "share") : root;
}
function writeAll(fd, text) {
  const buf = Buffer.from(text, "utf8");
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync(fd, buf, off, buf.length - off);
    } catch (e) {
      const code = e.code;
      if (code === "EAGAIN") {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
        continue;
      }
      if (code === "EPIPE")
        return;
      throw e;
    }
  }
}
var consoleIo = {
  out: (t) => writeAll(1, t),
  err: (t) => writeAll(2, t)
};

class Quit extends Error {
  code;
  constructor(code) {
    super(`exit ${code}`);
    this.name = "Quit";
    this.code = code;
  }
}
async function guarded(io, body) {
  try {
    return await body();
  } catch (e) {
    if (e instanceof Quit)
      return e.code;
    if (e instanceof AckError) {
      for (const l of e.lines)
        io.err(`${l}
`);
      return e.code;
    }
    throw e;
  }
}

// src/cmd/upgrade.ts
import { existsSync as existsSync3, mkdirSync as mkdirSync2, readFileSync as readFileSync2, readlinkSync, renameSync, rmSync as rmSync2, statSync as statSync2, utimesSync, writeFileSync as writeFileSync2 } from "fs";
import { basename, dirname as dirname2, join as join3, resolve } from "path";

// node_modules/@getty/agent-bun-runtime/dist/upgrade.js
import { homedir as homedir2 } from "os";
import { posix, win32 } from "path";
var lastLine = (s) => s.trim().split(/\r?\n/).pop() ?? "";
function parsePluginList(json) {
  let v;
  try {
    v = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(v))
    return [];
  return v.filter((e) => typeof e?.id === "string");
}
var isBuiltin = (id) => id.endsWith("@builtin");
function pluginsToUpdate(list) {
  const ids = list.filter((e) => e.enabled !== false && (e.scope ?? "user") === "user" && !isBuiltin(e.id)).map((e) => e.id);
  return [...new Set(ids)];
}
var DAY = 24 * 60 * 60 * 1000;
function authStatus(out, now) {
  const from = out.indexOf("{");
  const to = out.lastIndexOf("}");
  const span = from >= 0 && to > from;
  let v;
  try {
    v = span ? JSON.parse(out.slice(from, to + 1)) : undefined;
  } catch {
    v = undefined;
  }
  const rest = span ? out.slice(0, from) + out.slice(to + 1) : out;
  const unread = { status: "warn", detail: `could not read claude auth status: ${lastLine(rest) || (span ? "unexpected JSON" : "no output")}` };
  if (typeof v !== "object" || v === null)
    return unread;
  const a = v;
  const login = "run: claude auth login";
  if (a.loggedIn === false)
    return { status: "warn", detail: `not logged in; ${login}` };
  if (a.loggedIn !== true)
    return unread;
  if (a.loginExpiresAt == null) {
    return typeof a.authMethod === "string" ? { status: "ok", detail: `logged in (${a.authMethod}), no expiry` } : unread;
  }
  const at = typeof a.loginExpiresAt === "string" ? Date.parse(a.loginExpiresAt) : Number.NaN;
  if (Number.isNaN(at))
    return unread;
  const day = new Date(at).toISOString().slice(0, 10);
  if (at <= now.getTime())
    return { status: "warn", detail: `login expired ${day}; ${login}` };
  if (at - now.getTime() < 5 * DAY)
    return { status: "warn", detail: `login expires ${day}; ${login}` };
  return { status: "ok", detail: `logged in until ${day}` };
}
async function versionOf(run, cmd) {
  const r = await run(cmd, ["--version"]);
  return r.code === 0 ? lastLine(r.out) : "unknown";
}
async function runUpgrade(opts) {
  const { run } = opts;
  const has = opts.has ?? (async (c) => (await run(c, ["--version"])).code !== 127);
  const steps = [];
  const versionsBefore = {};
  const versionsAfter = {};
  const add = (name, status, detail) => {
    steps.push({ name, status, detail });
  };
  const haveClaude = await has("claude");
  const haveSkilletor = await has("skilletor");
  if (!haveClaude) {
    add("claude update", "failed", "claude is not on PATH");
    add("plugins", "skipped", "claude is not on PATH");
  } else {
    const auth = authStatus((await run("claude", ["auth", "status", "--json"])).out, opts.now ?? new Date);
    add("claude auth", auth.status, auth.detail);
    versionsBefore.claude = await versionOf(run, "claude");
    const u = await run("claude", ["update"]);
    add("claude update", u.code === 0 ? "ok" : "failed", lastLine(u.out));
    if (opts.noPlugins) {
      add("plugins", "skipped", "disabled by --no-plugins");
    } else {
      const m = await run("claude", ["plugin", "marketplace", "update"]);
      add("marketplace update", m.code === 0 ? "ok" : "failed", lastLine(m.out));
      const listed = await run("claude", ["plugin", "list", "--json"]);
      const entries = listed.code === 0 ? parsePluginList(listed.out) : [];
      if (listed.code !== 0)
        add("plugin list", "failed", lastLine(listed.out));
      for (const e of entries)
        if (!isBuiltin(e.id))
          versionsBefore[e.id] = e.version ?? "unknown";
      for (const id of pluginsToUpdate(entries)) {
        const r = await run("claude", ["plugin", "update", id, "--scope", "user"]);
        add(`plugin update ${id}`, r.code === 0 ? "ok" : "failed", lastLine(r.out));
      }
      const after = await run("claude", ["plugin", "list", "--json"]);
      for (const e of parsePluginList(after.out))
        if (!isBuiltin(e.id))
          versionsAfter[e.id] = e.version ?? "unknown";
    }
    versionsAfter.claude = await versionOf(run, "claude");
  }
  const scope = ["sync", "--scope", "user"];
  let sync = haveSkilletor ? ["skilletor", scope] : null;
  if (!sync && haveClaude) {
    const listed = await run("claude", ["plugin", "list", "--json"]);
    const sk = parsePluginList(listed.out).find((e) => e.id.startsWith("skilletor@") && e.installPath);
    if (sk?.installPath) {
      const root = sk.installPath.replace(/\\/g, "/");
      sync = (opts.platform ?? process.platform) === "win32" ? ["powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", `${root}/bootstrap/getty-bun.ps1`, "run", "dist/skilletor.js", ...scope]] : ["sh", [`${root}/bootstrap/getty-bun.sh`, "run", "dist/skilletor.js", ...scope]];
    }
  }
  if (!sync) {
    add("skilletor sync", "failed", "skilletor is not on PATH and no skilletor plugin is installed; install the skilletor plugin and run /reload-plugins");
  } else {
    if (haveSkilletor)
      versionsBefore.skilletor = await versionOf(run, "skilletor");
    const s = await run(sync[0], sync[1]);
    const untrusted = s.out.split(`
`).map((l) => l.trim()).filter((l) => l.startsWith("trust:"));
    if (s.code !== 0)
      add("skilletor sync", "failed", lastLine(s.out));
    else if (untrusted.length > 0)
      add("skilletor sync", "warn", untrusted.join(" | "));
    else
      add("skilletor sync", "ok", lastLine(s.out));
    if (haveSkilletor)
      versionsAfter.skilletor = await versionOf(run, "skilletor");
  }
  return { steps, versionsBefore, versionsAfter, ok: steps.every((s) => s.status !== "failed") };
}
function formatReport(r) {
  const out = r.steps.map((s) => `${s.status.padEnd(7)} ${s.name}${s.detail ? ` - ${s.detail}` : ""}`);
  for (const k of Object.keys(r.versionsAfter)) {
    const a = r.versionsBefore[k] ?? "-";
    const b = r.versionsAfter[k];
    if (a !== b)
      out.push(`changed ${k}: ${a} -> ${b}`);
  }
  const warned = r.steps.some((s) => s.status === "warn");
  out.push(!r.ok ? "upgrade: FAILED" : warned ? "upgrade: ok with warnings" : "upgrade: ok");
  return out.join(`
`);
}
var NAME = "getty-bun-upgrade";
var TR_MAX = 261;
function quoteWin(a) {
  return /[\s"]/.test(a) ? `"${a.replace(/"/g, "\\\"")}"` : a;
}
var unitEscape = (a) => a.replace(/\\/g, "\\\\").replace(/"/g, "\\\"").replace(/%/g, "%%");
var quoteUnit = (a) => /^[\w@+=:,./-]+$/.test(a) ? a : `"${unitEscape(a)}"`;
var xml = (a) => a.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
var isTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
function schedulePlan(o) {
  const time = o.time ?? "04:00";
  if (!isTime(time))
    throw new Error(`time must be HH:MM, got ${time}`);
  const name = o.name ?? NAME;
  if (o.platform === "win32") {
    const tr = o.command.map(quoteWin).join(" ");
    if (tr.length > TR_MAX) {
      throw new Error(`the scheduled command is ${tr.length} characters, schtasks /TR allows ${TR_MAX}: the install path is too long for schtasks`);
    }
    return {
      files: [],
      reset: [],
      commands: [["schtasks", "/Create", "/F", "/SC", "DAILY", "/ST", time, "/TN", name, "/TR", tr]],
      remove: [["schtasks", "/Delete", "/F", "/TN", name]],
      removeAfter: []
    };
  }
  if (o.platform === "darwin") {
    const label = `com.getty.${name}`;
    const [h, m] = time.split(":").map(Number);
    const args = o.command.map((a) => `    <string>${xml(a)}</string>`).join(`
`);
    const env = o.path === undefined ? "" : `
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${xml(o.path)}</string></dict>`;
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array>
${args}
  </array>${env}
  <key>StartCalendarInterval</key><dict><key>Hour</key><integer>${h}</integer><key>Minute</key><integer>${m}</integer></dict>
</dict>
</plist>
`;
    const path = `Library/LaunchAgents/${label}.plist`;
    const abs = `${o.home ?? homedir2()}/${path}`;
    return {
      files: [{ path, content: plist }],
      reset: [["launchctl", "unload", abs]],
      commands: [["launchctl", "load", "-w", abs]],
      remove: [["launchctl", "unload", "-w", abs]],
      removeAfter: []
    };
  }
  const exec = o.command.map((a, i) => i === 0 ? quoteUnit(a) : quoteUnit(a).replace(/\$/g, "$$$$")).join(" ");
  const env = o.path === undefined ? "" : `Environment="PATH=${unitEscape(o.path)}"
`;
  const service = `[Unit]
Description=getty-bun daily upgrade

[Service]
Type=oneshot
${env}ExecStart=${exec}
`;
  const timer = `[Unit]
Description=getty-bun daily upgrade

[Timer]
OnCalendar=*-*-* ${time}:00
Persistent=true

[Install]
WantedBy=timers.target
`;
  return {
    files: [
      { path: `.config/systemd/user/${name}.service`, content: service },
      { path: `.config/systemd/user/${name}.timer`, content: timer }
    ],
    reset: [],
    commands: [["systemctl", "--user", "daemon-reload"], ["systemctl", "--user", "enable", "--now", `${name}.timer`]],
    remove: [["systemctl", "--user", "disable", "--now", `${name}.timer`]],
    removeAfter: [["systemctl", "--user", "daemon-reload"]]
  };
}
function pathForSchedule(path, env, platform) {
  const sep = platform === "win32" ? ";" : ":";
  const norm = (p) => p.replace(/\\/g, "/").replace(/\/+$/, "");
  const config = env.CLAUDE_CONFIG_DIR ? `${norm(env.CLAUDE_CONFIG_DIR)}/plugins/cache` : undefined;
  const cached = (entry) => {
    const e = norm(entry);
    if (e.includes("/.claude/plugins/cache/") || e.endsWith("/.claude/plugins/cache"))
      return true;
    return config !== undefined && (e === config || e.startsWith(`${config}/`));
  };
  return path.split(sep).filter((e) => !cached(e)).join(sep);
}
function scheduledCommand(o) {
  const win = o.platform === "win32";
  const p = win ? win32 : posix;
  const script = p.resolve(o.script);
  for (let dir = p.dirname(script);; dir = p.dirname(dir)) {
    const file = p.join(dir, "bootstrap", win ? "getty-bun.ps1" : "getty-bun.sh");
    if (o.exists(file)) {
      const entry = p.relative(dir, script).split(p.sep).join("/");
      return {
        command: win ? ["powershell.exe", "-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", file, "run", entry] : ["/bin/sh", file, "run", entry],
        via: "starter"
      };
    }
    if (p.dirname(dir) === dir)
      break;
  }
  return { command: [o.execPath, script], via: "bun" };
}

// node_modules/@getty/agent-bun-runtime/dist/upgrade-cli.js
import { appendFileSync, existsSync as existsSync2, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "fs";
import { homedir as homedir3, userInfo } from "os";
import { dirname, join as join2 } from "path";
var bunRunner = async (cmd, args) => {
  const found = Bun.which(cmd);
  if (!found)
    return { code: 127, out: `${cmd}: not found on PATH` };
  const argv = /\.(cmd|bat)$/i.test(found) ? ["cmd.exe", "/d", "/s", "/c", found, ...args] : [found, ...args];
  const p = Bun.spawn(argv, { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { code, out: out + err };
};
function appendCapped(path, text, max = 256 * 1024) {
  appendFileSync(path, text);
  if (statSync(path).size <= max)
    return;
  const buf = readFileSync(path);
  let start = buf.length - max;
  if (buf[start - 1] !== 10) {
    const nl = buf.indexOf(10, start);
    start = nl < 0 ? buf.length : nl + 1;
  }
  writeFileSync(path, buf.subarray(start));
}
var lastLine2 = (s) => s.trim().split(/\r?\n/).pop() ?? "";
async function cli(argv, run = bunRunner, opts = {}) {
  const known = (a) => a === "--no-plugins" || a === "--remove" || a === "--schedule" || a.startsWith("--schedule=");
  const bad = argv.find((a) => !known(a));
  if (bad) {
    process.stderr.write(`upgrade: unknown argument ${bad}
usage: [--no-plugins] [--schedule[=HH:MM]] [--remove]
`);
    return 2;
  }
  const platform = opts.platform ?? process.platform;
  const home = opts.home ?? homedir3();
  const env = opts.env ?? process.env;
  const now = opts.now ?? new Date;
  const sched = argv.find((a) => a === "--schedule" || a.startsWith("--schedule="));
  const remove = argv.includes("--remove");
  if (sched || remove) {
    const time = sched?.includes("=") ? sched.slice(sched.indexOf("=") + 1) : undefined;
    if (time !== undefined && !isTime(time)) {
      process.stderr.write(`upgrade: --schedule wants HH:MM, got ${time || "nothing"}
`);
      return 2;
    }
    const chosen = remove ? undefined : scheduledCommand({ platform, execPath: opts.execPath ?? process.execPath, script: opts.script ?? process.argv[1] ?? "", exists: opts.exists ?? existsSync2 });
    const command = chosen ? chosen.command.concat(argv.includes("--no-plugins") ? ["--no-plugins"] : []) : [];
    let plan;
    try {
      plan = schedulePlan({ platform, command, home, ...env.PATH !== undefined ? { path: pathForSchedule(env.PATH, env, platform) } : {}, ...time ? { time } : {} });
    } catch (e) {
      process.stderr.write(`upgrade: ${e instanceof Error ? e.message : String(e)}
`);
      return 1;
    }
    if (chosen?.via === "bun") {
      process.stderr.write(`upgrade: no getty-bun starter above ${command[1]}; the schedule pins this Bun (${command[0]}), a Bun bump or gc leaves it behind
`);
    }
    const runAll = async (cmds) => {
      for (const c of cmds) {
        const r = await run(c[0], c.slice(1));
        if (r.code !== 0) {
          process.stderr.write(`upgrade: ${c.join(" ")} failed: ${r.out.trim()}
`);
          return false;
        }
      }
      return true;
    };
    if (remove) {
      const files = plan.files.map((f) => join2(home, f.path));
      if (files.length > 0 && !files.some((f) => existsSync2(f))) {
        process.stdout.write(`upgrade: no schedule to remove
`);
        return 0;
      }
      if (!await runAll(plan.remove))
        return 1;
      for (const f of files)
        rmSync(f, { force: true });
      if (!await runAll(plan.removeAfter ?? []))
        return 1;
      process.stdout.write(`upgrade: schedule removed
`);
      return 0;
    }
    for (const f of plan.files) {
      const path = join2(home, f.path);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, f.content);
    }
    for (const c of plan.reset ?? [])
      await run(c[0], c.slice(1));
    if (!await runAll(plan.commands))
      return 1;
    if (platform === "linux")
      await lingerHint(run, env);
    process.stdout.write(`upgrade: schedule installed
`);
    return 0;
  }
  const report = await runUpgrade({ run, noPlugins: argv.includes("--no-plugins"), platform, now });
  const text = `${now.toISOString()}
${formatReport(report)}
`;
  process.stdout.write(text);
  try {
    const log = join2(env.GETTY_HOME ?? join2(home, ".getty"), "logs", "upgrade.log");
    mkdirSync(dirname(log), { recursive: true });
    appendCapped(log, text);
  } catch {}
  return report.ok ? 0 : 1;
}
async function lingerHint(run, env) {
  let user = env.USER;
  try {
    user ||= userInfo().username;
  } catch {}
  const r = user ? await run("loginctl", ["show-user", user, "-p", "Linger"]) : { code: 1, out: "no user name" };
  if (r.code === 0 && /^Linger=yes$/m.test(r.out))
    return;
  if (r.code === 0 && /^Linger=no$/m.test(r.out)) {
    process.stderr.write(`upgrade: the timer runs only while ${user} has a session; to run it without one: loginctl enable-linger ${user}
`);
    return;
  }
  process.stderr.write(`upgrade: could not check linger for ${user ?? "this user"}: ${lastLine2(r.out) || `exit ${r.code}`}
`);
}
if (false)
  ;

// src/cmd/upgrade.ts
var SCHEDULE_NAME = "getty-bun-upgrade";
var COPY_FILES = ["bootstrap/getty-bun.sh", "bootstrap/getty-bun.ps1", "bootstrap/getty-bun.cmd", "dist/upgrade.js"];
var UPGRADE_FORMS = "ack-machine upgrade [--no-plugins] [--schedule[=HH:MM]] | ack-machine upgrade --remove | ack-machine upgrade --status";
var DEFAULT_TIME = "04:00";
var DAY_MS = 24 * 60 * 60 * 1000;
function methodOf(platform) {
  return platform === "linux" ? "systemd" : platform === "darwin" ? "launchd" : platform === "win32" ? "schtasks" : null;
}
function upgradeHome(env, platform) {
  return platform === "win32" ? env["USERPROFILE"] || homeOf(env) : homeOf(env);
}
function gettyHomeOf(env, home) {
  const g = env["GETTY_HOME"];
  return g !== undefined && g !== "" ? g : join3(home, ".getty");
}
var copyDirOf = (gettyHome) => join3(gettyHome, "ack-upgrade");
var logPathOf = (gettyHome) => join3(gettyHome, "logs", "upgrade.log");
var corePlatform = (platform) => platform === "win32" || platform === "darwin" ? platform : "linux";
function commandLine(argv) {
  return argv.map((a) => /[\s"]/.test(a) ? `"${a.replace(/"/g, "\\\"")}"` : a).join(" ");
}
var oneLine = (s) => s.replace(/[\t\r\n]+/g, " ").trim();
var lastLine3 = (s) => s.trim().split(/\r?\n/).pop() ?? "";
var STAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/;
var END = /^upgrade: (ok|ok with warnings|FAILED)$/;
var STEP = /^(ok|warn|failed|skipped)\s+(.*)$/;
function lastRun(log) {
  const lines = log.replaceAll("\r", "").split(`
`);
  let end = -1;
  for (let i = lines.length - 1;i >= 0 && end < 0; i--)
    if (END.test(lines[i]))
      end = i;
  if (end < 0)
    return { status: "none", date: "-", detail: "-" };
  let start = -1;
  for (let i = end - 1;i >= 0; i--) {
    if (STAMP.test(lines[i])) {
      start = i;
      break;
    }
    if (END.test(lines[i]))
      break;
  }
  let from = start + 1;
  if (start < 0) {
    from = 0;
    for (let i = end - 1;i >= 0; i--) {
      if (END.test(lines[i])) {
        from = i + 1;
        break;
      }
    }
  }
  const result = END.exec(lines[end])[1];
  const bad = [];
  for (const line of lines.slice(from, end)) {
    const m = STEP.exec(line);
    if (m === null || m[1] !== "warn" && m[1] !== "failed")
      continue;
    const rest = m[2];
    const cut = rest.indexOf(" - ");
    const name = cut < 0 ? rest : rest.slice(0, cut);
    bad.push(name === "claude auth" && cut >= 0 ? `${m[1]} ${rest}` : `${m[1]} ${name}`);
  }
  return {
    status: result === "ok" ? "ok" : result === "FAILED" ? "failed" : "warn",
    date: start >= 0 ? lines[start] : "-",
    detail: bad.length ? oneLine(bad.join(" | ")) : "-"
  };
}
function readLastRun(logPath) {
  try {
    return lastRun(readFileSync2(logPath, "utf8"));
  } catch {
    return { status: "none", date: "-", detail: "-" };
  }
}
var two = (n) => n.padStart(2, "0");
function fileTime(method, text) {
  if (method === "systemd")
    return /^OnCalendar=\S+\s+(\d\d:\d\d)/m.exec(text)?.[1] ?? "-";
  const h = /<key>Hour<\/key>\s*<integer>(\d+)<\/integer>/.exec(text)?.[1];
  const m = /<key>Minute<\/key>\s*<integer>(\d+)<\/integer>/.exec(text)?.[1];
  return h !== undefined && m !== undefined ? `${two(h)}:${two(m)}` : "-";
}
function taskTime(text) {
  const m = /^\s*(\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?)(?:\.\d+)?(Z|[+-]\d\d:\d\d)?\s*$/.exec(text ?? "");
  if (m === null)
    return null;
  const at = Date.parse(m[1] + (m[2] ?? ""));
  return Number.isNaN(at) ? null : at;
}
async function noMethod(platform, run) {
  const method = methodOf(platform);
  if (method === null)
    return `no scheduler is known for ${platform}`;
  if (method === "systemd") {
    const r = await run("systemctl", ["--user", "show-environment"]);
    if (r.code === 127)
      return "systemctl is not on PATH";
    if (r.code !== 0)
      return `systemctl --user finds no user service manager (${oneLine(lastLine3(r.out)) || `exit ${r.code}`})`;
    return null;
  }
  const tool = method === "launchd" ? "launchctl" : "schtasks";
  const r = await run(tool, [method === "launchd" ? "version" : "/?"]);
  return r.code === 127 ? `${tool} is not on PATH` : null;
}
async function scheduleState(o) {
  const method = methodOf(o.platform);
  if (method === null)
    return { state: o.probe ? "no-method" : "no", method: "-", time: "-", reason: `no scheduler is known for ${o.platform}` };
  if (method === "schtasks") {
    const q = await o.run("schtasks", ["/Query", "/TN", SCHEDULE_NAME, "/XML"]);
    if (q.code === 0) {
      const xml = q.out.replaceAll("\x00", "");
      const t = /<StartBoundary>[^<]*T(\d\d):(\d\d)/.exec(xml);
      const since = taskTime(/<RegistrationInfo>[\s\S]*?<Date>([^<]*)<\/Date>[\s\S]*?<\/RegistrationInfo>/.exec(xml)?.[1]) ?? taskTime(/<StartBoundary>([^<]*)<\/StartBoundary>/.exec(xml)?.[1]);
      return { state: "yes", method, time: t ? `${t[1]}:${t[2]}` : "-", reason: "", since };
    }
    if (q.code === 127 && o.probe)
      return { state: "no-method", method, time: "-", reason: "schtasks is not on PATH" };
    return { state: "no", method, time: "-", reason: "" };
  }
  const files = schedulePlan({ platform: corePlatform(o.platform), command: [], home: o.home }).files.map((f) => join3(o.home, f.path));
  if (files.some((f) => existsSync3(f))) {
    let time = "-";
    let since = null;
    for (const f of files) {
      try {
        const t = fileTime(method, readFileSync2(f, "utf8"));
        if (t !== "-")
          time = t;
      } catch {}
      try {
        since = Math.max(since ?? 0, statSync2(f).mtimeMs);
      } catch {}
    }
    return { state: "yes", method, time, reason: "", since };
  }
  const why = o.probe ? await noMethod(o.platform, o.run) : null;
  return why === null ? { state: "no", method, time: "-", reason: "" } : { state: "no-method", method, time: "-", reason: why };
}
async function through(io, body) {
  const out = process.stdout.write;
  const err = process.stderr.write;
  const text = (c) => typeof c === "string" ? c : Buffer.from(c).toString("utf8");
  process.stdout.write = (c) => {
    io.out(text(c));
    return true;
  };
  process.stderr.write = (c) => {
    io.err(text(c));
    return true;
  };
  try {
    return await body();
  } finally {
    process.stdout.write = out;
    process.stderr.write = err;
  }
}
function writeCopy(dest, files) {
  const done = [];
  try {
    for (const [rel, bytes] of files) {
      const target = join3(dest, rel);
      mkdirSync2(dirname2(target), { recursive: true });
      const tmp = `${target}.tmp-${process.pid}`;
      done.push([tmp, target]);
      writeFileSync2(tmp, bytes);
    }
    for (const [tmp, target] of done)
      renameSync(tmp, target);
  } catch (e) {
    for (const [tmp] of done)
      rmSync2(tmp, { force: true });
    throw e;
  }
}
function copyFilesOf(root) {
  const files = [];
  for (const rel of COPY_FILES) {
    try {
      files.push([rel, readFileSync2(join3(root, rel))]);
    } catch {
      return { missing: rel };
    }
  }
  return { files };
}
function linkTarget(path) {
  try {
    return resolve(dirname2(path), readlinkSync(path));
  } catch {
    return null;
  }
}

class Upgrade {
  ctx;
  platform;
  home;
  run;
  now;
  deps;
  getty;
  constructor(ctx, deps) {
    this.ctx = ctx;
    this.deps = deps;
    this.platform = deps.platform ?? process.platform;
    this.home = deps.home ?? upgradeHome(ctx.env, this.platform);
    this.run = deps.run ?? bunRunner;
    this.now = deps.now;
    this.getty = gettyHomeOf(ctx.env, this.home);
  }
  out(s) {
    this.ctx.io.out(`${s}
`);
  }
  fail(code, what, todo) {
    this.ctx.io.err(`ack-machine: ${what}
ack-machine: ${todo}
`);
    throw new Quit(code);
  }
  usage(msg) {
    this.fail(2, msg, `usage: ${UPGRADE_FORMS} (see the header of bin/ack-machine).`);
  }
  get copyDir() {
    return copyDirOf(this.getty);
  }
  get logPath() {
    return logPathOf(this.getty);
  }
  cliOpts() {
    const o = { platform: this.platform, home: this.home, env: this.ctx.env };
    if (this.now !== undefined)
      o.now = this.now;
    if (this.deps.execPath !== undefined)
      o.execPath = this.deps.execPath;
    return o;
  }
  exists(p) {
    if (this.deps.exists)
      return this.deps.exists(p);
    return this.platform === "win32" ? existsSync3(p.replaceAll("\\", "/")) : existsSync3(p);
  }
  parse(args) {
    const o = { noPlugins: false, schedule: null, remove: false, status: false };
    for (const a of args) {
      if (a === "--no-plugins")
        o.noPlugins = true;
      else if (a === "--remove")
        o.remove = true;
      else if (a === "--status")
        o.status = true;
      else if (a === "--schedule")
        o.schedule = DEFAULT_TIME;
      else if (a.startsWith("--schedule=")) {
        const t = a.slice("--schedule=".length);
        if (!isTime(t))
          this.usage(`--schedule wants a time HH:MM from 00:00 to 23:59, got '${t}'.`);
        o.schedule = t;
      } else
        this.usage(a.startsWith("-") ? `unknown option '${a.split("=")[0]}'.` : `unexpected argument '${a}'.`);
    }
    if (o.status && args.length > 1)
      this.usage("--status takes no other option.");
    if (o.remove && args.length > 1)
      this.usage("--remove takes no other option.");
    return o;
  }
  async main(args) {
    const o = this.parse(args);
    if (o.status)
      return this.status();
    if (o.remove)
      return this.remove();
    if (o.schedule !== null)
      return this.schedule(o.schedule, o.noPlugins);
    return this.upgrade(o.noPlugins);
  }
  command(noPlugins) {
    const c = scheduledCommand({
      platform: corePlatform(this.platform),
      execPath: this.deps.execPath ?? process.execPath,
      script: join3(this.copyDir, "dist", "upgrade.js"),
      exists: (p) => this.exists(p)
    });
    if (c.via !== "starter") {
      this.fail(1, `the stable copy in ${this.copyDir} has no getty-bun starter.`, "run ack-machine upgrade --schedule again; if it fails again, reinstall agent-construction-kit.");
    }
    return noPlugins ? [...c.command, "--no-plugins"] : c.command;
  }
  scheduleFiles() {
    const plan = schedulePlan({ platform: corePlatform(this.platform), command: [], home: this.home });
    return plan.files.map((f) => {
      const path = join3(this.home, f.path);
      if (!existsSync3(path))
        return { path, was: null };
      try {
        return { path, was: { bytes: readFileSync2(path), mtime: statSync2(path).mtime } };
      } catch (e) {
        return this.fail(1, `cannot read the schedule file ${path} (${e.message}).`, "check its permissions, then run this again.");
      }
    });
  }
  async putBack(before) {
    const back = [];
    const lost = [];
    const left = [];
    for (const { path, was } of before) {
      if (was !== null) {
        try {
          if (!existsSync3(path) || !readFileSync2(path).equals(was.bytes))
            writeFileSync2(path, was.bytes);
          utimesSync(path, was.mtime, was.mtime);
          back.push(path);
        } catch {
          lost.push(path);
        }
        continue;
      }
      const link = join3(dirname2(path), "timers.target.wants", basename(path));
      for (const p of linkTarget(link) === path ? [path, link] : [path]) {
        try {
          if (existsSync3(p) || linkTarget(p) !== null)
            rmSync2(p, { force: true });
        } catch {
          left.push(p);
        }
      }
    }
    const method = methodOf(this.platform);
    let read = true;
    if (method === "systemd")
      read = (await this.run("systemctl", ["--user", "daemon-reload"])).code === 0;
    if (method === "launchd") {
      for (const path of back) {
        await this.run("launchctl", ["unload", path]);
        read = (await this.run("launchctl", ["load", path])).code === 0 && read;
      }
    }
    const behind = left.length > 0 ? `; files of it are left behind (${left.join(", ")})` : "";
    if (lost.length > 0)
      return `, and the one from before could not be put back (${lost.join(", ")})${behind}`;
    if (back.length === 0)
      return behind;
    return (read ? "; the one from before is back" : `; the files of the one from before are back, but ${method} did not load them again`) + behind;
  }
  async schedule(time, noPlugins) {
    const dest = this.copyDir;
    const own = resolve(this.ctx.root) === resolve(dest);
    if (!own) {
      const src = copyFilesOf(this.ctx.root);
      if ("missing" in src)
        this.fail(1, `the kit in ${this.ctx.root} has no ${src.missing}.`, "reinstall agent-construction-kit, then run this again.");
      try {
        writeCopy(dest, src.files);
      } catch (e) {
        this.fail(1, `cannot write the stable copy in ${dest} (${e.message}).`, "check that GETTY_HOME is writable, then run this again.");
      }
    }
    this.out(own ? `copy	kept	${dest}: this run is the copy itself` : `copy	written	${dest}`);
    const command = this.command(noPlugins);
    const why = await noMethod(this.platform, this.run);
    if (why !== null) {
      this.out(`schedule	no-method	${oneLine(why)}`);
      this.out(`manual	${commandLine(command)}`);
      this.ctx.io.err(`ack-machine: this computer has no scheduler the update can use (${oneLine(why)}).
ack-machine: run the command of the manual line by hand to update.
`);
      return 3;
    }
    const argv = [`--schedule=${time}`, ...noPlugins ? ["--no-plugins"] : []];
    const before = this.scheduleFiles();
    let code = 1;
    let cause = "";
    try {
      code = await through(this.ctx.io, () => cli(argv, this.run, { ...this.cliOpts(), script: join3(dest, "dist", "upgrade.js"), exists: (p) => this.exists(p) }));
    } catch (e) {
      cause = ` (${oneLine(e.message)})`;
    }
    if (code !== 0) {
      const now = await this.putBack(before);
      this.ctx.io.err(`ack-machine: the schedule could not be installed${cause}${now}.
ack-machine: fix what the line above names, then run ack-machine upgrade --schedule again.
`);
      return code;
    }
    this.out(`schedule	installed	${methodOf(this.platform)}	${time}`);
    this.out(`runs	${commandLine(command)}`);
    this.out(`log	${this.logPath}`);
    return 0;
  }
  async remove() {
    const method = methodOf(this.platform);
    let present = false;
    if (method === "schtasks") {
      present = (await this.run("schtasks", ["/Query", "/TN", SCHEDULE_NAME])).code === 0;
    } else if (method !== null) {
      present = schedulePlan({ platform: corePlatform(this.platform), command: [], home: this.home }).files.some((f) => existsSync3(join3(this.home, f.path)));
    }
    if (present) {
      const code = await through(this.ctx.io, () => cli(["--remove"], this.run, this.cliOpts()));
      if (code !== 0) {
        this.ctx.io.err(`ack-machine: the schedule could not be removed, so the stable copy stays.
ack-machine: fix what the line above names, then run ack-machine upgrade --remove again.
`);
        return 1;
      }
    }
    this.out(`schedule	${present ? "removed" : "absent"}	${method ?? "-"}`);
    const dest = this.copyDir;
    const had = existsSync3(dest);
    if (had) {
      try {
        rmSync2(dest, { recursive: true, force: true });
      } catch (e) {
        this.fail(1, `cannot remove the stable copy in ${dest} (${e.message}).`, "remove that folder by hand.");
      }
    }
    this.out(`copy	${had ? "removed" : "absent"}	${dest}`);
    return 0;
  }
  async status() {
    const s = await scheduleState({ platform: this.platform, home: this.home, run: this.run, probe: true });
    this.out(`schedule	${s.state}	${s.method}	${s.time}`);
    const last = readLastRun(this.logPath);
    this.out(`last-run	${last.status}	${last.date}	${last.detail}`);
    this.out(`log	${this.logPath}`);
    return 0;
  }
  async upgrade(noPlugins) {
    const code = await through(this.ctx.io, () => cli(noPlugins ? ["--no-plugins"] : [], this.run, this.cliOpts()));
    this.out(await this.refresh());
    return code;
  }
  async refresh() {
    const dest = this.copyDir;
    if (!existsSync3(dest))
      return `copy	absent	${dest}`;
    const kept = (why) => `copy	kept	${dest}: ${oneLine(why)}`;
    try {
      const listed = await this.run("claude", ["plugin", "list", "--json"]);
      if (listed.code !== 0)
        return kept(`claude plugin list failed (${lastLine3(listed.out) || `exit ${listed.code}`})`);
      const kit = parsePluginList(listed.out).find((e) => e.id.startsWith("agent-construction-kit@") && e.enabled !== false && (e.scope ?? "user") === "user" && e.installPath);
      if (kit?.installPath === undefined)
        return kept("no enabled agent-construction-kit in the user scope of claude plugin list");
      const src = copyFilesOf(kit.installPath);
      if ("missing" in src)
        return kept(`the installed ${kit.id}${kit.version ? ` ${kit.version}` : ""} has no ${src.missing}`);
      writeCopy(dest, src.files);
      return `copy	refreshed	${dest} from ${kit.installPath}`;
    } catch (e) {
      return kept(e instanceof Error ? e.message : String(e));
    }
  }
}
async function runUpgradeCommand(argv, ctx, deps = {}) {
  return new Upgrade(ctx, deps).main(argv);
}

// src/upgrade.ts
var root = dirname3(import.meta.dir);
var env = basename2(root) === "ack-upgrade" ? { ...process.env, GETTY_HOME: dirname3(root) } : process.env;
var ctx = { env, io: consoleIo, root, share: shareOf(root) };
process.exit(await guarded(ctx.io, () => runUpgradeCommand(process.argv.slice(2), ctx)));
