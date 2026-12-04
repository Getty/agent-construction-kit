// @bun
// src/ack.ts
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { dirname, join as join3 } from "path";

// src/cmd/team.ts
import { accessSync as accessSync2, constants as constants2, existsSync, lstatSync as lstatSync2, readdirSync as readdirSync3, readFileSync as readFileSync3, statSync as statSync4, writeSync } from "fs";
import { spawnSync as spawnSync2 } from "child_process";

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
  return env["HOME"] || env["USERPROFILE"] || homedir();
}
function ackPaths(env = process.env) {
  const home = homeOf(env);
  const pick = (own, xdg, fallback) => env[own] || `${env[xdg] || `${home}/${fallback}`}/agent-construction-kit`;
  return {
    dataDir: pick("ACK_DATA_DIR", "XDG_DATA_HOME", ".local/share"),
    configDir: pick("ACK_CONFIG_DIR", "XDG_CONFIG_HOME", ".config"),
    stateDir: pick("ACK_STATE_DIR", "XDG_STATE_HOME", ".local/state")
  };
}
// src/lib/text.ts
var SPACE = ` 	
\v\f\r`;
function trim(s) {
  s = s.replaceAll("\r", "");
  let a = 0;
  let b = s.length;
  while (a < b && SPACE.includes(s[a]))
    a++;
  while (b > a && SPACE.includes(s[b - 1]))
    b--;
  return s.slice(a, b);
}
function stripComment(s) {
  const m = /[ \t\n\v\f\r]#/.exec(s);
  return m ? s.slice(0, m.index) : s;
}
function stripUrl(u) {
  const cut = (s) => s.replace(/[?#][\s\S]*$/, "");
  const i = u.indexOf("://");
  if (i < 0)
    return cut(u);
  const scheme = u.slice(0, i);
  let rest = u.slice(i + 3);
  rest = rest.slice(rest.lastIndexOf("@") + 1);
  return `${scheme}://${cut(rest)}`;
}
function kebab(name) {
  let n = name.replace(/[A-Z]/g, (c) => c.toLowerCase()).replace(/[^a-z0-9\n]/g, "-").replace(/-+/g, "-");
  n = n.replace(/\n+$/, "");
  if (n.startsWith("-"))
    n = n.slice(1);
  if (n.endsWith("-"))
    n = n.slice(0, -1);
  for (const p of ["p5-", "node-", "py-"]) {
    if (n.startsWith(p) && n.length > p.length) {
      n = n.slice(p.length);
      break;
    }
  }
  return n;
}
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
function cksum(data) {
  let crc = 0;
  const step = (b) => {
    crc = (crc << 8 >>> 0 ^ TABLE[(crc >>> 24 ^ b) & 255]) >>> 0;
  };
  for (const b of data)
    step(b);
  for (let n = data.length;n > 0; n = Math.floor(n / 256))
    step(n % 256);
  return [~crc >>> 0, data.length];
}
// src/lib/provider.ts
import { readdirSync, readFileSync, statSync } from "fs";
var ACK_KNOWN_KEYS = "DESCRIPTION KEY_VAR KEY_FILE KEY_FILE_VAR KEY_REQUIRED AUTH_TOKEN API_KEY_EMPTY UNTESTED PREFLIGHT PROXY_PORT BARE MCP_CONFIG BASE_URL MODEL OPUS_MODEL SONNET_MODEL HAIKU_MODEL FABLE_MODEL OPUS_MODEL_NAME SONNET_MODEL_NAME HAIKU_MODEL_NAME FABLE_MODEL_NAME SMALL_MODEL SUBAGENT_MODEL CO_AUTHORED_BY API_TIMEOUT_MS CONTEXT_WINDOW MAX_CONTEXT_TOKENS AUTOCOMPACT_PCT MAX_OUTPUT_TOKENS MAX_THINKING_TOKENS EFFORT_LEVEL MAX_TOOL_CHAR_BUDGET TOOL_SEARCH DISABLE_NONESSENTIAL_TRAFFIC DISABLE_EXPERIMENTAL_BETAS UNKNOWN_MODEL_WINDOW".split(" ");
var ACK_CLEAR_VARS = "ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_CUSTOM_HEADERS CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_FOUNDRY".split(" ");
var EXPORT_NAMES = {
  BASE_URL: "ANTHROPIC_BASE_URL",
  MODEL: "ANTHROPIC_MODEL",
  OPUS_MODEL: "ANTHROPIC_DEFAULT_OPUS_MODEL",
  SONNET_MODEL: "ANTHROPIC_DEFAULT_SONNET_MODEL",
  HAIKU_MODEL: "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  FABLE_MODEL: "ANTHROPIC_DEFAULT_FABLE_MODEL",
  OPUS_MODEL_NAME: "ANTHROPIC_DEFAULT_OPUS_MODEL_NAME",
  SONNET_MODEL_NAME: "ANTHROPIC_DEFAULT_SONNET_MODEL_NAME",
  HAIKU_MODEL_NAME: "ANTHROPIC_DEFAULT_HAIKU_MODEL_NAME",
  FABLE_MODEL_NAME: "ANTHROPIC_DEFAULT_FABLE_MODEL_NAME",
  SMALL_MODEL: "ANTHROPIC_SMALL_FAST_MODEL",
  SUBAGENT_MODEL: "CLAUDE_CODE_SUBAGENT_MODEL",
  CO_AUTHORED_BY: "CO_AUTHORED_BY",
  API_TIMEOUT_MS: "API_TIMEOUT_MS",
  CONTEXT_WINDOW: "CLAUDE_CODE_AUTO_COMPACT_WINDOW",
  MAX_CONTEXT_TOKENS: "CLAUDE_CODE_MAX_CONTEXT_TOKENS",
  AUTOCOMPACT_PCT: "CLAUDE_AUTOCOMPACT_PCT_OVERRIDE",
  MAX_OUTPUT_TOKENS: "CLAUDE_CODE_MAX_OUTPUT_TOKENS",
  MAX_THINKING_TOKENS: "MAX_THINKING_TOKENS",
  EFFORT_LEVEL: "CLAUDE_CODE_EFFORT_LEVEL",
  MAX_TOOL_CHAR_BUDGET: "SLASH_COMMAND_TOOL_CHAR_BUDGET",
  TOOL_SEARCH: "ENABLE_TOOL_SEARCH",
  DISABLE_NONESSENTIAL_TRAFFIC: "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC",
  DISABLE_EXPERIMENTAL_BETAS: "CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS",
  UNKNOWN_MODEL_WINDOW: "CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT"
};
function exportName(key) {
  return Object.hasOwn(EXPORT_NAMES, key) ? EXPORT_NAMES[key] : undefined;
}
function readDef(file) {
  const out = new Map;
  const lines = readFileSync(file, "utf8").split(`
`);
  if (lines.at(-1) === "")
    lines.pop();
  lines.forEach((raw, i) => {
    const line = trim(raw);
    if (line === "" || line.startsWith("#"))
      return;
    const eq = line.indexOf("=");
    if (eq < 0) {
      throw new AckError([`ack: line ${i + 1} of '${file}' is not KEY=VALUE.`, "ack: fix or remove that line in the definition."]);
    }
    const key = trim(line.slice(0, eq));
    const val = trim(stripComment(line.slice(eq + 1)));
    if (key === "" || /[^A-Z_]/.test(key)) {
      throw new AckError([`ack: '${key}' in '${file}' is not a valid key name (only A-Z and _).`, "ack: rename the key in the definition."]);
    }
    out.set(key, val);
  });
  return out;
}

class Provider {
  name;
  keys;
  conf;
  mcpDir;
  constructor(name, keys, conf, mcpDir) {
    this.name = name;
    this.keys = keys;
    this.conf = conf;
    this.mcpDir = mcpDir;
  }
  get(key) {
    return this.conf.get(key) ?? "";
  }
  exports() {
    const out = [];
    for (const k of this.keys) {
      const n = exportName(k);
      const v = this.get(k);
      if (n !== undefined && v !== "")
        out.push(`${n}=${v}`);
    }
    return out;
  }
  mcpPath() {
    const m = this.get("MCP_CONFIG");
    if (m === "")
      return "";
    if (/[/\\]|\.\./.test(m)) {
      throw new AckError([`ack: MCP_CONFIG '${m}' is not a plain file name (no / and no ..).`, "ack: put the file next to the definition and give only its name."]);
    }
    const p = `${this.mcpDir}/${m}`;
    if (!isFile(p)) {
      throw new AckError([`ack: the MCP file '${p}' does not exist.`, "ack: create it there, or fix MCP_CONFIG in the definition."]);
    }
    return p;
  }
}
function isFile(p) {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}
function providerNames(base, env = process.env) {
  const { configDir } = ackPaths(env);
  const names = new Set;
  for (const dir of [`${base}/providers`, `${configDir}/providers`]) {
    let entries;
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const e of entries)
      if (e.endsWith(".conf") && e !== ".conf" && isFile(`${dir}/${e}`))
        names.add(e.slice(0, -5));
  }
  return [...names].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}
var REF = /^[A-Z_]+$/;
function resolveAll(keys, raw) {
  const done = new Map;
  const busy = new Set;
  const one = (key) => {
    const have = done.get(key);
    if (have !== undefined)
      return have;
    if (busy.has(key)) {
      throw new AckError([`ack: the value of ${key} refers to itself through \${...} references.`, "ack: break the loop in the definition."]);
    }
    busy.add(key);
    let val = raw.get(key) ?? "";
    let out = "";
    while (val.includes("${")) {
      const open = val.indexOf("${");
      out += val.slice(0, open);
      val = val.slice(open + 2);
      const close = val.indexOf("}");
      if (close < 0) {
        throw new AckError([`ack: unterminated \${ in the value of ${key}.`, "ack: close the reference with }."]);
      }
      const ref = val.slice(0, close);
      val = val.slice(close + 1);
      if (!REF.test(ref)) {
        throw new AckError([`ack: '\${${ref}}' in the value of ${key} is not a key name.`, "ack: use ${KEY} with a key of the same definition."]);
      }
      if (!keys.includes(ref)) {
        throw new AckError([`ack: the value of ${key} refers to unknown key \${${ref}}.`, `ack: define ${ref} in the definition or remove the reference.`]);
      }
      out += one(ref);
    }
    busy.delete(key);
    done.set(key, out + val);
    return out + val;
  };
  for (const k of keys)
    one(k);
  return done;
}
function loadProvider(name, base, env = process.env) {
  const { configDir } = ackPaths(env);
  if (name === "" || /[^a-z0-9_-]/.test(name) || name.startsWith("-")) {
    throw new AckError([`ack: '${name}' is not a valid provider name (a-z, 0-9, - and _).`, "ack: pick a name from the list of providers."]);
  }
  const keys = [];
  const raw = new Map;
  let mcpDir = `${base}/providers`;
  const shipped = `${mcpDir}/${name}.conf`;
  const user = `${configDir}/providers/${name}.conf`;
  let found = false;
  const merge = (file) => {
    const def = readDef(file);
    for (const [k, v] of def) {
      if (!keys.includes(k))
        keys.push(k);
      raw.set(k, v);
    }
    return new Set(def.keys());
  };
  if (isFile(shipped)) {
    found = true;
    merge(shipped);
  }
  if (isFile(user)) {
    found = true;
    if (merge(user).has("MCP_CONFIG"))
      mcpDir = `${configDir}/providers`;
  }
  if (!found) {
    throw new AckError([
      `ack: no provider named '${name}' (looked for ${shipped} and ${user}).`,
      `ack: choose one of: ${providerNames(base, env).map((n) => n + " ").join("")}`
    ]);
  }
  const prefix = raw.get("PREFIX") ?? "";
  if (!/^[A-Z][A-Z0-9_]*$/.test(prefix)) {
    throw new AckError([`ack: provider '${name}' has no valid PREFIX (A-Z, 0-9 and _, starting with a letter).`, "ack: set PREFIX=... in its definition."]);
  }
  for (const k of [...ACK_KNOWN_KEYS, ...keys]) {
    if (k === "PREFIX")
      continue;
    const v = env[`${prefix}_${k}`];
    if (v === undefined)
      continue;
    if (!keys.includes(k))
      keys.push(k);
    raw.set(k, v);
    if (k === "MCP_CONFIG")
      mcpDir = `${configDir}/providers`;
  }
  const conf = resolveAll(keys, raw);
  if (!conf.get("KEY_FILE_VAR"))
    conf.set("KEY_FILE_VAR", conf.get("KEY_VAR") ?? "");
  if (!conf.get("KEY_FILE"))
    conf.set("KEY_FILE", `${configDir}/${name}.env`);
  const kf = conf.get("KEY_FILE");
  if (kf.startsWith("~/"))
    conf.set("KEY_FILE", `${homeOf(env)}/${kf.slice(2)}`);
  if (!conf.get("KEY_REQUIRED"))
    conf.set("KEY_REQUIRED", "1");
  for (const k of ["KEY_FILE_VAR", "KEY_FILE", "KEY_REQUIRED"])
    if (!keys.includes(k))
      keys.push(k);
  return new Provider(name, keys, conf, mcpDir);
}
// src/lib/find.ts
import { accessSync, constants, statSync as statSync2 } from "fs";
import { delimiter } from "path";
function isFile2(p) {
  try {
    return statSync2(p).isFile();
  } catch {
    return false;
  }
}
function isExecutable(p) {
  if (!isFile2(p))
    return false;
  if (process.platform === "win32")
    return true;
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
function onPath(name, env = process.env) {
  const exts = process.platform === "win32" ? ["", ".exe"] : [""];
  for (const dir of (env["PATH"] ?? "").split(delimiter)) {
    if (dir === "")
      continue;
    for (const ext of exts) {
      const p = `${dir.replace(/[/\\]$/, "")}/${name}${ext}`;
      if (isExecutable(p))
        return p;
    }
  }
  return "";
}
function findClaude(env = process.env) {
  const own = env["ACK_CLAUDE_BIN"];
  if (own)
    return isExecutable(own) ? own : null;
  const p = onPath("claude", env);
  if (p)
    return p;
  const home = homeOf(env);
  for (const c of [`${home}/.local/bin/claude`, `${home}/bin/claude`])
    if (isExecutable(c))
      return c;
  return null;
}
function findProxy(env = process.env) {
  const ext = process.platform === "win32" ? ".exe" : "";
  const found = onPath("claude-code-proxy", env);
  const own = env["ACK_PROXY_BIN"];
  if (own)
    return isExecutable(own) ? { path: own, onPath: own === found } : null;
  if (found)
    return { path: found, onPath: true };
  const home = homeOf(env);
  for (const p of [`${home}/.local/bin/claude-code-proxy`, `${home}/bin/claude-code-proxy`]) {
    if (isExecutable(p))
      return { path: p, onPath: false };
    if (ext && isExecutable(p + ext))
      return { path: p + ext, onPath: false };
  }
  return null;
}
// src/lib/dirs.ts
import { lstatSync, readdirSync as readdirSync2, readFileSync as readFileSync2, realpathSync, statSync as statSync3 } from "fs";
import { resolve } from "path";
import { spawnSync } from "child_process";
function isDir(p) {
  try {
    return statSync3(p).isDirectory();
  } catch {
    return false;
  }
}
function absDir(dir, env = process.env) {
  const pwd = env["PWD"];
  const cwd = pwd && isDir(pwd) ? pwd : process.cwd();
  const abs = resolve(cwd, dir);
  return isDir(abs) ? abs : null;
}
function physDir(dir, env = process.env) {
  const abs = absDir(dir, env);
  if (abs === null)
    return null;
  try {
    return realpathSync(abs);
  } catch {
    return null;
  }
}
function shown(dir) {
  return process.platform === "win32" ? dir.replaceAll("\\", "/") : dir;
}
function sameDir(a, b, env = process.env) {
  if (a === "" || b === "")
    return false;
  let pa = physDir(a, env);
  let pb = physDir(b, env);
  if (pa === null || pb === null)
    return false;
  if (process.platform === "darwin" || process.platform === "win32") {
    pa = pa.toLowerCase();
    pb = pb.toLowerCase();
  }
  return pa === pb;
}
function shareSum(dir) {
  const files = [];
  const walk = (rel) => {
    for (const e of readdirSync2(`${dir}/${rel}`, { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory())
        walk(r);
      else if (e.isFile() && !e.name.startsWith("."))
        files.push(r);
    }
  };
  try {
    walk(".");
    const cmp = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
    files.sort(cmp);
    const parts = [];
    for (const f of files) {
      const [crc, size] = cksum(readFileSync2(`${dir}/${f}`));
      parts.push(Buffer.from(`${f} ${crc} ${size}
`));
    }
    const [crc, size] = cksum(Buffer.concat(parts));
    return `${crc} ${size}`;
  } catch {
    return null;
  }
}
function exists(p) {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}
function gitRefused(dir) {
  let err = "";
  if (isDir(dir)) {
    const r = spawnSync("git", ["rev-parse", "--git-dir"], { cwd: dir, encoding: "utf8" });
    if (r.status === 0)
      return null;
    err = r.stderr ?? "";
  }
  err = err.split(`
`)[0].replaceAll("\r", "").replace(/^fatal: /, "");
  let p = dir;
  for (;; ) {
    if (exists(`${p}/.git`)) {
      if (p === dir)
        break;
      if (err.startsWith("not a git repository"))
        return null;
      break;
    }
    if (p === "" || p === "/")
      return null;
    const i = p.lastIndexOf("/");
    if (i < 0)
      return null;
    p = p.slice(0, i);
  }
  const git = `${p}/.git`;
  if (lstatSync(git).isSymbolicLink() && !isReachable(git)) {
    err = "'.git' is a link to something that does not exist";
  } else if (isDir(git) && readdirSync2(git).length === 0) {
    err = "'.git' is an empty folder, no repository";
  }
  return { reason: err || "git cannot read it", at: p || "/" };
}
function isReachable(p) {
  try {
    statSync3(p);
    return true;
  } catch {
    return false;
  }
}
// src/lib/bounded.ts
import { spawn } from "child_process";
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function boundedStop(pid, exited, group) {
  const target = group ? -pid : pid;
  const send = (sig) => {
    try {
      process.kill(target, sig);
    } catch {
      if (group) {
        try {
          process.kill(pid, sig);
        } catch {}
      }
    }
  };
  send("SIGTERM");
  for (let i = 0;i < 20 && !exited(); i++)
    await sleep(100);
  if (!exited())
    send("SIGKILL");
}
async function runBounded(secs, cmd, args, env = process.env) {
  const group = process.platform !== "win32";
  const child = spawn(cmd, args, { detached: group, stdio: ["ignore", "pipe", "pipe"], env });
  const chunks = [];
  const errChunks = [];
  child.stdout.on("data", (c) => chunks.push(c));
  child.stderr.on("data", (c) => errChunks.push(c));
  let done = false;
  let status = null;
  let signal = null;
  const closed = new Promise((resolve) => {
    child.on("error", () => {
      done = true;
      status = 127;
      resolve();
    });
    child.on("close", (code, sig) => {
      done = true;
      status = code;
      signal = sig;
      resolve();
    });
  });
  let ending = false;
  const onSignal = (status) => async () => {
    ending = true;
    if (child.pid !== undefined)
      await boundedStop(child.pid, () => done, group);
    process.exit(status);
  };
  const handlers = [
    ["SIGINT", onSignal(130)],
    ["SIGTERM", onSignal(143)],
    ["SIGHUP", onSignal(129)]
  ];
  for (const [sig, h] of handlers)
    process.on(sig, h);
  const timer = sleep(secs * 1000).then(() => "timeout");
  const winner = await Promise.race([closed.then(() => "closed"), timer]);
  if (ending)
    await new Promise(() => {});
  for (const [sig, h] of handlers)
    process.off(sig, h);
  let code;
  if (winner === "timeout" && !done) {
    if (child.pid !== undefined)
      await boundedStop(child.pid, () => done, group);
    await Promise.race([closed, sleep(1000)]);
    code = 124;
  } else {
    code = status ?? (signal ? 128 + ({ SIGHUP: 1, SIGINT: 2, SIGTERM: 15, SIGKILL: 9 }[signal] ?? 0) : 1);
  }
  const out = Buffer.concat(chunks).toString("utf8").replace(/\n+$/, "");
  const err = (Buffer.concat(errChunks).toString("utf8").split(`
`)[0] ?? "").replaceAll("\r", "");
  return { code, out, err };
}
// src/cmd/team.ts
var TAB = "\t";

class Exit extends Error {
  code;
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}
function lines(text) {
  const l = text.split(`
`);
  if (l[l.length - 1] === "")
    l.pop();
  return l;
}
function readText(path) {
  try {
    return readFileSync3(path, "utf8");
  } catch {
    return null;
  }
}
function isFile3(p) {
  try {
    return statSync4(p).isFile();
  } catch {
    return false;
  }
}
function isDir2(p) {
  try {
    return statSync4(p).isDirectory();
  } catch {
    return false;
  }
}
function isLink(p) {
  try {
    return lstatSync2(p).isSymbolicLink();
  } catch {
    return false;
  }
}
function readable(p) {
  try {
    accessSync2(p, constants2.R_OK);
    return true;
  } catch {
    return false;
  }
}
function slashes(p) {
  return process.platform === "win32" ? p.replaceAll("\\", "/") : p;
}
function unquote(v) {
  const t = trim(v);
  if (t.startsWith('"')) {
    const r = t.slice(1);
    const i = r.indexOf('"');
    return i < 0 ? r : r.slice(0, i);
  }
  if (t.startsWith("'")) {
    const r = t.slice(1);
    const i = r.indexOf("'");
    return i < 0 ? r : r.slice(0, i);
  }
  const m = /[ \t]#/.exec(t);
  return trim(m ? t.slice(0, m.index) : t);
}
function hasWord(text, word) {
  return ` ${text.replace(/[^A-Za-z]/g, " ")} `.includes(` ${word} `);
}
function segments(path, strict) {
  const out = [];
  for (const seg of path.split("/")) {
    if (seg === "" || seg === ".")
      continue;
    if (seg === "..") {
      if (out.length > 0)
        out.pop();
      else if (strict)
        return null;
      continue;
    }
    out.push(seg);
  }
  return out.join("/");
}
function collapsePath(path) {
  if (path.startsWith("/"))
    return null;
  return segments(path, true);
}
var DRIVE = /^[A-Za-z]:/;
function findMd(root, kinds) {
  const hits = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync3(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory())
        walk(p);
      else if (e.name.endsWith(".md") && (e.isFile() || kinds === "file-or-link" && e.isSymbolicLink()))
        hits.push(p);
    }
  };
  walk(root);
  return hits.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}
function addSkills(acc, text) {
  let t = text;
  if (t.startsWith("["))
    t = t.slice(1);
  if (t.endsWith("]"))
    t = t.slice(0, -1);
  while (t !== "") {
    const c = t.indexOf(",");
    const item = c < 0 ? t : t.slice(0, c);
    t = c < 0 ? "" : t.slice(c + 1);
    const v = unquote(item);
    if (v !== "")
      acc = `${acc} ${v}`;
  }
  return acc;
}
function parseAgent(file) {
  const p = { fm: false, hasName: false, name: "", hasDesc: false, dis: "", skills: "", brief: false };
  const text = readText(file);
  if (text === null)
    return p;
  let first = true;
  let mode = "";
  for (let raw of lines(text)) {
    let line = raw.replaceAll("\r", "");
    if (first)
      line = line.replace(/^\uFEFF/, "");
    const t = trim(line);
    if (first) {
      first = false;
      if (t !== "---")
        return p;
      p.fm = true;
      continue;
    }
    if (t === "---")
      return p;
    if (t === "" || t.startsWith("#"))
      continue;
    if (line.startsWith(" ") || line.startsWith(TAB)) {
      if (mode === "dis")
        p.dis = `${p.dis} ${t}`;
      else if (mode === "skills" && t.startsWith("-"))
        p.skills = addSkills(p.skills, trim(t.slice(1)));
      continue;
    }
    if (mode === "dis" && t.startsWith("-")) {
      p.dis = `${p.dis} ${t}`;
      continue;
    }
    if (mode === "skills" && t.startsWith("-")) {
      p.skills = addSkills(p.skills, trim(t.slice(1)));
      continue;
    }
    mode = "";
    const colon = t.indexOf(":");
    if (colon < 0)
      continue;
    const item = trim(t.slice(0, colon));
    const val = trim(t.slice(colon + 1));
    switch (item) {
      case "name":
        p.hasName = true;
        p.name = unquote(val);
        break;
      case "description":
        p.hasDesc = true;
        break;
      case "briefing":
        p.brief = true;
        break;
      case "disallowedTools":
        p.dis = val;
        mode = "dis";
        break;
      case "skills":
        if (val !== "")
          p.skills = addSkills(p.skills, val);
        else
          mode = "skills";
        break;
    }
  }
  return p;
}

class Team {
  env;
  io;
  self;
  rc = 0;
  dir = "";
  gitTop = "";
  home;
  agNames = [];
  agDis = [];
  agFiles = [];
  afFiles = [];
  afState = [];
  afSkills = [];
  ownerAgents = [];
  rulePaths = [];
  ruleDirs = [];
  ruleOwners = [];
  mapError = "";
  constructor(env, io, self) {
    this.env = env;
    this.io = io;
    this.self = self;
    this.home = env["HOME"] ?? "";
  }
  fail(code, what, todo) {
    this.io.err(`ack-team: ${what}
ack-team: ${todo}
`);
    throw new Exit(code);
  }
  usageErr(what) {
    return this.fail(2, what, `usage: ack-team check [DIR] | owner [--dir DIR] [--] FILE... (see the header of ${this.self}).`);
  }
  emit(what, status, name, text = "") {
    const t = text.replaceAll(TAB, " ").replaceAll("\r", "").replaceAll(`
`, " ");
    this.io.out(`${what}	${status}	${name}	${t}
`);
    if (status === "missing")
      this.rc = 1;
  }
  help() {
    const text = readText(this.self) ?? "";
    const out = [];
    let n = 0;
    for (const line of lines(text)) {
      n++;
      if (n < 2)
        continue;
      if (!line.startsWith("#"))
        break;
      let l = line.slice(1);
      if (l.startsWith(" "))
        l = l.slice(1);
      out.push(l);
    }
    this.io.out(out.map((l) => `${l}
`).join(""));
  }
  git(cwd, ...args) {
    const r = spawnSync2("git", ["-C", cwd, ...args], { encoding: "utf8", env: this.env });
    if (r.error || r.status !== 0)
      return { ok: false, out: "" };
    return { ok: true, out: (r.stdout ?? "").replace(/\n+$/, "") };
  }
  hasGit() {
    return onPath("git", this.env) !== "";
  }
  skillFound(n) {
    if (/^[^]+:[^]+$/.test(n)) {
      const pl = n.slice(0, n.indexOf(":"));
      const sk = n.slice(n.indexOf(":") + 1);
      const cache = `${this.home}/.claude/plugins/cache`;
      for (const market of globDirs(cache)) {
        for (const version of globDirs(`${cache}/${market}/${pl}`)) {
          if (isFile3(`${cache}/${market}/${pl}/${version}/skills/${sk}/SKILL.md`))
            return true;
        }
      }
      return false;
    }
    return isFile3(`${this.dir}/.claude/skills/${n}/SKILL.md`) || isFile3(`${this.home}/.claude/skills/${n}/SKILL.md`);
  }
  scanAgents() {
    this.agNames = [];
    this.agDis = [];
    this.agFiles = [];
    this.afFiles = [];
    this.afState = [];
    this.afSkills = [];
    const root = `${this.dir}/.claude/agents`;
    if (!isDir2(root))
      return;
    for (const f of findMd(root, "file-or-link")) {
      const rel = f.slice(root.length + 1);
      if (!isFile3(f)) {
        this.afFiles.push(rel);
        this.afState.push("dangling");
        this.afSkills.push("");
        continue;
      }
      let base = rel.slice(rel.lastIndexOf("/") + 1);
      base = base.slice(0, -3);
      if (base.startsWith(".local.") && base.length > 7)
        base = base.slice(7);
      const a = parseAgent(f);
      let st = "ok";
      if (!a.fm)
        st = "nofm";
      else if (!a.hasName || a.name === "")
        st = "noname";
      else if (a.brief)
        st = "brief";
      else if (!a.hasDesc)
        st = "nodesc";
      this.afFiles.push(rel);
      this.afState.push(st);
      this.afSkills.push(a.skills);
      if (!a.fm)
        continue;
      this.agNames.push(base);
      this.agFiles.push(rel);
      this.agDis.push(a.dis);
    }
  }
  checkAgents() {
    for (let i = 0;i < this.afFiles.length; i++) {
      const f = this.afFiles[i];
      switch (this.afState[i]) {
        case "dangling":
          this.emit("agent", "missing", f, "The link leads nowhere. Point it at an existing agent file or remove it.");
          break;
        case "nofm":
          this.emit("agent", "missing", f, "The file has no frontmatter. Start it with a line --- holding name, description and skills, closed by ---.");
          break;
        case "noname":
          this.emit("agent", "missing", f, "The frontmatter has no name. Add a name: line.");
          break;
        case "brief":
          this.emit("agent", "missing", f, "The frontmatter has a briefing: block. Write the list as a top-level skills: key, which Claude Code loads.");
          break;
        case "nodesc":
          this.emit("agent", "warn", f, "The frontmatter has no description. Add a description: line saying when to use the agent.");
          break;
        default:
          this.emit("agent", "ok", f, "");
      }
    }
    const seen = new Set;
    for (let i = 0;i < this.afFiles.length; i++) {
      for (const n of this.afSkills[i].split(/[ \t\n]+/).filter((x) => x !== "")) {
        if (seen.has(n))
          continue;
        seen.add(n);
        if (this.skillFound(n)) {
          this.emit("skill", "ok", n, "");
        } else {
          let msg = `${this.afFiles[i]} names this skill, and it is in no skills folder of the project or of HOME`;
          if (/^[^]+:[^]+$/.test(n))
            msg = `${this.afFiles[i]} names this skill, and the plugin cache has no plugin and skill of that name`;
          this.emit("skill", "missing", n, `${msg}. Install it (skilletor or claude plugin install) or correct the name; Claude Code skips an unknown skill without a word.`);
        }
      }
    }
  }
  checkSettings() {
    for (const rel of [".claude/settings.json", ".claude/settings.local.json"]) {
      const f = `${this.dir}/${rel}`;
      if (!isFile3(f)) {
        if (rel === ".claude/settings.json")
          this.emit("settings", "ok", rel, "");
        continue;
      }
      let text = "";
      try {
        text = readFileSync3(f, "latin1");
      } catch {
        text = "";
      }
      if (text.includes('"briefing@')) {
        this.emit("settings", "missing", rel, "enabledPlugins names briefing@. Remove that entry: Claude Code loads the skills of an agent itself.");
      } else {
        this.emit("settings", "ok", rel, "");
      }
    }
  }
  checkReadonly() {
    for (let i = 0;i < this.agNames.length; i++) {
      const name = this.agNames[i];
      const ro = ["scout", "reviewer", "checker", "coordinator"].some((r) => name.endsWith(`-${r}`));
      if (!ro)
        continue;
      const dis = this.agDis[i];
      if (hasWord(dis, "Edit") && hasWord(dis, "Write"))
        this.emit("readonly", "ok", this.agFiles[i], "");
      else
        this.emit("readonly", "warn", this.agFiles[i], "read-only role without disallowedTools naming Edit and Write");
    }
  }
  checkRules() {
    const root = `${this.dir}/.claude/rules`;
    let hit = false;
    if (isDir2(root) && !isLink(root))
      hit = findMd(root, "file").length > 0;
    if (hit)
      this.emit("rules", "ok", ".claude/rules", "");
    else
      this.emit("rules", "missing", ".claude/rules", "no rule files");
  }
  checkBoard() {
    if (this.gitTop !== "") {
      const k = this.git(this.dir, "for-each-ref", "--count=1", "refs/karr");
      if (k.out !== "") {
        this.emit("board", "ok", "karr", "");
        return;
      }
    }
    const file = `${this.dir}/BOARD.md`;
    if (!isFile3(file)) {
      this.emit("board", "missing", "BOARD.md", "no karr refs and no BOARD.md");
      return;
    }
    const seen = { todo: false, prog: false, rev: false, done: false };
    let fence = false;
    for (const raw of lines(readText(file) ?? "")) {
      const line = raw.replaceAll("\r", "");
      let t = trim(line);
      if (t.startsWith("```") || t.startsWith("~~~")) {
        fence = !fence;
        continue;
      }
      if (fence)
        continue;
      t = line;
      if (t.startsWith("    ") || t.startsWith(TAB))
        continue;
      t = t.replace(/^ +/, "");
      const marks = /^#*/.exec(t)[0];
      if (marks.length < 1 || marks.length > 6)
        continue;
      t = t.slice(marks.length);
      if (!(t === "" || t.startsWith(" ") || t.startsWith(TAB)))
        continue;
      t = t.replace(/[*`]/g, "");
      t = trim(t);
      t = t.replace(/#+$/, "");
      t = trim(t);
      t = t.replace(/^_+/, "").replace(/_+$/, "");
      switch (t.replace(/[A-Z]/g, (c) => c.toLowerCase())) {
        case "todo":
          seen.todo = true;
          break;
        case "in progress":
          seen.prog = true;
          break;
        case "review":
          seen.rev = true;
          break;
        case "done":
          seen.done = true;
          break;
      }
    }
    const miss = [];
    if (!seen.todo)
      miss.push("Todo");
    if (!seen.prog)
      miss.push("In progress");
    if (!seen.rev)
      miss.push("Review");
    if (!seen.done)
      miss.push("Done");
    if (miss.length === 0)
      this.emit("board", "ok", "BOARD.md", "");
    else
      this.emit("board", "warn", "BOARD.md", `no heading for: ${miss.join(", ")}`);
  }
  checkClaudeMd() {
    const file = `${this.dir}/CLAUDE.md`;
    if (!isFile3(file)) {
      this.emit("claude-md", "warn", "CLAUDE.md", "not found");
      return;
    }
    const text = readText(file) ?? "";
    let bad = false;
    for (const n of this.agNames) {
      const rx = new RegExp(`(^|[^A-Za-z0-9_-])${n.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}([^A-Za-z0-9_-]|$)`, "m");
      if (!rx.test(text)) {
        this.emit("claude-md", "warn", "CLAUDE.md", `does not name the agent ${n}`);
        bad = true;
      }
    }
    if (!bad)
      this.emit("claude-md", "ok", "CLAUDE.md", "");
  }
  checkGit() {
    if (this.gitTop === "") {
      const refused = this.hasGit() ? gitRefused(this.dir) : null;
      if (refused)
        this.emit("git", "missing", ".", `git cannot read the repository: ${refused.reason}`);
      else
        this.emit("git", "missing", ".", "not a git repository");
    } else if (this.git(this.dir, "remote").out === "") {
      this.emit("git", "warn", ".", "no remote: the history exists only on this machine");
    } else {
      this.emit("git", "ok", ".", "");
    }
  }
  loadOwnerAgents() {
    this.ownerAgents = [];
    const root = `${this.dir}/.claude/agents`;
    if (!isDir2(root))
      return;
    for (const f of findMd(root, "file-or-link")) {
      if (!isFile3(f))
        continue;
      const a = parseAgent(f);
      if (a.fm && a.hasName && a.name !== "")
        this.ownerAgents.push(a.name);
    }
  }
  ownerKnown(name) {
    return name === "main" || this.ownerAgents.includes(name);
  }
  ruleSpelling(input) {
    let path = input;
    if (path === "" || path.includes(TAB) || path.includes(`
`) || path.includes("\r") || path.startsWith("/") || DRIVE.test(path))
      return null;
    let directory = false;
    if (path.endsWith("/")) {
      directory = true;
      path = path.slice(0, -1);
    }
    if (path === "" || path.includes("\\"))
      return null;
    const c = collapsePath(path);
    if (c === null || c === "" || DRIVE.test(c))
      return null;
    return { path: c, directory };
  }
  inputPath(input) {
    if (input.includes(TAB) || input.includes(`
`) || input.includes("\r"))
      return null;
    const path = slashes(input);
    if (path === "" || path.startsWith("/") || DRIVE.test(path))
      return null;
    const c = collapsePath(path);
    if (c === null || c === "" || DRIVE.test(c))
      return null;
    return c;
  }
  readMap() {
    const map = `${this.dir}/OWNERS`;
    this.rulePaths = [];
    this.ruleDirs = [];
    this.ruleOwners = [];
    this.mapError = "";
    if (!isFile3(map) || !readable(map)) {
      this.mapError = "is missing or unreadable";
      return false;
    }
    this.loadOwnerAgents();
    for (const raw of lines(readText(map) ?? "")) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      const trimmed = trim(line);
      if (trimmed === "" || trimmed.startsWith("#"))
        continue;
      const tab = line.indexOf(TAB);
      if (tab < 0) {
        this.mapError = "has a malformed row";
        return false;
      }
      const path = line.slice(0, tab);
      const owner = line.slice(tab + 1);
      if (owner === "" || owner.includes(TAB) || owner.includes(`
`) || owner.includes("\r")) {
        this.mapError = "has a malformed row";
        return false;
      }
      const rule = this.ruleSpelling(path);
      if (rule === null) {
        this.mapError = "has a path outside the selected directory or not using forward slashes";
        return false;
      }
      if (!this.ownerKnown(owner)) {
        this.mapError = "names an owner that is neither main nor a declared agent";
        return false;
      }
      for (let i = 0;i < this.rulePaths.length; i++) {
        if (this.rulePaths[i] === rule.path && this.ruleDirs[i] === rule.directory) {
          this.mapError = "has a duplicate normalized path";
          return false;
        }
      }
      this.rulePaths.push(rule.path);
      this.ruleDirs.push(rule.directory);
      this.ruleOwners.push(owner);
    }
    return true;
  }
  ownerFor(path) {
    for (let i = 0;i < this.rulePaths.length; i++) {
      if (!this.ruleDirs[i] && this.rulePaths[i] === path)
        return this.ruleOwners[i];
    }
    let found = null;
    let longest = -1;
    for (let i = 0;i < this.rulePaths.length; i++) {
      if (!this.ruleDirs[i])
        continue;
      const rule = this.rulePaths[i];
      if (path.length <= rule.length || !path.startsWith(rule) || path[rule.length] !== "/")
        continue;
      if (rule.length > longest) {
        found = this.ruleOwners[i];
        longest = rule.length;
      }
    }
    return found;
  }
  checkOwners() {
    const p = `${this.dir}/OWNERS`;
    if (!existsSync(p) && !isLink(p)) {
      this.emit("owners", "warn", "OWNERS", "no OWNERS map: no path has a recorded write owner");
    } else if (this.readMap()) {
      this.emit("owners", "ok", "OWNERS", "");
    } else {
      this.emit("owners", "missing", "OWNERS", `The OWNERS map ${this.mapError}. Correct the map and run ack-team check again.`);
    }
  }
  areasHub() {
    if (this.gitTop === "")
      return false;
    const ls = this.git(this.dir, "-c", "core.quotePath=false", "ls-tree", "-r", "--name-only", "HEAD", "--", ".claude/rules");
    for (const f of lines(ls.out)) {
      if (!f.endsWith(".md"))
        continue;
      if (f.slice(f.lastIndexOf("/") + 1).startsWith(".local."))
        continue;
      const path = `${this.dir}/${f}`;
      if (!isFile3(path))
        continue;
      const text = readText(path);
      if (text === null)
        continue;
      let line = text.split(`
`)[0];
      if (text === "")
        continue;
      if (line.endsWith("\r"))
        line = line.slice(0, -1);
      line = trim(line.replace(/^\uFEFF/, ""));
      if (!(line.startsWith("<!-- ack:") && line.endsWith("-->") && line.length >= 12))
        continue;
      const inner = line.slice("<!-- ack:".length, -"-->".length);
      if (/[ \t]shape=hub[ \t]/.test(` ${inner} `))
        return true;
    }
    return false;
  }
  areasBad(text) {
    this.emit("areas", "missing", "AREAS", `${text} Rows are folder<TAB>kind<TAB>board; correct the table and run ack-team check again.`);
  }
  areasRead(table) {
    const rows = [];
    let n = 0;
    for (const raw of lines(readText(table) ?? "")) {
      n++;
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      const t = trim(line);
      if (t === "" || t.startsWith("#"))
        continue;
      const tabs = line.split(TAB).length - 1;
      if (tabs >= 3) {
        this.areasBad(`Line ${n} of AREAS has more than three fields.`);
        return null;
      }
      if (tabs < 2) {
        this.areasBad(`Line ${n} of AREAS has fewer than three fields.`);
        return null;
      }
      const first = line.indexOf(TAB);
      const f = line.slice(0, first);
      const rest = line.slice(first + 1);
      const second = rest.indexOf(TAB);
      const kind = trim(rest.slice(0, second));
      const board = trim(rest.slice(second + 1));
      let path = slashes(f);
      if (path.startsWith("~/") && path.length > 2)
        path = `${this.home}/${path.slice(2)}`;
      else if (path.startsWith("/") && path.length > 1 || /^[A-Za-z]:\/./.test(path)) {} else {
        this.areasBad(`Line ${n} of AREAS names a folder that is neither absolute nor below ~/.`);
        return null;
      }
      if (path.endsWith("/"))
        path = path.slice(0, -1);
      if (!/^[a-z][a-z-]*$/.test(kind)) {
        this.areasBad(`Line ${n} of AREAS has a kind that is not one lowercase word.`);
        return null;
      }
      if (board !== "file" && board !== "karr") {
        this.areasBad(`Line ${n} of AREAS names the board '${board}', which is neither file nor karr.`);
        return null;
      }
      if (rows.some((r) => r.path === path)) {
        this.areasBad(`Line ${n} of AREAS names a folder that an earlier row names already.`);
        return null;
      }
      rows.push({ shown: f, path, board });
    }
    return rows;
  }
  areaRow(s, p, board) {
    const fix = "Build the area's team there, or correct its row in AREAS.";
    if (!isDir2(p)) {
      this.emit("areas", "missing", s, `The folder does not exist. ${fix}`);
      return;
    }
    const top = this.git(p, "rev-parse", "--show-toplevel").out;
    if (top === "") {
      this.emit("areas", "missing", s, `The folder is no git repository. ${fix}`);
      return;
    }
    if (!sameDir(top, p, this.env)) {
      this.emit("areas", "missing", s, "The folder lies inside another repository instead of being the top of its own. Give the area a repository of its own, or correct its row in AREAS.");
      return;
    }
    let hit = false;
    try {
      hit = readdirSync3(`${p}/.claude/agents`).some((n) => n.endsWith(".md") && n !== ".md" && !n.startsWith(".") && existsSync(`${p}/.claude/agents/${n}`));
    } catch {
      hit = false;
    }
    if (!hit) {
      this.emit("areas", "missing", s, `The folder has no agent file (*.md) in .claude/agents/. ${fix}`);
      return;
    }
    if (board === "file") {
      if (!isFile3(`${p}/BOARD.md`)) {
        this.emit("areas", "missing", s, "The row names the board file, but the folder has no BOARD.md. Start the area's board there, or correct the board word in AREAS.");
        return;
      }
    } else if (this.git(p, "for-each-ref", "--count=1", "refs/karr").out === "") {
      this.emit("areas", "missing", s, "The row names the board karr, but the folder has no karr refs (refs/karr/*). Start the area's board there, or correct the board word in AREAS.");
      return;
    }
    this.emit("areas", "ok", s, "");
  }
  checkAreas() {
    const table = `${this.gitTop || this.dir}/AREAS`;
    if (!existsSync(table) && !isLink(table)) {
      if (!this.areasHub())
        return;
      this.emit("areas", "missing", "AREAS", "The rules say shape=hub, but there is no AREAS file at the top of this folder. Write AREAS with one row per area (folder, kind and board, separated by tabs), or correct the shape in the rules.");
      return;
    }
    if (!isFile3(table) || !readable(table)) {
      this.emit("areas", "missing", "AREAS", "AREAS is no readable file. Make it a file with one row per area and run ack-team check again.");
      return;
    }
    const rows = this.areasRead(table);
    if (rows === null)
      return;
    if (rows.length === 0) {
      this.emit("areas", "warn", "AREAS", "AREAS has no row yet. Add one row per area: its folder, kind and board, separated by tabs.");
      return;
    }
    for (const r of rows)
      this.areaRow(r.shown, r.path, r.board);
  }
  resolveDir(d) {
    const abs = absDir(d === "" ? "." : d, this.env);
    if (abs === null)
      return null;
    try {
      accessSync2(abs, constants2.X_OK);
    } catch {
      return null;
    }
    const dir = slashes(abs);
    return dir.endsWith("/") ? dir.slice(0, -1) : dir;
  }
  cmdOwner(args) {
    let directory = ".";
    let directorySet = false;
    let i = 0;
    while (i < args.length) {
      const a = args[i];
      if (a === "--dir") {
        if (directorySet)
          this.usageErr("owner takes --dir only once.");
        if (args.length - i < 2)
          this.usageErr("--dir needs a directory.");
        directory = args[i + 1];
        directorySet = true;
        i += 2;
      } else if (a === "--") {
        i++;
        break;
      } else if (a === "-h" || a === "--help") {
        this.help();
        return 0;
      } else if (a.startsWith("-")) {
        this.usageErr(`unknown option '${a}'.`);
      } else
        break;
    }
    const files = args.slice(i);
    if (files.length === 0)
      this.usageErr("owner needs at least one file.");
    const dir = this.resolveDir(directory);
    if (dir === null || dir === "")
      this.fail(2, `'${directory}' is not a directory.`, "pass the directory that contains OWNERS.");
    this.dir = dir;
    if (!this.readMap()) {
      this.emit("owner", "missing", "OWNERS", `The OWNERS map ${this.mapError}. Correct the map and run ack-team owner again.`);
      return this.rc;
    }
    for (const file of files) {
      const path = this.inputPath(file);
      if (path === null) {
        const shown = file.replaceAll(TAB, " ").replaceAll("\r", " ").replaceAll(`
`, " ");
        this.emit("owner", "missing", shown, "The requested path is outside the selected directory or contains a tab or newline. Use a relative file path below the selected directory.");
        continue;
      }
      const owner = this.ownerFor(path);
      if (owner !== null)
        this.emit("owner", "ok", path, owner);
      else
        this.emit("owner", "missing", path, "No owner is mapped for this path. Add an exact or directory rule to OWNERS.");
    }
    return this.rc;
  }
  cmdCheck(args) {
    if (args.length > 1)
      this.usageErr("check takes at most one directory.");
    const arg = args[0] ?? "";
    if (arg.startsWith("-"))
      this.usageErr(`unknown option '${arg}'.`);
    const dir = this.resolveDir(arg);
    if (dir === null || dir === "")
      this.fail(2, `'${arg === "" ? "." : arg}' is not a directory.`, "pass the repository that holds the team.");
    this.dir = dir;
    this.gitTop = this.hasGit() ? this.git(dir, "rev-parse", "--show-toplevel").out : "";
    this.scanAgents();
    this.checkAgents();
    this.checkSettings();
    this.checkReadonly();
    this.checkRules();
    this.checkBoard();
    this.checkClaudeMd();
    this.checkGit();
    this.checkOwners();
    this.checkAreas();
    return this.rc;
  }
  main(args) {
    if (args.length === 0)
      this.usageErr("missing subcommand.");
    const sub = args[0];
    const rest = args.slice(1);
    switch (sub) {
      case "check":
        return this.cmdCheck(rest);
      case "owner":
        return this.cmdOwner(rest);
      case "-h":
      case "--help":
      case "help":
        this.help();
        return 0;
      default:
        return this.usageErr(`unknown subcommand '${sub}'.`);
    }
  }
}
function globDirs(dir) {
  try {
    return readdirSync3(dir).filter((n) => !n.startsWith(".")).sort();
  } catch {
    return [];
  }
}
function runTeam(args, env = process.env, io = stdio()) {
  const team = new Team(env, io, slashes(env["ACK_TEAM_SELF"] || "ack-team"));
  try {
    return team.main(args);
  } catch (e) {
    if (e instanceof Exit)
      return e.code;
    throw e;
  }
}
function stdio() {
  const write = (fd, text) => {
    const buf = Buffer.from(text);
    let off = 0;
    while (off < buf.length) {
      try {
        off += writeSync(fd, buf, off);
      } catch (e) {
        if (e.code !== "EAGAIN")
          throw e;
      }
    }
  };
  return { out: (t) => write(1, t), err: (t) => write(2, t) };
}

// src/lib-check.ts
import { readFileSync as readFileSync4 } from "fs";
function libCheck(share, env) {
  const out = [];
  for (const name of providerNames(share, env)) {
    try {
      const p = loadProvider(name, share, env);
      const mcp = p.mcpPath();
      out.push({ name: `provider:${name}`, status: "ok", detail: `${p.keys.length} keys${mcp ? ", mcp " + p.get("MCP_CONFIG") : ""}` });
    } catch (e) {
      out.push({ name: `provider:${name}`, status: "fail", detail: e instanceof AckError ? e.lines.join(" ") : String(e) });
    }
  }
  try {
    out.push({ name: "version", status: "ok", detail: readFileSync4(`${share}/VERSION`, "utf8").trim() });
  } catch {
    out.push({ name: "version", status: "fail", detail: "share/VERSION is missing" });
  }
  const sum = shareSum(share);
  out.push(sum === null ? { name: "share-sum", status: "fail", detail: "share/ cannot be read" } : { name: "share-sum", status: "ok", detail: sum });
  return out;
}

// src/cmd/doctor.ts
import { spawnSync as spawnSync3 } from "child_process";
import { accessSync as accessSync3, constants as constants3, readFileSync as readFileSync5, realpathSync as realpathSync2, statSync as statSync5 } from "fs";
import { join } from "path";

// src/cmd/sysio.ts
import { writeSync as writeSync2 } from "fs";
function put(fd, text) {
  let buf = Buffer.from(text);
  while (buf.length > 0) {
    try {
      buf = buf.subarray(writeSync2(fd, buf));
    } catch (e) {
      if (e.code === "EAGAIN")
        continue;
      if (e.code === "EPIPE")
        return;
      throw e;
    }
  }
}
var stdio2 = {
  out: (text) => put(1, text),
  err: (text) => put(2, text)
};

// src/cmd/doctor.ts
var NOASK = "could not ask claude";
var AGAIN = "; run the check again";
function urlHost(url) {
  let h = url;
  const i = h.indexOf("://");
  if (i >= 0)
    h = h.slice(i + 3);
  h = h.slice(h.lastIndexOf("@") + 1);
  const cut = h.search(/[/?#]/);
  if (cut >= 0)
    h = h.slice(0, cut);
  if (h.startsWith("[")) {
    const j = h.indexOf("]");
    h = (j >= 0 ? h.slice(0, j) : h) + "]";
  } else {
    const j = h.indexOf(":");
    if (j >= 0)
      h = h.slice(0, j);
  }
  return h;
}
function parsePlugins(text) {
  const entries = [];
  let id = "";
  let st = "";
  let sc = "";
  const flush = () => {
    if (id !== "")
      entries.push({ id, status: st || "disabled", scope: sc });
  };
  for (let line of text.split(`
`)) {
    line = line.replaceAll("\r", "");
    if (line.includes("\u276F")) {
      flush();
      const rest = trim(line.slice(line.indexOf("\u276F") + 1));
      id = rest.split(/[ \t\n\v\f\r]/)[0];
      st = "";
      sc = "";
    } else if (/[Ss]tatus:/.test(line)) {
      if (id === "")
        continue;
      if (line.includes("disabled"))
        st = "disabled";
      else if (line.includes("enabled"))
        st = "enabled";
    } else if (/[Ss]cope:/.test(line)) {
      if (id === "")
        continue;
      const m = /[Ss]cope:/.exec(line);
      sc = trim(line.slice(m.index + m[0].length)).split(/[ \t\n\v\f\r]/)[0];
    }
  }
  flush();
  return entries;
}
function pluginState(entries, name) {
  let seen = false;
  let on = false;
  let wide = false;
  for (const e of entries) {
    if (!e.id.startsWith(`${name}@`))
      continue;
    seen = true;
    if (e.status !== "enabled")
      continue;
    on = true;
    if (e.scope !== "project" && e.scope !== "local")
      wide = true;
  }
  return { state: on ? "enabled" : seen ? "disabled" : "absent", scope: on && !wide ? "project" : "all" };
}
function missingProgram(text) {
  let t = text;
  const a = " is required but was not found";
  const b = ": command not found";
  if (t.includes(a))
    t = t.slice(0, t.indexOf(a));
  else if (t.includes(b))
    t = t.slice(0, t.indexOf(b));
  else
    return null;
  const k = t.lastIndexOf(": ");
  const r = trim(k >= 0 ? t.slice(k + 2) : t);
  return r === "" ? null : r;
}
function readTabs(line, n) {
  const out = [];
  let rest = line.replace(/^\t+/, "");
  for (let i = 0;i < n - 1; i++) {
    const m = /^([^\t]*)\t+/.exec(rest);
    if (m) {
      out.push(m[1]);
      rest = rest.slice(m[0].length);
    } else {
      out.push(rest);
      rest = "";
    }
  }
  out.push(rest.replace(/\t+$/, ""));
  return out;
}
var firstLine = (s) => s.split(`
`)[0];
function isReadable(p) {
  try {
    if (!statSync5(p).isFile())
      return false;
    accessSync3(p, constants3.R_OK);
    return true;
  } catch {
    return false;
  }
}
function runText(cmd, args, env) {
  const r = spawnSync3(cmd, args, { env, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  return { ok: r.status === 0 && !r.error, out: (r.stdout ?? "").replace(/\n+$/, "") };
}
async function doctor(env, io, opts) {
  const share = join(opts.root, "share");
  const bounded = opts.bounded ?? runBounded;
  try {
    if (!statSync5(share).isDirectory())
      throw new Error;
  } catch {
    io.err(`ack-doctor: cannot find the share directory next to bin/.
ack-doctor: reinstall agent-construction-kit.
`);
    return 2;
  }
  const wrappers = join(opts.root, "bin", "ack-wrappers");
  const paths = ackPaths(env);
  let rc = 0;
  const emit = (name, status, detail, required = false) => {
    const d = detail.replaceAll("\t", " ").replaceAll("\r", "").replaceAll(`
`, " ");
    io.out(`${name}	${status}	${d}
`);
    if (required && status === "missing")
      rc = 1;
  };
  const os = env["ACK_UNAME"] || runText("uname", ["-s"], env).out;
  const machine = () => runText("uname", ["-m"], env).out;
  if (os === "Linux")
    emit("platform", "ok", `linux ${machine()}`);
  else if (os === "Darwin")
    emit("platform", "ok", `macos ${machine()}`);
  else if (/^(MINGW|MSYS|CYGWIN)/.test(os)) {
    const bash = onPath("bash", env);
    const w = bash ? runText("cygpath", ["-w", bash], env) : { ok: false, out: "" };
    emit("platform", "ok", `windows ${w.ok && w.out !== "" ? w.out : bash}`);
  } else
    emit("platform", "warn", `unknown system ${os}; the kit supports linux, macos and windows`);
  const wd = spawnSync3("bash", [wrappers, "dir"], { env, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  const wdOut = (wd.stdout ?? "").replace(/\n+$/, "");
  if (wd.status === 0 && !wd.error && wdOut !== "") {
    const [, st, dd] = readTabs(firstLine(wdOut), 3);
    const dir = (dd ?? "").replaceAll("\r", "");
    if (st === "ok")
      emit("wrapper-dir", "ok", dir);
    else
      emit("wrapper-dir", "warn", `${dir} is not on PATH; the setup can add it to PATH`);
  } else
    emit("wrapper-dir", "warn", "could not ask ack-wrappers; check that bin/ack-wrappers is intact");
  let claude = "";
  let claudeOk = true;
  const found = findClaude(env);
  if (found !== null) {
    claude = found;
    const v = await bounded(15, claude, ["--version"], env);
    if (v.code === 124) {
      emit("claude", "warn", `${claude} did not answer --version within 15 s; run it by hand to see why`);
      claudeOk = false;
    } else if (v.code === 0 && v.out !== "") {
      emit("claude", "ok", `${claude} (${firstLine(v.out)})`, true);
    } else {
      emit("claude", "warn", `${claude} did not answer --version; run it by hand to see why`);
    }
  } else {
    emit("claude", "missing", "claude is not installed or not on PATH; install Claude Code and run this again", true);
  }
  const gitbin = onPath("git", env);
  if (gitbin !== "") {
    const gv = runText(gitbin, ["--version"], env);
    if (gv.ok && gv.out !== "")
      emit("git", "ok", `${gitbin} (${gv.out})`, true);
    else
      emit("git", "warn", `${gitbin} did not answer --version`);
  } else {
    emit("git", "missing", "git is not installed or not on PATH; install git and run this again", true);
  }
  let markets = "";
  let entries = [];
  let askedM = false;
  let askedP = false;
  if (claude !== "" && claudeOk) {
    const m = await bounded(15, claude, ["plugin", "marketplace", "list"], env);
    if (m.code === 0) {
      askedM = true;
      for (let line of m.out.split(`
`)) {
        line = line.replaceAll("\r", "");
        if (!line.includes("\u276F"))
          continue;
        markets += ` ${trim(line.slice(line.indexOf("\u276F") + 1)).split(/[ \t\n\v\f\r]/)[0]}`;
      }
    }
    const p = await bounded(15, claude, ["plugin", "list"], env);
    if (p.code === 0) {
      askedP = true;
      entries = parsePlugins(p.out);
    }
  }
  const runtimeLine = async (n) => {
    const what = "and building and running an agent team needs it";
    const reload = ", then run /reload-plugins.";
    const b = onPath(n, env);
    if (b !== "") {
      const v = await bounded(15, b, ["--version"], env);
      if (v.code === 0 && v.out !== "") {
        emit(`runtime:${n}`, "ok", `${b} (${firstLine(v.out).replaceAll("\r", "")})`);
      } else {
        const why = v.err !== "" ? ` (${v.err})` : "";
        const prog = missingProgram(v.err);
        if (prog !== null)
          emit(`runtime:${n}`, "warn", `${b} did not answer --version${why}. Install ${prog} and run this again.`);
        else
          emit(`runtime:${n}`, "warn", `${b} did not answer --version${why}. Update the plugin with: claude plugin update ${n}@getty${reload}`);
      }
      return;
    }
    let have = "";
    let scope = "all";
    if (askedP) {
      const s = pluginState(entries, n);
      have = s.state;
      scope = s.scope;
    }
    if (have === "enabled" && scope === "project")
      have = "project";
    switch (have) {
      case "enabled":
        emit(`runtime:${n}`, "missing", `${n} is installed and enabled but its command was not found on PATH, ${what}. Update the plugin with: claude plugin update ${n}@getty${reload}`, true);
        break;
      case "project":
        emit(`runtime:${n}`, "missing", `${n} is enabled only in a project scope (this project's or another's), so its command was not found on PATH, ${what}. Enable it in the user scope with: claude plugin enable ${n} --scope user (or for this project only: claude plugin enable ${n} --scope project, run in this project)${reload}`, true);
        break;
      case "disabled":
        emit(`runtime:${n}`, "missing", `${n} is installed but disabled, so its command was not found on PATH, ${what}. Enable the plugin with: claude plugin enable ${n}${reload}`, true);
        break;
      case "absent":
        emit(`runtime:${n}`, "missing", `${n} is not installed, ${what}. Install the plugin with: claude plugin install ${n}@getty${reload}`, true);
        break;
      default:
        emit(`runtime:${n}`, "missing", `${n} was not found on PATH, ${what}. Update or install the plugin with: claude plugin update ${n}@getty (or claude plugin install ${n}@getty)${reload}`, true);
    }
  };
  await runtimeLine("skilletor");
  if (gitbin === "") {
    emit("repo", "info", "git is not available");
  } else if (runText(gitbin, ["rev-parse", "--is-inside-work-tree"], env).out === "true") {
    let remotes = "";
    for (let line of runText(gitbin, ["remote", "-v"], env).out.split(`
`)) {
      line = line.replaceAll("\r", "");
      if (!line.endsWith("(fetch)"))
        continue;
      if (line.endsWith(" (fetch)"))
        line = line.slice(0, -" (fetch)".length);
      const rn = line.split(/[ \t\n\v\f\r]/)[0];
      const ru = trim(line.slice(rn.length));
      remotes = `${remotes !== "" ? `${remotes}, ` : ""}${rn} ${stripUrl(ru)}`;
    }
    if (remotes !== "")
      emit("repo", "ok", remotes);
    else
      emit("repo", "info", "no remote");
  } else {
    emit("repo", "info", "the current directory is not inside a git work tree");
  }
  const model = env["ANTHROPIC_MODEL"] ?? "";
  const host = env["ANTHROPIC_BASE_URL"] ? urlHost(env["ANTHROPIC_BASE_URL"]) : "";
  let detail = model || "default";
  if (host !== "")
    detail = `${detail} via ${host}`;
  emit("session-model", "info", detail);
  if (askedM) {
    if (`${markets} `.includes(" getty "))
      emit("marketplace:getty", "ok", "marketplace getty is configured", true);
    else
      emit("marketplace:getty", "missing", "marketplace getty is not configured; run: claude plugin marketplace add Getty/marketplace", true);
  } else {
    emit("marketplace:getty", "warn", `${NOASK}, so this required line is not counted as missing${AGAIN}`);
  }
  const pluginLine = (n, required) => {
    if (!askedP) {
      if (required)
        emit(`plugin:${n}`, "warn", `${NOASK}, so this required line is not counted as missing${AGAIN}`);
      else
        emit(`plugin:${n}`, "warn", `${NOASK}${AGAIN}`);
      return;
    }
    const s = pluginState(entries, n);
    if (s.state === "enabled") {
      if (s.scope === "project")
        emit(`plugin:${n}`, "ok", `${n} is installed and enabled, but only in a project scope (this project's or another's)`);
      else
        emit(`plugin:${n}`, "ok", `${n} is installed and enabled`);
    } else if (s.state === "disabled") {
      emit(`plugin:${n}`, "warn", `${n} is installed but disabled; run: claude plugin enable ${n}`);
    } else if (required) {
      emit(`plugin:${n}`, "missing", `${n} is not installed; run: claude plugin install ${n}@getty`, true);
    } else {
      emit(`plugin:${n}`, "missing", `${n} is not installed (optional)`);
    }
  };
  pluginLine("skilletor", true);
  pluginLine("superpowers", false);
  pluginLine("mattpocock-skills", false);
  const toolLine = (n, missingDetail, missingStatus) => {
    const p = onPath(n, env);
    if (p !== "")
      emit(`tool:${n}`, "ok", p);
    else
      emit(`tool:${n}`, missingStatus, missingDetail);
  };
  toolLine("karr", "not installed (optional)", "info");
  const proxy = findProxy(env);
  if (proxy !== null)
    emit("tool:claude-code-proxy", "ok", proxy.onPath ? proxy.path : `${proxy.path} (not on PATH)`);
  else
    emit("tool:claude-code-proxy", "info", "not installed (optional)");
  toolLine("uvx", "needed only for the MiniMax MCP server", "info");
  toolLine("curl", "not installed; the proxy check and the local-model probe need it", "warn");
  const data = paths.dataDir;
  if (isReadable(`${data}/VERSION`)) {
    let have = "";
    if (isReadable(`${data}/.ack-sum`))
      have = firstLine(readFileSync5(`${data}/.ack-sum`, "utf8"));
    const same = (() => {
      try {
        return realpathSync2(data) === realpathSync2(share);
      } catch {
        return false;
      }
    })();
    if (same)
      emit("kit-data", "ok", `the plugin's own files in ${data}`);
    else if (shareSum(share) === have && have !== "")
      emit("kit-data", "ok", `up to date in ${data}`);
    else
      emit("kit-data", "warn", `the starters' copy in ${data} is older than the plugin; the setup can refresh it`);
  } else {
    emit("kit-data", "info", `not installed in ${data}; ack-wrappers install creates it`);
  }
  const wl = spawnSync3("bash", [wrappers, "list"], { env, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  if (wl.status === 0 && !wl.error) {
    for (const line of (wl.stdout ?? "").replace(/\n+$/, "").split(`
`)) {
      const [n, st, perm, path] = readTabs(line, 5);
      const p = (path ?? "").replaceAll("\r", "");
      if (st === "installed")
        emit(`wrapper:${n}`, "ok", `${p} (permissions ${perm})`);
      else if (st === "foreign")
        emit(`wrapper:${n}`, "info", `${p} (not made by this kit)`);
    }
  } else {
    emit("wrapper:list", "warn", "could not ask ack-wrappers; check that bin/ack-wrappers is intact");
  }
  return rc;
}
function runDoctor(root) {
  return doctor(process.env, stdio2, { root });
}

// src/cmd/survey.ts
import { spawnSync as spawnSync4 } from "child_process";
import { existsSync as existsSync2, lstatSync as lstatSync3, readdirSync as readdirSync4, readFileSync as readFileSync6, statSync as statSync6 } from "fs";
import { join as join2 } from "path";
var TAB2 = "\t";

class Fail extends Error {
  code;
  what;
  todo;
  constructor(code, what, todo) {
    super(what);
    this.code = code;
    this.what = what;
    this.todo = todo;
  }
}
var byteCmp = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function isDir3(p) {
  try {
    return statSync6(p).isDirectory();
  } catch {
    return false;
  }
}
function isRealDir(p) {
  try {
    return lstatSync3(p).isDirectory();
  } catch {
    return false;
  }
}
function existsOrLink(p) {
  try {
    lstatSync3(p);
    return true;
  } catch {
    return false;
  }
}
function entries(dir) {
  try {
    return readdirSync4(dir).filter((n) => !n.startsWith(".")).sort(byteCmp);
  } catch {
    return [];
  }
}
function help(file) {
  const lines = readFileSync6(file, "utf8").split(`
`);
  const out = [];
  for (const line of lines.slice(1)) {
    if (!line.startsWith("#"))
      break;
    const t = line.slice(1);
    out.push(t.startsWith(" ") ? t.slice(1) : t);
  }
  return out.map((l) => `${l}
`).join("");
}
function lastCommit(project, ceiling, env) {
  const r = spawnSync4("git", ["-c", "log.mailmap=false", "-c", "log.showSignature=false", "-C", project, "log", "-1", "--format=%cd", "--date=short"], {
    env: { ...env, GIT_CEILING_DIRECTORIES: ceiling, LC_ALL: "C" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"]
  });
  if (r.error || r.status !== 0)
    return "none";
  let d = r.stdout.replace(/\n+$/, "");
  if (d.endsWith("\r"))
    d = d.slice(0, -1);
  return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d) ? d : "none";
}
function survey(argv, env, io, opts) {
  const now = opts.now ?? Date.now;
  const started = now();
  try {
    return run(argv, env, io, opts, now, started);
  } catch (e) {
    if (!(e instanceof Fail))
      throw e;
    io.err(`ack-survey: ${e.what}
ack-survey: ${e.todo}
`);
    return e.code;
  }
}
function run(argv, env, io, opts, now, started) {
  const usage = (what) => {
    throw new Fail(2, what, `usage: ack-survey [DIR] (see the header of ${opts.arg0}).`);
  };
  const slashes = (s) => process.platform === "win32" ? s.replaceAll("\\", "/") : s;
  if (argv[0] === "-h" || argv[0] === "--help") {
    io.out(help(opts.helpFile));
    return 0;
  }
  if (argv.length > 1)
    usage("ack-survey takes at most one folder.");
  let dir;
  if (argv.length === 1) {
    dir = slashes(argv[0]);
    if (dir.startsWith("-") && !isDir3(dir))
      usage(`unknown option '${argv[0]}'.`);
  } else {
    const home = env["HOME"];
    if (!home)
      throw new Fail(2, "HOME is not set, so there is no home folder to survey.", "name the folder: ack-survey DIR.");
    dir = home;
  }
  const wait = env["ACK_SURVEY_WAIT"] || "30";
  if (!/^[1-9][0-9]{0,4}$/.test(wait)) {
    throw new Fail(2, "ACK_SURVEY_WAIT is no number of seconds from 1 to 99999.", "set it to such a number, or unset it for the default of 30 seconds.");
  }
  if (!onPath("git", env))
    throw new Fail(2, "git is not installed.", "install git and run ack-survey again.");
  if (!isDir3(dir))
    throw new Fail(2, `'${dir}' is not a directory.`, "pass an existing directory, or none for the home folder.");
  const abs = absDir(dir, env);
  if (abs === null)
    throw new Fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  const B = abs.endsWith("/") ? abs.slice(0, -1) : abs;
  const ostype = env["OSTYPE"] ?? "";
  const platform = /^(msys|cygwin)/.test(ostype) ? "windows" : ostype.startsWith("darwin") ? "macos" : process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : "linux";
  let shownDir = shown(abs);
  if (/^(msys|cygwin)/.test(ostype) && process.platform !== "win32") {
    const c = spawnSync4("cygpath", ["-m", abs], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const w = c.status === 0 ? c.stdout.replace(/\n+$/, "") : "";
    if (w !== "")
      shownDir = w;
  }
  const S = shownDir.endsWith("/") ? shownDir.slice(0, -1) : shownDir;
  const paths = ackPaths(env);
  const kit = (name, path) => {
    for (let k of [paths.dataDir, paths.configDir, paths.stateDir]) {
      k = k.replace(/\/$/, "");
      if (name === k.slice(k.lastIndexOf("/") + 1) && sameDir(path, k, env))
        return true;
    }
    return false;
  };
  const enter = (name, path) => {
    if (name.startsWith(".") || ["node_modules", "__pycache__", "Library", "AppData"].includes(name))
      return false;
    if (name.includes("\t") || name.includes(`
`))
      return false;
    return isRealDir(path) && !kit(name, path);
  };
  const content = [];
  const pipeline = [];
  const mark = (rel, name, path) => {
    if (/^(posts|drafts)$/i.test(name)) {
      if (isDir3(path))
        content.push(rel);
    } else if (/^(inbox|drop|incoming)$/i.test(name)) {
      if (isDir3(path))
        pipeline.push(rel);
    }
  };
  const hubs = [];
  const proj = [];
  const p5 = [];
  const py = [];
  const js = [];
  const tree = (rel, name, path) => {
    if (!existsOrLink(`${path}/.git`))
      return false;
    if (existsSync2(`${path}/AREAS`) && !isDir3(`${path}/AREAS`)) {
      hubs.push(rel);
      return true;
    }
    proj.push(rel);
    if (/^[Pp]5-/.test(name))
      p5.push(rel);
    if (existsSync2(`${path}/pyproject.toml`))
      py.push(`${rel}/pyproject.toml`);
    if (existsSync2(`${path}/package.json`))
      js.push(`${rel}/package.json`);
    return true;
  };
  for (const n of entries(B)) {
    const p = `${B}/${n}`;
    mark(n, n, p);
    if (!enter(n, p))
      continue;
    if (tree(n, n, p)) {
      for (const m of entries(p))
        mark(`${n}/${m}`, m, `${p}/${m}`);
      continue;
    }
    for (const m of entries(p)) {
      const q = `${p}/${m}`;
      mark(`${n}/${m}`, m, q);
      if (enter(m, q))
        tree(`${n}/${m}`, m, q);
    }
  }
  let partial = false;
  const rows = [];
  const fam = [];
  for (const r of proj) {
    let date = "none";
    if (!partial && Math.floor((now() - started) / 1000) >= Number(wait))
      partial = true;
    if (!partial) {
      const ceil = r.includes("/") ? `${S}/${r.slice(0, r.lastIndexOf("/"))}` : S || "/";
      date = lastCommit(`${B}/${r}`, ceil, env);
    }
    let team = "none";
    for (const f of entries(`${B}/${r}/.claude/agents`)) {
      if (f.endsWith(".md") && existsSync2(`${B}/${r}/.claude/agents/${f}`)) {
        team = "team";
        break;
      }
    }
    rows.push({ key: date === "none" ? "0000-00-00" : date, path: `${S}/${r}`, team });
    const w = kebab(r.slice(r.lastIndexOf("/") + 1)).split("-")[0];
    if (w !== "")
      fam.push(w);
  }
  const out = [];
  out.push(`platform${TAB2}${platform}`);
  for (const r of hubs)
    out.push(`hub${TAB2}${S}/${r}`);
  rows.sort((a, b) => byteCmp(b.key, a.key) || byteCmp(a.path, b.path));
  for (const row of rows)
    out.push(`project${TAB2}${row.path}${TAB2}${row.key === "0000-00-00" ? "none" : row.key}${TAB2}${row.team}`);
  fam.sort(byteCmp);
  for (let i = 0;i < fam.length; ) {
    let j = i;
    while (j < fam.length && fam[j] === fam[i])
      j++;
    if (j - i >= 2)
      out.push(`family${TAB2}${fam[i]}${TAB2}${j - i}`);
    i = j;
  }
  const evid = (names) => names.filter((n) => existsSync2(`${B}/${n}`));
  const ops = evid([".kube", ".docker", ".ssh/config", ".ansible"]);
  if (ops.length)
    out.push(`signal${TAB2}operations${TAB2}${ops.join(", ")}`);
  const perl = evid([".pause", ".dzil", "perl5"]);
  if (p5.length >= 3)
    perl.push(p5.join(", "));
  if (perl.length)
    out.push(`signal${TAB2}fleet${TAB2}perl: ${perl.join(", ")}`);
  if (existsSync2(`${B}/.pypirc`) && py.length >= 3)
    out.push(`signal${TAB2}fleet${TAB2}python: .pypirc${py.map((x) => `, ${x}`).join("")}`);
  if (existsSync2(`${B}/.npmrc`) && js.length >= 3)
    out.push(`signal${TAB2}fleet${TAB2}node: .npmrc${js.map((x) => `, ${x}`).join("")}`);
  if (content.length)
    out.push(`signal${TAB2}content${TAB2}${content.join(", ")}`);
  if (pipeline.length)
    out.push(`signal${TAB2}pipeline${TAB2}${pipeline.join(", ")}`);
  if (platform === "windows")
    out.push(`signal${TAB2}machine${TAB2}windows`);
  if (partial)
    out.push(`partial${TAB2}${Math.floor((now() - started) / 1000)}`);
  io.out(out.map((l) => `${l}
`).join(""));
  return 0;
}
function runSurvey(args, root) {
  const arg0 = process.env["ACK_ARG0"] || join2(root, "bin", "ack-survey");
  return survey(args, process.env, stdio2, { helpFile: join2(root, "bin", "ack-survey"), arg0 });
}

// src/cmd/repo.ts
import { spawnSync as spawnSync5 } from "child_process";
import { accessSync as accessSync4, constants as constants4, existsSync as existsSync3, lstatSync as lstatSync4, readdirSync as readdirSync5, readFileSync as readFileSync7, rmSync, statSync as statSync7, writeFileSync, writeSync as writeSync3 } from "fs";

// src/cmd/repo-help.ts
var REPO_HELP = [
  "ack-repo: read a directory's git state, create a repository, create a disk remote.",
  "  ack-repo inspect [DIR]",
  "  ack-repo init [--own] [DIR]",
  "  ack-repo disk-remote <TARGET-DIR> [--name NAME] [--dir DIR]",
  "DIR defaults to the current directory (one that starts with - only when it exists, else",
  "it is an unknown option). Output is tab separated, one fact per line:",
  "  git<TAB>ok|missing<TAB>TOPLEVEL-or-DIR       missing = not a repository",
  "  git<TAB>inside|home<TAB>TOPLEVEL             DIR lies below the top folder of a repository,",
  "                                               or that top folder is the home folder; then",
  "                                               no commits/branch/dirty/remote lines, and",
  "                                               the rest is read from DIR itself",
  "  git<TAB>refused<TAB>FOLDER<TAB>REASON        FOLDER holds a .git git refuses to read;",
  "                                               REASON is git's (dubious ownership, ...)",
  "  home<TAB>DIR                                 DIR is the home folder itself (kept in git",
  "                                               or not): inspect prints its git line, then",
  "                                               this one, and stops; no other line, and",
  "                                               nothing else is read",
  "  commits<TAB>N   branch<TAB>NAME   dirty<TAB>N      (only for a repository; NAME is",
  '                                               "detached" on a detached HEAD; dirty counts',
  "                                               changed and untracked files, each one)",
  "  remote<TAB>NAME<TAB>KIND<TAB>URL             one per remote, URL without credentials;",
  "                                               KIND = github|codeberg|gitlab|forge|disk|other",
  "  signal<TAB>KIND<TAB>FILE                     KIND = perl|node|python|go|rust|make|ci",
  "  tests<TAB>DIR<TAB>N<TAB>nested|flat          N files; nested = tests in subdirectories;",
  "                                               caches and helper folders (fake, fakes,",
  "                                               fixture, fixtures, testdata, data,",
  "                                               __snapshots__, __mocks__) do not count",
  "  team<TAB>agents|rules|skills<TAB>N   team<TAB>skilletor<TAB>yes|no",
  "  team<TAB>board<TAB>karr|file|none            karr = refs/karr/* exist, file = BOARD.md at the top",
  "  account<TAB>SERVICE<TAB>SOURCE<TAB>NAME      per hosting service found on this machine (not per",
  "                                               repo); SERVICE = github|gitlab|codeberg;",
  "                                               SOURCE = gh|glab (tool on PATH with a login, NAME is",
  "                                               the user), else ssh (host in ~/.ssh/config or",
  "                                               known_hosts), else gitconfig (global url.*/credential.*",
  "                                               names the host); NAME is empty for ssh and gitconfig.",
  "                                               Read only, offline, never a token or key.",
  "  sibling<TAB>DIR                              a neighbour with git and the same name prefix",
  "  prefix<TAB>NAME                              the name in kebab-case, without p5-/node-/py-",
  'A bare repository has no work tree, so inspect reports it as "git<TAB>missing".',
  'inspect only reads. init runs "git init" on branch main and writes a .gitignore when',
  'there is none; it prints "git<TAB>created<TAB>DIR", or "git<TAB>ok<TAB>DIR" when DIR is',
  "already the top folder of a repository, a bare repository or a .git directory, or",
  '"git<TAB>inside|home<TAB>TOPLEVEL" (as inspect) when DIR lies in another repository;',
  "then nothing changes, no commit either. With --own, init creates DIR's own repository",
  "inside that other one (which then sees DIR as an untracked folder), unless that one",
  "tracks files in DIR. init refuses the home folder and a .git git refuses to read.",
  "disk-remote needs DIR to be the top folder of a repository of its own (not inside",
  "another one, not the home folder); it creates TARGET-DIR/<repo>.git as a bare",
  "repository, adds it as remote NAME (default origin; backup when origin is taken) and",
  "pushes all branches, the tags and karr's cards (refs/karr/*). It writes the remote's",
  'push lines (remote.NAME.push), so a later plain "git push NAME" carries all branches',
  "and the tags, never forced, and, when NAME is not origin, karr's cards, forced (karr",
  "writes each card as a commit without parent; origin it keeps in sync itself). Run",
  "again with the same TARGET-DIR (and --name) when that remote exists and names the same",
  "repository, it adds the push lines that are missing and pushes. It prints",
  '"remote<TAB>created|updated<TAB>NAME<TAB>PATH" and "push<TAB>ok|skipped<TAB>REASON"',
  '(skipped while there is no commit); after ok, REASON is "all branches", followed by',
  '", tags" and ", refs/karr" when those were pushed. --dir DIR selects the repository',
  "(default: current directory).",
  "Exit codes: 0 ok, 1 the push failed or the push lines could not be written, 2 usage",
  "error or unusable target (missing, not writable, inside the repository, DIR is no",
  "repository of its own, the home folder), 3 something is in the way: that name already",
  "exists for another repository, the copy exists without that remote, git refuses the",
  ".git there, or the other repository tracks files in DIR (nothing changed).",
  "On Git for Windows a folder is printed as git prints it (C:/Users/...), in every line.",
  'Errors are two lines on stderr: "ack-repo: <what>" and "ack-repo: <what to do>".'
];

// src/cmd/repo.ts
var TAB3 = "\t";

class Exit2 extends Error {
  code;
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}
function isDir4(p) {
  try {
    return statSync7(p).isDirectory();
  } catch {
    return false;
  }
}
function isFileAt(p) {
  try {
    return statSync7(p).isFile();
  } catch {
    return false;
  }
}
function lexists(p) {
  try {
    lstatSync4(p);
    return true;
  } catch {
    return false;
  }
}
var byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function glob(dir) {
  try {
    return readdirSync5(dir).filter((n) => !n.startsWith(".")).sort(byBytes);
  } catch {
    return [];
  }
}
var chomp = (s) => s.replace(/\n+$/, "");

class Run {
  env;
  io;
  self;
  home;
  where = "";
  constructor(ctx, io) {
    this.env = ctx.env;
    this.io = io;
    this.self = ctx.self ?? "ack-repo";
    this.home = ctx.env["HOME"] ?? (process.platform === "win32" ? ctx.env["USERPROFILE"] ?? "" : "");
  }
  line(...fields) {
    this.io.out(fields.join(TAB3) + `
`);
  }
  fail(code, what, todo) {
    this.io.err(`ack-repo: ${what}
`);
    this.io.err(`ack-repo: ${todo}
`);
    throw new Exit2(code);
  }
  usageErr(what) {
    return this.fail(2, what, `usage: ack-repo inspect|init|disk-remote (see the header of ${this.self}).`);
  }
  git(args, cd) {
    const env = cd === undefined ? this.env : { ...this.env, PWD: cd };
    const r = spawnSync5("git", args, { env, ...cd === undefined ? {} : { cwd: cd }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { ok: r.status === 0, out: chomp(r.stdout ?? ""), stderr: r.stderr ?? "" };
  }
  toplevel(dir) {
    if (!isDir4(dir))
      return null;
    const r = this.git(["rev-parse", "--show-toplevel"], dir);
    return r.ok && r.out !== "" ? r.out : null;
  }
  whereIs(dir) {
    const top = this.toplevel(dir);
    if (top === null)
      return null;
    this.where = "ok";
    if (sameDir(top, this.home, this.env)) {
      this.where = "home";
    } else {
      const pre = isDir4(dir) ? this.git(["rev-parse", "--show-prefix"], dir) : { ok: false, out: "" };
      if ((pre.ok ? pre.out : "") !== "")
        this.where = "inside";
    }
    return top;
  }
  remoteIs(top, name, dir) {
    const g = this.git(["-C", top, "config", "--get", `remote.${name}.url`]);
    if (!g.ok || g.out === "")
      return false;
    let u = process.platform === "win32" ? g.out.replaceAll("\\", "/") : g.out;
    if (!(u.startsWith("/") || /^[A-Za-z]:\//.test(u)))
      u = `${top}/${u}`;
    return sameDir(u, dir, this.env);
  }
}
function hostOf(url) {
  let u = url;
  if (u.includes("://")) {
    u = u.slice(u.indexOf("://") + 3);
    u = u.slice(u.lastIndexOf("@") + 1);
    return u.replace(/[/:][\s\S]*$/, "");
  }
  if (u.startsWith("/") || u.startsWith("./") || u.startsWith("../") || /^[A-Za-z]:[\\/]/.test(u) || u === "")
    return "";
  if (u.includes(":")) {
    u = u.slice(0, u.indexOf(":"));
    return u.slice(u.lastIndexOf("@") + 1);
  }
  return "";
}
function kindOf(url) {
  if (url.startsWith("file://") || url.startsWith("/") || url.startsWith("./") || url.startsWith("../") || /^[A-Za-z]:[\\/]/.test(url))
    return "disk";
  const h = hostOf(url).replace(/[A-Z]/g, (c) => c.toLowerCase());
  if (h === "")
    return "disk";
  if (h.includes("github.com"))
    return "github";
  if (h.includes("codeberg.org"))
    return "codeberg";
  if (h.includes("gitlab"))
    return "gitlab";
  if (h.includes("gitea") || h.includes("forgejo") || h.startsWith("git.") || h.includes(".git."))
    return "forge";
  return "other";
}
var HELPER_DIRS = new Set(["fake", "fakes", "fixture", "fixtures", "testdata", "data", "__snapshots__", "__mocks__"]);
var PRUNED = new Set(["__pycache__", "node_modules", ".git"]);
function countTests(dir) {
  let n = 0;
  let nested = false;
  try {
    if (lstatSync4(dir).isSymbolicLink())
      return { n, nested };
  } catch {
    return { n, nested };
  }
  const walk = (d, depth) => {
    let entries;
    try {
      entries = readdirSync5(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (PRUNED.has(e.name))
        continue;
      if (e.isDirectory()) {
        if (HELPER_DIRS.has(e.name))
          continue;
        walk(`${d}/${e.name}`, depth + 1);
      } else if (e.isFile() && !e.name.endsWith(".pyc")) {
        n++;
        if (depth > 0)
          nested = true;
      }
    }
  };
  walk(dir, 0);
  return { n, nested };
}
function ciWorkflows(base, ext) {
  const dir = `${base}/.github/workflows`;
  return glob(dir).filter((n) => n.endsWith(ext) && isFileAt(`${dir}/${n}`));
}
function cmdInspect(r, args) {
  const dir = args[0] === undefined || args[0] === "" ? "." : args[0];
  if (args.length > 1)
    r.usageErr("inspect takes at most one directory.");
  if (dir.startsWith("-") && !isDir4(dir))
    r.usageErr(`unknown option '${dir}'.`);
  if (!isDir4(dir))
    r.fail(2, `'${dir}' is not a directory.`, "pass an existing directory.");
  let base = absDir(dir, r.env);
  if (base === null)
    r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  let top = "";
  const found = r.whereIs(base);
  if (found === null)
    r.where = "";
  if (r.where === "home") {
    r.line("git", "home", found);
  } else if (r.where === "inside") {
    r.line("git", "inside", found);
  } else if (r.where === "ok") {
    top = found;
    base = top;
    r.line("git", "ok", top);
    const head = r.git(["-C", top, "rev-parse", "--verify", "-q", "HEAD"]);
    let commits = "0";
    if (head.ok)
      commits = r.git(["-C", top, "rev-list", "--count", "HEAD"]).out.replace(/\s/g, "") || "0";
    r.line("commits", commits);
    const br = r.git(["-C", top, "symbolic-ref", "--short", "-q", "HEAD"]);
    r.line("branch", (br.ok ? br.out : "") || "detached");
    const st = spawnSync5("git", ["-C", top, "status", "--porcelain", "-uall"], { env: r.env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    r.line("dirty", String((st.stdout ?? "").split(`
`).length - 1));
    for (const name of r.git(["-C", top, "remote"]).out.split(`
`)) {
      if (name === "")
        continue;
      const g = r.git(["-C", top, "remote", "get-url", name]);
      const url = stripUrl(g.ok ? g.out : "");
      r.line("remote", name, kindOf(url), url);
    }
  } else {
    const refused = gitRefused(base);
    if (refused !== null)
      r.line("git", "refused", shown(refused.at), refused.reason);
    else
      r.line("git", "missing", shown(base));
  }
  if (sameDir(base, r.home, r.env)) {
    r.line("home", shown(base));
    return;
  }
  const has = (f) => existsSync3(`${base}/${f}`);
  for (const f of ["Makefile.PL", "Build.PL", "dist.ini", "cpanfile"])
    if (has(f))
      r.line("signal", "perl", f);
  if (has("package.json"))
    r.line("signal", "node", "package.json");
  for (const f of ["pyproject.toml", "setup.py", "setup.cfg", "requirements.txt"])
    if (has(f))
      r.line("signal", "python", f);
  if (has("go.mod"))
    r.line("signal", "go", "go.mod");
  if (has("Cargo.toml"))
    r.line("signal", "rust", "Cargo.toml");
  for (const f of ["Makefile", "GNUmakefile"]) {
    if (has(f)) {
      r.line("signal", "make", f);
      break;
    }
  }
  for (const f of [".gitlab-ci.yml", ".woodpecker.yml"])
    if (has(f))
      r.line("signal", "ci", f);
  for (const ext of [".yml", ".yaml"])
    for (const n of ciWorkflows(base, ext))
      r.line("signal", "ci", `.github/workflows/${n}`);
  for (const d of ["t", "tests", "test", "spec", "__tests__"]) {
    if (!isDir4(`${base}/${d}`))
      continue;
    const { n, nested } = countTests(`${base}/${d}`);
    r.line("tests", d, String(n), nested ? "nested" : "flat");
  }
  for (const d of ["agents", "rules"]) {
    const dd = `${base}/.claude/${d}`;
    r.line("team", d, String(glob(dd).filter((n) => n.endsWith(".md") && isFileAt(`${dd}/${n}`)).length));
  }
  r.line("team", "skills", String(glob(`${base}/.claude/skills`).length));
  const sk = has(".claude/skilletor.json") || has(".claude/skilletor.local.json") || has("skilletor.json");
  r.line("team", "skilletor", sk ? "yes" : "no");
  if (top !== "" && r.git(["-C", top, "for-each-ref", "--count=1", "refs/karr"]).out !== "")
    r.line("team", "board", "karr");
  else if (isFileAt(`${base}/BOARD.md`))
    r.line("team", "board", "file");
  else
    r.line("team", "board", "none");
  const name = base.slice(base.lastIndexOf("/") + 1);
  const n = kebab(name);
  const mine = n.split("-")[0];
  let parent = base.includes("/") ? base.slice(0, base.lastIndexOf("/")) : base;
  if (parent === "")
    parent = "/";
  if (mine !== "") {
    const pat = [...mine].map((c) => /[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c.replace(/[^a-z0-9]/g, "\\$&")).join("");
    const re = new RegExp(`^(?:|[Pp]5[-_.]|[Nn][Oo][Dd][Ee][-_.]|[Pp][Yy][-_.])${pat}`);
    for (const e of glob(parent)) {
      const s = `${parent}/${e}`;
      if (s === base)
        continue;
      if (!re.test(e))
        continue;
      if (!isDir4(s) || !existsSync3(`${s}/.git`))
        continue;
      if (kebab(e).split("-")[0] !== mine)
        continue;
      r.line("sibling", shown(s));
    }
  }
  r.line("prefix", n);
  accounts(r);
}
function yamlUser(file, host) {
  if (!isFileAt(file))
    return null;
  let text;
  try {
    text = readFileSync7(file, "utf8");
  } catch {
    return null;
  }
  let inb = false;
  let hind = 0;
  let cind = -1;
  let v = "";
  for (const raw of text.split(`
`)) {
    const l = raw.replace(/\r$/, "");
    const ind = /^[ \t]*/.exec(l)[0].length;
    const t = l.slice(ind);
    if (t === "" || t.startsWith("#"))
      continue;
    if (inb && ind <= hind)
      inb = false;
    if (!inb && t === `${host}:`) {
      inb = true;
      hind = ind;
      cind = -1;
      continue;
    }
    if (inb) {
      if (cind < 0)
        cind = ind;
      if (ind === cind && t.startsWith("user:")) {
        v = t.slice(5).replace(/[ \t]+#[\s\S]*$/, "").replace(/^[ \t"']+|[ \t"']+$/g, "");
        break;
      }
    }
  }
  if (v === "")
    return null;
  if (/^(?:gh[pousr]_|github_pat_|glpat-)/.test(v) || /[^A-Za-z0-9._-]/.test(v))
    return "";
  if (v.length > 39)
    return "";
  return v;
}
var lower = (s) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
var fields = (l) => l.replace(/\r$/, "").split(/[ \t]+/).filter((f) => f !== "");
function sshKnows(r, host) {
  const read = (p) => {
    if (!isFileAt(p))
      return null;
    try {
      return readFileSync7(p, "utf8");
    } catch {
      return null;
    }
  };
  const cfg = read(`${r.home}/.ssh/config`);
  if (cfg !== null) {
    for (const l of cfg.split(`
`)) {
      const f = fields(l);
      const k = lower(f[0] ?? "");
      if ((k === "host" || k === "hostname") && f.slice(1).some((x) => lower(x) === host))
        return true;
    }
  }
  const kh = read(`${r.home}/.ssh/known_hosts`);
  if (kh === null)
    return false;
  for (const l of kh.split(`
`)) {
    const first = fields(l)[0] ?? "";
    if (first.startsWith("|"))
      continue;
    for (const a of lower(first).split(","))
      if (first !== "" && (a === host || a.startsWith(`[${host}]:`)))
        return true;
  }
  return false;
}
function accounts(r) {
  const g = r.git(["config", "--global", "--get-regexp", "^url\\.|^credential\\."]);
  const gitcfg = g.ok ? g.out : "";
  const env = r.env;
  for (const svc of ["github", "gitlab", "codeberg"]) {
    let src = "";
    let name = "";
    let host = "";
    if (svc === "github") {
      host = "github.com";
      if (onPath("gh", env) !== "") {
        const xdg = env["XDG_CONFIG_HOME"] || `${r.home}/.config`;
        const dir = env["GH_CONFIG_DIR"] || `${xdg}/gh`;
        const appdata = env["APPDATA"];
        for (const cfg of [`${dir}/hosts.yml`, appdata ? `${appdata}/GitHub CLI/hosts.yml` : ""]) {
          if (cfg === "")
            continue;
          const u = yamlUser(cfg, "github.com");
          if (u !== null) {
            src = "gh";
            name = u;
            break;
          }
        }
      }
    } else if (svc === "gitlab") {
      host = "gitlab.com";
      if (onPath("glab", env) !== "") {
        const u = yamlUser(`${env["XDG_CONFIG_HOME"] || `${r.home}/.config`}/glab-cli/config.yml`, "gitlab.com");
        if (u !== null) {
          src = "glab";
          name = u;
        }
      }
    } else {
      host = "codeberg.org";
    }
    if (src === "") {
      if (sshKnows(r, host)) {
        src = "ssh";
      } else if ([`//${host}/`, `//${host}:`, `@${host}:`, `@${host}/`, `//${host}.helper`, `//${host}.username`, `//${host}.usehttppath`].some((p) => gitcfg.includes(p))) {
        src = "gitconfig";
      }
    }
    if (src !== "")
      r.line("account", svc, src, name);
  }
}
function cmdInit(r, args) {
  let dir = "";
  let own = false;
  for (const a of args) {
    if (a === "--own") {
      own = true;
      continue;
    }
    if (a.startsWith("-") && !isDir4(a))
      r.usageErr(`unknown option '${a}'.`);
    if (dir !== "")
      r.usageErr("init takes at most one directory.");
    dir = a;
  }
  dir = dir === "" ? "." : dir;
  if (!isDir4(dir))
    r.fail(2, `'${dir}' is not a directory.`, "create it or pass an existing directory.");
  const abs = absDir(dir, r.env);
  if (abs === null)
    r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  dir = abs;
  const sh = shown(dir);
  const refused = gitRefused(dir);
  if (refused !== null) {
    r.fail(3, `git refuses to read the repository at '${shown(refused.at)}': ${refused.reason}.`, "tell the user; the fix is theirs. Nothing was changed.");
  }
  if (sameDir(dir, r.home, r.env)) {
    r.fail(2, `'${sh}' is your home folder, which is no project.`, "create a folder for the project and run ack-repo init there.");
  }
  const top = r.whereIs(dir);
  if (top !== null) {
    if (r.where === "ok") {
      r.line("git", "ok", top);
      return;
    }
    if (!own) {
      r.line("git", r.where, top);
      return;
    }
    if (r.git(["ls-files"], dir).out.split(`
`)[0] !== "") {
      r.fail(3, `the repository at '${top}' already tracks files in '${sh}'.`, "a repository of its own would split them off: ask the user where they belong; nothing was changed.");
    }
  } else if (r.git(["-C", dir, "rev-parse", "--git-dir"]).ok) {
    r.line("git", "ok", sh);
    return;
  }
  if (!(r.git(["init", "-q", dir]).ok && r.git(["-C", dir, "symbolic-ref", "HEAD", "refs/heads/main"]).ok)) {
    r.fail(1, `git init failed in '${sh}'.`, "check that the directory is writable.");
  }
  if (!lexists(`${dir}/.gitignore`)) {
    try {
      writeFileSync(`${dir}/.gitignore`, `.claude/settings.local.json
.env
*.key
`);
    } catch {
      r.fail(1, `cannot write '${sh}/.gitignore'.`, "check that the directory is writable.");
    }
  }
  r.line("git", "created", sh);
}
function writable(p) {
  try {
    accessSync4(p, constants4.W_OK);
    return true;
  } catch {
    return false;
  }
}
function cmdDiskRemote(r, args) {
  let target = "";
  let name = "";
  let dir = ".";
  let explicit = false;
  for (let i = 0;i < args.length; ) {
    const a = args[i];
    if (a === "--name") {
      if (args.length - i < 2)
        r.usageErr("--name needs a value.");
      name = args[i + 1];
      explicit = true;
      i += 2;
    } else if (a === "--dir") {
      if (args.length - i < 2)
        r.usageErr("--dir needs a value.");
      dir = args[i + 1];
      i += 2;
    } else if (a.startsWith("-")) {
      r.usageErr(`unknown option '${a}'.`);
    } else {
      if (target !== "")
        r.usageErr("disk-remote takes one target directory.");
      target = a;
      i++;
    }
  }
  if (target === "")
    r.usageErr("disk-remote needs a target directory.");
  if (!isDir4(dir))
    r.fail(2, `'${dir}' is not a directory.`, "pass the repository with --dir.");
  const abs = absDir(dir, r.env);
  if (abs === null)
    r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  dir = abs;
  const sh = shown(dir);
  if (sameDir(dir, r.home, r.env)) {
    r.fail(2, `'${sh}' is your home folder, which is no project.`, "create a folder for the project, run ack-repo init there, then disk-remote.");
  }
  const top = r.whereIs(dir);
  if (top === null)
    r.fail(2, `'${sh}' is not a git repository.`, "run ack-repo init first.");
  if (r.where !== "ok") {
    r.fail(2, `'${sh}' has no repository of its own; it lies in the one at '${top}'.`, `run ack-repo init --own '${sh}' first (after the user's yes), then disk-remote.`);
  }
  if (!isDir4(target))
    r.fail(2, `the target '${target}' does not exist.`, "mount or create it, then run ack-repo again.");
  if (!writable(target))
    r.fail(2, `the target '${target}' is not writable.`, "check the permissions or the mount.");
  const ptop = physDir(top, r.env) ?? top;
  const ptarget = physDir(target, r.env);
  if (ptarget === null)
    r.fail(2, `cannot enter '${target}'.`, "check its permissions.");
  if (`${ptarget}/`.startsWith(`${ptop}/`))
    r.fail(2, `the target '${target}' lies inside the repository.`, `pick a directory outside '${top}'.`);
  target = absDir(target, r.env) ?? target;
  const repo = top.slice(top.lastIndexOf("/") + 1);
  const bare = `${target}/${repo}.git`;
  const sbare = `${shown(target)}/${repo}.git`;
  const remotes = () => r.git(["-C", top, "remote"]).out.split(`
`);
  if (!explicit) {
    name = "origin";
    if (remotes().includes("origin")) {
      name = "backup";
      if (r.remoteIs(top, "origin", bare))
        name = "origin";
    }
  }
  const nameOk = name === "" || name.startsWith("-") ? false : spawnSync5("git", ["check-ref-format", `refs/remotes/${name}/x`], { env: r.env, stdio: "ignore" }).status === 0;
  if (!nameOk)
    r.fail(2, `'${name}' cannot be the name of a remote.`, "pass a name of letters, digits and dashes with --name, such as --name usb.");
  let state;
  if (remotes().includes(name)) {
    if (!r.remoteIs(top, name, bare)) {
      r.fail(3, `the remote '${name}' already exists and is not the copy at '${sbare}'.`, "pick another name with --name; nothing was changed.");
    }
    state = "updated";
  } else if (lexists(bare)) {
    r.fail(3, `'${sbare}' already exists.`, "pick another target or remove it yourself; nothing was changed.");
  } else {
    if (!r.git(["init", "-q", "--bare", bare]).ok)
      r.fail(1, `cannot create '${sbare}'.`, "check that the target is writable.");
    const branch = r.git(["-C", top, "symbolic-ref", "-q", "HEAD"]);
    if (branch.ok && branch.out !== "")
      r.git([`--git-dir=${bare}`, "symbolic-ref", "HEAD", branch.out]);
    if (!r.git(["-C", top, "remote", "add", name, bare]).ok) {
      rmSync(bare, { recursive: true, force: true });
      r.fail(1, `cannot add the remote '${name}'.`, "check the repository's config.");
    }
    state = "created";
  }
  const push = ["refs/heads/*:refs/heads/*", "refs/tags/*:refs/tags/*"];
  if (name !== "origin")
    push.push("+refs/karr/*:refs/karr/*");
  const have = r.git(["-C", top, "config", "--get-all", `remote.${name}.push`]).out.split(`
`);
  for (const spec of push) {
    if (have.includes(spec))
      continue;
    if (!r.git(["-C", top, "config", "--add", `remote.${name}.push`, spec]).ok) {
      r.fail(1, `cannot write the push lines of the remote '${name}'.`, "check the repository's config, then run ack-repo disk-remote again.");
    }
  }
  r.line("remote", state, name, sbare);
  if (!r.git(["-C", top, "rev-parse", "--verify", "-q", "HEAD"]).ok) {
    r.line("push", "skipped", "no commit yet");
    return;
  }
  let what = "all branches";
  const specs = [];
  if (state === "created")
    specs.push("refs/heads/*:refs/heads/*");
  if (r.git(["-C", top, "for-each-ref", "--count=1", "refs/tags"]).out !== "") {
    if (state === "created")
      specs.push("refs/tags/*:refs/tags/*");
    what += ", tags";
  }
  if (r.git(["-C", top, "for-each-ref", "--count=1", "refs/karr"]).out !== "" && (state === "created" || name !== "origin")) {
    if (state === "created")
      specs.push("refs/karr/*:refs/karr/*");
    what += ", refs/karr";
  }
  if (r.git(["-C", top, "push", "-q", name, ...specs]).ok) {
    r.line("push", "ok", what);
  } else {
    r.fail(1, `the push to '${sbare}' failed.`, `run: git -C '${top}' push ${name}${specs.map((s) => ` '${s}'`).join("")}`);
  }
}
function runRepo(args, ctx, io) {
  const r = new Run(ctx, io);
  try {
    if (onPath("git", ctx.env) === "")
      r.fail(2, "git is not installed.", "install git and run ack-repo again.");
    const [sub, ...rest] = args;
    if (sub === undefined)
      r.usageErr("missing subcommand.");
    switch (sub) {
      case "inspect":
        cmdInspect(r, rest);
        break;
      case "init":
        cmdInit(r, rest);
        break;
      case "disk-remote":
        cmdDiskRemote(r, rest);
        break;
      case "-h":
      case "--help":
      case "help":
        io.out(REPO_HELP.join(`
`) + `
`);
        break;
      default:
        r.usageErr(`unknown subcommand '${sub}'.`);
    }
    return 0;
  } catch (e) {
    if (e instanceof Exit2)
      return e.code;
    throw e;
  }
}
function repoMain(args) {
  const out = [];
  const err = [];
  const self = process.env["ACK_SELF"];
  const code = runRepo(args, { env: process.env, ...self ? { self } : {} }, { out: (s) => out.push(s), err: (s) => err.push(s) });
  writeAll(1, out.join(""));
  writeAll(2, err.join(""));
  return code;
}
function writeAll(fd, text) {
  const buf = Buffer.from(text);
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync3(fd, buf, off);
    } catch (e) {
      if (e.code !== "EAGAIN")
        return;
    }
  }
}

// src/ack.ts
var root = dirname(import.meta.dir);
async function main(argv) {
  const [command] = argv;
  if (command === "doctor")
    return runDoctor(root);
  if (command === "survey")
    return runSurvey(argv.slice(1), root);
  if (command === "lib-check") {
    const none = join3(mkdtempSync(join3(tmpdir(), "ack-lib-check-")), "none");
    const lines = libCheck(join3(root, "share"), { ...process.env, ACK_CONFIG_DIR: none });
    for (const l of lines)
      console.log(`${l.name}	${l.status}	${l.detail}`);
    return lines.some((l) => l.status !== "ok") ? 1 : 0;
  }
  if (command === "repo")
    return repoMain(argv.slice(1));
  if (command === "team")
    return runTeam(argv.slice(1));
  console.error(`ack: unknown command '${command ?? ""}'.`);
  console.error("ack: run one of: doctor, lib-check, repo, survey, team");
  return 2;
}
process.exit(await main(process.argv.slice(2)));
