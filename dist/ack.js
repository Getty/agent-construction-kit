// @bun
// src/ack.ts
import { mkdtempSync as mkdtempSync2, rmSync as rmSync6 } from "fs";
import { tmpdir as tmpdir2 } from "os";
import { dirname as dirname7, join as join10 } from "path";

// src/cmd/team.ts
import { accessSync as accessSync3, constants as constants4, existsSync as existsSync6, lstatSync as lstatSync3, readdirSync as readdirSync5, readFileSync as readFileSync9, statSync as statSync11, writeSync as writeSync4 } from "fs";
import { spawnSync as spawnSync6 } from "child_process";
import { hostname as osHostname } from "os";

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
function ackPaths(env = process.env) {
  const home = homeOf(env);
  const pick = (own, xdg, fallback) => env[own] || `${env[xdg] || `${home}/${fallback}`}/agent-construction-kit`;
  return {
    dataDir: pick("ACK_DATA_DIR", "XDG_DATA_HOME", ".local/share"),
    configDir: pick("ACK_CONFIG_DIR", "XDG_CONFIG_HOME", ".config"),
    stateDir: pick("ACK_STATE_DIR", "XDG_STATE_HOME", ".local/state")
  };
}
var GIT_REPO_VARS = new Set(["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY"]);
function gitEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) {
    if (!GIT_REPO_VARS.has(process.platform === "win32" ? k.toUpperCase() : k))
      out[k] = v;
  }
  return out;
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
function isWord(s) {
  return /^[a-z]+$/.test(s) && s.length <= 16;
}
function validPort(s) {
  if (!/^[1-9][0-9]*$/.test(s))
    return false;
  return s.length <= 5 && Number(s) <= 65535;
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
function clearEnv(env = process.env) {
  for (const k of ACK_KNOWN_KEYS) {
    const n = exportName(k);
    if (n !== undefined)
      delete env[n];
  }
  for (const n of ACK_CLEAR_VARS)
    delete env[n];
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
// src/lib/keys.ts
import { readFileSync as readFileSync2, statSync as statSync2 } from "fs";
function keyRead(file, variable) {
  if (variable === "")
    return null;
  let text;
  try {
    if (!statSync2(file).isFile())
      return null;
    text = readFileSync2(file, "utf8");
  } catch {
    return null;
  }
  const lines = text.split(`
`);
  if (lines.at(-1) === "")
    lines.pop();
  let out = null;
  lines.forEach((raw, i) => {
    let line = i === 0 ? raw.replace(/^\uFEFF/, "") : raw;
    line = trim(line);
    if (/^export[ \t\n\v\f\r]/.test(line))
      line = trim(line.slice("export".length));
    let rest = line.startsWith(variable) ? trim(line.slice(variable.length)) : "";
    if (!rest.startsWith("="))
      return;
    rest = trim(rest.slice(1));
    let v;
    if (rest.startsWith('"')) {
      v = rest.slice(1);
      const q = v.indexOf('"');
      if (q >= 0)
        v = v.slice(0, q);
    } else if (rest.startsWith("'")) {
      v = rest.slice(1);
      const q = v.indexOf("'");
      if (q >= 0)
        v = v.slice(0, q);
    } else {
      v = trim(stripComment(rest));
    }
    out = v;
  });
  return out;
}
// src/lib/find.ts
import { accessSync, constants, statSync as statSync3 } from "fs";
import { delimiter } from "path";
function isFile2(p) {
  try {
    return statSync3(p).isFile();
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
function proxyName(found) {
  if (found.onPath)
    return "claude-code-proxy";
  return /[ \t\n\v\f\r]/.test(found.path) ? `"${found.path}"` : found.path;
}
// src/lib/dirs.ts
import { lstatSync, readdirSync as readdirSync2, readFileSync as readFileSync3, realpathSync, statSync as statSync4 } from "fs";
import { resolve } from "path";
import { spawnSync } from "child_process";
function isDir(p) {
  try {
    return statSync4(p).isDirectory();
  } catch {
    return false;
  }
}
function fwd(p) {
  return process.platform === "win32" ? p.replaceAll("\\", "/") : p;
}
function absDir(dir, env = process.env) {
  const pwd = env["PWD"];
  const cwd = pwd && isDir(pwd) ? pwd : process.cwd();
  const abs = fwd(resolve(cwd, dir));
  return isDir(abs) ? abs : null;
}
function physDir(dir, env = process.env) {
  const abs = absDir(dir, env);
  if (abs === null)
    return null;
  try {
    return fwd(realpathSync.native(abs).replace(/^\\\\\?\\/, ""));
  } catch {
    return null;
  }
}
function shown(dir) {
  return process.platform === "win32" ? dir.replaceAll("\\", "/") : dir;
}
function driveForm(path, platform = process.platform) {
  const m = platform === "win32" ? /^\/([A-Za-z])\/(.*)$/s.exec(path) : null;
  return m ? `${m[1].toUpperCase()}:/${m[2]}` : path;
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
  return sumOf([["", dir]], true);
}
function kitSum(root) {
  return sumOf([["share/", `${root}/share`], ["bootstrap/", `${root}/bootstrap`], ["dist/", `${root}/dist`]], false);
}
function sumOf(dirs, plain) {
  const files = [];
  const walk = (base, dir, rel) => {
    for (const e of readdirSync2(`${dir}/${rel}`, { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory())
        walk(base, dir, r);
      else if (e.isFile() && !e.name.startsWith("."))
        files.push([plain ? r : `${base}${r.slice(2)}`, `${dir}/${r}`]);
    }
  };
  try {
    dirs.forEach(([base, dir], i) => {
      try {
        walk(base, dir, ".");
      } catch (e) {
        if (plain || i === 0 || e.code !== "ENOENT")
          throw e;
      }
    });
    const cmp = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
    files.sort((x, y) => cmp(x[0], y[0]));
    const parts = [];
    for (const [name, path] of files) {
      const [crc, size] = cksum(readFileSync3(path));
      parts.push(Buffer.from(`${name} ${crc} ${size}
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
function gitRefused(dir, env) {
  let err = "";
  if (isDir(dir)) {
    const r = spawnSync("git", ["rev-parse", "--git-dir"], { cwd: dir, encoding: "utf8", env: gitEnv(env) });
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
    statSync4(p);
    return true;
  } catch {
    return false;
  }
}
// src/lib/bounded.ts
import { spawn, spawnSync as spawnSync2 } from "child_process";

// src/lib/winexec.ts
import { closeSync, existsSync, openSync, readSync } from "fs";
import { dirname, join } from "path";
function startsWithShebang(file) {
  try {
    const fd = openSync(file, "r");
    try {
      const b = Buffer.alloc(2);
      return readSync(fd, b, 0, 2, 0) === 2 && b[0] === 35 && b[1] === 33;
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
}
function q(w) {
  return `'${w.replaceAll("'", `'\\''`)}'`;
}
function fwd2(p) {
  return p.replaceAll("\\", "/");
}
function gitBash(env) {
  const git = onPath("git", env);
  if (git !== "") {
    const b = join(dirname(git), "..", "bin", "bash.exe");
    if (existsSync(b))
      return b;
  }
  return onPath("bash", env);
}
function logged(cmd, args, log, env = process.env) {
  if (process.platform !== "win32")
    return null;
  const file = /[\\/]/.test(cmd) ? cmd : onPath(cmd, env);
  const bash = gitBash(env);
  if (file === "" || bash === "")
    return null;
  return { cmd: bash, args: ["-c", `exec ${[fwd2(file), ...args].map(q).join(" ")} >>${q(fwd2(log))} 2>&1`] };
}
function launchable(cmd, args, env = process.env) {
  if (process.platform !== "win32")
    return { cmd, args };
  const file = /[\\/]/.test(cmd) ? cmd : onPath(cmd, env);
  if (file === "" || /\.(exe|com)$/i.test(file) || !startsWithShebang(file))
    return { cmd, args };
  const bash = gitBash(env);
  return bash === "" ? { cmd: file, args } : { cmd: bash, args: ["-c", `exec ${[fwd2(file), ...args].map(q).join(" ")}`] };
}

// src/lib/bounded.ts
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function boundedStop(pid, exited, group) {
  const target = group ? -pid : pid;
  const send = (sig) => {
    if (process.platform === "win32") {
      spawnSync2("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      return;
    }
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
  const l = launchable(cmd, args, env);
  let child;
  let done = false;
  let ending = false;
  const onSignal = (status) => async () => {
    ending = true;
    if (child?.pid !== undefined)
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
  const unhandle = () => {
    for (const [sig, h] of handlers)
      process.off(sig, h);
  };
  try {
    child = spawn(l.cmd, l.args, { detached: group, stdio: ["ignore", "pipe", "pipe"], env });
  } catch (e) {
    unhandle();
    throw e;
  }
  const chunks = [];
  const errChunks = [];
  child.stdout.on("data", (c) => chunks.push(c));
  child.stderr.on("data", (c) => errChunks.push(c));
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
  const timer = sleep(secs * 1000).then(() => "timeout");
  const winner = await Promise.race([closed.then(() => "closed"), timer]);
  if (ending)
    await new Promise(() => {});
  unhandle();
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
// src/lib/proxy.ts
import { spawn as spawn2, spawnSync as spawnSync3 } from "child_process";
import { chmodSync, closeSync as closeSync2, mkdirSync, openSync as openSync2, statSync as statSync5, truncateSync } from "fs";
import { request } from "http";
var ACK_PROXY_UNIT = "claude-code-proxy.service";
var sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
function hasUserService(env = process.env) {
  const uname = env["ACK_UNAME"] || { linux: "Linux", darwin: "Darwin", win32: "Windows_NT" }[process.platform];
  return uname === "Linux" && onPath("systemctl", env) !== "";
}
function proxyUnitFile(env = process.env) {
  return `${homeOf(env)}/.config/systemd/user/${ACK_PROXY_UNIT}`;
}
function proxyReachable(port) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (r) => {
      if (!settled) {
        settled = true;
        resolve(r);
      }
    };
    const req = request({ host: "127.0.0.1", port: Number(port), path: "/healthz", method: "GET", agent: false, timeout: 2000 }, (res) => {
      const parts = [];
      let size = 0;
      res.on("data", (c) => {
        size += c.length;
        if (size > 1024) {
          finish("taken");
          req.destroy();
          return;
        }
        parts.push(c);
      });
      res.on("end", () => finish(Buffer.concat(parts).toString("utf8").replace(/\s/g, "") === '{"ok":true}' ? "up" : "taken"));
      res.on("error", () => finish("down"));
    });
    req.on("timeout", () => {
      req.destroy();
      finish("down");
    });
    req.on("error", () => finish("down"));
    req.end();
  });
}
async function proxyEnsure(port, io, env = process.env, provider = "openai") {
  if (port === "") {
    io.err("ack: the provider has no PROXY_PORT, so the proxy cannot be started.");
    io.err("ack: set PROXY_PORT=... in its definition.");
    return 5;
  }
  if (!validPort(port)) {
    io.err(`ack: PROXY_PORT '${port}' is not a port number from 1 to 65535, so the proxy cannot be started.`);
    io.err("ack: set PROXY_PORT to a number in its definition (ack-wrappers set <provider> PROXY_PORT=18765).");
    return 5;
  }
  const taken = () => {
    io.err(`ack: another program answers on port ${port}, not claude-code-proxy, so the proxy cannot start there.`);
    io.err(`ack: pick a free port with: ack-wrappers set ${provider} PROXY_PORT=<port>`);
    return 5;
  };
  const first = await proxyReachable(port);
  if (first === "up")
    return 0;
  if (first === "taken")
    return taken();
  const { stateDir } = ackPaths(env);
  if (hasUserService(env) && exists2(proxyUnitFile(env))) {
    const r = (() => {
      const sc = launchable("systemctl", ["--user", "start", ACK_PROXY_UNIT], env);
      return spawnSync3(sc.cmd, sc.args, { stdio: "ignore", env });
    })();
    if (r.status === 0) {
      if (await proxyWait(port) === "up")
        return 0;
      io.err(`ack: the proxy service was started but nothing answers on port ${port}.`);
      io.err(`ack: check it with: systemctl --user status ${ACK_PROXY_UNIT}`);
      return 5;
    }
    io.err(`ack: systemctl --user could not start ${ACK_PROXY_UNIT} (no user service manager session?); starting the proxy directly.`);
  }
  const found = findProxy(env);
  if (found === null) {
    io.err("ack: claude-code-proxy is not installed.");
    io.err("ack: install it (see the OpenAI proxy reference of /agent-machine), then try again.");
    return 5;
  }
  const log = `${stateDir}/proxy.log`;
  try {
    mkdirSync(stateDir, { recursive: true, mode: 448 });
    if (exists2(log)) {
      chmodSync(log, 384);
      if (statSync5(log).size > 1048576)
        truncateSync(log, 0);
    }
  } catch {
    return 5;
  }
  const childEnv = { ...env };
  delete childEnv["ANTHROPIC_API_KEY"];
  delete childEnv["ANTHROPIC_AUTH_TOKEN"];
  const fd = openSync2(log, "a", 384);
  let gone = false;
  const serve = ["serve", "--no-monitor", "--port", port];
  const viaBash = logged(found.path, serve, log, env);
  const l = viaBash ?? launchable(found.path, serve, env);
  const child = spawn2(l.cmd, l.args, {
    detached: true,
    stdio: viaBash === null ? ["ignore", fd, fd] : "ignore",
    env: childEnv
  });
  closeSync2(fd);
  child.on("exit", () => gone = true);
  child.on("error", () => gone = true);
  child.unref();
  if (await proxyWait(port, () => gone) === "up")
    return 0;
  const auth = await runBounded(20, found.path, ["codex", "auth", "status"], env);
  if (auth.code === 124) {
    io.err("ack: the proxy was started but 'claude-code-proxy codex auth status' timed out after 20 s.");
    io.err(`ack: read the log at ${log}.`);
    return 5;
  }
  if (auth.code !== 0) {
    io.err(`ack: The proxy is not signed in. Run: ${proxyName(found)} codex auth login`);
    return 5;
  }
  io.err(`ack: the proxy was started but nothing answers on port ${port}.`);
  io.err(`ack: read the log at ${log}.`);
  return 5;
}
async function proxyWait(port, gone) {
  for (let i = 0;i < 10; i++) {
    const r = await proxyReachable(port);
    if (r === "up")
      return r;
    if (gone?.())
      return proxyReachable(port);
    await sleep2(500);
  }
  return proxyReachable(port);
}
function exists2(p) {
  try {
    statSync5(p);
    return true;
  } catch {
    return false;
  }
}
// src/cmd/feedback.ts
import { spawnSync as spawnSync5 } from "child_process";
import { closeSync as closeSync4, fchmodSync, existsSync as existsSync5, openSync as openSync4, readdirSync as readdirSync4, readFileSync as readFileSync8, realpathSync as realpathSync4, statSync as statSync10, writeSync as writeSync3 } from "fs";
import { isIPv6 } from "net";
import * as os from "os";
import { basename as basename2, join as join7 } from "path";

// src/cmd/doctor.ts
import { spawnSync as spawnSync4 } from "child_process";
import { accessSync as accessSync2, constants as constants2, readFileSync as readFileSync6, realpathSync as realpathSync2, statSync as statSync8 } from "fs";
import { join as join5 } from "path";

// src/cmd/sysio.ts
import { writeSync } from "fs";
function put(fd, text) {
  let buf = Buffer.from(text);
  while (buf.length > 0) {
    try {
      buf = buf.subarray(writeSync(fd, buf));
    } catch (e) {
      if (e.code === "EAGAIN")
        continue;
      if (e.code === "EPIPE")
        return;
      throw e;
    }
  }
}
var stdio = {
  out: (text) => put(1, text),
  err: (text) => put(2, text)
};

// src/cmd/upgrade.ts
import { existsSync as existsSync4, mkdirSync as mkdirSync3, readFileSync as readFileSync5, readlinkSync, renameSync, rmSync as rmSync2, statSync as statSync7, utimesSync, writeFileSync as writeFileSync2 } from "fs";
import { basename, dirname as dirname3, join as join4, resolve as resolve2 } from "path";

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
import { appendFileSync, existsSync as existsSync2, mkdirSync as mkdirSync2, readFileSync as readFileSync4, rmSync, statSync as statSync6, writeFileSync } from "fs";
import { homedir as homedir3, userInfo } from "os";
import { dirname as dirname2, join as join2 } from "path";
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
  if (statSync6(path).size <= max)
    return;
  const buf = readFileSync4(path);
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
      mkdirSync2(dirname2(path), { recursive: true });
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
    mkdirSync2(dirname2(log), { recursive: true });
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

// src/cmd/console-io.ts
import { existsSync as existsSync3, writeSync as writeSync2 } from "fs";
import { join as join3 } from "path";
function shareOf(root) {
  return existsSync3(join3(root, "share", "providers")) ? join3(root, "share") : root;
}
function writeAll(fd, text) {
  const buf = Buffer.from(text, "utf8");
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync2(fd, buf, off, buf.length - off);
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
  return g !== undefined && g !== "" ? g : join4(home, ".getty");
}
var copyDirOf = (gettyHome) => join4(gettyHome, "ack-upgrade");
var logPathOf = (gettyHome) => join4(gettyHome, "logs", "upgrade.log");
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
    return lastRun(readFileSync5(logPath, "utf8"));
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
  const files = schedulePlan({ platform: corePlatform(o.platform), command: [], home: o.home }).files.map((f) => join4(o.home, f.path));
  if (files.some((f) => existsSync4(f))) {
    let time = "-";
    let since = null;
    for (const f of files) {
      try {
        const t = fileTime(method, readFileSync5(f, "utf8"));
        if (t !== "-")
          time = t;
      } catch {}
      try {
        since = Math.max(since ?? 0, statSync7(f).mtimeMs);
      } catch {}
    }
    return { state: "yes", method, time, reason: "", since };
  }
  const why = o.probe ? await noMethod(o.platform, o.run) : null;
  return why === null ? { state: "no", method, time: "-", reason: "" } : { state: "no-method", method, time: "-", reason: why };
}
function doctorLine(s, last, now) {
  const parts = [];
  let warn = false;
  if (s.state === "yes")
    parts.push(`daily at ${s.time} (${s.method})`);
  else
    parts.push("no daily update is scheduled; set it up with: ack-machine upgrade --schedule");
  if (last.status === "none") {
    const since = s.state === "yes" ? s.since ?? null : null;
    if (since !== null && now.getTime() - since > 2 * DAY_MS) {
      warn = true;
      parts.push("no run yet, set up more than 48 hours ago; check it with: ack-machine upgrade --status");
    } else
      parts.push("no run yet");
  } else if (last.status === "ok")
    parts.push(`last run ${last.date} ok`);
  else {
    warn = true;
    parts.push(`last run ${last.date} ${last.status === "warn" ? "ended with warnings" : "FAILED"}: ${last.detail}`);
  }
  const at = Date.parse(last.date);
  if (s.state === "yes" && last.status !== "none" && !Number.isNaN(at) && now.getTime() - at > 2 * DAY_MS) {
    warn = true;
    parts.push("that is more than 48 hours ago; check it with: ack-machine upgrade --status");
  }
  if (s.state !== "yes")
    return { status: "info", detail: parts.join("; ") };
  return { status: warn ? "warn" : "ok", detail: parts.join("; ") };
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
      const target = join4(dest, rel);
      mkdirSync3(dirname3(target), { recursive: true });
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
      files.push([rel, readFileSync5(join4(root, rel))]);
    } catch {
      return { missing: rel };
    }
  }
  return { files };
}
function linkTarget(path) {
  try {
    return resolve2(dirname3(path), readlinkSync(path));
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
    return this.platform === "win32" ? existsSync4(p.replaceAll("\\", "/")) : existsSync4(p);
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
      script: join4(this.copyDir, "dist", "upgrade.js"),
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
      const path = join4(this.home, f.path);
      if (!existsSync4(path))
        return { path, was: null };
      try {
        return { path, was: { bytes: readFileSync5(path), mtime: statSync7(path).mtime } };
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
          if (!existsSync4(path) || !readFileSync5(path).equals(was.bytes))
            writeFileSync2(path, was.bytes);
          utimesSync(path, was.mtime, was.mtime);
          back.push(path);
        } catch {
          lost.push(path);
        }
        continue;
      }
      const link = join4(dirname3(path), "timers.target.wants", basename(path));
      for (const p of linkTarget(link) === path ? [path, link] : [path]) {
        try {
          if (existsSync4(p) || linkTarget(p) !== null)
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
    const own = resolve2(this.ctx.root) === resolve2(dest);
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
      code = await through(this.ctx.io, () => cli(argv, this.run, { ...this.cliOpts(), script: join4(dest, "dist", "upgrade.js"), exists: (p) => this.exists(p) }));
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
      present = schedulePlan({ platform: corePlatform(this.platform), command: [], home: this.home }).files.some((f) => existsSync4(join4(this.home, f.path)));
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
    const had = existsSync4(dest);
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
    if (!existsSync4(dest))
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

// src/cmd/doctor.ts
var NOASK = "could not ask claude";
var AGAIN = "; run the check again";
var USAGE = "ack-doctor [--setup]";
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
function rowsHere(text, cwd, env) {
  const j = jsonOf(text);
  if (!Array.isArray(j))
    return null;
  const key = (p) => {
    const d = (physDir(p, env) ?? p).replace(/\/$/, "");
    return process.platform === "darwin" || process.platform === "win32" ? d.toLowerCase() : d;
  };
  const here = `${key(cwd)}/`;
  const out = new Map;
  for (const e of j) {
    if (e === null || typeof e !== "object" || typeof e["id"] !== "string")
      continue;
    const p = e["projectPath"];
    const scope = String(e["scope"]);
    const row = `${e["id"]} ${scope}`;
    if (typeof p !== "string" || e["projectEnabled"] === true || here.startsWith(`${key(p)}/`))
      out.set(row, scope);
    else if (e["enabled"] === true && !out.has(row))
      out.set(row, "user");
  }
  return out;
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
function jsonOf(text) {
  const t = text.replaceAll("\r", "");
  for (const cand of [t, t.slice(Math.max(0, t.search(/[[{]/)))]) {
    try {
      return JSON.parse(cand);
    } catch {}
  }
  return null;
}
function parseCodexPlugins(text) {
  const j = jsonOf(text);
  if (j === null || typeof j !== "object" || !Array.isArray(j.installed))
    return null;
  const out = [];
  for (const e of j.installed) {
    if (e === null || typeof e !== "object")
      continue;
    const id = typeof e["name"] === "string" ? e["name"] : typeof e["pluginId"] === "string" ? e["pluginId"].split("@")[0] : "";
    if (id !== "")
      out.push({ name: id, enabled: e["enabled"] === true });
  }
  return out;
}
function parseHermesPlugins(text) {
  const j = jsonOf(text);
  if (!Array.isArray(j))
    return null;
  const out = [];
  for (const e of j) {
    if (e === null || typeof e !== "object" || typeof e["name"] !== "string")
      continue;
    out.push({ name: e["name"].split("/").pop(), enabled: e["status"] === "enabled" });
  }
  return out;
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
    if (!statSync8(p).isFile())
      return false;
    accessSync2(p, constants2.R_OK);
    return true;
  } catch {
    return false;
  }
}
function runText(cmd, args, env) {
  const l = launchable(cmd, args, env);
  const r = spawnSync4(l.cmd, l.args, { env, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  return { ok: r.status === 0 && !r.error, out: (r.stdout ?? "").replace(/\n+$/, "") };
}
async function doctor(env, io, opts) {
  let setup = false;
  for (const a of opts.args ?? []) {
    if (a === "--setup")
      setup = true;
    else {
      io.err(`ack-doctor: ${a.startsWith("-") ? "unknown option" : "unexpected argument"} '${a}'.
ack-doctor: usage: ${USAGE} (see the header of bin/ack-doctor).
`);
      return 2;
    }
  }
  const share = join5(opts.root, "share");
  const bounded = opts.bounded ?? runBounded;
  try {
    if (!statSync8(share).isDirectory())
      throw new Error;
  } catch {
    io.err(`ack-doctor: cannot find the share directory next to bin/.
ack-doctor: reinstall agent-construction-kit.
`);
    return 2;
  }
  const wrappers = join5(opts.root, "bin", "ack-wrappers");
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
  const wd = spawnSync4("bash", [wrappers, "dir"], { env, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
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
  } else if (runText(gitbin, ["rev-parse", "--is-inside-work-tree"], gitEnv(env)).out === "true") {
    let remotes = "";
    for (let line of runText(gitbin, ["remote", "-v"], gitEnv(env)).out.split(`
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
    if (markets.split(" ").includes("getty"))
      emit("marketplace:getty", "ok", "marketplace getty is configured", true);
    else
      emit("marketplace:getty", "missing", "marketplace getty is not configured; run: claude plugin marketplace add https://github.com/Getty/marketplace.git", true);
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
  if (claude === "") {
    emit("plugin:superpowers", "info", "claude is not installed, so superpowers is not checked for it");
  } else if (!askedP) {
    emit("plugin:superpowers", "warn", `${NOASK}, so this required line is not counted as missing${AGAIN}`);
  } else {
    const narrow = (e) => e.scope === "project" || e.scope === "local";
    let mine = entries.filter((e) => e.id.startsWith("superpowers@"));
    let here = null;
    if (mine.some(narrow)) {
      const j = await bounded(15, claude, ["plugin", "list", "--json"], env);
      if (j.code === 0)
        here = rowsHere(j.out, process.cwd(), env);
      if (here !== null) {
        mine = mine.flatMap((e) => {
          const scope = narrow(e) ? here.get(`${e.id} ${e.scope}`) : e.scope;
          return scope === undefined ? [] : [{ ...e, scope }];
        });
      }
    }
    const s = pluginState(mine, "superpowers");
    const on = [...new Set(mine.filter((e) => e.status === "enabled").map((e) => e.id))];
    const needs = "and /agent-setup needs it to build a team and to brainstorm.";
    const install = "claude plugin install superpowers@claude-plugins-official";
    const add = "claude plugin marketplace add https://github.com/anthropics/claude-plugins-official.git";
    if (on.length > 1) {
      const rank = (sc) => sc === "local" ? 0 : sc === "project" ? 1 : 2;
      const widest = (id) => Math.max(...mine.filter((e) => e.id === id && e.status === "enabled").map((e) => rank(e.scope)));
      const top = Math.max(...on.map(widest));
      const wide = on.filter((id) => widest(id) === top);
      const keep = wide.includes("superpowers@claude-plugins-official") ? "superpowers@claude-plugins-official" : wide[0];
      const drop = on.filter((id) => id !== keep);
      const scoped = on.some((id) => widest(id) !== top);
      const cmds = drop.flatMap((id) => {
        const scopes = [...new Set(mine.filter((e) => e.id === id && e.status === "enabled").map((e) => e.scope))];
        if (!scoped && scopes.length === 1)
          return [`claude plugin disable ${id}`];
        return scopes.map((sc) => `claude plugin disable ${id}${["user", "project", "local"].includes(sc) ? ` --scope ${sc}` : ""}`);
      });
      const as = `${on.slice(0, -1).join(", ")} and ${on[on.length - 1]}`;
      emit("plugin:superpowers", "warn", `superpowers is enabled from ${on.length} marketplaces at once, as ${as}. Keep one and disable the ${drop.length > 1 ? "others" : "other"}; run: ${cmds.join(", then ")}`);
    } else if (s.state === "enabled") {
      emit("plugin:superpowers", "ok", `superpowers is installed and enabled${s.scope !== "project" ? "" : here !== null ? ", but only in this project's scope" : ", but only in a project scope (this project's or another's)"}`);
    } else if (s.state === "disabled") {
      emit("plugin:superpowers", "warn", `superpowers is installed but disabled, ${needs} To enable it, run: claude plugin enable ${mine[0].id}`);
    } else if (!askedM) {
      emit("plugin:superpowers", "missing", `superpowers is not installed, ${needs} If the marketplace claude-plugins-official is missing, first run ${add}, then run: ${install}`, true);
    } else if (markets.split(" ").includes("claude-plugins-official")) {
      emit("plugin:superpowers", "missing", `superpowers is not installed, ${needs} To install it, run: ${install}`, true);
    } else {
      emit("plugin:superpowers", "missing", `superpowers is not installed, ${needs} Add its marketplace with ${add}, then run: ${install}`, true);
    }
  }
  const others = [
    {
      id: "codex",
      bin: "codex",
      args: ["plugin", "list", "--json"],
      parse: parseCodexPlugins,
      install: "codex plugin add superpowers@openai-curated-remote (or search superpowers in /plugins)",
      enable: "enable superpowers in /plugins"
    },
    {
      id: "hermes",
      bin: "hermes",
      args: ["plugins", "list", "--json"],
      parse: parseHermesPlugins,
      install: "hermes plugins install obra/superpowers --enable",
      enable: "hermes plugins enable superpowers"
    }
  ];
  for (const h of setup ? [] : others) {
    const name = `plugin:superpowers:${h.id}`;
    const b = onPath(h.bin, env);
    if (b === "") {
      emit(name, "info", `${h.bin} is not installed, so superpowers is not checked for it`);
      continue;
    }
    const r = await bounded(15, b, h.args, env);
    const list = r.code === 0 ? h.parse(r.out) : null;
    if (list === null) {
      emit(name, "warn", `${NOASK.replace("claude", h.bin)}${AGAIN}`);
      continue;
    }
    const mine = list.filter((e) => e.name === "superpowers");
    if (mine.some((e) => e.enabled))
      emit(name, "ok", "superpowers is installed and enabled");
    else if (mine.length > 0)
      emit(name, "warn", `superpowers is installed but not enabled; run: ${h.enable}`);
    else
      emit(name, "warn", `superpowers is not installed; without it the brainstorming runs much worse in ${h.id}; run: ${h.install}`);
  }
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
    emit("tool:claude-code-proxy", "ok", proxy.onPath ? shown(proxy.path) : `${shown(proxy.path)} (not on PATH)`);
  else
    emit("tool:claude-code-proxy", "info", "not installed (optional)");
  toolLine("uvx", "needed only for the MiniMax MCP server", "info");
  const data = paths.dataDir;
  if (isReadable(`${data}/VERSION`)) {
    let have = "";
    if (isReadable(`${data}/.ack-sum`))
      have = firstLine(readFileSync6(`${data}/.ack-sum`, "utf8"));
    const same = (() => {
      try {
        return realpathSync2(data) === realpathSync2(share);
      } catch {
        return false;
      }
    })();
    if (same)
      emit("kit-data", "ok", `the plugin's own files in ${data}`);
    else if (kitSum(opts.root) === have && have !== "")
      emit("kit-data", "ok", `up to date in ${data}`);
    else
      emit("kit-data", "warn", `the starters' copy in ${data} is older than the plugin; the setup can refresh it`);
  } else {
    emit("kit-data", "info", `not installed in ${data}; ack-wrappers install creates it`);
  }
  const wl = spawnSync4("bash", [wrappers, "list"], { env, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  if (wl.status === 0 && !wl.error) {
    for (const line of (wl.stdout ?? "").replace(/\n+$/, "").split(`
`)) {
      const [n, st, perm, path] = readTabs(line, 5);
      const p = (path ?? "").replaceAll("\r", "");
      if (st === "installed")
        emit(`wrapper:${n}`, "ok", `${p} (permissions ${perm})`);
      else if (st === "foreign")
        emit(`wrapper:${n}`, "info", `${p} (not made by this kit)`);
      else if (st === "setup")
        emit(`wrapper:${n}`, "warn", `${p} (the starter from the setup guide; ack-wrappers install replaces it)`);
    }
  } else {
    emit("wrapper:list", "warn", "could not ask ack-wrappers; check that bin/ack-wrappers is intact");
  }
  const platform = opts.platform ?? process.platform;
  const home = upgradeHome(env, platform);
  const ask = async (cmd, args) => {
    const b = await bounded(15, cmd, args, env);
    return { code: b.code, out: b.out };
  };
  const sched = await scheduleState({ platform, home, run: ask, probe: false });
  const up = doctorLine(sched, readLastRun(logPathOf(gettyHomeOf(env, home))), opts.now ?? new Date);
  emit("upgrade", up.status, up.detail);
  return rc;
}
function runDoctor(root, args) {
  return doctor(process.env, stdio, { root, args });
}

// src/cmd/signals.ts
import { closeSync as closeSync3, constants as constants3, fstatSync, lstatSync as lstatSync2, openSync as openSync3, readdirSync as readdirSync3, readlinkSync as readlinkSync2, readSync as readSync2, realpathSync as realpathSync3, statfsSync, statSync as statSync9 } from "fs";
import { availableParallelism, totalmem } from "os";
import { delimiter as delimiter2, join as join6 } from "path";

// src/cmd/signals-catalog.ts
import { readFileSync as readFileSync7 } from "fs";
var KINDS = ["tool", "language", "host", "service", "editor", "shell", "cloud", "vcs", "ai-agent"];
var SENSITIVITIES = ["plain", "sensitive", "secret"];
var SOURCES = ["ssh-hosts", "git-remotes", "project-names", "history", "registry-keys", "env-names", "ollama"];

class CatalogError extends Error {
}
var ENTRY_KEYS = new Set(["paths", "windows", "kind", "tag", "means", "sensitivity", "read", "registry", "cli", "only", "except"]);
var MARKER_KEYS = new Set(["file", "kind", "tag", "means"]);
function obj(v, where) {
  if (typeof v !== "object" || v === null || Array.isArray(v))
    throw new CatalogError(`${where} is not a mapping`);
  return v;
}
function str(o, key, where) {
  const v = o[key];
  if (typeof v !== "string" || v.trim() === "")
    throw new CatalogError(`${where}: '${key}' is missing or not text`);
  return v;
}
function oneOf(v, list, what, where) {
  if (!list.includes(v))
    throw new CatalogError(`${where}: unknown ${what} '${v}'`);
  return v;
}
function means(v, where) {
  if (/[\t\n\r]/.test(v) || !v.endsWith(".") || v.length > 160)
    throw new CatalogError(`${where}: 'means' must be one sentence of at most 160 characters ending in a full stop`);
  return v;
}
function checkPath(p, where) {
  if (typeof p !== "string" || p === "")
    throw new CatalogError(`${where}: a path is empty or not text`);
  if (p.startsWith("/") || p.endsWith("/") || p.includes("\\") || /[\t\n\r]/.test(p) || /^[A-Za-z]:/.test(p) || p.startsWith("~")) {
    throw new CatalogError(`${where}: path '${p}' must be relative to the home folder, with forward slashes`);
  }
  for (const part of p.split("/")) {
    if (part === "" || part === "." || part === ".." || part.includes("**"))
      throw new CatalogError(`${where}: path '${p}' has a part that is not allowed`);
  }
  return p;
}
function pathList(v, key, where) {
  if (v === undefined)
    return [];
  if (!Array.isArray(v))
    throw new CatalogError(`${where}: '${key}' is not a list`);
  return v.map((p) => checkPath(p, where));
}
function checkDuplicateKeys(text) {
  const open = [];
  text.split(`
`).forEach((raw, i) => {
    const line = raw.replace(/\r$/, "");
    if (/^\s*(#|$)/.test(line))
      return;
    const m = /^( *)((?:- +)*)(?:([A-Za-z_][\w.-]*|"[^"]*"|'[^']*') *:(?: |$))?/.exec(line);
    if (!m)
      return;
    const body = line.slice(m[0].length).trimStart();
    const after = m[3] ? body : line.slice(m[1].length + m[2].length);
    if (/^\{/.test(after.trimStart()) || /^\?(\s|$)/.test(after.trimStart()) || /^<<\s*:/.test(after.trimStart()) || /^[&*][^\s]/.test(after.trimStart())) {
      throw new CatalogError(`line ${i + 1}: a flow mapping, a complex key, a merge key, an anchor or an alias is not allowed in the catalog`);
    }
    const indent = m[1].length + m[2].length;
    while (open.length && open[open.length - 1].indent >= (m[2] ? indent : indent + 1))
      open.pop();
    let key = m[3];
    if (!key)
      return;
    if (key.startsWith('"') || key.startsWith("'")) {
      key = key.slice(1, -1);
      if (!/^[A-Za-z_][\w.-]*$/.test(key))
        throw new CatalogError(`line ${i + 1}: a quoted key must spell a plain key`);
    }
    let top = open[open.length - 1];
    if (!top || top.indent !== indent) {
      top = { indent, keys: new Set };
      open.push(top);
    }
    if (top.keys.has(key))
      throw new CatalogError(`line ${i + 1}: the key ${key} stands twice in one entry`);
    top.keys.add(key);
  });
}
function parseCatalog(text) {
  checkDuplicateKeys(text);
  let doc;
  try {
    doc = Bun.YAML.parse(text);
  } catch (e) {
    throw new CatalogError(`not valid YAML (${e.message.split(`
`)[0]})`);
  }
  const top = obj(doc, "the catalog");
  for (const k of Object.keys(top))
    if (k !== "signals" && k !== "projects")
      throw new CatalogError(`unknown top-level key '${k}'`);
  const sigs = top["signals"];
  const projs = top["projects"];
  if (!Array.isArray(sigs) || !Array.isArray(projs))
    throw new CatalogError("'signals' and 'projects' must both be lists");
  const entries = [];
  const seen = new Map;
  sigs.forEach((raw, i) => {
    const where = `signals[${i}]`;
    const o = obj(raw, where);
    for (const k of Object.keys(o))
      if (!ENTRY_KEYS.has(k))
        throw new CatalogError(`${where}: unknown key '${k}'`);
    const paths = pathList(o["paths"], "paths", where);
    const windows = pathList(o["windows"], "windows", where);
    if (paths.length + windows.length === 0)
      throw new CatalogError(`${where}: no path`);
    const kind = oneOf(str(o, "kind", where), KINDS, "kind", where);
    const sensitivity = oneOf(str(o, "sensitivity", where), SENSITIVITIES, "sensitivity", where);
    const tag = str(o, "tag", where);
    if (tag !== tag.toLowerCase())
      throw new CatalogError(`${where}: 'tag' must be lower case`);
    const entry = { paths, windows, kind, tag, means: means(str(o, "means", where), where), sensitivity };
    if (o["read"] !== undefined) {
      entry.read = oneOf(str(o, "read", where), SOURCES, "source", where);
      if (sensitivity === "secret")
        throw new CatalogError(`${where}: a secret entry has no read source`);
    }
    if (o["registry"] !== undefined) {
      const reg = str(o, "registry", where);
      if (!/^[a-z0-9][a-z0-9.-]*$/.test(reg))
        throw new CatalogError(`${where}: 'registry' is a lower case name`);
      entry.registry = reg;
    }
    if (o["cli"] !== undefined) {
      const cli = str(o, "cli", where);
      if (!/^[a-z0-9][a-z0-9.-]*$/.test(cli))
        throw new CatalogError(`${where}: 'cli' is a lower case name`);
      entry.cli = cli;
    }
    if (o["only"] !== undefined) {
      if (o["only"] !== "dir")
        throw new CatalogError(`${where}: 'only' can only be 'dir'`);
      entry.only = "dir";
    }
    if (o["except"] !== undefined) {
      const ex = o["except"];
      if (!Array.isArray(ex) || ex.some((x) => typeof x !== "string" || x === "" || x.includes("/")))
        throw new CatalogError(`${where}: 'except' is a list of names`);
      entry.except = ex;
    }
    if (tag.includes("{") && tag !== "{name}")
      throw new CatalogError(`${where}: only {name} may stand in a tag`);
    for (const [group, list] of [["paths", paths], ["windows", windows]]) {
      for (const p of list) {
        if (tag === "{name}" && !p.includes("*"))
          throw new CatalogError(`${where}: {name} needs a path with *`);
        const key = `${group}:${p}`;
        const prior = seen.get(key);
        if (prior)
          throw new CatalogError(`${where}: path '${p}' is already in ${prior}`);
        seen.set(key, where);
      }
    }
    entries.push(entry);
  });
  const markers = [];
  const files = new Set;
  projs.forEach((raw, i) => {
    const where = `projects[${i}]`;
    const o = obj(raw, where);
    for (const k of Object.keys(o))
      if (!MARKER_KEYS.has(k))
        throw new CatalogError(`${where}: unknown key '${k}'`);
    const file = str(o, "file", where);
    if (file.includes("/") || file.includes("\\") || file === ".." || file === ".")
      throw new CatalogError(`${where}: 'file' is a name, not a path`);
    if (files.has(file))
      throw new CatalogError(`${where}: '${file}' is listed twice`);
    files.add(file);
    markers.push({ file, kind: oneOf(str(o, "kind", where), KINDS, "kind", where), tag: str(o, "tag", where), means: means(str(o, "means", where), where) });
  });
  return { entries, markers };
}
function loadCatalog(file) {
  let text;
  try {
    text = readFileSync7(file, "utf8");
  } catch {
    throw new CatalogError(`cannot read ${file}`);
  }
  return parseCatalog(text);
}

// src/cmd/signals.ts
var PROFILE_KEYS = {
  language: "languages",
  tool: "tools",
  host: "hosts",
  service: "services",
  editor: "editors",
  shell: "shells",
  cloud: "clouds",
  vcs: "vcs",
  "ai-agent": "agents"
};
var WHAT = {
  history: "the command names (the first word of each line, never an argument) with how often each was used",
  "ssh-hosts": "the Host names, never a key, a user or a path",
  "git-remotes": "the host names of the git remotes, never a path or a credential",
  "project-names": "the project names from the project files",
  "registry-keys": "the registry host names of the logins in .npmrc, .docker/config.json and gh/hosts.yml, never a token, user or password",
  ollama: "the names of the local models Ollama lists at http://127.0.0.1:11434/api/tags (this machine only, no proxy, nothing else)",
  "env-names": "which provider key variables (names such as ZAI_API_KEY, never a value) are set in the environment or the shell start files"
};
var PROVIDER_VARS = {
  ANTHROPIC_API_KEY: null,
  OPENAI_API_KEY: null,
  ZAI_API_KEY: "zai",
  OPENROUTER_API_KEY: "openrouter",
  GEMINI_API_KEY: null,
  GOOGLE_API_KEY: null,
  MISTRAL_API_KEY: null,
  GROQ_API_KEY: null,
  XAI_API_KEY: null,
  TOGETHER_API_KEY: null,
  COHERE_API_KEY: null,
  DEEPSEEK_API_KEY: "deepseek",
  FIREWORKS_API_KEY: "fireworks",
  HF_TOKEN: "huggingface",
  MOONSHOT_API_KEY: "kimi",
  MINIMAX_API_KEY: "minimax",
  NOVITA_API_KEY: "novita",
  DASHSCOPE_API_KEY: "qwen",
  SYNTHETIC_API_KEY: "synthetic",
  OLLAMA_CLOUD_API_KEY: "ollama"
};
var PUBLIC_FORGES = new Set(["github.com", "gitlab.com", "bitbucket.org", "codeberg.org", "git.sr.ht", "sourcehut.org", "dev.azure.com", "ssh.dev.azure.com", "gitea.com"]);
var SKIP_DIRS = new Set(["node_modules", "__pycache__", "Library", "AppData", "Pictures", "Music", "Movies", "Videos", "Photos", "snap", "venv", "site-packages", "vendor", "target", "Dropbox", "Google Drive", "GoogleDrive", "Nextcloud", "pCloud Drive", "pCloud", "Box", "Creative Cloud Files", "MEGA", "Proton Drive"]);
var skipDir = (name) => SKIP_DIRS.has(name) || name.startsWith("OneDrive") || name.startsWith("iCloud");
var MAX_DIRS = 4000;
var MAX_NAMES = 3000;
var MAX_ROOTS = 500;
var MAX_MATCHES = 300;
var MAX_HISTORY_BYTES = 2 * 1024 * 1024;
var MAX_FILE_BYTES = 256 * 1024;
var MAX_ENTRIES = 40;
var MAX_COUNTED = 1e4;
function extOf(name) {
  const i = name.lastIndexOf(".");
  if (i <= 0)
    return null;
  const e = name.slice(i + 1).toLowerCase();
  return /^[a-z0-9]{1,8}$/.test(e) ? e : null;
}
var byteCmp = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function globRe(part) {
  return new RegExp(`^${part.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", "[^/]*")}$`);
}
var plainName = (n) => !n.includes("\t") && !n.includes(`
`) && !n.includes("\r");
function lstatOrNull(p) {
  try {
    return lstatSync2(p);
  } catch {
    return null;
  }
}
function dateOf(ms) {
  if (!Number.isFinite(ms))
    return null;
  try {
    const iso = new Date(ms).toISOString();
    return /^\d{4}-/.test(iso) ? iso.slice(0, 10) : null;
  } catch {
    return null;
  }
}
var NEVER_OPEN = /(^|\/)(id_[^/]*|\.env[^/]*|\.secrets?|[^/]*credentials[^/]*|\.netrc|\.pgpass|\.my\.cnf|[^/]*token[^/]*|[^/]*\.(pem|key|p12|pfx|kdbx)|\.gnupg|\.password-store|\.aws|\.azure|\.kube|\.docker|\.npmrc|\.pypirc|\.pause|\.claude\.json|\.terraformrc|\.dzil|\.thunderbird|auth\.json|gradle\.properties|settings[^/]*\.xml)(\/|$)/i;
var SOURCE_FILES = {
  history: /^(\.bash_history|\.zsh_history|\.zhistory|\.local\/share\/fish\/fish_history)$/,
  "ssh-hosts": /^\.ssh\/config$/,
  "git-remotes": /^(\.gitconfig|\.config\/git\/config|[^/]+\/\.git\/config|[^/]+\/[^/]+\/\.git\/config)$/,
  "project-names": /^([^/]+\/){1,2}(package\.json|Cargo\.toml|go\.mod|pyproject\.toml|composer\.json)$/,
  "registry-keys": /^(\.npmrc|\.docker\/config\.json|\.config\/gh\/hosts\.yml)$/,
  ollama: /^$^/,
  "env-names": /^(\.bashrc|\.bash_profile|\.bash_login|\.bash_aliases|\.profile|\.zshrc|\.zshenv|\.zprofile|\.config\/fish\/config\.fish)$/
};
function scan(o) {
  const start = o.started ?? o.now();
  const expired = () => Math.floor((o.now() - start) / 1000) >= o.waitSec;
  let partial = null;
  let truncated = false;
  const stop = (reason) => {
    partial ??= { seconds: Math.floor((o.now() - start) / 1000), reason };
  };
  const abs = (rel) => `${o.home}/${rel}`;
  const shownOf = (rel) => `${o.shown}/${rel}`;
  const caseless = process.platform === "win32" || process.platform === "darwin";
  const fold = (p) => {
    const u = p.replace(/^\\\\\?\\/, "").replaceAll("\\", "/");
    return caseless ? u.toLowerCase() : u;
  };
  let homeReal = null;
  try {
    homeReal = fold(realpathSync3.native(o.home)).replace(/\/$/, "");
  } catch {
    homeReal = null;
  }
  const realRel = (rel) => {
    if (homeReal === null)
      return null;
    let real;
    try {
      real = fold(realpathSync3.native(abs(rel)));
    } catch {
      return null;
    }
    const want = fold(`${homeReal}/${rel}`);
    return real === want ? real.slice(homeReal.length + 1) : null;
  };
  const hits = new Map;
  const expand = (pattern) => {
    let cur = [""];
    for (const part of pattern.split("/")) {
      const next = [];
      for (const base of cur) {
        if (!part.includes("*")) {
          const rel = base === "" ? part : `${base}/${part}`;
          if (lstatOrNull(abs(rel)))
            next.push(rel);
          continue;
        }
        const dir = lstatOrNull(base === "" ? o.home : abs(base));
        if (!dir || !dir.isDirectory())
          continue;
        let names;
        try {
          names = readdirSync3(base === "" ? o.home : abs(base));
        } catch {
          continue;
        }
        if (names.length > MAX_NAMES)
          truncated = true;
        const re = globRe(part);
        const matched = names.filter((n) => plainName(n) && re.test(n)).sort(byteCmp).slice(0, MAX_MATCHES);
        for (const n of matched)
          next.push(base === "" ? n : `${base}/${n}`);
      }
      cur = next;
      if (cur.length === 0)
        break;
    }
    return cur;
  };
  for (const entry of o.catalog.entries) {
    if (expired()) {
      stop("time");
      break;
    }
    const patterns = o.platform === "windows" ? [...entry.paths, ...entry.windows] : entry.paths;
    for (const pat of patterns) {
      for (const rel of expand(pat)) {
        if (entry.except?.includes(rel.slice(rel.lastIndexOf("/") + 1)))
          continue;
        const list = hits.get(rel) ?? [];
        list.push({ entry, wild: pat.includes("*"), rel });
        hits.set(rel, list);
      }
    }
  }
  const rank = { plain: 0, sensitive: 1, secret: 2 };
  const signals = [];
  for (const [rel, list] of hits) {
    const best = list.reduce((a, b) => b.wild < a.wild ? b : a);
    let sensitivity = best.entry.sensitivity;
    for (const h of list)
      if (h.wild === best.wild && rank[h.entry.sensitivity] > rank[sensitivity])
        sensitivity = h.entry.sensitivity;
    const st = lstatOrNull(abs(rel));
    if (!st)
      continue;
    if (list.every((h) => h.entry.only === "dir") && !st.isDirectory())
      continue;
    const type = st.isSymbolicLink() || realRel(rel) === null ? "link" : st.isDirectory() ? "dir" : st.isFile() ? "file" : "other";
    const secret = sensitivity === "secret";
    const tag = best.entry.tag === "{name}" ? rel.slice(rel.lastIndexOf("/") + 1).replace(/^\./, "").toLowerCase() : best.entry.tag;
    const f = {
      kind: best.entry.kind,
      tag,
      rel,
      path: shownOf(rel),
      means: best.entry.means,
      sensitivity,
      type,
      size: !secret && type === "file" ? st.size : null,
      mtime: !secret && type !== "link" ? dateOf(st.mtimeMs) : null
    };
    if (best.entry.read && !secret)
      f.read = best.entry.read;
    const reg = list.find((h) => h.entry.registry)?.entry.registry;
    if (reg)
      f.registry = reg;
    const cli = list.find((h) => h.entry.cli)?.entry.cli;
    if (cli)
      f.cli = cli;
    signals.push(f);
  }
  const kindOrder = (k) => KINDS.indexOf(k);
  signals.sort((a, b) => kindOrder(a.kind) - kindOrder(b.kind) || byteCmp(a.rel, b.rel));
  const skip = new Set(o.skip ?? []);
  const roots = [];
  const rootFiles = new Map;
  const markerRes = o.catalog.markers.map((m) => ({ m, re: m.file.includes("*") ? globRe(m.file) : null }));
  const homeDev = lstatOrNull(o.home)?.dev;
  const gitDir = (ents) => ents.some((e) => e.name === ".git" && e.isDirectory());
  let dirs = 0;
  const inspect = (rel, depth) => {
    if (partial?.reason === "time")
      return;
    if (roots.length >= MAX_ROOTS) {
      truncated = true;
      return;
    }
    if (expired())
      return stop("time");
    if (++dirs > MAX_DIRS) {
      truncated = true;
      return;
    }
    let ents;
    try {
      ents = readdirSync3(rel === "" ? o.home : abs(rel), { withFileTypes: true });
    } catch {
      return;
    }
    if (ents.length > MAX_NAMES)
      truncated = true;
    ents = ents.slice(0, MAX_NAMES);
    const names = new Set(ents.map((e) => e.name));
    if (rel !== "") {
      const langs = new Set;
      const tools = new Set;
      let any = false;
      for (const { m, re } of markerRes) {
        const found = re ? ents.some((e) => re.test(e.name)) : m.file === ".git" ? gitDir(ents) : names.has(m.file);
        if (!found)
          continue;
        any = true;
        if (m.kind === "language")
          langs.add(m.tag);
        else if (m.tag !== "git")
          tools.add(m.tag);
      }
      if (any) {
        roots.push({ rel, path: shownOf(rel), languages: [...langs].sort(byteCmp), tools: [...tools].sort(byteCmp), git: gitDir(ents) });
        rootFiles.set(rel, names);
        return;
      }
    }
    if (depth >= 2)
      return;
    const kids = ents.filter((e) => e.isDirectory() && plainName(e.name) && !e.name.startsWith(".") && !skipDir(e.name) && !(rel === "" && skip.has(e.name))).map((e) => e.name).sort(byteCmp);
    for (const n of kids) {
      const child = rel === "" ? n : `${rel}/${n}`;
      const st = lstatOrNull(abs(child));
      if (!st || !st.isDirectory())
        continue;
      if (homeDev && st.dev && st.dev !== homeDev)
        continue;
      inspect(child, depth + 1);
    }
  };
  inspect("", 0);
  if (truncated)
    stop("entries");
  roots.sort((a, b) => byteCmp(a.rel, b.rel));
  const kindRank = (e) => e.isSymbolicLink() ? 2 : e.isDirectory() ? 0 : e.isFile() ? 1 : -1;
  const topRoots = new Set(roots.filter((r) => !r.rel.includes("/")).map((r) => r.rel));
  let top = [];
  try {
    top = readdirSync3(o.home, { withFileTypes: true });
  } catch {}
  top = top.filter((e) => !e.name.startsWith(".") && plainName(e.name) && !skip.has(e.name) && !topRoots.has(e.name) && kindRank(e) >= 0).sort((a, b) => kindRank(a) - kindRank(b) || byteCmp(a.name, b.name));
  const visible = (e) => !e.name.startsWith(".") && plainName(e.name);
  const countDir = (name) => {
    const none = { name, type: "dir", files: null, more: false, exts: [] };
    if (skipDir(name) || partial?.reason === "time")
      return none;
    if (expired()) {
      stop("time");
      return none;
    }
    const st = lstatOrNull(abs(name));
    if (!st || !st.isDirectory() || homeDev && st.dev && st.dev !== homeDev)
      return none;
    const exts = new Map;
    let files = 0;
    let more = false;
    const list = (rel) => {
      try {
        return readdirSync3(abs(rel), { withFileTypes: true }).filter(visible);
      } catch {
        return [];
      }
    };
    const file = (e) => {
      if (files >= MAX_COUNTED) {
        more = true;
        return;
      }
      files++;
      const x = extOf(e.name);
      if (x)
        exts.set(x, (exts.get(x) ?? 0) + 1);
    };
    for (const e of list(name)) {
      if (e.isFile())
        file(e);
      else if (e.isDirectory() && !skipDir(e.name) && !more) {
        const sub = lstatOrNull(abs(`${name}/${e.name}`));
        if (!sub || !sub.isDirectory() || homeDev && sub.dev && sub.dev !== homeDev)
          continue;
        for (const f of list(`${name}/${e.name}`))
          if (f.isFile())
            file(f);
      }
    }
    const top3 = [...exts].sort((a, b) => b[1] - a[1] || byteCmp(a[0], b[0])).slice(0, 3).map(([x, n]) => `${x}:${n}`);
    return { name, type: "dir", files, more, exts: top3 };
  };
  const entries = top.slice(0, MAX_ENTRIES).map((e) => {
    if (e.isSymbolicLink())
      return { name: e.name, type: "link", files: null, more: false, exts: [] };
    if (e.isFile()) {
      const x = extOf(e.name);
      return { name: e.name, type: "file", files: null, more: false, exts: x ? [x] : [] };
    }
    return countDir(e.name);
  });
  const entriesMore = Math.max(0, top.length - MAX_ENTRIES);
  const fileOf = (rel) => {
    const st = lstatOrNull(abs(rel));
    return st !== null && st.isFile() && st.nlink <= 1 && realRel(rel) !== null;
  };
  const readableFiles = (source) => {
    const out = [];
    if (source === "history" || source === "ssh-hosts") {
      for (const s of signals)
        if (s.read === source && s.type === "file")
          out.push(s.rel);
    } else if (source === "git-remotes") {
      for (const s of signals)
        if (s.read === source && s.type === "file")
          out.push(s.rel);
      for (const r of roots)
        if (r.git)
          out.push(`${r.rel}/.git/config`);
    } else if (source === "registry-keys") {
      out.push(".npmrc", ".docker/config.json", ".config/gh/hosts.yml");
    } else if (source === "ollama") {
      return [];
    } else if (source === "env-names") {
      out.push(".bashrc", ".bash_profile", ".bash_login", ".bash_aliases", ".profile", ".zshrc", ".zshenv", ".zprofile", ".config/fish/config.fish");
    } else {
      for (const r of roots) {
        const names = rootFiles.get(r.rel);
        for (const f of ["package.json", "Cargo.toml", "go.mod", "pyproject.toml", "composer.json"]) {
          if (names?.has(f))
            out.push(`${r.rel}/${f}`);
        }
      }
    }
    return out.filter((rel) => SOURCE_FILES[source].test(rel) && (source === "registry-keys" || !NEVER_OPEN.test(rel)) && fileOf(rel));
  };
  const secretRels = new Set(signals.filter((s) => s.sensitivity === "secret").map((s) => s.rel));
  const sensitiveRels = new Set(signals.filter((s) => s.sensitivity !== "plain").map((s) => s.rel));
  const refused = [];
  const refuse = (rel, why) => {
    if (!refused.some((x) => x.rel === rel && x.why === why))
      refused.push({ rel, why });
    return null;
  };
  const readText = (source, rel, max, tail) => {
    const keysOnly = source === "registry-keys";
    if (!SOURCE_FILES[source].test(rel) || !keysOnly && (NEVER_OPEN.test(rel) || secretRels.has(rel)))
      return null;
    if (/^(AppData|Library)\//.test(rel) || rel.includes("..") || rel.split("/").some(skipDir))
      return null;
    const real = realRel(rel);
    if (real === null || !keysOnly && NEVER_OPEN.test(real))
      return null;
    let st;
    let expected;
    try {
      st = lstatSync2(abs(rel), { bigint: true });
      expected = realpathSync3.native(abs(rel));
    } catch {
      return null;
    }
    if (!st.isFile() || st.nlink > 1n)
      return null;
    const fake = o.statOverride?.(rel);
    const blocks = fake?.blocks ?? st.blocks;
    const ino = fake?.ino ?? st.ino;
    if (o.platform === "macos" && blocks === 0n && st.size > 0n)
      return refuse(rel, "offloaded");
    if (o.platform === "windows" && ino === 0n && (keysOnly || sensitiveRels.has(rel)))
      return refuse(rel, "no-file-id");
    o.onRead?.(rel);
    let fd;
    try {
      fd = openSync3(abs(rel), constants3.O_RDONLY | (constants3.O_NOFOLLOW ?? 0));
      const fs = fstatSync(fd, { bigint: true });
      if (!fs.isFile() || fs.nlink > 1n || fs.dev !== st.dev || fs.ino !== 0n && fs.ino !== st.ino)
        return null;
      if (process.platform === "linux" && readlinkSync2(`/proc/self/fd/${fd}`) !== expected)
        return refuse(rel, "moved");
      const size = Number(fs.size);
      const len = Math.min(size, max);
      const buf = Buffer.alloc(len);
      const got = readSync2(fd, buf, 0, len, tail ? size - len : 0);
      let text = buf.subarray(0, got).toString("utf8");
      if (/^\uFEFF?\s*-----BEGIN/.test(text))
        return null;
      if (tail && size > len) {
        const nl = text.indexOf(`
`);
        text = nl < 0 ? "" : text.slice(nl + 1);
      }
      return text;
    } catch {
      return null;
    } finally {
      if (fd !== undefined)
        closeSync3(fd);
    }
  };
  const driveOf = (p) => p && /^[A-Za-z]:/.test(p) ? [p[0]] : [];
  const isCommand = commandCheck(o.path, o.platform, [...driveOf(o.home), ...driveOf(o.env?.["SystemDrive"] ?? o.env?.["SYSTEMDRIVE"])]);
  let selfHosted = 0;
  const read = [];
  const bump = (m, k) => void m.set(k, (m.get(k) ?? 0) + 1);
  const emit = (source, m, cap) => {
    const sorted = [...m].sort((a, b) => b[1] - a[1] || byteCmp(a[0], b[0])).slice(0, cap);
    for (const [value, count] of sorted)
      read.push({ source, value, count });
  };
  for (const source of SOURCES) {
    if (!o.read.includes(source))
      continue;
    const m = new Map;
    const files = readableFiles(source);
    if (source === "history") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_HISTORY_BYTES, true);
        if (text === null)
          continue;
        for (const w of historyCommands(text, rel.endsWith("fish_history"), isCommand))
          bump(m, w);
      }
      emit(source, m, 40);
    } else if (source === "ssh-hosts") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null)
          for (const h of sshHosts(text))
            bump(m, h);
      }
      emit(source, m, 100);
    } else if (source === "git-remotes") {
      const owners = new Map;
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text === null)
          continue;
        const hosts = new Set(remoteHosts(text));
        for (const h of hosts)
          bump(m, h);
        if (rel.endsWith(".git/config")) {
          for (const w of new Set(remoteOwners(text)))
            bump(owners, w);
          if ([...hosts].some((h) => !PUBLIC_FORGES.has(h)))
            selfHosted++;
        }
      }
      emit(source, m, 60);
      for (const [value, count] of [...owners].sort((a, b) => b[1] - a[1] || byteCmp(a[0], b[0])).slice(0, 40))
        read.push({ source, value: `owner:${value}`, count });
    } else if (source === "registry-keys") {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null)
          for (const h of registryKeys(rel, text))
            bump(m, h);
      }
      emit(source, m, 40);
    } else if (source === "ollama") {
      for (const name of o.ollamaProbe?.() ?? [])
        bump(m, name);
      emit(source, m, 100);
    } else if (source === "env-names") {
      for (const n of Object.keys(PROVIDER_VARS))
        if (o.env?.[n])
          bump(m, n);
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        if (text !== null)
          for (const n of new Set(rcVarNames(text)))
            bump(m, n);
      }
      emit(source, m, 40);
    } else {
      for (const rel of files) {
        const text = readText(source, rel, MAX_FILE_BYTES, false);
        const n = text === null ? null : projectName(rel.slice(rel.lastIndexOf("/") + 1), text);
        if (n)
          bump(m, n);
      }
      emit(source, m, 200);
    }
  }
  const local = { ollama: { folder: signals.some((x) => x.rel === ".ollama"), program: isCommand("ollama") } };
  const readable = [];
  for (const source of SOURCES) {
    if (o.read.includes(source))
      continue;
    const files = readableFiles(source);
    if (source === "env-names" && Object.keys(PROVIDER_VARS).some((n) => o.env?.[n]))
      files.unshift("(environment)");
    if (source === "ollama" && (local.ollama.folder || local.ollama.program))
      files.push("http://127.0.0.1:11434/api/tags");
    if (files.length)
      readable.push({ source, what: WHAT[source], files });
  }
  const tally = new Map;
  const add = (kind, tag) => {
    const m = tally.get(kind) ?? new Map;
    bump(m, tag);
    tally.set(kind, m);
  };
  for (const s of signals)
    add(s.kind, s.tag);
  for (const r of roots) {
    for (const t of r.languages)
      add("language", t);
    for (const t of r.tools)
      add(o.catalog.markers.find((m) => m.tag === t && m.kind !== "language")?.kind ?? "tool", t);
    if (r.git)
      add("vcs", "git");
  }
  for (const r of read) {
    if (r.source === "ssh-hosts" || r.source === "git-remotes" && !r.value.startsWith("owner:"))
      add("host", r.value);
    if (r.source === "registry-keys")
      add("service", r.value);
  }
  const profiles = {};
  for (const kind of KINDS) {
    const m = tally.get(kind) ?? new Map;
    profiles[PROFILE_KEYS[kind]] = [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || byteCmp(a.name, b.name));
  }
  const hints = [];
  const registries = [...new Set([...signals.flatMap((s) => s.registry ? [s.registry] : []), ...read.filter((r) => r.source === "registry-keys" && /^(npm|gh):/.test(r.value)).map((r) => r.value)])].sort(byteCmp);
  const loggedIn = (cli) => read.some((r) => r.source === "registry-keys" && r.value.startsWith(cli === "github" ? "gh:" : `${cli}:`));
  const clis = [...new Set(signals.flatMap((s) => s.cli && !loggedIn(s.cli) ? [s.cli] : []))].sort(byteCmp);
  const checkouts = roots.filter((r) => r.git).length;
  if (registries.length)
    hints.push({ name: "publisher", evidence: registries });
  if (clis.length)
    hints.push({ name: "forge-cli", evidence: clis });
  if (registries.length && checkouts >= 5)
    hints.push({ name: "maintainer", evidence: [...registries, `${checkouts} checkouts`] });
  if (o.read.includes("git-remotes") && selfHosted >= 5) {
    const owners = read.filter((r) => r.source === "git-remotes" && r.value.startsWith("owner:")).length;
    hints.push({ name: "commercial", evidence: [`${selfHosted} checkouts on hosts that are no public forge`, `${owners} remote owners`] });
  }
  const suggestions = [];
  for (const r of read) {
    if (r.source !== "env-names")
      continue;
    const provider = PROVIDER_VARS[r.value];
    if (provider)
      suggestions.push({ what: "wrapper", provider, because: r.value, text: `create a claude-with wrapper for ${provider}? (${r.value} is set)` });
    else if (r.value === "OPENAI_API_KEY")
      suggestions.push({ what: "note", provider: "openai", because: r.value, text: "OpenAI: the kit's way is the proxy with a ChatGPT login, not a key; see providers.md" });
  }
  if (read.some((r) => r.source === "ollama"))
    suggestions.push({ what: "local-wrapper", provider: "ollama", because: "ollama", text: "local models found: create a wrapper?" });
  return { platform: o.platform, home: o.shown, signals, roots, profiles, read, readable, hints, suggestions, refused, hardware: hardware(o.home), local, partial, entries, entriesMore };
}
var BUILTINS = new Set([
  "alias",
  "bg",
  "bind",
  "break",
  "builtin",
  "caller",
  "cd",
  "command",
  "compgen",
  "complete",
  "continue",
  "declare",
  "dirs",
  "disown",
  "echo",
  "enable",
  "eval",
  "exec",
  "exit",
  "export",
  "false",
  "fc",
  "fg",
  "getopts",
  "hash",
  "help",
  "history",
  "jobs",
  "kill",
  "let",
  "local",
  "logout",
  "mapfile",
  "popd",
  "printf",
  "pushd",
  "pwd",
  "read",
  "readarray",
  "readonly",
  "return",
  "set",
  "shift",
  "shopt",
  "source",
  "suspend",
  "test",
  "times",
  "trap",
  "true",
  "type",
  "typeset",
  "ulimit",
  "umask",
  "unalias",
  "unset",
  "wait",
  "autoload",
  "bindkey",
  "compdef",
  "emulate",
  "functions",
  "print",
  "rehash",
  "setopt",
  "unsetopt",
  "vared",
  "whence",
  "where",
  "zle",
  "zmodload",
  "zstyle",
  "abbr",
  "argparse",
  "begin",
  "contains",
  "fish_add_path",
  "funcsave",
  "math",
  "status",
  "string",
  "functions"
]);
function touchableDirs(pathEnv, platform, localDrives = []) {
  const win = platform === "windows";
  const drives = new Set(localDrives.map((d) => d.toLowerCase()));
  const local = (d) => {
    if (d.startsWith("\\\\") || d.startsWith("//"))
      return false;
    const m = /^([A-Za-z]):[\\/]/.exec(d);
    if (m)
      return win ? drives.has(m[1].toLowerCase()) : false;
    return d.startsWith("/");
  };
  return (pathEnv ?? "").split(win ? ";" : delimiter2 === ";" ? ";" : ":").filter((d) => d !== "" && local(d));
}
function commandCheck(pathEnv, platform, localDrives = []) {
  const win = platform === "windows";
  const dirs = touchableDirs(pathEnv, platform, localDrives);
  const exts = win ? ["", ".exe", ".cmd", ".bat", ".com", ".ps1"] : [""];
  const cache = new Map;
  return (name) => {
    if (BUILTINS.has(name))
      return true;
    const hit = cache.get(name);
    if (hit !== undefined)
      return hit;
    let ok = false;
    outer:
      for (const d of dirs) {
        for (const e of exts) {
          try {
            const st = statSync9(join6(d, name + e));
            if (st.isFile() && (win || (st.mode & 73) !== 0)) {
              ok = true;
              break outer;
            }
          } catch {}
        }
      }
    cache.set(name, ok);
    return ok;
  };
}
function historyCommands(text, fish, isCommand) {
  const out = [];
  let continued = false;
  let heredoc = null;
  for (let line of text.split(`
`)) {
    line = line.replace(/\r$/, "");
    if (heredoc !== null) {
      if (line.trim() === heredoc)
        heredoc = null;
      continue;
    }
    const wasContinued = continued;
    continued = !fish && /\\$/.test(line);
    if (wasContinued)
      continue;
    if (fish) {
      if (!line.startsWith("- cmd: "))
        continue;
      line = line.slice(7);
    } else {
      if (/^#\d+$/.test(line))
        continue;
      line = line.replace(/^: \d+:\d+;/, "");
    }
    const doc = /(?<!<)<<-?\s*(?:"([^"]+)"|'([^']+)'|\\?([A-Za-z0-9_.-]+))/.exec(line);
    if (doc)
      heredoc = doc[1] ?? doc[2] ?? doc[3] ?? null;
    for (const tok of line.trim().split(/\s+/)) {
      if (tok === "")
        break;
      if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok))
        continue;
      const w = commandName(tok);
      if (w && isCommand(w))
        out.push(w);
      break;
    }
  }
  return out;
}
function commandName(tok) {
  if (/[\\/]/.test(tok.replace(/^\\(?=[^\\/])/, "")) && !/^(\/|\.\/|~\/|[A-Za-z]:[\\/]|\\\\)/.test(tok))
    return null;
  const base = tok.replace(/^\\/, "").split(/[\\/]/).filter(Boolean).pop() ?? "";
  if (!/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,31}$/.test(base))
    return null;
  if (/^(sk|pk|rk)[-_]|^(ghp|gho|ghs|ghu|ghr|npm|hf|rp|dop)_|^github_pat_|^xox[a-z]-|^AKIA[0-9A-Z]{8}|^AIza[0-9A-Za-z_-]{10}|^eyJ|^glpat-|^pypi-/.test(base))
    return null;
  if (base.length >= 20 && /[0-9]/.test(base) && /[A-Za-z]/.test(base) && !/[-_.]/.test(base))
    return null;
  return base;
}
function sshHosts(text) {
  const out = [];
  for (const raw of text.split(`
`)) {
    const m = /^\s*Host\s+(.*)$/i.exec(raw.replace(/\r$/, ""));
    if (!m)
      continue;
    for (const h of m[1].replace(/#.*$/, "").trim().split(/\s+/)) {
      if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(h))
        out.push(h);
    }
  }
  return out;
}
function remoteHost(url) {
  const u = url.trim().replace(/^"|"$/g, "");
  let rest;
  const scheme = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/(.*)$/.exec(u);
  if (scheme) {
    rest = scheme[1];
  } else {
    if (/^[/.~]/.test(u))
      return null;
    rest = u;
  }
  const slash = rest.indexOf("/");
  if (slash >= 0 && rest.indexOf("@", slash) >= 0)
    return null;
  let m;
  if (scheme) {
    m = /^(?:[^/]*@)?(\[[^\]]+\]|[^/:?#]+)/.exec(rest);
  } else {
    m = /^(?:[^/]*@)?([^:/\s]{2,}):(?!\/\/)/.exec(rest);
  }
  const h = m?.[1]?.toLowerCase();
  return h && /^[a-z0-9][a-z0-9.-]{0,99}$/.test(h) ? h : null;
}
function remoteHosts(text) {
  const out = [];
  for (const raw of text.split(`
`)) {
    const line = raw.replace(/\r$/, "").trim();
    const u = /^\[url\s+"([^"]*)"\]/i.exec(line) ?? /^url\s*=\s*(.*)$/i.exec(line);
    const h = u ? remoteHost(u[1]) : null;
    if (h)
      out.push(h);
  }
  return out;
}
function registryKeys(rel, text) {
  const out = new Set;
  const host = (h) => {
    const x = h.toLowerCase();
    return /^[a-z0-9][a-z0-9.-]{0,99}$/.test(x) ? x : null;
  };
  if (rel === ".npmrc") {
    for (const raw of text.split(`
`)) {
      const key = raw.trim().split("=")[0] ?? "";
      const m = /^\/\/([A-Za-z0-9.-]+)(?::\d+)?\/[^:\s]*:(?:_authToken|_auth|_password|username|always-auth)$/.exec(key.trim());
      const h = m ? host(m[1]) : null;
      if (h)
        out.add(`npm:${h}`);
    }
  } else if (rel === ".docker/config.json") {
    try {
      const auths = JSON.parse(text).auths;
      if (typeof auths === "object" && auths !== null) {
        for (const k of Object.keys(auths)) {
          const h = /^(?:[a-z]+:\/\/)?([A-Za-z0-9.-]+)(?::\d+)?(?:\/|$)/.exec(k);
          const x = h ? host(h[1]) : null;
          if (x)
            out.add(`docker:${x}`);
        }
      }
    } catch {}
  } else if (rel === ".config/gh/hosts.yml") {
    for (const raw of text.split(`
`)) {
      const m = /^([A-Za-z0-9][A-Za-z0-9.-]{0,99}):\s*$/.exec(raw.replace(/\r$/, ""));
      const h = m ? host(m[1]) : null;
      if (h)
        out.add(`gh:${h}`);
    }
  }
  return [...out];
}
function rcVarNames(text) {
  const out = [];
  for (const raw of text.split(`
`)) {
    const m = /^\s*(?:export\s+|declare\s+-x\s+|set\s+(?:-[A-Za-z]+\s+)+)?([A-Z][A-Z0-9_]{2,40})(?==|\s|$)/.exec(raw);
    if (m && Object.hasOwn(PROVIDER_VARS, m[1]))
      out.push(m[1]);
  }
  return out;
}
function remoteOwner(url) {
  const host = remoteHost(url);
  if (!host)
    return null;
  const u = url.trim().replace(/^"|"$/g, "");
  const m = /^[A-Za-z][A-Za-z0-9+.-]*:\/\/[^/]*\/([^/]+)\//.exec(u) ?? /^[^/]*@[^:/]+:\/?([^/]+)\//.exec(u) ?? /^[^@/\s]+:\/?([^/]+)\//.exec(u);
  const owner = m?.[1];
  return owner && /^[A-Za-z0-9][A-Za-z0-9._-]{0,38}$/.test(owner) ? `${host}/${owner}` : null;
}
function remoteOwners(text) {
  const out = [];
  for (const raw of text.split(`
`)) {
    const u = /^url\s*=\s*(.*)$/i.exec(raw.replace(/\r$/, "").trim());
    const o = u ? remoteOwner(u[1]) : null;
    if (o)
      out.push(o);
  }
  return out;
}
function hardware(home) {
  let free = null;
  try {
    const st = statfsSync(home);
    free = Math.floor(Number(st.bavail) * Number(st.bsize) / 1024 ** 3);
  } catch {
    free = null;
  }
  return { ramGb: Math.round(totalmem() / 1024 ** 3), cores: availableParallelism(), freeDiskGb: free };
}
var NAME_OK = /^[@A-Za-z0-9._/-]{1,80}$/;
function projectName(file, text) {
  let name;
  if (file === "package.json" || file === "composer.json") {
    try {
      const v = JSON.parse(text);
      if (typeof v.name === "string")
        name = v.name;
    } catch {}
  } else if (file === "go.mod") {
    name = /^module\s+(\S+)/m.exec(text)?.[1];
  } else {
    let section = "";
    for (const raw of text.split(`
`)) {
      const line = raw.replace(/\r$/, "").trim();
      const h = /^\[([^\]]+)\]$/.exec(line);
      if (h)
        section = h[1].trim();
      else if (["package", "project", "tool.poetry"].includes(section)) {
        const m = /^name\s*=\s*"([^"]*)"/.exec(line);
        if (m) {
          name = m[1];
          break;
        }
      }
    }
  }
  return name && NAME_OK.test(name) ? name : null;
}
var TAB = "\t";
var REFUSED_TEXT = {
  "no-file-id": "not read: this file system gives no file id, so the check that it is still the same file cannot be made",
  offloaded: "not read: the file is kept in the cloud (no blocks on disk), a read would download it",
  moved: "not read: the file was swapped between the check and the open"
};
var clean = (s) => s.replace(/[\t\r\n]/g, " ");
function signalLines(r, always) {
  const out = [];
  if (!always && r.signals.length === 0 && r.roots.length === 0 && !r.partial)
    return out;
  out.push(`signals${TAB}${r.signals.length}${TAB}${r.roots.length}`);
  for (const s of r.signals) {
    out.push(["found", s.kind, clean(s.path), s.sensitivity, s.type, s.size === null ? "-" : String(s.size), s.mtime ?? "-", s.tag, s.means].join(TAB));
  }
  for (const root of r.roots)
    out.push(["root", clean(root.path), root.languages.join(",") || "-", root.git ? "git" : "none"].join(TAB));
  if (always)
    out.push(...entryLines(r.entries, r.entriesMore));
  for (const kind of KINDS)
    for (const p of r.profiles[PROFILE_KEYS[kind]] ?? [])
      out.push(["profile", kind, clean(p.name), String(p.count)].join(TAB));
  for (const v of r.read)
    out.push(["read", v.source, clean(v.value), String(v.count)].join(TAB));
  for (const v of r.readable)
    out.push(["readable", v.source, String(v.files.length), v.what, v.files.slice(0, 8).map(clean).join(", ")].join(TAB));
  for (const h of r.hints)
    out.push(["hint", h.name, h.evidence.map(clean).join(", ")].join(TAB));
  for (const g of r.suggestions)
    out.push(["suggest", g.what, g.provider, g.text].join(TAB));
  if (r.local.ollama.folder || r.local.ollama.program)
    out.push(["local", "ollama", [r.local.ollama.folder ? "folder" : "", r.local.ollama.program ? "program" : ""].filter(Boolean).join(",")].join(TAB));
  for (const f of r.refused)
    out.push(["refused", clean(f.rel), f.why, REFUSED_TEXT[f.why]].join(TAB));
  if (always)
    out.push(["hardware", String(r.hardware.ramGb), String(r.hardware.cores), r.hardware.freeDiskGb === null ? "-" : String(r.hardware.freeDiskGb)].join(TAB));
  if (r.partial)
    out.push(["signals-partial", String(r.partial.seconds), r.partial.reason].join(TAB));
  return out;
}
function entryLines(entries, more) {
  const out = entries.map((e) => ["entry", e.name, e.type, e.files === null ? "-" : `${e.files}${e.more ? "+" : ""}`, e.exts.join(",") || "-"].join(TAB));
  if (more > 0)
    out.push(`entries-more${TAB}${more}`);
  return out;
}
function signalJson(r) {
  return `${JSON.stringify(r, null, 2)}
`;
}

// src/cmd/feedback.ts
var USAGE2 = "usage: ack-feedback list | write [--no-hosts] [--max-kb N] [SESSION...]";
var KIT_COMMANDS = /^(?:agent-construction-kit:)?(agent-setup|agent-machine|agent-tune)$/;
var KIT_NAMES = ["agent-setup", "agent-machine", "agent-tune"];
var DEFAULT_KB = 2048;
var MIN_KB = 16;
var esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
var KINDS2 = ["private-key", "url-credentials", "token", "jwt", "secret", "email", "home", "user", "host", "ip"];
var MARK_BASE = 57600;
var mark = (k) => String.fromCharCode(MARK_BASE + KINDS2.indexOf(k));
var MARKS = /[\uE100-\uE1FF]/g;
var HAS_MARK = /[\uE100-\uE1FF]/;
var WORDS = "key|token|secret|pass|pwd|auth|credential|cookie|session|private|psk|community";
var SECRET_WORD = new RegExp(WORDS, "i");
var OTHER_WORD = new RegExp(WORDS.replace("|session", ""), "i");
var NAME_WITH_WORD = String.raw`[\w.-]*?(?:${WORDS})[\w.-]*`;
var BENIGN_WORD = /author(?!i[sz]ation)|key(?:board|stroke|word|frame|binding|map|pad|note)|hotkey|monkey|donkey|turkey|whiskey|jockey|hockey|passthrough|passive|compass|bypass|passage|passenger|pass(?:ed|es|ing|iert|end|en|t)(?![a-z])|session(?:start|end)|tokeniz[a-z]*|^(?:old)?pwd$|^wpa_passphrase$/gi;
var FILE_EXT = /\.(?:rs|ts|tsx|js|jsx|mjs|cjs|py|go|rb|pl|pm|t|md|json|ya?ml|toml|sh|c|h|cc|cpp|hpp|java|kt|swift|cs|php|txt|log|lock|html|css)$/i;
function secretName(name) {
  const n = name.replace(/^-+/, "").replace(BENIGN_WORD, "");
  if (FILE_EXT.test(name) || !SECRET_WORD.test(n))
    return false;
  if (OTHER_WORD.test(n.replace(/session/gi, "")))
    return true;
  return /(?:^|[^A-Za-z]|j)session[_-]?id$/i.test(n) && !/[a-z0-9]Session|session[A-Z]/.test(n);
}
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function keepValue(name, v) {
  if (placeholderValue(v))
    return true;
  const n = name.replace(/^-+/, "").replace(/^\\?["']|\\?["']$/g, "");
  const u = v.trim().replace(/[,;]$/, "").replace(/^\\?["'`]|\\?["'`]$/g, "");
  if (!OTHER_WORD.test(n.replace(/session/gi, "").replace(BENIGN_WORD, "")) && UUID.test(u))
    return true;
  return /^pass$/i.test(n) && /\s/.test(u.trim());
}
function flagSecret(flag) {
  if (!/^--?[A-Za-z]/.test(flag) || /^--?no-/i.test(flag))
    return false;
  return secretName(flag) && !/(?:stdin|file|path|dir|env|var|type|mode|cmd|command|helper|url|name|method|id|private|public)$/i.test(flag);
}
var HEADER_NAME = /^(?:Proxy-)?Authorization$|^(?:Set-)?Cookie$/i;
function placeholderValue(raw) {
  const v = raw.trim().replace(/[,;]$/, "");
  if (v.includes("<hidden:") || HAS_MARK.test(v))
    return true;
  const single = /^\\?'/.test(v);
  const u = v.replace(/^\\?["'`]|\\?["'`]$/g, "").trim();
  if (u === "" || /^<[^<>\n]*>$/.test(u) || /^\*+$/.test(u) || /^(?:value|\.\.\.|\u2026)$/i.test(u))
    return true;
  if (/^(?:true|false|null|nil|none|undefined|yes|no|on|off|0|1)$/i.test(u))
    return true;
  if (/^(?:string|number|boolean|unknown|any|object|never|void|bigint|symbol)(?:\[\])?(?:[ \t]*\|[ \t]*[A-Za-z]+(?:\[\])?)*$/.test(u))
    return true;
  if (single)
    return false;
  return /^\$(?:\{|\(|[A-Za-z_])/.test(u) || /^%[A-Za-z_][\w]*%/.test(u) || /^\{\{[\s\S]*\}\}$/.test(u) || /^(?:process\.env\b|import\.meta\.env\b|os\.environ\b|os\.getenv\(|getenv\(|System\.getenv\(|Deno\.env\b|ENV\[|env\()/.test(u) || /^[A-Z][A-Z0-9_]*$/.test(u) && /_|^[A-Z]+$/.test(u) && secretName(u) && u.length >= 5;
}
var PAIR = /(?<![A-Za-z0-9_.])(\\?["']|)([A-Za-z_][A-Za-z0-9_.-]*)\1([ \t]*(?:=>|:=|\?=|\+=|==?|:(?![:/]))[ \t]*)/g;
var QUOTED = /\\"[^"\n]*?\\"|"(?:[^"\\\n]|\\.)*"?|'[^'\n]*'?|`[^`\n]*`?/y;
var SHELL_VALUE = /(?:[^\s"'`&\\]|\\(?![nrt"']))+/y;
var KEY_BLOCK = "(?:[A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?|OpenVPN Static key V\\d)";
var PRIVATE_KEY_END = `-----END ${KEY_BLOCK}-----`;
var QV = String.raw`"(?:[^"\\\n]|\\.)*"|'[^'\n]*'`;
var PASSWORD_FLAGS = [
  ["sshpass|docker[ \\t]+login|podman[ \\t]+login|mongo(?:sh|dump|restore|export|import)?|rdesktop", "-p"],
  ["redis-cli", "-a"],
  ["mosquitto_(?:pub|sub|rr)|ipmitool|zip|unzip", "-P"],
  ["snmp(?!d\\b)\\w*", "-[cAX]"]
];
var ARGV_PASSWORD = [
  [/^(?:mysql\w*|mariadb\w*|sshpass|docker|podman|mongo\w*|rdesktop)$/, /^-p$/],
  [/^redis-cli$/, /^-a$/],
  [/^(?:mosquitto_\w+|ipmitool|zip|unzip)$/, /^-P$/],
  [/^snmp(?!d$)\w*$/, /^-[cAX]$/]
];
var SHORT_PASSWORD = (prog, flag, v) => ARGV_PASSWORD.some(([p, f]) => p.test(prog) && f.test(flag)) || flag === "-p" && (prog === "" || prog.startsWith("-")) && !/^\d+$/.test(v);
function batchPassword(args) {
  const tok = args.split(/([ \t]+)/);
  const flags = tok.filter((t) => /^-[A-Za-z]+$/.test(t)).join("");
  if (!flags.includes("b"))
    return null;
  const at = flags.includes("n") ? 1 : 2;
  let n = 0;
  for (let i = 0;i < tok.length; i++) {
    const t = tok[i];
    if (t === "" || /^[ \t]+$/.test(t) || /^-[A-Za-z]+$/.test(t))
      continue;
    if (/^[<>]/.test(t))
      return null;
    if (n++ === at) {
      if (placeholderValue(t))
        return null;
      tok[i] = mark("secret");
      return tok.join("");
    }
  }
  return null;
}
var TOKENISH = /(?:(?<=\\[nrt])|(?<![A-Za-z0-9_.+/\\-]))[A-Za-z0-9_.+/-]{24,}={0,2}(?![A-Za-z0-9_.+/=-])/g;
var NOT_A_KEY = /^(?:(?:srv)?toolu_|msg_|req_|call_|session_01|MDEw|[A-Z]{1,3}_kw|AAAA[BCE][0-9A-Za-z]NzaC1|sha(?:1|256|384|512)-)/;
var NL = String.raw`(?:\\r)?(?:\\n|\r?\n)`;
var PGP_BEGIN = "-----BEGIN PGP PUBLIC KEY BLOCK-----";
var PUBLIC_DATA = new RegExp([
  `${PGP_BEGIN}((?:${NL}[A-Za-z][A-Za-z-]*:[^\\r\\n\\\\]*)*)(?:${NL})?(?:${NL}[ \\t]*[A-Za-z0-9+/]+={0,2}(?=[ \\t]*(?:\\\\[rn]|[\\r\\n]|$)))+` + `(?:${NL}[ \\t]*=[A-Za-z0-9+/]{4})?(?:${NL}[ \\t]*-----END PGP PUBLIC KEY BLOCK-----)?`,
  String.raw`\b(?:ssh-(?:ed25519|rsa|dss)|ecdsa-sha2-nistp(?:256|384|521)|sk-(?:ssh-ed25519|ecdsa-sha2-nistp256)@openssh\.com)[ \t]+AAAA[A-Za-z0-9+/]+={0,3}`,
  String.raw`\bdata:(?:image|font)\/[\w.+%-]+(?:;[\w.+%-]+=[\w.+%-]+)*;base64,[A-Za-z0-9+/=%]+`
].join("|"), "g");
var wordy = (t) => (t.match(/[a-z]{4,}/g) ?? []).join("").length >= 0.7 * t.length;
var mixed = (t) => /[A-Z]/.test(t) && /[a-z]/.test(t) && /\d/.test(t);
function keyLike(t) {
  if (t.length < 24 || !mixed(t))
    return false;
  if (/^[0-9a-fA-F_-]+$/.test(t) || NOT_A_KEY.test(t))
    return false;
  const pieces = t.split(/[-_]+/).filter(Boolean);
  if (pieces.length > 1 && pieces.every((x) => x.length <= 8 || !mixed(x) || /^[0-9a-f]+$/i.test(x) || wordy(x)))
    return false;
  return !wordy(t);
}
function lineContext(s, at) {
  const pre = s.slice(s.lastIndexOf(`
`, at - 1) + 1, at);
  let depth = 0;
  let dq = false;
  let sq = false;
  for (let i = 0;i < pre.length; i++) {
    const c = pre[i];
    if (c === "\\")
      i++;
    else if (c === '"' && !sq)
      dq = !dq;
    else if (c === "'" && !dq && !(/[A-Za-z]/.test(pre[i - 1] ?? "") && /[A-Za-z]/.test(pre[i + 1] ?? "")))
      sq = !sq;
    else if (!dq && !sq && "{[(".includes(c))
      depth++;
    else if (!dq && !sq && "}])".includes(c))
      depth = Math.max(0, depth - 1);
  }
  return { flow: depth > 0, dq, sq, prose: /[A-Za-z0-9)][ \t]+$/.test(pre) };
}
function lineValueEnd(s, from, ctx) {
  let e = from;
  for (;e < s.length; e++) {
    const c = s[e];
    if (c === `
` || c === "\r" || c === "`")
      break;
    if (ctx.dq && (c === '"' || c === "\\" && (s[e + 1] === '"' || s[e + 1] === "n")))
      break;
    if (ctx.sq && c === "'")
      break;
    if (ctx.flow && ",}])".includes(c))
      break;
    if (ctx.prose && /[.;,]/.test(c) && /\s/.test(s[e + 1] ?? " "))
      break;
    if (c === ";" && /[ \t]/.test(s[e + 1] ?? ""))
      break;
  }
  while (e > from && /[\s,;]/.test(s[e - 1]))
    e--;
  return e;
}
function blockEnd(s, nameAt, end) {
  const lineStart = s.lastIndexOf(`
`, nameAt - 1) + 1;
  const indent = /^[ \t]*/.exec(s.slice(lineStart))[0].length;
  let e = end;
  let at = s.indexOf(`
`, end);
  while (at >= 0) {
    const next = s.indexOf(`
`, at + 1);
    const line = s.slice(at + 1, next < 0 ? s.length : next);
    if (line.trim() !== "" && /^[ \t]*/.exec(line)[0].length <= indent)
      break;
    if (line.trim() !== "")
      e = at + 1 + line.replace(/\s+$/, "").length;
    if (next < 0)
      break;
    at = next;
  }
  return e;
}
var SKIP_USERS = new Set(["root", "admin", "user", "users", "home", "hidden", "host", "ip", "test", "runner", "ubuntu", "debian"]);
var GENERIC_LOGINS = new Set([...SKIP_USERS, "git", "pi", "administrator", "guest", "postgres", "www-data"]);

class Redactor {
  o;
  counts = new Map;
  homeRes;
  userRe;
  hostRe = null;
  constructor(o) {
    this.o = o;
    const win = process.platform === "win32" || /^[A-Za-z]:[\\/]/.test(o.home);
    const forms = new Set;
    const add = (h) => {
      if (h.length < 2)
        return;
      const slash = h.replaceAll("\\", "/");
      forms.add(h);
      forms.add(slash);
      forms.add(slash.replaceAll("/", "\\"));
      forms.add(slash.replaceAll("/", "\\\\"));
      const drive = /^([A-Za-z]):\//.exec(slash);
      if (drive)
        forms.add(`/${drive[1].toLowerCase()}/${slash.slice(3)}`);
    };
    add(o.home);
    try {
      add(realpathSync4(o.home));
    } catch {}
    const flags = win ? "gi" : "g";
    this.homeRes = [...forms].sort((a, b) => b.length - a.length).map((h) => new RegExp(`${esc(h)}(?![A-Za-z0-9_.-])`, flags));
    this.homeRes.push(/(?<![A-Za-z0-9])[A-Za-z]:(?:\\{1,2}|\/)Users(?:\\{1,2}|\/)[^\\/\s~"'<>]{1,6}~\d(?![A-Za-z0-9])/gi);
    const u = o.user;
    this.userRe = u.length >= 3 && !SKIP_USERS.has(u.toLowerCase()) ? new RegExp(`(?:(?<=\\\\[nrt])|(?<![A-Za-z0-9_]))${esc(u)}(?![A-Za-z0-9_])`, flags) : null;
    this.setHosts(o.hostNames);
  }
  setHosts(names) {
    const list = [...new Set(names.filter((n) => n.length >= 2 && !publicHostName(n)))].sort((a, b) => b.length - a.length);
    this.hostRe = list.length ? new RegExp(`(?:(?<=\\\\[nrt])|(?<![A-Za-z0-9_.-]))(?:${list.map(esc).join("|")})(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`, "gi") : null;
  }
  snapshot() {
    return new Map(this.counts);
  }
  restore(m) {
    this.counts = new Map(m);
  }
  finish(s, count = true) {
    return s.replace(MARKS, (c) => {
      const k = KINDS2[c.charCodeAt(0) - MARK_BASE];
      if (k === undefined)
        return "\uFFFD";
      if (count)
        this.counts.set(k, (this.counts.get(k) ?? 0) + 1);
      return k === "home" ? "~" : `<hidden:${k}>`;
    });
  }
  text(input) {
    return this.finish(this.raw(input));
  }
  input(v) {
    return this.finish(this.rawInput(v));
  }
  rawInput(v) {
    return JSON.stringify(this.walk(v ?? {}, "", false, ""));
  }
  walk(v, key, under, prog) {
    const own = key !== "" && secretName(key);
    const secret = under || own;
    const count = /tokens$/i.test(key);
    if (typeof v === "string") {
      if (secret && !(own ? keepValue(key, v) : placeholderValue(v)) && !(count && /^\d+$/.test(v)))
        return mark("secret");
      return this.raw(v);
    }
    if (typeof v === "number" && secret && !count)
      return mark("secret");
    if (Array.isArray(v)) {
      const p = prog || (typeof v[0] === "string" ? programOf(v[0]) : "");
      return v.map((x, i) => {
        const prev = v[i - 1];
        if (typeof x === "string" && typeof prev === "string" && (flagSecret(prev) || SHORT_PASSWORD(p, prev, x)) && !keepValue(prev, x))
          return mark("secret");
        return this.walk(x, key, secret, p);
      });
    }
    if (v !== null && typeof v === "object") {
      const o = v;
      const label = ["name", "key", "Name", "Key"].map((k) => o[k]).find((x) => typeof x === "string");
      const named = label !== undefined && secretName(label);
      const cmd = ["command", "cmd", "program", "executable"].map((k) => o[k]).find((x) => typeof x === "string");
      const p = cmd !== undefined ? programOf(cmd) : prog;
      const out = {};
      for (const [k, x] of Object.entries(o))
        out[this.raw(k)] = this.walk(x, k, secret || named && /^value$/i.test(k), p);
      return out;
    }
    return v;
  }
  valueEnd(s, from, shell, nameAt) {
    const c = s[from];
    if (c === undefined || c === `
` || c === "\r" || c === "=" || c === ">")
      return null;
    QUOTED.lastIndex = from;
    const q = QUOTED.exec(s);
    if (q)
      return from + q[0].length;
    if ("{[(<".includes(c))
      return null;
    if (shell) {
      SHELL_VALUE.lastIndex = from;
      const v = SHELL_VALUE.exec(s);
      if (!v)
        return null;
      const e = from + v[0].length - (v[0].endsWith(",") ? 1 : 0);
      return e > from ? e : null;
    }
    let e = lineValueEnd(s, from, lineContext(s, nameAt));
    if (e <= from)
      return null;
    if (/^[|>][+-]?\d*$/.test(s.slice(from, e)))
      e = blockEnd(s, nameAt, e);
    return e;
  }
  pairs(s) {
    let out = "";
    let at = 0;
    PAIR.lastIndex = 0;
    for (let m = PAIR.exec(s);m; m = PAIR.exec(s)) {
      const name = m[2];
      if (!secretName(name) || HEADER_NAME.test(name))
        continue;
      const from = m.index + m[0].length;
      const end = this.valueEnd(s, from, m[3] === "=", m.index);
      if (end === null)
        continue;
      const v = s.slice(from, end);
      if (keepValue(name, v) || /tokens$/i.test(name) && /^\d+(?![\w.])/.test(v))
        continue;
      if (name === "key" && m[3].trim() === "=" && /^(?:lambda|[A-Za-z_][A-Za-z_.]*(?:\(.*)?)\)*,?$/.test(v) && lineContext(s, m.index).flow)
        continue;
      out += `${s.slice(at, from)}${mark("secret")}`;
      at = end;
      PAIR.lastIndex = end;
    }
    return out + s.slice(at);
  }
  tokens(s) {
    let out = "";
    let at = 0;
    for (const m of s.matchAll(PUBLIC_DATA)) {
      const pub = m[1] ? `${PGP_BEGIN}${this.tokensIn(m[1])}${m[0].slice(PGP_BEGIN.length + m[1].length)}` : m[0];
      out += this.tokensIn(s.slice(at, m.index)) + pub;
      at = m.index + m[0].length;
    }
    return out + this.tokensIn(s.slice(at));
  }
  tokensIn(s) {
    return s.replace(TOKENISH, (m) => {
      if (NOT_A_KEY.test(m))
        return m;
      const b64 = /^[A-Za-z0-9+/]{32,}$/.test(m) && !m.split("/").some((p) => /^(?:[a-z]*|\d+)$/.test(p)) && keyLike(m);
      const whole = (/[+]|=$/.test(m) || b64) && !/^(?:\/|~|\.{1,2}\/)/.test(m);
      return (whole ? [m] : m.split(/([/.])/)).map((p) => keyLike(p) ? mark("token") : p).join("");
    });
  }
  raw(input) {
    let s = input.replace(MARKS, "\uFFFD");
    const sub = (re, rep) => {
      s = s.replace(re, (m, ...g) => rep(m, ...g) ?? m);
    };
    const hide = (kind) => (_m, pre) => `${pre}${mark(kind)}`;
    const whole = (kind) => () => mark(kind);
    const SECRET = mark("secret");
    const quotedOr = (rest) => `("[^"\\n]*"|'[^'\\n]*'|${rest})`;
    const named = (_m, pre, name, v) => secretName(name) && !keepValue(name, v) ? `${pre}${SECRET}` : null;
    sub(new RegExp(`-----BEGIN ${KEY_BLOCK}-----[\\s\\S]*?(?:${PRIVATE_KEY_END}|$)`, "g"), whole("private-key"));
    sub(new RegExp(`^[\\s\\S]*${PRIVATE_KEY_END}`), whole("private-key"));
    sub(/LS0tLS1CRUdJTi[A-Za-z0-9+/=]*/g, whole("private-key"));
    sub(/Private-Lines:[ \t]*\d+[\s\S]*?(?:Private-(?:MAC|Hash):[^\n]*|$)/g, whole("private-key"));
    sub(/\b([A-Za-z][A-Za-z0-9+.-]*):\/\/([^\s/?#"'<>`]*@[^\s/?#"'<>`]*)/g, (_m, scheme, auth) => `${scheme}://${mark("url-credentials")}@${stripUrl(`${scheme}://${auth}`).slice(scheme.length + 3)}`);
    sub(/(hooks\.slack\.com\/services\/)[A-Za-z0-9/_-]+/g, hide("token"));
    sub(/(discord(?:app)?\.com\/api\/webhooks\/\d+\/)[A-Za-z0-9_-]+/g, hide("token"));
    sub(/\b(bot)\d{5,}:[A-Za-z0-9_-]{30,}/g, hide("token"));
    sub(/([?&](?:sig|signature|key|X-Amz-(?:Signature|Credential|Security-Token))=)[^&\s"'#<>`]+/gi, hide("secret"));
    sub(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, whole("jwt"));
    sub(/\b((?:Proxy-)?Authorization|(?:Set-)?Cookie)(\\?["']?)([ \t]*[:=][ \t]*)(?:(\\?["'])((?:(?!\4)[^\n])*)|([^\r\n"'`\;}]+))/gi, (_m, name, q, sep, open, quoted, bare) => {
      const v = (quoted ?? bare ?? "").replace(/\s+$/, "");
      const scheme = /^(?:Bearer|Basic|Token|Digest|Bot|Negotiate)[ \t]+/i.exec(v)?.[0] ?? "";
      const rest = v.slice(scheme.length);
      if (placeholderValue(rest.split(/[ \t]/)[0]))
        return null;
      return `${name}${q}${sep}${open ?? ""}${scheme}${mark("token")}${(quoted ?? bare ?? "").slice(v.length)}`;
    });
    sub(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi, hide("token"));
    sub(/\b(?:sk-[A-Za-z0-9_-]{16,}|[sr]k_(?:live|test)_[A-Za-z0-9]{10,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{20,}|xox[a-z]-[A-Za-z0-9-]{10,}|xapp-[A-Za-z0-9-]{10,}|(?:AKIA|ASIA)[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{35}|ya29\.[A-Za-z0-9_-]{20,}|hf_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{36}|(?:fw|gsk|dckr_pat|glsa|shpat|whsec|r8|lsv2_(?:pt|sk))_[A-Za-z0-9_-]{12,}|(?:xai|pplx|nvapi|pypi)-[A-Za-z0-9_-]{16,}|tskey-[A-Za-z0-9-]{10,}|AGE-SECRET-KEY-1[0-9A-Z]{20,}|[0-9a-f]{32}\.[A-Za-z0-9]{8,})/g, whole("token"));
    sub(new RegExp(`\\b(mysql(?:dump|admin|sh)?\\b[^\\n;&|]*?[ \\t]-p)${quotedOr(`[^\\s"'-][^\\s"']*`)}`, "g"), hide("secret"));
    for (const [prog, flag] of PASSWORD_FLAGS) {
      const value = new RegExp(`([ \\t]${flag}[ \\t]*)${quotedOr(`[^\\s"'-][^\\s"']*`)}`, "g");
      sub(new RegExp(`\\b(${prog})\\b([^\\n;&|]*)`, "g"), (_m, p, args) => {
        const r = args.replace(value, (v, pre, pw) => placeholderValue(pw) ? v : `${pre}${SECRET}`);
        return r === args ? null : `${p}${r}`;
      });
    }
    sub(new RegExp(`\\b((?:7z[az]?|7zz|rar|unrar)\\b[^\\n;&|]*?[ \\t]-p)${quotedOr(`[^\\s"'-][^\\s"']*`)}`, "g"), hide("secret"));
    sub(/\b(htpasswd|mosquitto_passwd)\b([^\n;&|]*)/g, (_m, prog, args) => {
      const r = batchPassword(args);
      return r === null ? null : `${prog}${r}`;
    });
    sub(new RegExp(`\\b(wpa_passphrase[ \\t]+(?:"[^"\\n]*"|'[^'\\n]*'|[^\\s"']+)[ \\t]+)${quotedOr(`[^\\s"'|;&<>]+`)}`, "g"), hide("secret"));
    sub(/((?<![\w-])(?:-U[ \t]*|--user(?:name)?[ \t=]+)["']?[^\s%"']+%)[^\s"']+/g, hide("secret"));
    sub(/\b(lftp\b[^\n;&|]*?[ \t]-u[ \t]+["']?[^\s,"']+,)[^\s"']+/g, hide("secret"));
    sub(/\b([\w-]*freerdp\d?\b[^\n;&|]*?[ \t]\/p:)("[^"\n]*"|'[^'\n]*'|[^\s"']+)/g, hide("secret"));
    sub(/\b((?:echo|printf)[ \t]+(?:-[A-Za-z]+[ \t]+)*["']?[^\s:"'|]+:)([^\s"'|]+)(?=["']?[ \t]*\|[ \t]*(?:sudo[ \t]+)?chpasswd\b)/g, hide("secret"));
    sub(/\b(chpasswd\b[^\n;&|]*?<<<[ \t]*["']?[^\s:"']+:)[^\s"']+/g, hide("secret"));
    sub(new RegExp(`\\b(gh[ \\t]+secret[ \\t]+set\\b[^\\n;&|]*?[ \\t](?:--body|-b)(?:[ \\t]+|=))${quotedOr(`[^\\s"']+`)}`, "g"), hide("secret"));
    sub(/\b(ConvertTo-SecureString\b(?:[ \t]+-String)?[ \t]+)("[^"\n]*"|'[^'\n]*'|[^\s"'$(-][^\s"']*)/gi, hide("secret"));
    sub(/\b(curl\b[^\n;&|]*?[ \t](?:-u[ \t]*|--user[ \t=]+)["']?[^\s:"']*:)[^\s"']+/g, hide("secret"));
    sub(/\b((?:machine|login|account|default)\b[^\n]*?\bpassword[ \t]+)\S+/g, hide("secret"));
    sub(/(?<!\S)([A-Za-z0-9.*_-]+:(?:\d{2,5}|\*):[^:\s]+:[^:\s]+:)([^:\s]+)(?!\S)/g, hide("secret"));
    sub(new RegExp(`\\b(IDENTIFIED[ \\t]+(?:WITH[ \\t]+\\w+[ \\t]+)?(?:BY|AS)[ \\t]+(?:PASSWORD[ \\t]*\\(?[ \\t]*)?)(${QV})`, "gi"), hide("secret"));
    sub(new RegExp(`(?<![\\w-])(--?[A-Za-z][\\w-]*)([ \\t]+)(?!-)${quotedOr(`[^\\s"'\`;&|]+`)}`, "g"), (_m, flag, sp, v) => flagSecret(flag) && !keepValue(flag, v) ? `${flag}${sp}${SECRET}` : null);
    sub(/\b(setx(?:\.exe)?[ \t]+(?:\/[mM][ \t]+)?["']?([A-Za-z_][\w.-]*)["']?[ \t]+)("[^"\n]*"?|'[^'\n]*'?|[^\s"']+)/gi, named);
    sub(/\b(Env:[\\/]?([A-Za-z_][\w.-]*)["']?(?:[ \t]+-Value)?[ \t]+)(?![=:-])("[^"\n]*"?|'[^'\n]*'?|[^\s"';|)]+)/gi, named);
    sub(new RegExp(`(\\(\\s*["']([A-Za-z_][\\w.-]*)["']\\s*,\\s*)(${QV})`, "g"), named);
    sub(new RegExp(`((["'])(--?[A-Za-z][\\w-]*)\\2\\s*,\\s*)(${QV})`, "g"), (_m, pre, _q, flag, v) => flagSecret(flag) && !keepValue(flag, v) ? `${pre}${SECRET}` : null);
    sub(new RegExp(`((["']?)\\b(?:name|key)\\2[ \\t]*[:=][ \\t]*(["']?)([A-Za-z_][\\w.-]*)\\3[ \\t]*,?[ \\t]*(?:\\r?\\n[ \\t]*-?[ \\t]*)?(["']?)value\\5[ \\t]*[:=][ \\t]*)(${QV}|[^\\s,}\\]"'][^\\n,}\\]"']*)`, "gi"), (_m, pre, _q1, _q2, name, _q3, v) => {
      const val = v.replace(/\s+$/, "");
      return secretName(name) && !keepValue(name, val) ? `${pre}${SECRET}${v.slice(val.length)}` : null;
    });
    sub(new RegExp(`(?<![\\w.$-])((${NAME_WITH_WORD})[ \\t]+)(${QV})`, "gi"), (_m, pre, name, v) => secretName(name) && !HEADER_NAME.test(name) && !keepValue(name, v) ? `${pre}${SECRET}` : null);
    sub(/^([ \t]*([a-z][a-z0-9_]*) +)([^\s#-]\S*)(?=[ \t]*$)/gm, named);
    sub(new RegExp(`(?<![\\w.$=:/-])((${NAME_WITH_WORD})[ \\t]+(?:(?:is|was|ist|war|lautet)[ \\t]+)?)([A-Za-z0-9_+][A-Za-z0-9_.+/~-]{3,}={0,2})(?![^\\s,;)])`, "gi"), (_m, pre, name, v) => secretName(name) && !HEADER_NAME.test(name) && !/^(?:[a-z]+|[A-Z][a-z]+|[A-Z]+)[.,;:!?]?$/.test(v) && !/-$/.test(v) && !/^\d{1,3}$/.test(v) && !keepValue(name, v) ? `${pre}${SECRET}` : null);
    s = this.pairs(s);
    sub(/(?<![\w.%+-])([A-Za-z0-9][A-Za-z0-9._%+-]*)@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}(?![\w-])/g, (_m, local) => local === "git" ? null : mark("email"));
    for (const re of this.homeRes)
      sub(re, whole("home"));
    s = this.tokens(s);
    if (this.o.hosts) {
      const HOST = mark("host");
      const IP = mark("ip");
      if (this.hostRe)
        sub(this.hostRe, () => HOST);
      sub(/(?<![\w.])(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?![\w]|\.\d)/g, (m, a, b, c, d) => {
        if ([a, b, c, d].some((x) => Number(x) > 255))
          return null;
        if (a === "127" || m === "0.0.0.0")
          return null;
        return IP;
      });
      sub(/(?<![\w:.])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}(?![\w:.])/g, (m) => isIPv6(m) && m !== "::" && m !== "::1" ? IP : null);
      sub(new RegExp(`(?<![\\w.%+-])([A-Za-z_][\\w.-]*)@(?=[${HOST}${IP}])`, "g"), (_m, u) => GENERIC_LOGINS.has(u.toLowerCase()) ? null : `${mark("user")}@`);
    }
    if (this.userRe)
      sub(this.userRe, whole("user"));
    return s;
  }
}
function programOf(cmd) {
  return basename2(cmd.trim().split(/\s+/)[0] ?? "").replace(/\.exe$/i, "");
}
function readJsonl(file) {
  let text;
  try {
    text = readFileSync8(file, "utf8");
  } catch {
    return [];
  }
  return parseJsonl(text);
}
function parseJsonl(text) {
  const out = [];
  for (const line of text.split(`
`)) {
    if (line.trim() === "")
      continue;
    try {
      const r = JSON.parse(line);
      if (r !== null && typeof r === "object" && !Array.isArray(r))
        out.push(r);
    } catch {}
  }
  return out;
}
var message = (r) => r["message"] !== null && typeof r["message"] === "object" ? r["message"] : {};
var blocks = (r) => {
  const c = message(r)["content"];
  return Array.isArray(c) ? c.filter((b) => b !== null && typeof b === "object") : [];
};
function userText(r) {
  const c = message(r)["content"];
  if (typeof c === "string")
    return c;
  return blocks(r).filter((b) => b["type"] === "text" && typeof b["text"] === "string").map((b) => b["text"]).join(`
`);
}
function cleanUserText(t) {
  let s = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "");
  const name = /<command-name>([\s\S]*?)<\/command-name>/.exec(s);
  if (name) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(s);
    s = `${name[1].trim()}${args && args[1].trim() ? ` ${args[1].trim()}` : ""}`;
  }
  return s.trim();
}
function kitCommand(r) {
  if (r["type"] === "user" && r["isMeta"] !== true) {
    const t = userText(r);
    const tag = /<command-name>\/?([^<\s]+)<\/command-name>/.exec(t);
    const typed = /^\s*\/(\S+)/.exec(t);
    for (const m of [tag, typed]) {
      const k = m ? KIT_COMMANDS.exec(m[1]) : null;
      if (k)
        return k[1];
    }
  }
  if (r["type"] === "assistant") {
    for (const b of blocks(r)) {
      if (b["type"] !== "tool_use" || b["name"] !== "Skill")
        continue;
      const skill = b["input"]?.["skill"];
      const k = typeof skill === "string" ? KIT_COMMANDS.exec(skill) : null;
      if (k)
        return k[1];
    }
  }
  return null;
}
var tsOf = (r) => typeof r["timestamp"] === "string" ? r["timestamp"] : "";
function findSessions(projects) {
  const out = [];
  let dirs = [];
  try {
    dirs = readdirSync4(projects);
  } catch {
    return out;
  }
  for (const d of dirs) {
    const pd = join7(projects, d);
    let files = [];
    try {
      files = readdirSync4(pd).filter((f) => f.endsWith(".jsonl"));
    } catch {
      continue;
    }
    for (const f of files) {
      const file = join7(pd, f);
      let raw;
      try {
        raw = readFileSync8(file);
      } catch {
        continue;
      }
      if (!KIT_NAMES.some((n) => raw.includes(n)))
        continue;
      const records = parseJsonl(raw.toString("utf8"));
      const commands = [];
      let cwd = "";
      let first = "";
      let last = "";
      let firstText = "";
      for (const r of records) {
        const k = kitCommand(r);
        if (k && !commands.includes(k))
          commands.push(k);
        if (cwd === "" && typeof r["cwd"] === "string")
          cwd = r["cwd"];
        const ts = tsOf(r);
        if (ts !== "" && (r["type"] === "user" || r["type"] === "assistant")) {
          if (first === "" || ts < first)
            first = ts;
          if (ts > last)
            last = ts;
        }
        if (firstText === "" && r["type"] === "user" && r["isMeta"] !== true)
          firstText = cleanUserText(userText(r));
      }
      if (commands.length === 0)
        continue;
      out.push({ id: f.slice(0, -".jsonl".length), file, projectDir: pd, cwd, first, last, commands, firstText, records });
    }
  }
  return out.sort((a, b) => a.last < b.last ? 1 : a.last > b.last ? -1 : a.id.localeCompare(b.id));
}
function subagentsOf(s) {
  const dir = join7(s.projectDir, s.id, "subagents");
  let files = [];
  try {
    files = readdirSync4(dir).filter((f) => f.endsWith(".jsonl")).sort();
  } catch {
    return [];
  }
  return files.map((f) => {
    const id = f.replace(/^agent-/, "").replace(/\.jsonl$/, "");
    let type = "subagent";
    try {
      const meta = JSON.parse(readFileSync8(join7(dir, f.replace(/\.jsonl$/, ".meta.json")), "utf8"));
      if (typeof meta["agentType"] === "string")
        type = meta["agentType"];
    } catch {}
    const records = readJsonl(join7(dir, f)).sort((a, b) => tsOf(a) < tsOf(b) ? -1 : tsOf(a) > tsOf(b) ? 1 : 0);
    return { id, type, records };
  });
}
var ARG_FLAGS = new Set(["-b", "-c", "-D", "-E", "-e", "-F", "-I", "-i", "-J", "-L", "-l", "-m", "-O", "-o", "-p", "-Q", "-R", "-S", "-W", "-w", "-P"]);
var HOSTISH = /^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/;
var DDNS = "myfritz\\.net|duckdns\\.org|ts\\.net|dyndns\\.(?:org|info|biz|tv)|dynalias\\.(?:com|net|org)|homeip\\.net|no-ip\\.(?:org|biz|info|com)|" + "ddns\\.net|hopto\\.org|zapto\\.org|sytes\\.net|dynv6\\.net|dedyn\\.io|ddnss\\.de|spdns\\.(?:de|eu|org)|selfhost\\.(?:de|eu)|" + "dynu\\.(?:net|com)|freeddns\\.org|mooo\\.com|nabu\\.casa|ngrok(?:-free)?\\.(?:io|app|dev)|trycloudflare\\.com";
var LOCAL_SUFFIX = `(?:local|lan|home|internal|corp|intranet|localdomain|home\\.arpa|fritz\\.box|${DDNS})`;
var PRIVATE_SUFFIX = new RegExp(`\\.${LOCAL_SUFFIX}$`, "i");
var LOCAL_NAME = new RegExp(`(?:(?<=\\\\[nrt])|(?<![A-Za-z0-9_.\\\\-]))((?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\\.)+${LOCAL_SUFFIX})(?![A-Za-z0-9_-]|\\.[A-Za-z0-9])`, "gi");
var NOT_TLD = /^(?:json|txt|md|sh|py|ts|js|yaml|yml|toml|conf|cfg|ini|log|git|tar|gz|zip|pem|pub|key|lock)$/i;
var SERVICES = new Set(("localhost github gitlab bitbucket codeberg gitea forgejo sourcehut sr launchpad googlesource google amazon amazonaws aws azure " + "visualstudio microsoft docker cloudflare heroku vercel netlify npm npmjs pypi anthropic openai claude huggingface digitalocean hetzner").split(" "));
var COMMON_WORDS = new Set(("a about after again all also am an and any are as at back be been before big both but by call can come could day did do does done down " + "each end even every few find first for from get give go good got great had has have he help her here him his how i if in into is it its " + "just keep know last left let like line little long look made make man many may me more most much must my name need new next no not now " + "number of off old on once one only open or other our out over own part people place put read right run same say see set she should show " + "side small so some start still such take than that the their them then there these they thing think this those time to too try two under " + "up us use used very want was way we well went were what when where which while who why will with word work would write yes you your " + "server servers host hosts home office box main master backup media web www mail test tests dev prod production stage staging build " + "builder ci jump gateway router desktop laptop cloud storage data files file git docs shell remote local origin default config user users " + "admin root client service app api db database cache proxy vpn node nodes worker runner agent linux windows mac macos ubuntu debian " + "fedora arch alpine centos raspberry pi " + "der die das und ist nicht ein eine zu mit auf f\xFCr von im den dem des es sich auch als so wie wir ich sie er du bei nach noch nur oder " + "aber wenn dann schon hier da was wer wo alles mehr kein keine jetzt gut neu alt haus heim arbeit b\xFCro buero kiste rechner hallo ja nein " + "doch mal um aus vor \xFCber ueber unter durch bis ohne gegen zum zur vom beim ins").split(" "));
function publicHostName(name) {
  const n = name.toLowerCase();
  if (/^\d+(?:\.\d+)*$/.test(n) || n.includes(":"))
    return true;
  if (!n.includes("."))
    return COMMON_WORDS.has(n) || SERVICES.has(n) || SERVICES.has(n.split(/[-_]/)[0]);
  if (PRIVATE_SUFFIX.test(n))
    return false;
  const labels = n.split(".");
  if (/^(?:example|test|invalid|localhost)$/.test(labels[labels.length - 1]) || /(?:^|\.)example\.(?:com|org|net)$/.test(n))
    return true;
  return SERVICES.has(labels[labels.length - 2]);
}
var RECEIVERS = new Set("self this that ctx env src opts options args cfg config conf settings paths path process user dirs info state props params result data".split(" "));
function codeLike(name) {
  const m = /^(?:.*\.)?([^.]+)\.(home|local)$/i.exec(name);
  if (!m)
    return false;
  return m[2] !== m[2].toLowerCase() || m[1].length < 3 || RECEIVERS.has(m[1].toLowerCase());
}
function hostCandidate(name, from) {
  if (!HOSTISH.test(name) || publicHostName(name))
    return false;
  if (from === "config")
    return true;
  if (name.includes(".")) {
    if (PRIVATE_SUFFIX.test(name))
      return from === "target" || !codeLike(name);
    const tld = name.slice(name.lastIndexOf(".") + 1);
    return from === "target" && /^[A-Za-z]{2,24}$/.test(tld) && !NOT_TLD.test(tld);
  }
  return (from === "target" || from === "url") && /[0-9-]/.test(name) && /[A-Za-z]/.test(name);
}
function shellHosts(cmd) {
  const out = [];
  const host = (t) => {
    const h = t.replace(/^["']|["']$/g, "").replace(/^[^@]*@/, "").replace(/:.*$/, "");
    if (HOSTISH.test(h) && !/^\d+(?:\.\d+)*$/.test(h))
      out.push(h);
  };
  const jumps = (list) => {
    for (const h of list.replace(/^["']|["']$/g, "").split(","))
      host(h);
  };
  for (const seg of cmd.split(/[;&|\n()]+/)) {
    const tok = seg.trim().split(/\s+/);
    for (let i = 0;i < tok.length; i++) {
      const prog = basename2(tok[i]);
      if (prog === "ssh" || prog === "mosh") {
        for (let j = i + 1;j < tok.length; j++) {
          const t = tok[j];
          if (t.startsWith("-")) {
            const pj = /^-o["']?ProxyJump=(.+)$/i.exec(t) ?? (t === "-o" ? /^["']?ProxyJump=(.+)$/i.exec(tok[j + 1] ?? "") : null);
            if (t === "-J")
              jumps(tok[++j] ?? "");
            else if (t.startsWith("-J"))
              jumps(t.slice(2));
            else if (pj) {
              jumps(pj[1]);
              if (t === "-o")
                j++;
            } else if (ARG_FLAGS.has(t))
              j++;
            continue;
          }
          host(t);
          break;
        }
      } else if (prog === "scp" || prog === "sftp" || prog === "rsync") {
        for (const t of tok.slice(i + 1))
          if (!t.startsWith("-") && !t.includes("://") && /^[^/]+:/.test(t))
            host(t);
        if (prog === "sftp") {
          const t = tok.slice(i + 1).find((x) => !x.startsWith("-"));
          if (t)
            host(t);
        }
      }
    }
  }
  return out;
}
function textHosts(text) {
  const out = [];
  for (const m of text.matchAll(/\b([A-Za-z][A-Za-z0-9+.-]*):\/\/(?:[^\s/@]*@)?([A-Za-z0-9][A-Za-z0-9.-]*)/g)) {
    const h = m[2].replace(/\.$/, "");
    if (hostCandidate(h, /^(?:ssh|sftp|scp|rsync|git\+ssh|ssh\+git)$/i.test(m[1]) ? "target" : "url"))
      out.push(h);
  }
  for (const m of text.matchAll(/(?:(?<=\\[nrt])|(?<![\w.\\-]))git@([A-Za-z0-9][A-Za-z0-9.-]*[A-Za-z0-9])[:/]/g))
    if (hostCandidate(m[1], "target"))
      out.push(m[1]);
  for (const m of text.matchAll(LOCAL_NAME))
    if (hostCandidate(m[1], "text"))
      out.push(m[1]);
  return [...new Set(out)];
}
function doctorHosts(text) {
  const out = textHosts(text);
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith("repo\t"))
      continue;
    for (const remote of (line.split("\t")[2] ?? "").split(", ")) {
      const url = remote.slice(remote.indexOf(" ") + 1).trim();
      const h = /^[A-Za-z][\w+.-]*:\/\/(?:[^/@\s]*@)?([^/:?#\s]+)/.exec(url)?.[1] ?? /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)/.exec(url)?.[1];
      if (h && hostCandidate(h, "target"))
        out.push(h);
    }
  }
  return out;
}
function sshConfigHosts(home) {
  let text = "";
  try {
    const p = join7(home, ".ssh", "config");
    if (!statSync10(p).isFile())
      return [];
    text = readFileSync8(p, "utf8");
  } catch {
    return [];
  }
  const out = [];
  for (const block of text.split(/^(?=[ \t]*(?:Host|Match)\b)/im)) {
    const real = /^[ \t]*HostName[ \t]+(\S+)/im.exec(block)?.[1];
    if (real && !/^[0-9a-fA-F.:]+$/.test(real) && publicHostName(real))
      continue;
    out.push(...sshHosts(block.split(/\r?\n/)[0]));
    if (real)
      out.push(real);
  }
  return out.filter((h) => hostCandidate(h, "config"));
}
function stringsOf(v, out = []) {
  if (typeof v === "string")
    out.push(v);
  else if (Array.isArray(v))
    for (const x of v)
      stringsOf(x, out);
  else if (v && typeof v === "object")
    for (const x of Object.values(v))
      stringsOf(x, out);
  return out;
}
var TEXT_MAX = 6000;
var INPUT_MAX = 600;
var RESULT_LINES = 15;
var RESULT_MAX = 1500;
function clip(s, max, note) {
  return s.length > max ? `${s.slice(0, max)}
${note(s.slice(max))}` : s;
}
function clipResult(s, note) {
  const lines = s.split(`
`);
  let out = s;
  if (lines.length > RESULT_LINES)
    out = `${lines.slice(0, RESULT_LINES).join(`
`)}
[... ${lines.length - RESULT_LINES} more lines cut]`;
  return clip(out, RESULT_MAX, note);
}
function fenced(text) {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const f = "`".repeat(longest + 1);
  return `${f}text
${text}
${f}
`;
}
var when = (ts) => ts ? ts.replace("T", " ").replace(/\.\d+/, "").replace(/Z$/, "") : "(no time)";
function resultText(b) {
  const c = b["content"];
  if (typeof c === "string")
    return c;
  if (Array.isArray(c))
    return c.map((x) => x && x["type"] === "text" && typeof x["text"] === "string" ? x["text"] : `[${String(x?.["type"] ?? "part")}]`).join(`
`);
  return "";
}
function entries(records, red, level) {
  const out = [];
  const chars = (rest) => `[... ${red.finish(rest, false).length} more characters cut]`;
  const shown = (t, max) => red.finish(clip(red.raw(t), max, chars));
  let metaSaid = false;
  let speaker = "";
  for (const r of records) {
    const ts = when(tsOf(r));
    if (r["type"] === "user") {
      if (r["isMeta"] === true) {
        if (!metaSaid)
          out.push(() => `${level} ${ts} user

(the text of a skill was loaded; left out)
`);
        if (!metaSaid)
          speaker = "user";
        metaSaid = true;
        continue;
      }
      const t = cleanUserText(userText(r));
      if (t !== "") {
        out.push(() => `${level} ${ts} user

${shown(t, TEXT_MAX)}
`);
        speaker = "user";
      }
      for (const b of blocks(r)) {
        if (b["type"] !== "tool_result")
          continue;
        const err = b["is_error"] === true ? " (error)" : "";
        out.push(() => `${level}# result${err}

${fenced(red.finish(clipResult(red.raw(resultText(b)), chars)))}`);
      }
    } else if (r["type"] === "assistant") {
      const model = typeof message(r)["model"] === "string" ? ` (${message(r)["model"]})` : "";
      const heading = `${level} ${ts} assistant${model}

`;
      for (const b of blocks(r)) {
        if (b["type"] === "text" && typeof b["text"] === "string" && b["text"].trim() !== "") {
          const text = b["text"];
          out.push(() => `${heading}${shown(text.trim(), TEXT_MAX)}
`);
          speaker = "assistant";
        } else if (b["type"] === "tool_use") {
          const input = b["input"];
          const name = String(b["name"] ?? "?");
          const head = speaker === "assistant" ? "" : heading;
          speaker = "assistant";
          out.push(() => {
            const json = red.rawInput(input);
            return `${head}${level}# tool: ${name}

${fenced(red.finish(json.length > INPUT_MAX ? `${json.slice(0, INPUT_MAX)}
[... input cut]` : json))}`;
          });
        }
      }
    }
  }
  return out;
}
function kitVersion(root, env) {
  const b = basename2(root);
  if (/^\d+\.\d+/.test(b))
    return b;
  if (existsSync5(join7(root, ".git"))) {
    const r = spawnSync5("git", ["-C", root, "describe", "--tags", "--always", "--dirty"], { env: gitEnv(env), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    if (r.status === 0 && r.stdout.trim() !== "")
      return `${r.stdout.trim()} (git)`;
  }
  return "unknown";
}
function systemName() {
  let pretty = "";
  if (process.platform === "linux") {
    try {
      const m = /^PRETTY_NAME=(.*)$/m.exec(readFileSync8("/etc/os-release", "utf8").replaceAll("\r", ""));
      if (m)
        pretty = ` (${m[1].replace(/^["']|["']$/g, "")})`;
    } catch {}
  }
  return `${os.type()} ${os.release()} ${os.arch()}${pretty}`;
}

class Usage extends Error {
}
async function feedback(args, env, io, opts) {
  const home = homeOf(env);
  const config = env["CLAUDE_CONFIG_DIR"] || join7(home, ".claude");
  const projects = join7(config, "projects");
  const user = env["USER"] || env["LOGNAME"] || env["USERNAME"] || basename2(home);
  const usage = () => {
    io.err(`${USAGE2}
`);
    return 2;
  };
  const [cmd, ...rest] = args;
  if (cmd === "-h" || cmd === "--help") {
    io.out(`${USAGE2}
`);
    return 0;
  }
  if (cmd !== "list" && cmd !== "write")
    return usage();
  let hosts = true;
  let kb = DEFAULT_KB;
  const wanted = [];
  try {
    for (let i = 0;i < rest.length; i++) {
      const a = rest[i];
      if (cmd === "write" && a === "--no-hosts")
        hosts = false;
      else if (cmd === "write" && a === "--max-kb") {
        const v = rest[++i];
        if (v === undefined || !/^[1-9]\d{0,6}$/.test(v) || Number(v) < MIN_KB)
          throw new Usage;
        kb = Number(v);
      } else if (cmd === "write" && !a.startsWith("-"))
        wanted.push(a);
      else
        throw new Usage;
    }
  } catch {
    return usage();
  }
  const sessions = findSessions(projects);
  const plain = new Redactor({ home, user, hosts: false, hostNames: [] });
  const oneLine = (s) => s.replace(/[\t\r\n]+/g, " ");
  if (sessions.length === 0) {
    io.out(`none	${oneLine(plain.text(projects))}
`);
    return 1;
  }
  if (cmd === "list") {
    for (const s of sessions) {
      const first = oneLine(plain.text(s.firstText.split(`
`)[0])).slice(0, 80);
      io.out(`session	${s.id}	${when(s.last).slice(0, 16)}	${oneLine(plain.text(s.cwd))}	${s.commands.join(",")}	${first}
`);
    }
    return 0;
  }
  const chosen = [];
  for (const w of wanted) {
    const hit = sessions.filter((s) => s.id === w || s.id.startsWith(w));
    const exact = hit.find((s) => s.id === w);
    if (!exact && hit.length !== 1) {
      io.err(hit.length === 0 ? `ack-feedback: no session of the kit starts with ${w}.
ack-feedback: run ack-feedback list and take an id from it.
` : `ack-feedback: more than one session starts with ${w}.
ack-feedback: give more of its id (ack-feedback list shows them).
`);
      return 2;
    }
    const s = exact ?? hit[0];
    if (!chosen.includes(s))
      chosen.push(s);
  }
  if (chosen.length === 0)
    chosen.push(sessions[0]);
  chosen.sort((a, b) => a.last < b.last ? -1 : a.last > b.last ? 1 : 0);
  const subs = new Map(chosen.map((s) => [s.id, subagentsOf(s)]));
  let doctorOut = "";
  try {
    doctorOut = opts.doctorText ? await opts.doctorText() : await runDoctorText(env, opts.root);
  } catch {
    doctorOut = "(ack-doctor could not run)";
  }
  const machine = opts.hostname ?? os.hostname();
  const names = [...sshConfigHosts(home), ...[machine, machine.split(".")[0]].filter((h) => hostCandidate(h, "config")), ...doctorHosts(doctorOut)];
  const allRecords = chosen.flatMap((s) => [...s.records, ...subs.get(s.id).flatMap((a) => a.records)]);
  for (const r of allRecords) {
    for (const t of stringsOf(message(r)["content"]))
      names.push(...textHosts(t), ...shellHosts(t).filter((h) => hostCandidate(h, "target")));
  }
  const red = new Redactor({ home, user, hosts, hostNames: names });
  const versions = [...new Set(allRecords.map((r) => r["version"]).filter((v) => typeof v === "string"))].sort();
  const models = [...new Set(allRecords.filter((r) => r["type"] === "assistant").map((r) => message(r)["model"]).filter((m) => typeof m === "string" && m !== "<synthetic>"))].sort();
  const now = (opts.now ?? (() => new Date))();
  const stamp = now.toISOString().replace("T", " ").slice(0, 16);
  const hostsSaid = hosts ? "Host names and IP addresses are hidden as well, with the user name before them (sam@): the names of ~/.ssh/config and " + "this machine, the git remotes ack-doctor names, and in the sessions the targets of ssh (also its jump hosts), scp, rsync " + "and git@ and names such as nas.lan or a dynamic DNS name such as box.myfritz.net; a plain word or a service such as github stays." : "Host names and IP addresses are not hidden (the user chose so).";
  const head = `# agent-construction-kit feedback export

<!-- ack-feedback: schema=1 -->

` + `Written by ack-feedback on ${stamp} UTC. It holds ${chosen.length} Claude Code session(s) in which a command of ` + `agent-construction-kit ran, so that its author can see what happened. Nothing was sent: whoever has this file ` + `decides whether to pass it on. Keys, tokens, passwords, e-mail addresses, the home folder (shown as ~) and the user ` + `name are hidden. ${hostsSaid} Every hidden piece reads <hidden:KIND>; long tool inputs and results are shortened, ` + `with a note where; the counts at the end are of what this file holds. Hiding works on patterns: the value next to ` + `any name with key, token, secret, pass, pwd, auth, credential, cookie, private, psk or community in it goes (with ` + `session only as a whole name such as session_id, and not when it is a UUID), the password after a password flag of ` + `programs such as sshpass, mysql, ipmitool or htpasswd, and any long mix of upper and lower case letters and digits ` + `(as token), which may take an id or a name with it. A password in prose that does not name it, a customer or project ` + `name stays, and so do real names of people (an author line of git log, git config user.name): look for them ` + `before you pass the file on. The names of tools and subagents stay, since they show what ran; an MCP tool's name ` + `carries the name its server was given. A user name shorter than three letters, or a common one such as root or ` + `admin, stays as a word; paths in the home folder are hidden all the same.

` + `## Machine

` + `- kit: ${red.text(kitVersion(opts.root, env))}
- Claude Code: ${red.text(versions.join(", ")) || "unknown"}
- system: ${red.text(systemName())}
` + `- models: ${red.text(models.join(", ")) || "none named"}
- sessions: ${chosen.map((s) => s.id).join(", ")}

` + `### ack-doctor

${fenced(red.text(doctorOut.replace(/\n+$/, "")))}
`;
  const max = kb * 1024;
  const RESERVE = 1024;
  const parts = [];
  for (const s of chosen) {
    parts.push(() => `## Session ${s.id}

- folder: ${s.cwd ? red.text(s.cwd) : "unknown"}
- from ${when(s.first)} to ${when(s.last)} UTC
- commands: ${s.commands.join(", ")}
`);
    parts.push(...entries(s.records, red, "###"));
    for (const a of subs.get(s.id)) {
      parts.push(() => `### Subagent ${a.type} (${a.id})
`);
      parts.push(...entries(a.records, red, "####"));
    }
  }
  let body = "";
  let used = Buffer.byteLength(head);
  let kept = 0;
  for (;kept < parts.length; kept++) {
    const before = red.snapshot();
    const c = `${parts[kept]()}
`;
    const n = Buffer.byteLength(c);
    if (used + n + RESERVE > max) {
      red.restore(before);
      break;
    }
    body += c;
    used += n;
  }
  const cut = parts.length - kept;
  if (cut > 0)
    body += `[cut: the export reached its limit of ${kb} KB; ${cut} more entries left out]

`;
  const tally = new Map([...red.counts].sort((a, b) => a[0].localeCompare(b[0])));
  const foot = `## Hidden

${tally.size ? [...tally].map(([k, n]) => `- ${k}: ${n}`).join(`
`) : "- nothing"}
`;
  const text = head + body + foot;
  const short = chosen[chosen.length - 1].id.slice(0, 8);
  const day = now.toISOString().slice(0, 10);
  let path = "";
  let fd = -1;
  for (let n = 1;n < 100 && fd < 0; n++) {
    path = join7(home, `ack-feedback-${day}-${short}${n > 1 ? `-${n}` : ""}.md`);
    try {
      fd = openSync4(path, "wx", 384);
    } catch (e) {
      if (e.code !== "EEXIST") {
        io.err(`ack-feedback: cannot write ${path}.
ack-feedback: check that the home folder is writable, then run this again.
`);
        return 1;
      }
    }
  }
  if (fd < 0) {
    io.err(`ack-feedback: there are 99 exports of this session for today in ${home} already.
ack-feedback: remove the ones not needed, then run this again.
`);
    return 1;
  }
  try {
    try {
      fchmodSync(fd, 384);
    } catch {}
    writeSync3(fd, text);
  } finally {
    closeSync4(fd);
  }
  io.out(`file	${path}	${Buffer.byteLength(text)}
`);
  for (const s of chosen)
    io.out(`session	${s.id}
`);
  for (const [k, n] of tally)
    io.out(`hidden	${k}	${n}
`);
  if (cut > 0)
    io.out(`cut	${cut}
`);
  return 0;
}
async function runDoctorText(env, root) {
  let out = "";
  await doctor(env, { out: (t) => out += t, err: (t) => out += t }, { root });
  return out;
}
function runFeedback(args, root) {
  return feedback(args, process.env, stdio, { root });
}

// src/cmd/team.ts
var TAB2 = "\t";

class Exit extends Error {
  code;
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}
var ACK_FILES = ["ack.md", ".ack.md", ".claude/ack.md"];
var KEY_KINDS = ["private-key", "url-credentials", "token", "jwt"];
function keyOnLine(line) {
  const r = new Redactor({ home: "", user: "", hosts: false, hostNames: [] });
  const red = r.text(line);
  if (KEY_KINDS.some((k) => r.counts.has(k)))
    return true;
  if (!r.counts.has("secret"))
    return false;
  let a = 0;
  while (a < line.length && a < red.length && line[a] === red[a])
    a++;
  let b = 0;
  while (b < line.length - a && b < red.length - a && line[line.length - 1 - b] === red[red.length - 1 - b])
    b++;
  const v = line.slice(a, line.length - b).trim().replace(/^["']+|["']+$/g, "");
  return !/\s/.test(v) && (/\d/.test(v) || v.length >= 20);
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
    return readFileSync9(path, "utf8");
  } catch {
    return null;
  }
}
function isFile3(p) {
  try {
    return statSync11(p).isFile();
  } catch {
    return false;
  }
}
function isDir2(p) {
  try {
    return statSync11(p).isDirectory();
  } catch {
    return false;
  }
}
function isLink(p) {
  try {
    return lstatSync3(p).isSymbolicLink();
  } catch {
    return false;
  }
}
function readable(p) {
  try {
    accessSync3(p, constants4.R_OK);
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
function permRules(text, list) {
  const entries = [];
  let present = false;
  let depth = 0;
  let top = "";
  let key = "";
  let inPerm = false;
  let inList = false;
  for (let i = 0;i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"')
        j += text[j] === "\\" ? 2 : 1;
      const s = text.slice(i + 1, j);
      if (inList && depth === 3)
        entries.push(s);
      else if (depth === 1)
        top = s;
      else if (inPerm && depth === 2)
        key = s;
      i = j;
    } else if (c === "{" || c === "[") {
      depth++;
      if (depth === 2 && c === "{" && top === "permissions") {
        inPerm = true;
        key = "";
      } else if (depth === 3 && c === "[" && inPerm && key === list) {
        inList = true;
        present = true;
      }
    } else if (c === "}" || c === "]") {
      depth--;
      if (depth <= 2)
        inList = false;
      if (depth <= 1)
        inPerm = false;
      if (depth <= 0)
        break;
    }
  }
  return { entries, present };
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
var SHARED_LINE = /^\s*(?:[-*]\s*)?project\s*:\s*shared\s*(?:,|$)/i;
var OCTET = "(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)";
var PRIVATE_IP = new RegExp(`(?:(?<![A-Za-z\\d.])|(?<=\\\\[nrt]))(?:10(?:\\.${OCTET}){3}|172\\.(?:1[6-9]|2\\d|3[01])(?:\\.${OCTET}){2}|192\\.168(?:\\.${OCTET}){2})(?!\\.?\\d)`, "g");
function privateIp(line) {
  for (const m of line.matchAll(PRIVATE_IP)) {
    const len = /^\/(\d{1,2})(?!\w|\.\w)/.exec(line.slice(m.index + m[0].length))?.[1];
    const addr = m[0].split(".").reduce((a, o) => a * 256 + Number(o), 0);
    if (len === undefined || Number(len) > 31 || addr % 2 ** (32 - Number(len)) !== 0)
      return m[0];
  }
  return null;
}
var FORGES = new Set(["github.com", "gitlab.com", "codeberg.org", "bitbucket.org", "ssh.github.com", "altssh.gitlab.com"]);
function escapeRx(s) {
  return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}
function homePattern(home) {
  const h = home.replace(/[/\\]+$/, "");
  if (h === "" || /^[A-Za-z]:$/.test(h))
    return null;
  const parts = h.split(/[/\\]+/).map(escapeRx);
  if (DRIVE.test(h)) {
    const d = `[${h[0].toLowerCase()}${h[0].toUpperCase()}]`;
    parts[0] = `(?:${d}:|\\/(?:mnt\\/|cygdrive\\/)?${d})`;
  }
  return parts.join("[/\\\\]+");
}
function machineName(h) {
  return /^[a-z0-9._-]+$/.test(h) && /[.\-0-9]/.test(h) && !/^localhost6?(?:\.|$)/.test(h) && !FORGES.has(h);
}
function sshConfigNames(home) {
  const text = home === "" ? null : readText(`${home}/.ssh/config`);
  if (text === null)
    return [];
  const out = [];
  for (const raw of lines(text)) {
    const m = /^\s*(?:host|hostname)(?:\s*=\s*|\s+)(.*)$/i.exec(raw.replace(/\r$/, ""));
    if (!m)
      continue;
    for (const v of m[1].replace(/(^|\s)#.*$/, "").trim().split(/\s+/)) {
      const h = v.replace(/^["']|["']$/g, "");
      if (h !== "" && !/[*?!%]/.test(h))
        out.push(h);
    }
  }
  return out;
}
function fixedFiles(dir, listed) {
  const skip = new Set(["settings.local.json", "skilletor.local.json", "skilletor.lock.json"]);
  const keeps = (rel) => {
    const name = rel.slice(rel.lastIndexOf("/") + 1);
    return /\.(?:md|json)$/.test(name) && !name.startsWith(".local.") && !skip.has(name) && isFile3(`${dir}/${rel}`);
  };
  let hits = [];
  if (listed !== null)
    hits = listed.filter((r) => r.startsWith(".claude/") && keeps(r));
  else {
    const walk = (rel) => {
      let entries;
      try {
        entries = readdirSync5(`${dir}/${rel}`, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const r = `${rel}/${e.name}`;
        if (e.isDirectory()) {
          if (r !== ".claude/worktrees")
            walk(r);
        } else if (keeps(r))
          hits.push(r);
      }
    };
    walk(".claude");
  }
  return ["CLAUDE.md", ...[...new Set(hits)].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))];
}
function findMd(root, kinds) {
  const hits = [];
  const walk = (dir) => {
    let entries;
    try {
      entries = readdirSync5(dir, { withFileTypes: true });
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
    if (line.startsWith(" ") || line.startsWith(TAB2)) {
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
  shareDir;
  hostname;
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
  constructor(env, io, self, shareDir, hostname) {
    this.env = env;
    this.io = io;
    this.self = self;
    this.shareDir = shareDir;
    this.hostname = hostname;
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
    const t = text.replaceAll(TAB2, " ").replaceAll("\r", "").replaceAll(`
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
    const r = spawnSync6("git", ["-C", cwd, ...args], { encoding: "utf8", env: gitEnv(this.env) });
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
        text = readFileSync9(f, "latin1");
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
  homelabSuffixes() {
    if (!this.shareDir)
      return [];
    let text;
    try {
      text = readFileSync9(`${this.shareDir}/homelab/index.yaml`, "utf8");
    } catch {
      return [];
    }
    const out = [];
    let inEntries = false;
    for (const line of text.split(/\r?\n/)) {
      if (/^\S/.test(line) && !line.startsWith("#"))
        inEntries = /^entries\s*:/.test(line);
      if (!inEntries)
        continue;
      const id = /^\s*-\s*\{\s*id:\s*([a-z0-9-]+)/.exec(line);
      if (id)
        out.push(id[1]);
      const agent = /[{,]\s*agent:\s*([a-z0-9-]+)/.exec(line);
      if (agent)
        out.push(agent[1]);
    }
    return out;
  }
  checkLeaf() {
    const systems = ["proxmox", "nas", "network", "backup", "containers", "dns", "monitoring", "home"];
    const leaf = ["scout", "researcher", "reviewer", "test-writer", "doc-writer", "adr-auditor", "release-manager", ...systems];
    const lab = globDirs(this.dir).includes("INDEX.md") || this.agNames.some((n) => systems.some((s) => n.endsWith(`-${s}`)));
    if (lab)
      leaf.push(...this.homelabSuffixes());
    for (let i = 0;i < this.agNames.length; i++) {
      if (!leaf.some((r) => this.agNames[i].endsWith(`-${r}`)))
        continue;
      if (hasWord(this.agDis[i], "Agent"))
        this.emit("leaf", "ok", this.agFiles[i], "");
      else
        this.emit("leaf", "warn", this.agFiles[i], "The role starts no agents, yet Agent is not in its disallowedTools. Add Agent to disallowedTools; a line in the body does not stop it.");
    }
  }
  settingsGuard() {
    const root = `${this.dir}/.claude/rules`;
    let rules;
    if (this.gitTop === "") {
      rules = findMd(root, "file").map((path) => path.slice(this.dir.length + 1));
    } else {
      const listed = this.git(this.dir, "ls-files", "-z", "-co", "--exclude-standard", "--", ".claude/rules");
      if (!listed.ok)
        return null;
      rules = listed.out.split("\x00").filter((path) => path !== "");
    }
    for (const rel of rules) {
      const path = `${this.dir}/${rel}`;
      if (!rel.endsWith(".md") || rel.slice(rel.lastIndexOf("/") + 1).startsWith(".local.") || isLink(path) || !isFile3(path))
        continue;
      const text = readText(path);
      if (text === null || text === "")
        continue;
      const line = trim(text.split(`
`)[0].replace(/^\uFEFF/, "").replace(/\r$/, ""));
      if (!(line.startsWith("<!-- ack:") && line.endsWith("-->") && line.length >= 12))
        continue;
      const header = line.slice("<!-- ack:".length, -"-->".length);
      const setting = /(?:^|[ \t])settings_guard=(public-push|none)(?=[ \t]|$)/.exec(header)?.[1];
      if (setting === "public-push" || setting === "none")
        return setting;
    }
    return null;
  }
  checkGuard() {
    const guard = this.settingsGuard();
    const rel = ".claude/settings.json";
    if (guard === null) {
      this.emit("guard", "warn", rel, "The ACK rule header has no settings_guard value. Add settings_guard=public-push or settings_guard=none to migrate its settings check.");
      return;
    }
    const text = readText(`${this.dir}/${rel}`) ?? "";
    const ask = permRules(text, "ask");
    const deny = permRules(text, "deny");
    if (guard === "public-push") {
      const required = ["Bash(git push *)", "Bash(git * push *)"];
      const missing = required.filter((rule) => !ask.entries.includes(rule));
      if (missing.length === 0)
        this.emit("guard", "ok", rel, "");
      else
        this.emit("guard", "warn", rel, `The project's top-level permissions.ask lacks: ${missing.join(", ")}. Add the two public-push forms.`);
      return;
    }
    const lists = [ask.present ? "ask" : "", deny.present ? "deny" : ""].filter((list) => list !== "");
    if (lists.length === 0)
      this.emit("guard", "ok", rel, "");
    else
      this.emit("guard", "warn", rel, `The ACK header says settings_guard=none, but committed top-level permissions.${lists.join(" and permissions.")} list${lists.length === 1 ? " is" : "s are"} present. Repair only the kit's former guard entries and preserve user-defined permission entries.`);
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
      if (t.startsWith("    ") || t.startsWith(TAB2))
        continue;
      t = t.replace(/^ +/, "");
      const marks = /^#*/.exec(t)[0];
      if (marks.length < 1 || marks.length > 6)
        continue;
      t = t.slice(marks.length);
      if (!(t === "" || t.startsWith(" ") || t.startsWith(TAB2)))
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
  ackFiles() {
    return ACK_FILES.filter((rel) => {
      const p = `${this.dir}/${rel}`;
      try {
        lstatSync3(p);
      } catch {
        return false;
      }
      return !isDir2(p);
    });
  }
  checkShared() {
    const counts = this.ackFiles()[0];
    if (counts === undefined)
      return;
    const p = `${this.dir}/${counts}`;
    const text = isFile3(p) && readable(p) ? readText(p) : null;
    if (text === null || !lines(text).some((l) => SHARED_LINE.test(l.replace(/\r$/, ""))))
      return;
    const homes = [this.env["HOME"], this.env["USERPROFILE"]].flatMap((h) => homePattern(h ?? "") ?? []);
    const home = homes.length === 0 ? null : new RegExp(`(?:(?<![\\p{L}\\p{N}_.\\/\\\\-])|(?<=file:\\/+|\\\\[nrt]))(?:${homes.join("|")})(?![\\p{L}\\p{N}_-]|\\.[\\p{L}\\p{N}_-])`, process.platform === "win32" ? "iu" : "u");
    const machine = this.hostname ?? osHostname();
    const names = [...new Set([machine, machine.split(".")[0], ...sshConfigNames(this.home)].map((h) => h.toLowerCase()))].filter(machineName);
    const hosts = names.map((h) => new RegExp(`(?<![A-Za-z0-9_.-])${escapeRx(h)}(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])`, "i"));
    const ls = this.gitTop === "" ? null : this.git(this.dir, "ls-files", "-z", "-co", "--exclude-standard", "--", ".claude");
    const files = fixedFiles(this.dir, ls?.ok ? ls.out.split("\x00").filter((r) => r !== "") : null);
    let hit = false;
    for (const rel of files) {
      const f = `${this.dir}/${rel}`;
      const body = isFile3(f) && readable(f) ? readText(f) : null;
      if (body === null)
        continue;
      const all = lines(body);
      for (let i = 0;i < all.length; i++) {
        const line = all[i].replace(/\r$/, "");
        let what = "";
        let m;
        let ip;
        if (home?.test(line))
          what = "a home path";
        else if (m = hosts.map((rx) => rx.exec(line)).find((x) => x !== null) ?? null)
          what = `the host ${m[0]}`;
        else if ((ip = privateIp(line)) !== null)
          what = `the address ${ip}`;
        if (what === "")
          continue;
        this.emit("shared", "warn", rel, `line ${i + 1} names ${what}, and a shared project's fixed files name no machine of yours. Move it to .claude/rules/.local.<name>.md, which git does not keep.`);
        hit = true;
        break;
      }
    }
    if (!hit)
      this.emit("shared", "ok", counts, "");
  }
  checkAck() {
    const there = this.ackFiles();
    if (there.length === 0) {
      this.emit("ack", "warn", ".ack.md", "no ACK file (ack.md, .ack.md or .claude/ack.md): /agent-setup writes .ack.md with this project's decisions.");
      return;
    }
    const counts = there[0];
    const notes = [];
    let status = "ok";
    for (const rel of there) {
      const p = `${this.dir}/${rel}`;
      const text = isFile3(p) && readable(p) ? readText(p) : null;
      if (text === null) {
        if (rel === counts) {
          this.emit("ack", "missing", rel, "cannot be read: check its permissions, then run ack-team check again.");
          return;
        }
        continue;
      }
      const n = lines(text).findIndex((l) => keyOnLine(l.replace(/\r$/, "")));
      if (n >= 0 && notes.length === 0) {
        notes.push(`line ${n + 1} of ${rel} looks like a key: take it out of the file; if the file was shared or committed, replace the key at its provider.`);
        status = "warn";
      }
    }
    if (there.length > 1) {
      notes.push(`counts, as the first of ack.md, .ack.md and .claude/ack.md; also there: ${there.slice(1).join(", ")}. Ask the user which one holds the decisions, then merge or remove the others.`);
      status = "warn";
    }
    this.emit("ack", status, counts, notes.map((t, i) => i < notes.length - 1 ? t.replace(/\.$/, "") : t).join("; "));
  }
  checkGit() {
    if (this.gitTop === "") {
      const refused = this.hasGit() ? gitRefused(this.dir, this.env) : null;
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
    if (path === "" || path.includes(TAB2) || path.includes(`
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
    if (input.includes(TAB2) || input.includes(`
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
      const tab = line.indexOf(TAB2);
      if (tab < 0) {
        this.mapError = "has a malformed row";
        return false;
      }
      const path = line.slice(0, tab);
      const owner = line.slice(tab + 1);
      if (owner === "" || owner.includes(TAB2) || owner.includes(`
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
    if (!existsSync6(p) && !isLink(p)) {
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
  areaPath(f) {
    let path = driveForm(slashes(f));
    if (path.startsWith("~/") && path.length > 2)
      path = driveForm(`${this.home}/${path.slice(2)}`);
    else if (!(path.startsWith("/") && path.length > 1 || process.platform === "win32" && /^[A-Za-z]:\/./.test(path)))
      return null;
    return path.endsWith("/") ? path.slice(0, -1) : path;
  }
  areaKey(path) {
    const phys = physDir(path, this.env);
    if (phys === null)
      return path;
    return process.platform === "darwin" || process.platform === "win32" ? phys.toLowerCase() : phys;
  }
  areasRead(table, bad = (text) => this.areasBad(text)) {
    const rows = [];
    const keys = [];
    let n = 0;
    for (const raw of lines(readText(table) ?? "")) {
      n++;
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      const t = trim(line);
      if (t === "" || t.startsWith("#"))
        continue;
      const fields = line.split(TAB2);
      if (fields.length === 4 && trim(fields[3]) === "")
        fields.pop();
      if (fields.length > 4) {
        bad(`Line ${n} of AREAS has more than four fields (the fourth is private or absent).`);
        return null;
      }
      if (fields.length === 4 && trim(fields[3]) !== "private") {
        bad(`Line ${n} of AREAS has a fourth field other than private, the only word allowed there.`);
        return null;
      }
      if (fields.length < 3) {
        bad(`Line ${n} of AREAS has fewer than three fields.`);
        return null;
      }
      const f = trim(fields[0]);
      const kind = trim(fields[1]);
      const board = trim(fields[2]);
      const path = this.areaPath(f);
      if (path === null) {
        bad(`Line ${n} of AREAS names a folder that is neither absolute nor below ~/.`);
        return null;
      }
      if (!/^[a-z][a-z-]*$/.test(kind)) {
        bad(`Line ${n} of AREAS has a kind that is not one lowercase word.`);
        return null;
      }
      if (board !== "file" && board !== "karr") {
        bad(`Line ${n} of AREAS names the board '${board}', which is neither file nor karr.`);
        return null;
      }
      const key = this.areaKey(path);
      if (keys.includes(key)) {
        bad(`Line ${n} of AREAS names a folder that an earlier row names already.`);
        return null;
      }
      keys.push(key);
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
      hit = readdirSync5(`${p}/.claude/agents`).some((n) => n.endsWith(".md") && n !== ".md" && !n.startsWith(".") && existsSync6(`${p}/.claude/agents/${n}`));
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
    const other = this.otherAdmin(p);
    if (other !== "") {
      this.emit("areas", "warn", s, `The area's .local.admin.md names the admin in ${other}, whose AREAS lists the area too; an area has one admin. Remove this row here, or move the area: take its row out of that admin's AREAS and point its .local.admin.md at this admin.`);
      return;
    }
    this.emit("areas", "ok", s, "");
  }
  otherAdmin(p) {
    const md = `${p}/.claude/rules/.local.admin.md`;
    if (!isFile3(md))
      return "";
    const ref = /`([^`\r\n]+)`/.exec(readText(md) ?? "")?.[1] ?? "";
    const y = this.areaPath(ref);
    if (y === null || sameDir(y, this.gitTop || this.dir, this.env) || !isFile3(`${y}/AREAS`))
      return "";
    const rows = this.areasRead(`${y}/AREAS`, () => {});
    return rows?.some((r) => sameDir(r.path, p, this.env)) ? ref : "";
  }
  checkAreas() {
    const table = `${this.gitTop || this.dir}/AREAS`;
    if (!existsSync6(table) && !isLink(table)) {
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
      accessSync3(abs, constants4.X_OK);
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
        const shown = file.replaceAll(TAB2, " ").replaceAll("\r", " ").replaceAll(`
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
    this.checkLeaf();
    this.checkGuard();
    this.checkRules();
    this.checkBoard();
    this.checkClaudeMd();
    this.checkAck();
    this.checkShared();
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
    return readdirSync5(dir).filter((n) => !n.startsWith(".")).sort();
  } catch {
    return [];
  }
}
function runTeam(args, env = process.env, io = stdio2(), shareDir, hostname) {
  const team = new Team(env, io, slashes(env["ACK_TEAM_SELF"] || "ack-team"), shareDir, hostname);
  try {
    return team.main(args);
  } catch (e) {
    if (e instanceof Exit)
      return e.code;
    throw e;
  }
}
function stdio2() {
  const write = (fd, text) => {
    const buf = Buffer.from(text);
    let off = 0;
    while (off < buf.length) {
      try {
        off += writeSync4(fd, buf, off);
      } catch (e) {
        if (e.code !== "EAGAIN")
          throw e;
      }
    }
  };
  return { out: (t) => write(1, t), err: (t) => write(2, t) };
}

// src/lib-check.ts
import { readFileSync as readFileSync10 } from "fs";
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
    out.push({ name: "version", status: "ok", detail: readFileSync10(`${share}/VERSION`, "utf8").trim() });
  } catch {
    out.push({ name: "version", status: "fail", detail: "share/VERSION is missing" });
  }
  const sum = shareSum(share);
  out.push(sum === null ? { name: "share-sum", status: "fail", detail: "share/ cannot be read" } : { name: "share-sum", status: "ok", detail: sum });
  return out;
}

// src/cmd/machine.ts
import { spawnSync as spawnSync7 } from "child_process";
import { statSync as statSync12 } from "fs";
var SETUP_PROMPT = "/agent-construction-kit:agent-setup";
var SHORTCUT_MARK = "agent-construction-kit shortcut";
var DESCRIPTION = { setup: `Claude Code with ${SETUP_PROMPT} [${SHORTCUT_MARK} v1]`, open: `Claude Code [${SHORTCUT_MARK} v1]` };
var DEFAULT_NAME = "Configure agents";
var USAGE3 = `ack-machine shortcut [--name NAME] [--dir FOLDER] [--with PROVIDER] [--remove] | ack-machine shortcut --open --dir FOLDER [--name NAME] [--with PROVIDER] | ack-machine shortcut --show | ${UPGRADE_FORMS}`;
function entryKind(args) {
  return args.trimEnd().endsWith(SETUP_PROMPT) ? "setup" : "open";
}
function quoteWinArg(s) {
  return `"${s.replace(/(\\+)$/, "$1$1")}"`;
}
function shortcutLaunch(o) {
  const prompt = o.kind === "open" ? "" : SETUP_PROMPT;
  if (o.terminal === "")
    return { target: o.program, args: prompt, folder: o.folder, icon: o.icon };
  return {
    target: o.terminal,
    args: `-d ${quoteWinArg(o.folder)} ${quoteWinArg(o.program)}${prompt === "" ? "" : ` ${prompt}`}`,
    folder: o.folder,
    icon: o.icon
  };
}
var SCRIPT = `$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function B64([string]$s) { [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes([string]$s)) }
try {
  $lnk = $env:ACK_LNK_PATH
  $sh = New-Object -ComObject WScript.Shell
  if ($env:ACK_LNK_LIST) {
    if ([System.IO.Directory]::Exists($lnk)) {
      foreach ($f in [System.IO.Directory]::GetFiles($lnk)) {
        if (-not $f.EndsWith('.lnk', [System.StringComparison]::OrdinalIgnoreCase)) { continue }
        $s = $null
        try { $s = $sh.CreateShortcut($f) } catch { continue }
        if (-not ([string]$s.Description).Contains($env:ACK_LNK_MARK)) { continue }
        if ($env:ACK_LNK_LIST -eq 'remove') { [System.IO.File]::Delete($f); 'removed|' + (B64 $f) }
        else { 'entry|' + (B64 $f) + '|' + (B64 $s.TargetPath) + '|' + (B64 $s.Arguments) + '|' + (B64 $s.WorkingDirectory) }
      }
    }
    'done'
    exit 0
  }
  $state = 'created'
  if ([System.IO.Directory]::Exists($lnk)) { 'foreign'; exit 3 }
  if ([System.IO.File]::Exists($lnk)) {
    $desc = ''
    try { $desc = [string]$sh.CreateShortcut($lnk).Description } catch { }
    if (-not $desc.Contains($env:ACK_LNK_MARK)) { 'foreign'; exit 3 }
    if ($env:ACK_LNK_REMOVE -eq '1') { [System.IO.File]::Delete($lnk); 'removed'; exit 0 }
    $state = 'updated'
  } elseif ($env:ACK_LNK_REMOVE -eq '1') { 'absent'; exit 0 }
  [void][System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($lnk))
  $s = $sh.CreateShortcut($lnk)
  $s.TargetPath = $env:ACK_LNK_TARGET
  $s.Arguments = $env:ACK_LNK_ARGS
  $s.WorkingDirectory = $env:ACK_LNK_DIR
  $s.Description = $env:ACK_LNK_DESC
  if ($env:ACK_LNK_ICON) { $s.IconLocation = $env:ACK_LNK_ICON }
  $s.Save()
  $state
} catch {
  'error: ' + $_.Exception.Message
  exit 1
}
`;
var winPath = (p) => p.replaceAll("/", "\\");
var isDir3 = (p) => {
  try {
    return statSync12(p).isDirectory();
  } catch {
    return false;
  }
};
function windowsProgram(p) {
  if (/\.(exe|cmd|bat)$/i.test(p))
    return p;
  for (const ext of [".exe", ".cmd"])
    if (isExecutable(p + ext))
      return p + ext;
  return null;
}
var fromB64 = (s) => Buffer.from(s ?? "", "base64").toString("utf8");
var fwd3 = (p) => p.replaceAll("\\", "/");
function entryProgram(target, args) {
  if (!/(^|[\\/])wt(\.exe)?$/i.test(target))
    return target;
  const m = /^-d\s+"[^"]*"\s+"([^"]+)"/.exec(args);
  return m === null ? target : m[1];
}

class Machine {
  env;
  ctx;
  platform;
  constructor(ctx, platform) {
    this.ctx = ctx;
    this.env = ctx.env;
    this.platform = platform;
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
    this.fail(2, msg, `usage: ${USAGE3} (see the header of bin/ack-machine).`);
  }
  run(argv) {
    const [sub, ...rest] = argv;
    if (sub === "--help" || sub === "-h" || sub === "help") {
      this.out(`usage: ${USAGE3}`);
      return 0;
    }
    if (sub === undefined)
      this.usage("missing subcommand.");
    if (sub !== "shortcut")
      this.usage(`unknown subcommand '${sub}'.`);
    return this.shortcut(this.parse(rest));
  }
  parse(args) {
    const o = { name: "", dir: "", with: "", remove: false, show: false, open: false };
    for (let i = 0;i < args.length; i++) {
      const a = args[i];
      if (a === "--remove") {
        o.remove = true;
        continue;
      }
      if (a === "--show") {
        o.show = true;
        continue;
      }
      if (a === "--open") {
        o.open = true;
        continue;
      }
      const eq = a.indexOf("=");
      const opt = a.startsWith("--") && eq >= 0 ? a.slice(0, eq) : a;
      if (opt !== "--name" && opt !== "--dir" && opt !== "--with") {
        this.usage(a.startsWith("-") ? `unknown option '${opt}'.` : `unexpected argument '${a}'.`);
      }
      let val;
      if (eq >= 0 && a.startsWith("--"))
        val = a.slice(eq + 1);
      else {
        if (i + 1 >= args.length)
          this.usage(`${opt} needs a value.`);
        val = args[++i];
      }
      if (val === "")
        this.usage(`${opt} needs a non-empty value.`);
      if (opt === "--name")
        o.name = val;
      else if (opt === "--dir")
        o.dir = val;
      else
        o.with = val;
    }
    if (o.show && args.length > 1)
      this.usage("--show takes no other option.");
    if (o.remove && (o.with !== "" || o.dir !== "" || o.open))
      this.usage("--remove takes only --name: it removes the entry of that name, or every entry of the kit.");
    if (o.open && o.dir === "")
      this.usage("--open needs --dir with the team's folder.");
    this.checkName(o.name);
    if (o.with !== "" && (/[^a-z0-9_-]/.test(o.with) || o.with.startsWith("-"))) {
      this.fail(2, `'${o.with}' is not a valid provider name (a-z, 0-9, - and _).`, "pass the name of an installed starter, as 'ack-wrappers list' shows it.");
    }
    return o;
  }
  checkName(name) {
    if (/[\\/:*?"<>|\x00-\x1f]/.test(name) || /[. ]$/.test(name) || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) {
      this.fail(2, `'${name}' cannot be a file name on Windows.`, `pass --name without \\ / : * ? " < > |, not ending in a dot or a space.`);
    }
  }
  shortcut(o) {
    if (this.platform !== "win32") {
      this.out(`shortcut	skipped	${this.platform}`);
      this.ctx.io.err(`ack-machine: a start-menu entry exists only on Windows; nothing was done.
`);
      return 0;
    }
    const appdata = this.env["APPDATA"] ?? "";
    if (appdata === "")
      this.fail(1, "APPDATA is not set, so the start menu cannot be found.", "run it from a normal Windows sign-in, where APPDATA is set.");
    const programs = `${appdata.replace(/[\\/]+$/, "")}/Microsoft/Windows/Start Menu/Programs`;
    const ps = onPath("powershell", this.env) || onPath("pwsh", this.env);
    if (ps === "")
      this.fail(1, "neither powershell nor pwsh is on PATH.", "run it from a Windows shell that has PowerShell on PATH.");
    if (o.show || o.remove && o.name === "")
      return this.list(ps, programs, o.show ? "show" : "remove");
    let launch = null;
    if (!o.remove)
      launch = this.launch(o);
    const fallback = o.open && launch !== null ? `Open ${launch.folder.replace(/[\\/]+$/, "").split(/[\\/]/).at(-1)}` : DEFAULT_NAME;
    if (o.name === "")
      this.checkName(fallback);
    const lnk = `${programs}/${o.name || fallback}.lnk`;
    const r = this.powershell(ps, {
      ACK_LNK_PATH: winPath(lnk),
      ACK_LNK_REMOVE: o.remove ? "1" : "",
      ACK_LNK_TARGET: launch?.target ?? "",
      ACK_LNK_ARGS: launch?.args ?? "",
      ACK_LNK_DIR: launch?.folder ?? "",
      ACK_LNK_DESC: launch === null ? "" : DESCRIPTION[o.open ? "open" : "setup"],
      ACK_LNK_ICON: launch?.icon ?? ""
    });
    const word = r.said.at(-1) ?? "";
    const where = shown(lnk);
    if (word === "foreign") {
      this.out(`foreign	${where}`);
      this.fail(3, `${where} was not created by agent-construction-kit, so it was left alone.`, "pass --name with another name, or remove that entry by hand.");
    }
    const ok = o.remove ? ["removed", "absent"] : ["created", "updated"];
    if (r.status !== 0 || !ok.includes(word)) {
      this.fail(1, `PowerShell could not ${o.remove ? "remove" : "write"} the start-menu entry (${r.detail}).`, "check that the start menu folder is writable, then run this again.");
    }
    this.out(`shortcut	${word}	${where}`);
    if (launch !== null)
      this.out(`launch	${launch.target}	${launch.args}	${launch.folder}`);
    return 0;
  }
  powershell(ps, vars) {
    const encoded = Buffer.from(SCRIPT, "utf16le").toString("base64");
    const r = spawnSync7(ps, ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
      env: { ...this.env, ACK_LNK_MARK: SHORTCUT_MARK, ACK_LNK_LIST: "", ...vars },
      encoding: "utf8",
      timeout: 60000,
      windowsHide: true
    });
    const said = `${r.stdout ?? ""}`.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "");
    const detail = (said.at(-1) || `${r.stderr ?? ""}`.trim().split(/\r?\n/).at(-1) || r.error?.message || `exit ${r.status}`).replace(/^error: /, "");
    return { status: r.status, said, detail };
  }
  list(ps, programs, mode) {
    const r = this.powershell(ps, { ACK_LNK_PATH: winPath(programs), ACK_LNK_LIST: mode, ACK_LNK_REMOVE: "" });
    if (r.status !== 0 || r.said.at(-1) !== "done") {
      this.fail(1, `PowerShell could not ${mode === "show" ? "read" : "remove"} the start-menu entries (${r.detail}).`, "check that the start menu folder is readable and writable, then run this again.");
    }
    if (mode === "remove") {
      const gone = r.said.filter((l) => l.startsWith("removed|")).map((l) => fwd3(fromB64(l.split("|")[1])));
      for (const p of gone.sort())
        this.out(`shortcut	removed	${p}`);
      return 0;
    }
    const entries = r.said.filter((l) => l.startsWith("entry|")).map((l) => {
      const [, path, target, args, folder] = l.split("|").map(fromB64);
      const name = (path ?? "").split(/[\\/]/).at(-1).replace(/\.lnk$/i, "");
      return { kind: entryKind(args ?? ""), name, program: entryProgram(target ?? "", args ?? ""), args: args ?? "", folder: folder ?? "" };
    });
    entries.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const e of entries)
      this.out(`shortcut	${e.kind}	${e.name}	${e.program}	${e.args}	${e.folder}`);
    return 0;
  }
  claude() {
    const found = findClaude(this.env);
    if (found !== null || this.env["ACK_CLAUDE_BIN"])
      return found === null ? null : windowsProgram(found);
    const exe = onPath("claude.exe", this.env);
    if (exe !== "")
      return exe;
    const own = `${homeOf(this.env)}/.local/bin/claude.exe`;
    return isExecutable(own) ? own : null;
  }
  launch(o) {
    let folder = homeOf(this.env);
    if (o.dir !== "") {
      const tilde = this.platform === "win32" ? /^~(?:$|[/\\])/ : /^~(?:$|\/)/;
      const dir = tilde.test(o.dir) ? `${folder}${o.dir.slice(1)}` : o.dir;
      const d = absDir(dir, this.env);
      if (d === null)
        this.fail(1, `the folder ${dir} does not exist.`, "create it first, or pass --dir with an existing folder.");
      folder = d;
    } else if (!isDir3(folder)) {
      this.fail(1, `the home folder ${folder} does not exist.`, "pass --dir with an existing folder.");
    }
    const claude = this.claude();
    let program;
    if (o.with !== "") {
      const file = `claude_with_${o.with}.cmd`;
      let p = onPath(file, this.env);
      if (p === "") {
        const own = `${homeOf(this.env)}/.local/bin/${file}`;
        if (isExecutable(own))
          p = own;
      }
      if (p === "")
        this.fail(1, `there is no starter ${file} on PATH or in ~/.local/bin.`, `install it with 'ack-wrappers install ${o.with}', then run this again.`);
      program = p;
    } else {
      if (claude === null)
        this.fail(1, "Claude Code (claude.exe) was not found.", "install Claude Code first, or pass --with PROVIDER for a claude_with_ starter.");
      program = claude;
    }
    return shortcutLaunch({
      program: winPath(program),
      folder: winPath(folder),
      terminal: winPath(onPath("wt", this.env)),
      icon: claude !== null && /\.exe$/i.test(claude) ? `${winPath(claude)},0` : "",
      kind: o.open ? "open" : "setup"
    });
  }
}
async function runMachine(argv, ctx, platform = process.platform, upgrade = {}) {
  if (argv[0] === "upgrade")
    return guarded(ctx.io, () => runUpgradeCommand(argv.slice(1), ctx, { platform, ...upgrade }));
  return guarded(ctx.io, () => new Machine(ctx, platform).run(argv));
}

// src/cmd/survey.ts
import { spawnSync as spawnSync9 } from "child_process";
import { existsSync as existsSync7, lstatSync as lstatSync4, readdirSync as readdirSync6, readFileSync as readFileSync11, statSync as statSync13 } from "fs";
import { dirname as dirname4, join as join8 } from "path";

// src/cmd/signals-ollama.ts
import { spawnSync as spawnSync8 } from "child_process";
var OLLAMA_PORT = 11434;
var NAME2 = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{0,99}$/;
var CHILD = `
const net = require("node:net");
const port = Number(process.env.ACK_PROBE_PORT);
const done = (code) => process.exit(code);
const timer = setTimeout(() => done(1), 300);
let buf = "";
const s = net.connect({ host: "127.0.0.1", port });
s.on("error", () => done(1));
s.on("connect", () => s.write("GET /api/tags HTTP/1.0\\r\\nHost: 127.0.0.1\\r\\nConnection: close\\r\\n\\r\\n"));
s.on("data", (d) => { buf += d.toString("utf8"); if (buf.length > 1048576) done(1); });
s.on("end", () => {
  clearTimeout(timer);
  const i = buf.indexOf("\\r\\n\\r\\n");
  if (!/^HTTP\\/1\\.[01] 200/.test(buf) || i < 0) return done(1);
  try {
    const v = JSON.parse(buf.slice(i + 4));
    for (const m of Array.isArray(v.models) ? v.models : []) if (m && typeof m.name === "string") console.log(m.name);
    done(0);
  } catch { done(1); }
});
`;
function probeOllama(port = OLLAMA_PORT) {
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    return null;
  const r = spawnSync8(process.execPath, ["-e", CHILD], {
    env: { NO_PROXY: "*", no_proxy: "*", ACK_PROBE_PORT: String(port) },
    encoding: "utf8",
    timeout: 3000,
    stdio: ["ignore", "pipe", "ignore"],
    maxBuffer: 1024 * 1024
  });
  if (r.status !== 0 || typeof r.stdout !== "string")
    return null;
  const names = r.stdout.split(`
`).map((l) => l.trim()).filter((l) => NAME2.test(l));
  return [...new Set(names)].slice(0, 100);
}

// src/cmd/survey.ts
var TAB3 = "\t";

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
var byteCmp2 = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function isDir4(p) {
  try {
    return statSync13(p).isDirectory();
  } catch {
    return false;
  }
}
function isRealDir(p) {
  try {
    return lstatSync4(p).isDirectory();
  } catch {
    return false;
  }
}
function existsOrLink(p) {
  try {
    lstatSync4(p);
    return true;
  } catch {
    return false;
  }
}
function entries2(dir) {
  try {
    return readdirSync6(dir).filter((n) => !n.startsWith(".")).sort(byteCmp2);
  } catch {
    return [];
  }
}
function help(file) {
  const lines = readFileSync11(file, "utf8").split(`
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
  const r = spawnSync9("git", ["-c", "log.mailmap=false", "-c", "log.showSignature=false", "-C", project, "log", "-1", "--format=%cd", "--date=short"], {
    env: { ...gitEnv(env), GIT_CEILING_DIRECTORIES: ceiling, LC_ALL: "C" },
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
function run(argvIn, env, io, opts, now, started) {
  let argv = argvIn;
  const usage = (what) => {
    throw new Fail(2, what, `usage: ack-survey [signals [--json]] [--read SOURCE]... [--skip NAME]... [DIR] (see the header of ${opts.arg0}).`);
  };
  const slashes = (s) => process.platform === "win32" ? s.replaceAll("\\", "/") : s;
  const signalsOnly = argv[0] === "signals";
  if (signalsOnly)
    argv = argv.slice(1);
  if (argv[0] === "-h" || argv[0] === "--help") {
    io.out(help(opts.helpFile));
    return 0;
  }
  const readSources = [];
  const skip = [];
  let json = false;
  const rest = [];
  for (let i = 0;i < argv.length; i++) {
    const a = argv[i];
    if (a === "--json") {
      if (!signalsOnly)
        usage("--json belongs to 'ack-survey signals'.");
      json = true;
    } else if (a === "--read" || a.startsWith("--read=")) {
      const v = a === "--read" ? argv[++i] : a.slice(7);
      if (v === undefined || !SOURCES.includes(v)) {
        usage(`--read takes one source of ${SOURCES.join(", ")}.`);
      }
      if (!readSources.includes(v))
        readSources.push(v);
    } else if (a === "--skip" || a.startsWith("--skip=")) {
      const v = a === "--skip" ? argv[++i] : a.slice(7);
      if (v === undefined || v === "" || /[/\\]/.test(v))
        usage("--skip takes the name of one entry at the top of the folder, without a slash.");
      skip.push(v);
    } else {
      rest.push(a);
    }
  }
  argv = rest;
  if (argv.length > 1)
    usage("ack-survey takes at most one folder.");
  let dir;
  if (argv.length === 1) {
    dir = slashes(argv[0]);
    if (dir.startsWith("-") && !isDir4(dir))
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
  if (!signalsOnly && !onPath("git", env))
    throw new Fail(2, "git is not installed.", "install git and run ack-survey again.");
  if (!isDir4(dir))
    throw new Fail(2, `'${dir}' is not a directory.`, "pass an existing directory, or none for the home folder.");
  const abs = absDir(dir, env);
  if (abs === null)
    throw new Fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  const B = abs.endsWith("/") ? abs.slice(0, -1) : abs;
  const ostype = env["OSTYPE"] ?? "";
  const platform = /^(msys|cygwin)/.test(ostype) ? "windows" : ostype.startsWith("darwin") ? "macos" : process.platform === "darwin" ? "macos" : process.platform === "win32" ? "windows" : "linux";
  let shownDir = shown(abs);
  if (/^(msys|cygwin)/.test(ostype) && process.platform !== "win32") {
    const c = spawnSync9("cygpath", ["-m", abs], { env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    const w = c.status === 0 ? c.stdout.replace(/\n+$/, "") : "";
    if (w !== "")
      shownDir = w;
  }
  const S = shownDir.endsWith("/") ? shownDir.slice(0, -1) : shownDir;
  const paths = ackPaths(env);
  const signals = () => {
    let catalog;
    try {
      catalog = loadCatalog(join8(opts.shareDir ?? join8(dirname4(opts.helpFile), "..", "share"), "signals.yaml"));
    } catch (e) {
      if (!(e instanceof CatalogError))
        throw e;
      throw new Fail(2, `the signal catalog share/signals.yaml is unusable: ${e.message}.`, "reinstall agent-construction-kit.");
    }
    return scan({ home: B, shown: S, platform, catalog, now, started, waitSec: Number(wait), read: readSources, skip, path: env["PATH"] ?? env["Path"], env, onRead: opts.onRead, ollamaProbe: () => probeOllama(opts.ollamaPort ?? OLLAMA_PORT) });
  };
  if (signalsOnly) {
    const r = signals();
    io.out(json ? signalJson(r) : signalLines(r, true).map((l) => `${l}
`).join(""));
    return 0;
  }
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
      if (isDir4(path))
        content.push(rel);
    } else if (/^(inbox|drop|incoming)$/i.test(name)) {
      if (isDir4(path))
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
    if (existsSync7(`${path}/AREAS`) && !isDir4(`${path}/AREAS`)) {
      hubs.push(rel);
      return true;
    }
    proj.push(rel);
    if (/^[Pp]5-/.test(name))
      p5.push(rel);
    if (existsSync7(`${path}/pyproject.toml`))
      py.push(`${rel}/pyproject.toml`);
    if (existsSync7(`${path}/package.json`))
      js.push(`${rel}/package.json`);
    return true;
  };
  for (const n of entries2(B)) {
    if (skip.includes(n))
      continue;
    const p = `${B}/${n}`;
    mark(n, n, p);
    if (!enter(n, p))
      continue;
    if (tree(n, n, p)) {
      for (const m of entries2(p))
        mark(`${n}/${m}`, m, `${p}/${m}`);
      continue;
    }
    for (const m of entries2(p)) {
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
    for (const f of entries2(`${B}/${r}/.claude/agents`)) {
      if (f.endsWith(".md") && existsSync7(`${B}/${r}/.claude/agents/${f}`)) {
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
  out.push(`platform${TAB3}${platform}`);
  for (const r of hubs)
    out.push(`hub${TAB3}${S}/${r}`);
  rows.sort((a, b) => byteCmp2(b.key, a.key) || byteCmp2(a.path, b.path));
  for (const row of rows)
    out.push(`project${TAB3}${row.path}${TAB3}${row.key === "0000-00-00" ? "none" : row.key}${TAB3}${row.team}`);
  fam.sort(byteCmp2);
  for (let i = 0;i < fam.length; ) {
    let j = i;
    while (j < fam.length && fam[j] === fam[i])
      j++;
    if (j - i >= 2)
      out.push(`family${TAB3}${fam[i]}${TAB3}${j - i}`);
    i = j;
  }
  const evid = (names) => names.filter((n) => existsSync7(`${B}/${n}`));
  const ops = evid([".kube", ".docker", ".ssh/config", ".ansible"]);
  if (ops.length)
    out.push(`signal${TAB3}operations${TAB3}${ops.join(", ")}`);
  const perl = evid([".pause", ".dzil", "perl5"]);
  if (p5.length >= 3)
    perl.push(p5.join(", "));
  if (perl.length)
    out.push(`signal${TAB3}fleet${TAB3}perl: ${perl.join(", ")}`);
  if (existsSync7(`${B}/.pypirc`) && py.length >= 3)
    out.push(`signal${TAB3}fleet${TAB3}python: .pypirc${py.map((x) => `, ${x}`).join("")}`);
  if (existsSync7(`${B}/.npmrc`) && js.length >= 3)
    out.push(`signal${TAB3}fleet${TAB3}node: .npmrc${js.map((x) => `, ${x}`).join("")}`);
  if (content.length)
    out.push(`signal${TAB3}content${TAB3}${content.join(", ")}`);
  if (pipeline.length)
    out.push(`signal${TAB3}pipeline${TAB3}${pipeline.join(", ")}`);
  if (platform === "windows")
    out.push(`signal${TAB3}machine${TAB3}windows`);
  const sig = signals();
  const own = new Set([...proj, ...hubs].filter((r) => !r.includes("/")));
  out.push(...entryLines(sig.entries.filter((e) => !own.has(e.name)), sig.entriesMore));
  for (const l of signalLines(sig, false))
    out.push(l);
  if (partial)
    out.push(`partial${TAB3}${Math.floor((now() - started) / 1000)}`);
  io.out(out.map((l) => `${l}
`).join(""));
  return 0;
}
function runSurvey(args, root) {
  const arg0 = process.env["ACK_ARG0"] || join8(root, "bin", "ack-survey");
  return survey(args, process.env, stdio, { helpFile: join8(root, "bin", "ack-survey"), arg0, shareDir: join8(root, "share") });
}

// src/cmd/repo.ts
import { spawnSync as spawnSync11 } from "child_process";
import { accessSync as accessSync4, constants as constants6, existsSync as existsSync8, lstatSync as lstatSync7, readdirSync as readdirSync9, readFileSync as readFileSync13, rmSync as rmSync3, statSync as statSync14, writeFileSync as writeFileSync3, writeSync as writeSync5 } from "fs";

// src/lib/sync.ts
import { spawnSync as spawnSync10 } from "child_process";
import { lstatSync as lstatSync5, readdirSync as readdirSync7, readFileSync as readFileSync12 } from "fs";
var ONEDRIVE_KEY = "HKCU\\Software\\Microsoft\\OneDrive\\Accounts";
function regOneDrive(env) {
  const reg = onPath("reg", env) || onPath("reg.exe", env);
  if (reg === "")
    return "";
  const r = spawnSync10(reg, ["query", ONEDRIVE_KEY, "/s", "/v", "UserFolder"], {
    env,
    encoding: "utf8",
    timeout: 1e4,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"]
  });
  return r.status === 0 ? `${r.stdout ?? ""}` : "";
}
var isLink2 = (p) => {
  try {
    return lstatSync5(p).isSymbolicLink();
  } catch {
    return false;
  }
};
var names = (dir) => {
  try {
    return readdirSync7(dir);
  } catch {
    return [];
  }
};
function dropboxPaths(file) {
  let data;
  try {
    data = JSON.parse(readFileSync12(file, "utf8").replace(/^\uFEFF/, ""));
  } catch {
    return [];
  }
  if (data === null || typeof data !== "object")
    return [];
  const out = [];
  for (const v of Object.values(data)) {
    const p = v !== null && typeof v === "object" ? v["path"] : undefined;
    if (typeof p === "string" && p !== "")
      out.push(p);
  }
  return out;
}
function syncRoots(p) {
  const roots = [];
  const add = (service, path) => {
    if (path !== undefined && path.trim() !== "")
      roots.push({ service, path: path.trim() });
  };
  const { env, home } = p;
  for (const v of ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"])
    add("onedrive", env[v]);
  const dropboxFiles = [];
  if (home !== "")
    dropboxFiles.push(`${home}/.dropbox/info.json`);
  if (p.platform === "win32") {
    for (const m of (p.reg?.() ?? "").matchAll(/^[ \t]*UserFolder[ \t]+REG_(?:EXPAND_)?SZ[ \t]+(.+?)[ \t]*\r?$/gm))
      add("onedrive", m[1]);
    for (const v of ["APPDATA", "LOCALAPPDATA"])
      if (env[v])
        dropboxFiles.push(`${env[v]}/Dropbox/info.json`);
  }
  for (const f of dropboxFiles)
    for (const d of dropboxPaths(f))
      add("dropbox", d);
  if (p.platform === "darwin" && home !== "") {
    const cloud = `${home}/Library/CloudStorage`;
    for (const n of names(cloud)) {
      if (/^OneDrive/i.test(n))
        add("onedrive", `${cloud}/${n}`);
      else if (/^Dropbox/i.test(n))
        add("dropbox", `${cloud}/${n}`);
    }
    const mobile = `${home}/Library/Mobile Documents`;
    add("icloud", mobile);
    for (const n of ["Desktop", "Documents"]) {
      const link = `${mobile}/com~apple~CloudDocs/${n}`;
      const own = physDir(`${home}/${n}`, env);
      if (isLink2(link) && own !== null && physDir(link, env) === own)
        add("icloud", `${home}/${n}`);
    }
  }
  return roots;
}
function syncService(dir, p) {
  const blind = p.platform === "win32" || p.platform === "darwin";
  const norm = (s) => {
    const f = s.replaceAll("\\", "/").replace(/\/+$/, "");
    return blind ? f.toLowerCase() : f;
  };
  const forms = (s) => {
    const out = [norm(s)];
    const phys = physDir(s, p.env);
    if (phys !== null && !out.includes(norm(phys)))
      out.push(norm(phys));
    return out;
  };
  const mine = forms(dir);
  for (const r of syncRoots(p)) {
    for (const root of forms(r.path)) {
      if (root === "")
        continue;
      if (mine.some((d) => d === root || d.startsWith(`${root}/`)))
        return r.service;
    }
  }
  return null;
}

// src/cmd/evidence.ts
import { closeSync as closeSync5, constants as constants5, fstatSync as fstatSync2, lstatSync as lstatSync6, openSync as openSync5, readdirSync as readdirSync8, readSync as readSync3 } from "fs";
var MIB = 1024 * 1024;
var CAP = 40;
var MAX_VALUE = 200;
var TOKEN = /(?<![A-Za-z0-9])(?:github_pat_|gh[pousr]_|glpat-|sk-|xox)[\w-]*/g;
var USERINFO = /\b([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/?#]*@/g;
function safeName(s) {
  return s.replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
}
function clean2(v) {
  const s = safeName(v).replace(USERINFO, "$1").replace(TOKEN, "<redacted>");
  const chars = Array.from(s);
  return chars.length > MAX_VALUE ? chars.slice(0, MAX_VALUE - 3).join("") + "..." : s;
}
function normSkip(raw, win) {
  const p = raw.replaceAll("\\", "/");
  if (p.startsWith("/") || win && /^[A-Za-z]:/.test(p))
    return { ok: false, why: "absolute" };
  const parts = p.split("/").filter((x) => x !== "" && x !== ".");
  if (parts.includes(".."))
    return { ok: false, why: "parent" };
  if (parts.length === 0)
    return { ok: false, why: "empty" };
  return { ok: true, path: parts.join("/") };
}
function isExcluded(rel, skips) {
  const r = rel.toLowerCase();
  return skips.some((s) => {
    const k = s.toLowerCase();
    return r === k || r.startsWith(`${k}/`);
  });
}
var COMMANDS = {
  github: new Set(["run"]),
  gitlab: new Set(["script", "before_script", "after_script"]),
  woodpecker: new Set(["commands"])
};
function scalar(v) {
  const s = v.trim();
  const q = s[0];
  if (q === '"' || q === "'") {
    const end = s.indexOf(q, 1);
    return end < 0 ? s.slice(1) : s.slice(1, end);
  }
  return s.replace(/(?:^|\s)#.*$/, "").trim();
}
function flowList(v) {
  const s = v.trim();
  if (!s.startsWith("["))
    return null;
  const end = s.lastIndexOf("]");
  const inner = s.slice(1, end < 1 ? undefined : end);
  const items = [];
  let cur = "";
  let q = "";
  for (const c of inner) {
    if (q !== "") {
      if (c === q)
        q = "";
    } else if (c === '"' || c === "'") {
      q = c;
    } else if (c === ",") {
      items.push(cur);
      cur = "";
      continue;
    }
    cur += c;
  }
  items.push(cur);
  return items.map(scalar).filter((x) => x !== "");
}
var VERSION_KEY = /^[A-Za-z0-9_.]+(?:-[A-Za-z0-9_.]+)*-version$/;
var BLOCK = /^[|>]/;
var MAPPING = /^[A-Za-z0-9_.-]+\s*:(?:\s|$)/;
function scanCi(text, kind) {
  const out = [];
  const cmds = COMMANDS[kind];
  const stack = [];
  let block = null;
  let list = null;
  const run = (line, v) => {
    if (v !== "")
      out.push({ key: "run", line, value: v });
  };
  const ci = (line, key, v) => {
    if (v !== "" && !v.includes("${{") && !MAPPING.test(v))
      out.push({ key: "ci", line, value: `${key}=${v}` });
  };
  const lines = text.split(`
`);
  for (let i = 0;i < lines.length; i++) {
    const n = i + 1;
    const l = lines[i].replace(/\r$/, "");
    const indent = /^ */.exec(l)[0].length;
    const t = l.trim();
    if (block !== null) {
      if (t === "")
        continue;
      if (indent > block) {
        if (!t.startsWith("#"))
          run(n, t);
        continue;
      }
      block = null;
    }
    if (t === "" || t.startsWith("#"))
      continue;
    if (list !== null) {
      if ((t === "-" || t.startsWith("- ")) && indent >= list.indent) {
        const item = t.slice(1).trim();
        if (list.ci)
          ci(n, list.key, MAPPING.test(item) ? "" : scalar(item));
        else if (BLOCK.test(item))
          block = indent;
        else if (!MAPPING.test(item))
          run(n, scalar(item));
        continue;
      }
      list = null;
    }
    let rest = t;
    let at = indent;
    const dash = /^-\s+/.exec(rest);
    if (dash) {
      at += dash[0].length;
      rest = rest.slice(dash[0].length);
    }
    const m = /^([A-Za-z0-9_.-]+)\s*:(?:\s+(.*))?$/.exec(rest);
    if (!m)
      continue;
    const key = m[1];
    const raw = (m[2] ?? "").trim();
    while (stack.length > 0 && stack[stack.length - 1].indent >= at)
      stack.pop();
    const inMatrix = stack.some((s) => s.key === "matrix");
    stack.push({ indent: at, key });
    const isEmpty = raw === "" || raw.startsWith("#");
    if (cmds.has(key)) {
      if (BLOCK.test(raw))
        block = at;
      else if (isEmpty)
        list = { indent: at, key, ci: false };
      else
        for (const v of flowList(raw) ?? [scalar(raw)])
          run(n, v);
    } else if (VERSION_KEY.test(key) || kind === "github" && key === "os" && inMatrix) {
      if (isEmpty)
        list = { indent: at, key, ci: true };
      else
        for (const v of flowList(raw) ?? [scalar(raw)])
          ci(n, key, v);
    } else if (kind === "github" && key === "runs-on" || kind !== "github" && key === "image") {
      if (!isEmpty && !/^[[{|>]/.test(raw))
        ci(n, key, scalar(raw));
    }
  }
  return out;
}
function makeChecks(text) {
  const out = [];
  const seen = new Set;
  text.split(`
`).forEach((raw, i) => {
    const m = /^([^\s#=:][^#=:]*?)\s*(?:::(?!=)|:(?![:=]))/.exec(raw.replace(/\r$/, ""));
    if (!m)
      return;
    for (const target of m[1].split(/\s+/)) {
      if ((target === "test" || target === "check") && !seen.has(target)) {
        seen.add(target);
        out.push({ line: i + 1, value: `make ${target}` });
      }
    }
  });
  return out;
}
function sectionName(text, sections) {
  let sec = "";
  const lines = text.split(`
`);
  for (let i = 0;i < lines.length; i++) {
    const t = lines[i].replace(/\r$/, "").trim();
    if (t.startsWith("[")) {
      const s = /^\[\s*([^[\]]*?)\s*\]/.exec(t);
      sec = s && !t.startsWith("[[") ? s[1] : "[[";
      continue;
    }
    if (!sections.includes(sec))
      continue;
    const m = /^name\s*=\s*(.*)$/.exec(t);
    if (m) {
      const v = scalar(m[1]);
      return v === "" ? null : { line: i + 1, value: v };
    }
  }
  return null;
}
function goModule(text) {
  const lines = text.split(`
`);
  for (let i = 0;i < lines.length; i++) {
    const m = /^module\s+(.+)$/.exec(lines[i].replace(/\r$/, "").trim());
    if (!m)
      continue;
    const path = m[1].replace(/\/\/.*$/, "").trim().replace(/^"(.*)"$/, "$1");
    const parts = path.split("/").filter((x) => x !== "");
    let last = parts.pop() ?? "";
    if (/^v\d+$/.test(last) && parts.length > 0)
      last = parts.pop();
    return last === "" ? null : { line: i + 1, value: last };
  }
  return null;
}
function jsonKeyLines(text) {
  const lines = new Map;
  const stack = [];
  let line = 1;
  for (let i = 0;i < text.length; i++) {
    const c = text[i];
    if (c === `
`)
      line++;
    else if (c === "{")
      stack.push({ obj: true, expectKey: true, key: "" });
    else if (c === "[")
      stack.push({ obj: false, expectKey: false, key: "" });
    else if (c === "}" || c === "]")
      stack.pop();
    else if (c === ":" && stack.length > 0)
      stack[stack.length - 1].expectKey = false;
    else if (c === "," && stack.length > 0 && stack[stack.length - 1].obj)
      stack[stack.length - 1].expectKey = true;
    else if (c === '"') {
      let j = i + 1;
      while (j < text.length && text[j] !== '"')
        j += text[j] === "\\" ? 2 : 1;
      const top = stack[stack.length - 1];
      if (top?.obj && top.expectKey) {
        top.key = JSON.parse(text.slice(i, j + 1));
        const path = stack.map((e) => e.obj ? e.key : "[]").join(`
`);
        lines.set(path, line);
      }
      i = j;
    }
  }
  return lines;
}
function packageFacts(text, parsed) {
  const check = [];
  let name = null;
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
    return { check, name };
  const keys = jsonKeyLines(text);
  const o = parsed;
  const scripts = o["scripts"];
  if (scripts !== null && typeof scripts === "object" && !Array.isArray(scripts)) {
    for (const k of ["test", "check"]) {
      const v = scripts[k];
      if (typeof v === "string" && v.trim() !== "")
        check.push({ line: keys.get(`scripts
${k}`) ?? 1, value: v });
    }
  }
  const n = o["name"];
  if (typeof n === "string") {
    const bare = n.replace(/^@[^/]*\//, "");
    if (bare !== "")
      name = { line: keys.get("name") ?? 1, value: bare };
  }
  return { check, name };
}
var byBytes = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));

class Reader {
  base;
  skips;
  scan = { check: [], run: [], ci: [], prefix: [], contributing: [], license: [], read: [], skipped: [], partial: [] };
  named = new Set;
  constructor(base, skips) {
    this.base = base;
    this.skips = skips;
  }
  excluded(rel) {
    return isExcluded(rel, this.skips);
  }
  skip(rel, why) {
    if (!this.named.has(rel)) {
      this.named.add(rel);
      this.scan.skipped.push([rel, why]);
    }
    return null;
  }
  probe(rel) {
    const parts = rel.split("/");
    for (let i = 0;i < parts.length; i++) {
      const at = parts.slice(0, i + 1).join("/");
      let st;
      try {
        st = lstatSync6(`${this.base}/${at}`);
      } catch (e) {
        const code = e.code;
        return code === "ENOENT" || code === "ENOTDIR" ? { kind: "absent" } : { kind: "unreadable", at };
      }
      if (st.isSymbolicLink())
        return { kind: "link", at };
      if (i < parts.length - 1) {
        if (!st.isDirectory())
          return { kind: "absent" };
        continue;
      }
      if (st.isFile())
        return { kind: "file", dev: st.dev, ino: st.ino };
      return { kind: st.isDirectory() ? "dir" : "other" };
    }
    return { kind: "absent" };
  }
  has(rel) {
    return !this.excluded(rel) && this.probe(rel).kind !== "absent";
  }
  text(rel) {
    if (this.excluded(rel))
      return null;
    const p = this.probe(rel);
    if (p.kind === "absent" || p.kind === "dir")
      return null;
    if (p.kind === "link" || p.kind === "unreadable")
      return this.skip(p.at, p.kind);
    if (p.kind !== "file")
      return this.skip(rel, "unreadable");
    let fd;
    try {
      fd = openSync5(`${this.base}/${rel}`, constants5.O_RDONLY | (constants5.O_NOFOLLOW ?? 0));
      const st = fstatSync2(fd);
      if (!st.isFile() || st.dev !== p.dev || st.ino !== 0 && st.ino !== p.ino)
        return this.skip(rel, "link");
      if (st.size > MIB)
        return this.skip(rel, "too large");
      const buf = Buffer.alloc(MIB + 1);
      let got = 0;
      while (got <= MIB) {
        const k = readSync3(fd, buf, got, buf.length - got, null);
        if (k <= 0)
          break;
        got += k;
      }
      if (got > MIB)
        return this.skip(rel, "too large");
      return buf.subarray(0, got).toString("utf8").replace(/^\uFEFF/, "");
    } catch (e) {
      return this.skip(rel, e.code === "ELOOP" ? "link" : "unreadable");
    } finally {
      if (fd !== undefined)
        closeSync5(fd);
    }
  }
  names(rel) {
    if (rel !== "") {
      if (this.excluded(rel))
        return [];
      const p = this.probe(rel);
      if (p.kind === "link" || p.kind === "unreadable")
        return this.skip(p.at, p.kind) ?? [];
      if (p.kind !== "dir")
        return [];
    }
    try {
      return readdirSync8(rel === "" ? this.base : `${this.base}/${rel}`).sort(byBytes);
    } catch {
      return rel === "" ? [] : this.skip(rel, "unreadable") ?? [];
    }
  }
  found(rel, test) {
    const out = [];
    for (const n of this.names(rel)) {
      const r = rel === "" ? n : `${rel}/${n}`;
      if (!test(n) || this.excluded(r))
        continue;
      if (this.probe(r).kind === "link")
        this.skip(r, "link");
      out.push(r);
    }
    return out;
  }
  ci(rel, kind) {
    const text = this.text(rel);
    if (text === null)
      return;
    this.scan.read.push(rel);
    const facts = scanCi(text, kind);
    for (const f of facts.slice(0, CAP))
      this.scan[f.key].push({ file: rel, line: f.line, value: f.value });
    if (facts.length > CAP)
      this.scan.partial.push([rel, facts.length - CAP]);
  }
  manifest(rel, take) {
    const text = this.text(rel);
    if (text === null)
      return;
    this.scan.read.push(rel);
    const f = take(text);
    if (f !== null)
      this.prefix(rel, f);
  }
  prefix(rel, f) {
    const name = kebab(f.value);
    if (name !== "")
      this.scan.prefix.push({ file: rel, line: f.line, value: name });
  }
}
var isYaml = (n) => !n.startsWith(".") && (n.endsWith(".yml") || n.endsWith(".yaml"));
function scanDir(base, skips) {
  const r = new Reader(base, skips);
  const s = r.scan;
  const pkg = r.text("package.json");
  if (pkg !== null) {
    let parsed;
    let valid = true;
    try {
      parsed = JSON.parse(pkg);
    } catch {
      valid = false;
    }
    if (!valid) {
      r.skip("package.json", "not valid JSON");
    } else {
      s.read.push("package.json");
      const f = packageFacts(pkg, parsed);
      for (const c of f.check)
        s.check.push({ file: "package.json", ...c });
      if (f.name !== null)
        r.prefix("package.json", f.name);
    }
  }
  const make = ["Makefile", "GNUmakefile"].find((f) => r.has(f));
  if (make !== undefined) {
    const text = r.text(make);
    if (text !== null) {
      s.read.push(make);
      for (const c of makeChecks(text))
        s.check.push({ file: make, ...c });
    }
  }
  r.manifest("pyproject.toml", (t) => sectionName(t, ["project", "tool.poetry"]));
  r.manifest("Cargo.toml", (t) => sectionName(t, ["package"]));
  r.manifest("go.mod", goModule);
  r.manifest("dist.ini", (t) => sectionName(t, [""]));
  for (const f of r.found(".github/workflows", isYaml))
    r.ci(f, "github");
  r.ci(".gitlab-ci.yml", "gitlab");
  r.ci(".woodpecker.yml", "woodpecker");
  for (const f of r.found(".woodpecker", isYaml))
    r.ci(f, "woodpecker");
  for (const d of ["", ".github", "docs"])
    s.contributing.push(...r.found(d, (n) => n.startsWith("CONTRIBUTING")));
  s.license.push(...r.found("", (n) => /^(?:LICENSE|LICENCE|COPYING)/.test(n)));
  return s;
}

// src/cmd/repo-help.ts
var REPO_HELP = [
  "ack-repo: read a directory's git state and evidence, create a repository, a disk remote.",
  "  ack-repo inspect [DIR]",
  "  ack-repo accounts",
  "  ack-repo evidence [--skip PATH]... [DIR]",
  "  ack-repo init [--own] [DIR]",
  "  ack-repo disk-remote <TARGET-DIR> [--name NAME] [--dir DIR]",
  "DIR defaults to the current directory (one that starts with - only when it exists, else",
  "it is an unknown option). Output is tab separated, one fact per line. inspect reads",
  "metadata only (no global git config, no ~/.ssh, no login files):",
  "  git<TAB>ok|missing<TAB>TOPLEVEL-or-DIR       missing = not a repository",
  "  git<TAB>inside|home<TAB>TOPLEVEL             DIR lies below the top folder of a repository,",
  "                                               or that top folder is the home folder; then",
  "                                               no commits/branch/dirty/remote lines, and",
  "                                               the rest is read from DIR itself (but see home)",
  "  git<TAB>refused<TAB>FOLDER<TAB>REASON        FOLDER holds a .git git refuses to read;",
  "                                               REASON is git's (dubious ownership, ...)",
  "  home<TAB>DIR                                 DIR is the home folder itself (kept in git",
  "                                               or not): inspect prints its git line, then",
  "                                               this one, and stops; no other line, and",
  "                                               nothing else is read",
  "  commits<TAB>N   branch<TAB>NAME   dirty<TAB>N      (only for a repository; NAME is",
  '                                               "detached" on a detached HEAD; dirty counts',
  "                                               changed and untracked files, each one, but",
  "                                               not local edits in a submodule)",
  "  remote<TAB>NAME<TAB>KIND<TAB>URL             one per remote of the repository's own config,",
  "                                               in its order, with its first URL as written",
  "                                               there (no global remote, no insteadOf), URL",
  "                                               without credentials (user, ?query, #fragment);",
  "                                               KIND = github|codeberg|gitlab|forge|disk|other",
  "  sync<TAB>onedrive|icloud|dropbox             DIR lies in a folder that OneDrive, iCloud",
  "                                               Drive or Dropbox keeps in sync with a cloud",
  "                                               copy, or is one: OneDrive by %OneDrive%,",
  "                                               %OneDriveConsumer%, %OneDriveCommercial%, the",
  "                                               accounts' UserFolder in the registry and",
  "                                               ~/Library/CloudStorage/OneDrive-*; iCloud by",
  "                                               ~/Library/Mobile Documents and, with Desktop &",
  "                                               Documents on, ~/Desktop and ~/Documents;",
  "                                               Dropbox by the paths in its info.json and",
  "                                               ~/Library/CloudStorage/Dropbox*. At most one",
  "                                               line, after the remote lines; none for the",
  "                                               home folder. No line: no sync folder known",
  "  signal<TAB>KIND<TAB>FILE                     KIND = perl|node|python|go|rust|make|ci",
  "  tests<TAB>DIR<TAB>N<TAB>nested|flat          N files; nested = tests in subdirectories;",
  "                                               caches and helper folders (fake, fakes,",
  "                                               fixture, fixtures, testdata, data,",
  "                                               __snapshots__, __mocks__) do not count",
  "  team<TAB>agents|rules|skills<TAB>N   team<TAB>skilletor<TAB>yes|no",
  "  team<TAB>board<TAB>karr|file|none            karr = refs/karr/* exist, file = BOARD.md at the top",
  "  sibling<TAB>DIR                              a neighbour with git and the same name prefix",
  "                                               (its name and its .git only), at most ten",
  "  sibling-more<TAB>N                           N more such neighbours, left out",
  "  prefix<TAB>NAME                              the name in kebab-case, without p5-/node-/py-",
  "accounts takes no argument and prints, per hosting service found on this machine:",
  "  account<TAB>SERVICE<TAB>SOURCE<TAB>NAME      not per repo; SERVICE = github|gitlab|codeberg;",
  "                                               SOURCE = gh|glab (tool on PATH with a login, NAME is",
  "                                               the user), else ssh (host in ~/.ssh/config or",
  "                                               known_hosts), else gitconfig (global url.*/credential.*",
  "                                               names the host); NAME is empty for ssh and gitconfig.",
  "                                               Read only, offline, never a token or key.",
  "evidence reads a few fixed files of DIR itself (not below), asks git two things and",
  "prints, in this order (declared = written in a file, not run or checked; observed =",
  "seen: git answered, a name exists; unknown = nothing found where it looked):",
  "  evidence<TAB>DIR",
  "  check<TAB>declared<TAB>FILE:LINE<TAB>CMD     package.json scripts test and check; make test",
  "                                               or make check when Makefile (else GNUmakefile)",
  "                                               has that target",
  "  check<TAB>unknown<TAB>-<TAB>-                no such command found",
  "  run<TAB>declared<TAB>FILE:LINE<TAB>CMD       a command of a CI step: GitHub run: in",
  "                                               .github/workflows/*.yml|*.yaml, GitLab script,",
  "                                               before_script, after_script in .gitlab-ci.yml,",
  "                                               Woodpecker commands in .woodpecker.yml and",
  "                                               .woodpecker/*.yml|*.yaml; one per line of a block",
  "  identity<TAB>observed<TAB>KEY<TAB>set|missing  KEY = user.name, then user.email: what git",
  "                                               config answers here; never the value",
  "  identity<TAB>unknown<TAB>KEY<TAB>-           git config could not answer (an unreadable",
  "                                               config file)",
  "  authors<TAB>observed<TAB>git<TAB>N           distinct authors of HEAD (git shortlog -s, with",
  "                                               .mailmap), 0 without a commit; never a name",
  "  authors<TAB>unknown<TAB>-<TAB>-              DIR is no git repository",
  "  contributing<TAB>observed<TAB>FILE<TAB>yes   a CONTRIBUTING* in DIR, .github or docs",
  "  license<TAB>observed<TAB>FILE<TAB>yes        a LICENSE*, LICENCE* or COPYING* in DIR; both by",
  "                                               name only, never read; none: FILE is - and no",
  "  ci<TAB>declared<TAB>FILE:LINE<TAB>KEY=VALUE  a platform or version a CI file names: GitHub",
  "                                               runs-on, matrix os, any key ending in -version,",
  "                                               GitLab and Woodpecker image; never that it ran",
  "  ci<TAB>unknown<TAB>-<TAB>-                   no such line found",
  "  prefix<TAB>declared<TAB>FILE:LINE<TAB>NAME   the name of a manifest in kebab-case, one per",
  "                                               manifest (package.json without its @scope,",
  "                                               pyproject.toml, Cargo.toml, go.mod, dist.ini)",
  "  prefix<TAB>unknown<TAB>-<TAB>-               no manifest names the project",
  "  read<TAB>FILE                                a file whose text was read",
  "  skipped<TAB>PATH<TAB>REASON                  not read: excluded (one per --skip, as given),",
  "                                               link, too large (over 1 MiB), not valid JSON",
  "                                               (package.json), unreadable",
  "  partial<TAB>FILE<TAB>N                       N more run and ci lines of FILE left out (at",
  "                                               most 40 per file)",
  "FILE is relative to DIR, with /. A VALUE has tabs and control characters as spaces, no",
  "URL user part, a token (ghp_, gho_, ghu_, ghs_, ghr_, github_pat_, glpat-, sk-, xox) as",
  "<redacted>, and is cut to 200 characters (ending in ...). evidence runs no project code,",
  "installs nothing and follows no link. --skip PATH (repeatable; relative to DIR, / or \\)",
  "excludes PATH and everything below it, case-blind; nothing there is read or named.",
  "evidence refuses the home folder; outside a repository it still answers (authors unknown).",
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
  "repository of its own, the home folder, a --skip that is absolute or climbs out with",
  "..), 3 something is in the way: that name already exists for another repository, the",
  "copy exists without that remote, git refuses the .git there, or the other repository",
  "tracks files in DIR (nothing changed).",
  "On Git for Windows a folder is printed as git prints it (C:/Users/...), in every line.",
  'Errors are two lines on stderr: "ack-repo: <what>" and "ack-repo: <what to do>".'
];

// src/cmd/repo.ts
var TAB4 = "\t";

class Exit2 extends Error {
  code;
  constructor(code) {
    super(`exit ${code}`);
    this.code = code;
  }
}
function isDir5(p) {
  try {
    return statSync14(p).isDirectory();
  } catch {
    return false;
  }
}
function isFileAt(p) {
  try {
    return statSync14(p).isFile();
  } catch {
    return false;
  }
}
function lexists(p) {
  try {
    lstatSync7(p);
    return true;
  } catch {
    return false;
  }
}
var byBytes2 = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function glob(dir) {
  try {
    return readdirSync9(dir).filter((n) => !n.startsWith(".")).sort(byBytes2);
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
    this.io.out(fields.join(TAB4) + `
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
    return this.fail(2, what, `usage: ack-repo inspect|accounts|evidence|init|disk-remote (see the header of ${this.self}).`);
  }
  git(args, cd) {
    const env = gitEnv(cd === undefined ? this.env : { ...this.env, PWD: cd });
    const r = spawnSync11("git", args, { env, ...cd === undefined ? {} : { cwd: cd }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { ok: r.status === 0, code: r.status, out: chomp(r.stdout ?? ""), stderr: r.stderr ?? "" };
  }
  toplevel(dir) {
    if (!isDir5(dir))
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
      const pre = isDir5(dir) ? this.git(["rev-parse", "--show-prefix"], dir) : { ok: false, out: "" };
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
    if (lstatSync7(dir).isSymbolicLink())
      return { n, nested };
  } catch {
    return { n, nested };
  }
  const walk = (d, depth) => {
    let entries;
    try {
      entries = readdirSync9(d, { withFileTypes: true });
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
  if (dir.startsWith("-") && !isDir5(dir))
    r.usageErr(`unknown option '${dir}'.`);
  if (!isDir5(dir))
    r.fail(2, `'${dir}' is not a directory.`, "pass an existing directory.");
  let base = absDir(dir, r.env);
  if (base === null)
    r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  const asked = base;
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
    const off = filtersOff(r, top);
    const st = spawnSync11("git", ["--no-optional-locks", "-C", top, "-c", "core.fsmonitor=false", ...off.args, "status", "--porcelain", "-uall", "--ignore-submodules=dirty"], { env: off.env, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
    r.line("dirty", String((st.stdout ?? "").split(`
`).length - 1));
    for (const [name, raw] of localRemotes(r, top)) {
      const url = stripUrl(raw);
      r.line("remote", name, kindOf(url), url);
    }
  } else {
    const refused = gitRefused(base, r.env);
    if (refused !== null)
      r.line("git", "refused", shown(refused.at), refused.reason);
    else
      r.line("git", "missing", shown(base));
  }
  if (sameDir(base, r.home, r.env)) {
    r.line("home", shown(base));
    return;
  }
  const service = syncService(asked, { env: r.env, platform: process.platform, home: r.home, ...process.platform === "win32" ? { reg: () => regOneDrive(r.env) } : {} });
  if (service !== null)
    r.line("sync", service);
  const has = (f) => existsSync8(`${base}/${f}`);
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
    if (!isDir5(`${base}/${d}`))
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
    let more = 0;
    for (const e of glob(parent)) {
      const s = `${parent}/${e}`;
      if (s === base)
        continue;
      if (!re.test(e))
        continue;
      if (!isDir5(s) || !existsSync8(`${s}/.git`))
        continue;
      if (kebab(e).split("-")[0] !== mine)
        continue;
      if (more++ < MAX_SIBLINGS)
        r.line("sibling", shown(s));
    }
    if (more > MAX_SIBLINGS)
      r.line("sibling-more", String(more - MAX_SIBLINGS));
  }
  r.line("prefix", n);
}
var MAX_SIBLINGS = 10;
function filtersOff(r, top) {
  const g = r.git(["-C", top, "config", "-z", "--name-only", "--get-regexp", "^filter\\..+\\.(clean|process)$"]);
  const names = new Set;
  for (const key of g.ok ? g.out.split("\x00") : []) {
    const name = key.slice("filter.".length, key.lastIndexOf("."));
    if (key.startsWith("filter.") && name !== "")
      names.add(name);
  }
  const args = [];
  const env = gitEnv(r.env);
  const had = /^\d+$/.test(env.GIT_CONFIG_COUNT ?? "") ? Number(env.GIT_CONFIG_COUNT) : 0;
  let count = had;
  for (const n of names) {
    for (const [key, value] of [["clean", ""], ["process", ""], ["required", "false"]]) {
      if (n.includes("=")) {
        env[`GIT_CONFIG_KEY_${count}`] = `filter.${n}.${key}`;
        env[`GIT_CONFIG_VALUE_${count}`] = value;
        count++;
      } else {
        args.push("-c", `filter.${n}.${key}=${value}`);
      }
    }
  }
  if (count > had)
    env.GIT_CONFIG_COUNT = String(count);
  return { args, env };
}
function localRemotes(r, top) {
  const g = r.git(["-C", top, "config", "--local", "-z", "--get-regexp", "^remote\\..+\\.url$"]);
  const seen = new Map;
  for (const entry of g.ok ? g.out.split("\x00") : []) {
    const nl = entry.indexOf(`
`);
    const key = nl < 0 ? entry : entry.slice(0, nl);
    if (!key.startsWith("remote.") || !key.endsWith(".url"))
      continue;
    const name = key.slice("remote.".length, -".url".length);
    if (name !== "" && !seen.has(name))
      seen.set(name, nl < 0 ? "" : entry.slice(nl + 1));
  }
  return [...seen];
}
function yamlUser(file, host) {
  if (!isFileAt(file))
    return null;
  let text;
  try {
    text = readFileSync13(file, "utf8");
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
      return readFileSync13(p, "utf8");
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
function cmdAccounts(r, args) {
  if (args.length > 0)
    r.usageErr("accounts takes no argument.");
  accounts(r);
}
function cmdEvidence(r, args) {
  let dir = "";
  const skips = [];
  for (let i = 0;i < args.length; i++) {
    const a = args[i];
    if (a === "--skip") {
      if (i + 1 >= args.length)
        r.usageErr("--skip needs a value.");
      const raw = args[++i];
      const s = normSkip(raw, process.platform === "win32");
      if (!s.ok) {
        const what = s.why === "absolute" ? "is an absolute path" : s.why === "parent" ? "climbs out with '..'" : "names no path below DIR";
        r.fail(2, `--skip '${raw}' ${what}.`, "pass a path inside DIR, relative to it, such as --skip docs.");
      }
      skips.push(s.path);
      continue;
    }
    if (a.startsWith("-") && !isDir5(a))
      r.usageErr(`unknown option '${a}'.`);
    if (dir !== "")
      r.usageErr("evidence takes at most one directory.");
    dir = a;
  }
  if (dir === "")
    dir = ".";
  if (!isDir5(dir))
    r.fail(2, `'${dir}' is not a directory.`, "pass an existing directory.");
  const base = absDir(dir, r.env);
  if (base === null)
    r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  if (sameDir(base, r.home, r.env)) {
    r.fail(2, `'${shown(base)}' is your home folder, which is no project.`, "run ack-repo evidence in the project's folder.");
  }
  const s = scanDir(base, skips);
  const identity = (key) => {
    const g = r.git(["config", "--get", key], base);
    if (g.ok)
      return ["observed", key, g.out.trim() !== "" ? "set" : "missing"];
    return g.code === 1 ? ["observed", key, "missing"] : ["unknown", key, "-"];
  };
  let authors = ["unknown", "-", "-"];
  if (r.toplevel(base) !== null) {
    let n = 0;
    let known = true;
    if (r.git(["rev-parse", "--verify", "-q", "HEAD"], base).ok) {
      const g = r.git(["shortlog", "-s", "HEAD"], base);
      known = g.ok;
      n = g.out.split(`
`).filter((l) => l.trim() !== "").length;
    }
    if (known)
      authors = ["observed", "git", String(n)];
  }
  const at = (f) => `${safeName(f.file)}:${f.line}`;
  r.line("evidence", shown(base));
  for (const f of s.check)
    r.line("check", "declared", at(f), clean2(f.value));
  if (s.check.length === 0)
    r.line("check", "unknown", "-", "-");
  for (const f of s.run)
    r.line("run", "declared", at(f), clean2(f.value));
  r.line("identity", ...identity("user.name"));
  r.line("identity", ...identity("user.email"));
  r.line("authors", ...authors);
  for (const f of s.contributing)
    r.line("contributing", "observed", safeName(f), "yes");
  if (s.contributing.length === 0)
    r.line("contributing", "observed", "-", "no");
  for (const f of s.license)
    r.line("license", "observed", safeName(f), "yes");
  if (s.license.length === 0)
    r.line("license", "observed", "-", "no");
  for (const f of s.ci)
    r.line("ci", "declared", at(f), clean2(f.value));
  if (s.ci.length === 0)
    r.line("ci", "unknown", "-", "-");
  for (const f of s.prefix)
    r.line("prefix", "declared", at(f), clean2(f.value));
  if (s.prefix.length === 0)
    r.line("prefix", "unknown", "-", "-");
  for (const f of s.read)
    r.line("read", safeName(f));
  for (const p of skips)
    r.line("skipped", clean2(p), "excluded");
  for (const [f, why] of s.skipped)
    r.line("skipped", safeName(f), why);
  for (const [f, n] of s.partial)
    r.line("partial", safeName(f), String(n));
}
function cmdInit(r, args) {
  let dir = "";
  let own = false;
  for (const a of args) {
    if (a === "--own") {
      own = true;
      continue;
    }
    if (a.startsWith("-") && !isDir5(a))
      r.usageErr(`unknown option '${a}'.`);
    if (dir !== "")
      r.usageErr("init takes at most one directory.");
    dir = a;
  }
  dir = dir === "" ? "." : dir;
  if (!isDir5(dir))
    r.fail(2, `'${dir}' is not a directory.`, "create it or pass an existing directory.");
  const abs = absDir(dir, r.env);
  if (abs === null)
    r.fail(2, `cannot enter '${dir}'.`, "check its permissions.");
  dir = abs;
  const sh = shown(dir);
  const refused = gitRefused(dir, r.env);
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
    if (r.git(["-c", "core.fsmonitor=false", "ls-files"], dir).out.split(`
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
      writeFileSync3(`${dir}/.gitignore`, `.claude/settings.local.json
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
    accessSync4(p, constants6.W_OK);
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
  if (!isDir5(dir))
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
  if (!isDir5(target))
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
  const nameOk = name === "" || name.startsWith("-") ? false : spawnSync11("git", ["check-ref-format", `refs/remotes/${name}/x`], { env: gitEnv(r.env), stdio: "ignore" }).status === 0;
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
      rmSync3(bare, { recursive: true, force: true });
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
      case "accounts":
        cmdAccounts(r, rest);
        break;
      case "evidence":
        cmdEvidence(r, rest);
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
  writeAll2(1, out.join(""));
  writeAll2(2, err.join(""));
  return code;
}
function writeAll2(fd, text) {
  const buf = Buffer.from(text);
  let off = 0;
  while (off < buf.length) {
    try {
      off += writeSync5(fd, buf, off);
    } catch (e) {
      if (e.code !== "EAGAIN")
        return;
    }
  }
}

// src/cmd/claude-with.ts
import { statSync as statSync15 } from "fs";

// src/lib/replace-process.ts
import { dlopen, FFIType } from "bun:ffi";
import { isatty } from "tty";
function cleanEnv(env) {
  const out = {};
  for (const [k, v] of Object.entries(env))
    if (v !== undefined && k !== "ACK_FORCE_SPAWN")
      out[k] = v;
  return out;
}
async function replaceProcess(cmd, args, env = process.env) {
  const childEnv = cleanEnv(env);
  const bin = Bun.which(cmd, { PATH: childEnv["PATH"] ?? "" }) ?? cmd;
  const forced = env["ACK_FORCE_SPAWN"] === "1";
  if (process.platform !== "win32" && typeof process.execve === "function" && !forced) {
    process.removeAllListeners("warning");
    try {
      const libc = dlopen(process.platform === "darwin" ? "libSystem.B.dylib" : "libc.so.6", {
        signal: { args: [FFIType.i32, FFIType.ptr], returns: FFIType.ptr }
      });
      for (const s of [13, 25])
        libc.symbols.signal(s, null);
    } catch {}
    try {
      process.execve(bin, [cmd, ...args], childEnv);
    } catch (e) {
      const err = e;
      return { code: err.code, message: err.message };
    }
    return { code: undefined, message: "execve returned" };
  }
  return spawnAndMirror(bin, args, childEnv);
}
async function spawnAndMirror(bin, args, env) {
  let child;
  try {
    const l = launchable(bin, args, env);
    child = Bun.spawn([l.cmd, ...l.args], { stdio: ["inherit", "inherit", "inherit"], env });
  } catch (e) {
    const err = e;
    return { code: err.code, message: err.message };
  }
  const tty = isatty(0);
  const forward = (s) => () => {
    try {
      child.kill(s);
    } catch {}
  };
  if (tty)
    process.on("SIGINT", () => {});
  else
    process.on("SIGINT", forward("SIGINT"));
  for (const s of ["SIGTERM", "SIGHUP"])
    process.on(s, forward(s));
  const code = await child.exited;
  if (child.signalCode) {
    process.removeAllListeners();
    process.kill(process.pid, child.signalCode);
    await Bun.sleep(200);
  }
  process.exit(code);
}

// src/cmd/claude-with.ts
var USAGE4 = "claude-with: usage: claude-with [--provider NAME] [--permissions ask|allow|skip] [--print-env] [--] [claude args...]";
async function runClaudeWith(argv, ctx) {
  return guarded(ctx.io, () => main(argv, ctx));
}
function bashQuote(s, env = process.env) {
  if (s === "")
    return "''";
  const utf8 = /utf-?8/i.test(env["LC_ALL"] || env["LC_CTYPE"] || env["LANG"] || "");
  const bytes = Buffer.from(s, "utf8");
  const control = (c) => c < 32 || c === 127;
  let needsDollar = false;
  for (const b of bytes)
    if (control(b) || b > 127 && !utf8)
      needsDollar = true;
  if (needsDollar) {
    const names = { 7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 11: "\\v", 12: "\\f", 13: "\\r", 27: "\\E" };
    let out = "$'";
    let i = 0;
    while (i < bytes.length) {
      const b = bytes[i];
      if (b === 39)
        out += "\\'";
      else if (b === 92)
        out += "\\\\";
      else if (names[b] !== undefined)
        out += names[b];
      else if (control(b) || b > 127 && !utf8)
        out += `\\${b.toString(8).padStart(3, "0")}`;
      else {
        let len = 1;
        if (b >= 240)
          len = 4;
        else if (b >= 224)
          len = 3;
        else if (b >= 192)
          len = 2;
        out += bytes.subarray(i, i + len).toString("utf8");
        i += len;
        continue;
      }
      i++;
    }
    return `${out}'`;
  }
  let out = "";
  let first = true;
  for (const c of s) {
    if (/[A-Za-z0-9%+\-./:=@_]/.test(c) || c.codePointAt(0) > 127 && utf8 || !first && (c === "~" || c === "#"))
      out += c;
    else
      out += `\\${c}`;
    first = false;
  }
  return out;
}
async function main(argv, ctx) {
  const { io } = ctx;
  const env = ctx.env;
  let provider = "";
  let permissions = "ask";
  let printEnv = false;
  let i = 0;
  const fail = (msg) => {
    io.err(`${msg}
`);
    io.err(`${USAGE4}
`);
    throw new Quit(2);
  };
  parse:
    while (i < argv.length) {
      const a = argv[i];
      if (a === "--provider" || a === "--permissions") {
        if (argv.length - i < 2)
          fail(`claude-with: ${a} needs a value.`);
        const v = argv[i + 1];
        if (a === "--provider")
          provider = v;
        else
          permissions = v;
        if (v === "")
          fail(`claude-with: ${a} needs a non-empty value.`);
        i += 2;
      } else if (a.startsWith("--provider=") || a.startsWith("--permissions=")) {
        const eq = a.indexOf("=");
        const v = a.slice(eq + 1);
        if (v === "")
          fail(`claude-with: ${a.slice(0, eq)} needs a non-empty value.`);
        if (a.slice(0, eq) === "--provider")
          provider = v;
        else
          permissions = v;
        i += 1;
      } else if (a.startsWith("--provider") || a.startsWith("--permissions")) {
        fail(`claude-with: unknown option '${a}' (did you mean --provider NAME or --permissions MODE?).`);
      } else if (a === "--print-env") {
        printEnv = true;
        i += 1;
      } else if (a === "--") {
        i += 1;
        break parse;
      } else
        break parse;
    }
  const rest = argv.slice(i);
  if (permissions !== "ask" && permissions !== "allow" && permissions !== "skip") {
    io.err(`claude-with: '${permissions}' is not a permission mode.
`);
    io.err(`claude-with: use --permissions ask, allow or skip.
`);
    return 2;
  }
  let exportList = [];
  let token = "";
  let tokenFromAuth = false;
  let bare = false;
  let mcp = "";
  let keyvar = "";
  let keyvarOk = false;
  let prov = null;
  if (provider !== "") {
    prov = loadProvider(provider, ctx.share, env);
    exportList = prov.exports();
    if (prov.get("BARE") === "1")
      bare = true;
    mcp = prov.mcpPath();
    keyvar = prov.get("KEY_VAR");
    keyvarOk = /^[A-Za-z_][A-Za-z0-9_]*$/.test(keyvar);
    const required = prov.get("KEY_REQUIRED") !== "0";
    if (required && !keyvarOk) {
      io.err(`claude-with: provider '${provider}' needs a key but has no valid KEY_VAR.
`);
      io.err(`claude-with: set KEY_VAR=NAME in its definition, or KEY_REQUIRED=0.
`);
      return 2;
    }
    const keyfile = prov.get("KEY_FILE");
    if (prov.get("AUTH_TOKEN") !== "" && !required) {
      token = prov.get("AUTH_TOKEN");
      tokenFromAuth = true;
    } else if (keyvarOk) {
      const fromEnv = env[keyvar] ?? "";
      if (fromEnv !== "")
        token = fromEnv;
      else {
        const filevar = prov.get("KEY_FILE_VAR") || keyvar;
        const v = keyRead(keyfile, filevar);
        if (v !== null && v !== "") {
          token = v;
          if (process.platform !== "win32")
            warnReadable(ctx, keyfile);
        }
      }
    }
    if (token === "" && required) {
      const fileVar = prov.get("KEY_FILE_VAR");
      if (printEnv) {
        io.err(`claude-with: warning: no key for provider '${provider}' (variable ${keyvar} is unset and ${keyfile} has no ${fileVar}); showing the dry run anyway.
`);
        token = "***missing***";
      } else {
        io.err(`claude-with: no key for provider '${provider}': variable ${keyvar} is unset and ${keyfile} has no ${fileVar}.
`);
        io.err(`claude-with: set ${keyvar} in your environment or put ${keyvar}=... into ${keyfile}.
`);
        return 3;
      }
    }
  }
  const claudeArgs = [];
  if (bare)
    claudeArgs.push("--bare");
  else if (permissions === "allow")
    claudeArgs.push("--allow-dangerously-skip-permissions");
  else if (permissions === "skip")
    claudeArgs.push("--dangerously-skip-permissions");
  if (mcp !== "")
    claudeArgs.push("--mcp-config", mcp);
  claudeArgs.push(...rest);
  const mcpKey = mcp !== "" && !tokenFromAuth && token !== "" && keyvarOk;
  let claudeBin = findClaude(env);
  if (claudeBin === null) {
    if (printEnv) {
      io.err(`claude-with: warning: no claude executable found; showing the dry run with the bare name.
`);
      claudeBin = "claude";
    } else {
      io.err(`claude-with: no claude executable found (ACK_CLAUDE_BIN, PATH, ~/.local/bin, ~/bin).
`);
      io.err(`claude-with: install Claude Code, or set ACK_CLAUDE_BIN to its path.
`);
      return 4;
    }
  }
  if (printEnv) {
    const lines = [];
    for (const l of exportList) {
      const eq = l.indexOf("=");
      const name = l.slice(0, eq);
      const val = l.slice(eq + 1);
      lines.push(`export ${name === "ANTHROPIC_BASE_URL" ? `${name}=${stripUrl(val)}` : l}`);
    }
    if (provider !== "" && token !== "") {
      if (tokenFromAuth && isWord(token))
        lines.push(`export ANTHROPIC_AUTH_TOKEN=${token}`);
      else
        lines.push("export ANTHROPIC_AUTH_TOKEN=***");
      if (mcpKey)
        lines.push(`export ${keyvar}=***`);
    }
    if (provider !== "" && prov.get("API_KEY_EMPTY") === "1")
      lines.push("export ANTHROPIC_API_KEY=");
    lines.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    for (const l of lines)
      io.out(`${l}
`);
    io.out(`exec ${bashQuote(claudeBin, env)}${claudeArgs.map((a) => ` ${bashQuote(a, env)}`).join("")}
`);
    return 0;
  }
  if (prov !== null) {
    if (prov.get("PREFLIGHT") === "proxy") {
      const rc = await proxyEnsure(prov.get("PROXY_PORT"), { err: (l) => io.err(`${l}
`) }, env, provider);
      if (rc !== 0)
        return 5;
    }
    clearEnv(env);
    for (const l of exportList) {
      const eq = l.indexOf("=");
      env[l.slice(0, eq)] = l.slice(eq + 1);
    }
    if (token !== "")
      env["ANTHROPIC_AUTH_TOKEN"] = token;
    if (mcpKey)
      env[keyvar] = token;
    if (prov.get("API_KEY_EMPTY") === "1")
      env["ANTHROPIC_API_KEY"] = "";
    env["ACK_STARTER"] = `claude_with_${provider}`;
  }
  delete env["BUN_RUNTIME_TRANSPILER_CACHE_PATH"];
  const failure = await replaceProcess(claudeBin, claudeArgs, env);
  io.err(`claude-with: cannot start ${claudeBin}: ${failure.message}.
`);
  io.err(`claude-with: check that it is an executable file, or set ACK_CLAUDE_BIN to another one.
`);
  return failure.code === "ENOENT" ? 127 : 126;
}
function warnReadable(ctx, keyfile) {
  try {
    const mode = statSync15(keyfile).mode;
    if ((mode & 32) !== 0 || (mode & 4) !== 0) {
      ctx.io.err(`claude-with: warning: key file '${keyfile}' is readable by other users.
`);
      ctx.io.err(`claude-with: restrict it with: chmod 600 '${keyfile}'
`);
    }
  } catch {}
}

// src/cmd/proxy.ts
import { spawnSync as spawnSync12 } from "child_process";
import { lstatSync as lstatSync8, mkdirSync as mkdirSync4, readFileSync as readFileSync14, rmSync as rmSync4, writeFileSync as writeFileSync4 } from "fs";
import { dirname as dirname5 } from "path";
var MARK = "# agent-construction-kit unit v1";
async function runProxy(argv, ctx) {
  return guarded(ctx.io, () => main2(argv, ctx));
}
function usageErr(ctx, msg) {
  ctx.io.err(`ack-proxy: ${msg}
`);
  ctx.io.err(`ack-proxy: usage: ack-proxy status|ensure|models [provider]|check-slots|service install|remove
`);
  throw new Quit(2);
}
function loadOpenai(ctx) {
  return loadProvider("openai", ctx.share, ctx.env);
}
function needBinary(ctx) {
  const found = findProxy(ctx.env);
  if (found === null) {
    ctx.io.err(`ack-proxy: claude-code-proxy is not installed.
`);
    ctx.io.err(`ack-proxy: install it (see the OpenAI proxy reference of /agent-machine), then try again.
`);
    throw new Quit(5);
  }
  return found;
}
async function fetchModels(ctx, bin) {
  const r = await runBounded(20, bin, ["models"], ctx.env);
  if (r.code === 124) {
    ctx.io.err(`ack-proxy: 'claude-code-proxy models' timed out after 20 s.
`);
    ctx.io.err(`ack-proxy: run it by hand to see the problem.
`);
    throw new Quit(5);
  }
  if (r.code !== 0) {
    ctx.io.err(`ack-proxy: 'claude-code-proxy models' failed${r.err !== "" ? `: ${r.err}` : ""}.
`);
    ctx.io.err(`ack-proxy: run it by hand to see the problem.
`);
    throw new Quit(5);
  }
  return r.out;
}
function modelList(raw, want) {
  let found = false;
  const out = [];
  for (const rawLine of `${raw}
`.split(`
`).slice(0, -1)) {
    const line = trim(rawLine);
    const colon = line.indexOf(":");
    if (colon < 0)
      continue;
    if (trim(line.slice(0, colon)) !== want)
      continue;
    found = true;
    for (const m of line.slice(colon + 1).split(",")) {
      const t = trim(m);
      if (t !== "")
        out.push(t);
    }
  }
  return found ? out : null;
}
function unitPort(file) {
  let text;
  try {
    text = readFileSync14(file, "utf8");
  } catch {
    return "";
  }
  for (const line of text.split(`
`)) {
    if (/^ExecStart=.*--port/.test(line)) {
      const rest = trim(line.slice(line.indexOf("--port") + "--port".length));
      return rest.split(/[ \t\n\v\f\r]/)[0] ?? "";
    }
  }
  return "";
}
function unitWord(s) {
  let out = "";
  for (const c of s) {
    if (c === "\\" || c === "$" || c === "%")
      out += c + c;
    else if (c === '"')
      out += `\\"`;
    else
      out += c;
  }
  if (/[ \t\n\v\f\r"'\\]/.test(s))
    out = `"${out}"`;
  return out;
}
function unitIsOurs(file) {
  let text;
  try {
    text = readFileSync14(file, "utf8");
  } catch {
    return false;
  }
  const lines = text.split(`
`);
  if (lines.at(-1) === "")
    lines.pop();
  return lines.length >= 2 && trim(lines[1]) === MARK;
}
function present(p) {
  try {
    lstatSync8(p);
    return true;
  } catch {
    return false;
  }
}
async function cmdStatus(ctx) {
  const { io, env } = ctx;
  const prov = loadOpenai(ctx);
  const port = prov.get("PROXY_PORT");
  const found = findProxy(env);
  if (found !== null) {
    io.out(`binary	ok	${found.path}${found.onPath ? "" : " (not on PATH)"}
`);
    const auth = await runBounded(20, found.path, ["codex", "auth", "status"], env);
    if (auth.code === 0)
      io.out(`auth	ok	codex login present
`);
    else
      io.out(`auth	missing	run: ${proxyName(found)} codex auth login
`);
  } else if ((env["ACK_PROXY_BIN"] ?? "") !== "") {
    io.out(`binary	missing	ACK_PROXY_BIN is ${env["ACK_PROXY_BIN"]}, which is not an executable file
`);
    io.out(`auth	missing	needs claude-code-proxy
`);
  } else {
    io.out(`binary	missing	not on PATH, in ~/.local/bin or in ~/bin
`);
    io.out(`auth	missing	needs claude-code-proxy
`);
  }
  const unit = proxyUnitFile(env);
  if (!hasUserService(env)) {
    io.out(`service	info	no user service manager here
`);
  } else if (present(unit)) {
    const uport = unitPort(unit);
    if (uport !== "" && uport !== port) {
      io.out(`service	info	${unit} (port ${uport}, but the provider uses ${port}; run: ack-proxy service install)
`);
    } else {
      io.out(`service	ok	${unit}${uport !== "" ? ` (port ${uport})` : ""}
`);
    }
  } else {
    io.out(`service	missing	no unit; run: ack-proxy service install
`);
  }
  const reach = validPort(port) ? await proxyReachable(port) : "down";
  if (reach === "up")
    io.out(`reachable	ok	http://127.0.0.1:${port}/
`);
  else if (reach === "taken") {
    io.out(`reachable	missing	another program answers on port ${port}, not the proxy; pick a free port: ack-wrappers set openai PROXY_PORT=<port>
`);
  } else
    io.out(`reachable	missing	nothing answers on port ${port}
`);
  return 0;
}
async function cmdEnsure(ctx) {
  const prov = loadOpenai(ctx);
  const rc = await proxyEnsure(prov.get("PROXY_PORT"), { err: (l) => ctx.io.err(`${l}
`) }, ctx.env, "openai");
  return rc === 0 ? 0 : 5;
}
async function cmdModels(ctx, args) {
  const prov = args[0] !== undefined && args[0] !== "" ? args[0] : "codex";
  const found = needBinary(ctx);
  const raw = await fetchModels(ctx, found.path);
  const list = modelList(raw, prov);
  if (list === null) {
    ctx.io.err(`ack-proxy: claude-code-proxy lists no models for '${prov}'.
`);
    ctx.io.err(`ack-proxy: run 'claude-code-proxy models' to see the providers it knows.
`);
    return 1;
  }
  for (const m of list)
    ctx.io.out(`${m}
`);
  return 0;
}
async function cmdCheckSlots(ctx) {
  const prov = loadOpenai(ctx);
  const found = needBinary(ctx);
  const raw = await fetchModels(ctx, found.path);
  const known = modelList(raw, "codex");
  if (known === null) {
    ctx.io.err(`ack-proxy: claude-code-proxy lists no codex models.
`);
    ctx.io.err(`ack-proxy: log in with: ${proxyName(found)} codex auth login
`);
    return 5;
  }
  let bad = 0;
  for (const slot of ["OPUS", "SONNET", "HAIKU", "FABLE", "SMALL"]) {
    const model = prov.get(`${slot}_MODEL`);
    if (model === "")
      continue;
    if (known.includes(model))
      ctx.io.out(`${slot}_MODEL	ok	${model}
`);
    else {
      ctx.io.out(`${slot}_MODEL	unknown	${model}
`);
      bad = 1;
    }
  }
  return bad;
}
function systemctl(ctx, args) {
  const l = launchable("systemctl", ["--user", ...args], ctx.env);
  const r = spawnSync12(l.cmd, l.args, { stdio: "ignore", env: ctx.env });
  return r.status === 0;
}
function cmdService(ctx, action) {
  const { io, env } = ctx;
  if (action !== "install" && action !== "remove")
    usageErr(ctx, "service needs install or remove.");
  if (!hasUserService(env)) {
    io.err(`ack-proxy: no user service manager here; the wrapper starts the proxy on demand
`);
    return 6;
  }
  const unit = proxyUnitFile(env);
  let existed = false;
  if (present(unit)) {
    existed = true;
    if (!unitIsOurs(unit)) {
      io.err(`ack-proxy: '${unit}' exists and was not written by agent-construction-kit.
`);
      io.err(`ack-proxy: leave it as it is, or move it away and run this again.
`);
      return 3;
    }
  }
  if (action === "remove") {
    if (!existed) {
      io.out(`ack-proxy: no proxy service unit to remove.
`);
      return 0;
    }
    if (!systemctl(ctx, ["disable", "--now", ACK_PROXY_UNIT])) {
      io.err(`ack-proxy: systemctl --user could not disable ${ACK_PROXY_UNIT}, so the unit stays at ${unit}.
`);
      io.err(`ack-proxy: stop it with 'systemctl --user disable --now ${ACK_PROXY_UNIT}', then run this again.
`);
      return 7;
    }
    rmSync4(unit, { force: true });
    systemctl(ctx, ["daemon-reload"]);
    io.out(`ack-proxy: removed ${unit}
`);
    return 0;
  }
  const prov = loadOpenai(ctx);
  const port = prov.get("PROXY_PORT");
  if (!validPort(port)) {
    io.err(`ack-proxy: PROXY_PORT '${port}' of the openai provider is not a port number from 1 to 65535.
`);
    io.err(`ack-proxy: fix it with 'ack-wrappers set openai PROXY_PORT=18765' (or unset ACK_OPENAI_PROXY_PORT), then run this again.
`);
    return 2;
  }
  const bin = needBinary(ctx).path;
  if (!bin.startsWith("/") && !(process.platform === "win32" && /^[A-Za-z]:[\\/]/.test(bin))) {
    io.err(`ack-proxy: the claude-code-proxy path '${bin}' is not absolute, which a unit needs.
`);
    io.err(`ack-proxy: put claude-code-proxy on PATH by its full path and run this again.
`);
    return 5;
  }
  try {
    mkdirSync4(dirname5(unit), { recursive: true });
  } catch {
    return 2;
  }
  writeFileSync4(unit, `[Unit]
${MARK}
Description=claude-code-proxy for Claude Code

` + `[Service]
ExecStart=${unitWord(bin)} serve --no-monitor --port ${port}
Restart=on-failure

` + `[Install]
WantedBy=default.target
`);
  let step = "";
  if (!systemctl(ctx, ["daemon-reload"]))
    step = "daemon-reload";
  else if (!systemctl(ctx, ["enable", "--now", ACK_PROXY_UNIT]))
    step = "enable --now";
  if (step !== "") {
    if (!existed) {
      systemctl(ctx, ["disable", ACK_PROXY_UNIT]);
      rmSync4(unit, { force: true });
      systemctl(ctx, ["daemon-reload"]);
    }
    io.err(`ack-proxy: systemctl --user ${step} failed, so the service is not set up.
`);
    io.err(`ack-proxy: nothing more is needed; the wrapper starts the proxy on demand anyway.
`);
    return 7;
  }
  io.out(`ack-proxy: installed and started ${unit}
`);
  return 0;
}
async function main2(argv, ctx) {
  if (argv.length < 1)
    usageErr(ctx, "no command given.");
  const [cmd, ...rest] = argv;
  switch (cmd) {
    case "status":
      return cmdStatus(ctx);
    case "ensure":
      return cmdEnsure(ctx);
    case "models":
      return cmdModels(ctx, rest);
    case "check-slots":
      return cmdCheckSlots(ctx);
    case "service":
      return cmdService(ctx, rest[0] ?? "");
    default:
      return usageErr(ctx, `unknown command '${cmd}'.`);
  }
}

// src/cmd/wrappers.ts
import { spawn as spawn3, spawnSync as spawnSync13 } from "child_process";
import {
  accessSync as accessSync5,
  chmodSync as chmodSync2,
  closeSync as closeSync6,
  constants as constants7,
  cpSync,
  existsSync as existsSync9,
  fstatSync as fstatSync3,
  lstatSync as lstatSync9,
  mkdirSync as mkdirSync5,
  mkdtempSync,
  openSync as openSync6,
  readdirSync as readdirSync10,
  readFileSync as readFileSync15,
  readSync as readSync4,
  readlinkSync as readlinkSync3,
  realpathSync as realpathSync5,
  renameSync as renameSync2,
  rmSync as rmSync5,
  rmdirSync,
  statSync as statSync16,
  writeFileSync as writeFileSync5
} from "fs";
import { request as httpRequest } from "http";
import { tmpdir } from "os";
import { delimiter as delimiter3, dirname as dirname6, join as join9 } from "path";
import { isatty as isatty2 } from "tty";
var MARK2 = "agent-construction-kit wrapper v1";
var SETUP_MARK = "agent-construction-kit setup-provider v1";
var PROMPT = "Reply with the single word OK";
var DANGER_DESC = "an earlier starter without a provider, no longer offered";
var WIN = process.platform === "win32";
var sleep3 = (ms) => new Promise((r) => setTimeout(r, ms));
var isDir6 = (p) => {
  try {
    return statSync16(p).isDirectory();
  } catch {
    return false;
  }
};
var isFile4 = (p) => {
  try {
    return statSync16(p).isFile();
  } catch {
    return false;
  }
};
var present2 = (p) => {
  try {
    lstatSync9(p);
    return true;
  } catch {
    return false;
  }
};
var isLink3 = (p) => {
  try {
    return lstatSync9(p).isSymbolicLink();
  } catch {
    return false;
  }
};
var writable2 = (p) => {
  try {
    accessSync5(p, constants7.W_OK);
    return true;
  } catch {
    return false;
  }
};
var slashes2 = (p) => WIN ? p.replaceAll("\\", "/") : p;
var lines2 = (text) => {
  const l = text.split(`
`);
  if (l.at(-1) === "")
    l.pop();
  return l;
};
function head(p, max = 65536) {
  const fd = openSync6(p, "r");
  try {
    const buf = Buffer.alloc(Math.min(max, Math.max(fstatSync3(fd).size, 0)));
    const n = readSync4(fd, buf, 0, buf.length, 0);
    return buf.subarray(0, n).toString("utf8");
  } finally {
    closeSync6(fd);
  }
}
async function runWrappers(argv, ctx) {
  const w = new Wrappers(ctx);
  return guarded(ctx.io, () => w.run(argv)).finally(() => w.dispose());
}

class Wrappers {
  ctx;
  io;
  env;
  share;
  root;
  home;
  tmp = "";
  lock = "";
  child = null;
  opts;
  allowed = "";
  removeHandlers = () => {};
  cfg;
  state;
  dataDir;
  constructor(ctx) {
    this.ctx = ctx;
    this.io = ctx.io;
    this.env = ctx.env;
    this.share = ctx.share;
    this.root = ctx.root;
    this.home = homeOf(ctx.env);
    const p = ackPaths(ctx.env);
    this.cfg = p.configDir;
    this.state = p.stateDir;
    this.dataDir = p.dataDir;
  }
  cleanup() {
    if (this.tmp !== "") {
      rmSync5(this.tmp, { recursive: true, force: true });
      this.tmp = "";
    }
    if (this.lock !== "") {
      rmSync5(`${this.lock}/pid`, { force: true });
      try {
        rmdirSync(this.lock);
      } catch {}
      this.lock = "";
    }
  }
  installSignalHandlers() {
    const onSignal = (code) => () => {
      try {
        this.child?.kill("SIGTERM");
      } catch {}
      this.cleanup();
      process.exit(code);
    };
    const hs = [
      ["SIGINT", onSignal(130)],
      ["SIGTERM", onSignal(143)],
      ["SIGHUP", onSignal(129)]
    ];
    for (const [s, h] of hs)
      process.on(s, h);
    const onExit = () => this.cleanup();
    process.on("exit", onExit);
    this.removeHandlers = () => {
      for (const [s, h] of hs)
        process.off(s, h);
      process.off("exit", onExit);
    };
  }
  dispose() {
    this.removeHandlers();
    this.cleanup();
  }
  out(s) {
    this.io.out(`${s}
`);
  }
  err(s) {
    this.io.err(`${s}
`);
  }
  usageErr(msg) {
    this.err(`ack-wrappers: ${msg}`);
    this.err(`ack-wrappers: usage: ack-wrappers list|install|uninstall|path-fix|dir|key-template|key-edit|set|test|probe-local|new-provider (see the header of ${join9(this.root, "bin", "ack-wrappers")}).`);
    throw new Quit(2);
  }
  ostype() {
    const o = this.env["OSTYPE"];
    if (o !== undefined && o !== "")
      return o;
    return { linux: "linux-gnu", darwin: "darwin", win32: "msys" }[process.platform] ?? "linux-gnu";
  }
  get isWindows() {
    return WIN || /^(msys|cygwin)/.test(this.ostype());
  }
  pwd() {
    const p = this.env["PWD"];
    if (p && isDir6(p))
      return slashes2(p);
    return slashes2(process.cwd());
  }
  absdir(d) {
    const a = absDir(d, this.env);
    if (a === null)
      return "";
    try {
      if (!WIN)
        accessSync5(a, constants7.X_OK);
    } catch {
      return "";
    }
    return slashes2(a);
  }
  abspath(path) {
    let p = path;
    while (p.endsWith("/") && p.slice(0, -1) !== "")
      p = p.slice(0, -1);
    if (isDir6(p)) {
      const a = this.absdir(p);
      if (a !== "")
        return a;
    }
    return p.startsWith("/") || /^[A-Za-z]:/.test(p) ? p : `${this.pwd()}/${p}`;
  }
  physical(d) {
    try {
      return slashes2(realpathSync5(d));
    } catch {
      return null;
    }
  }
  norm(dir) {
    let d = slashes2(dir);
    while (d.endsWith("/") && d.slice(0, -1) !== "")
      d = d.slice(0, -1);
    if (isDir6(d))
      d = this.physical(d) ?? d;
    return this.isWindows ? d.toLowerCase() : d;
  }
  pathEntries() {
    return (this.env["PATH"] ?? "").split(delimiter3);
  }
  dirOnPath(dir) {
    const want = this.norm(dir);
    for (const e of this.pathEntries()) {
      if (e === "")
        continue;
      if (this.norm(e) === want)
        return true;
    }
    return false;
  }
  static dq(s) {
    return s.replace(/[\\"$`]/g, "\\$&");
  }
  checkHash(key, value) {
    if (/[ \t\n\v\f\r]#/.test(value))
      this.usageErr(`the value of ${key} contains whitespace followed by '#', where the loader cuts the line.`);
  }
  parse(args, allowed) {
    this.allowed = allowed;
    const o = { perm: "", dir: "", replace: false, url: "", model: "", context: "", thinking: "", keyVar: "", small: "", maxOut: "", desc: "", args: [] };
    let i = 0;
    while (i < args.length) {
      const a = args[i];
      if (a === "--") {
        o.args.push(...args.slice(i + 1));
        break;
      }
      if (a.startsWith("--")) {
        const eq = a.indexOf("=");
        const opt = eq < 0 ? a : a.slice(0, eq);
        if (!` ${allowed} `.includes(` ${opt} `))
          this.usageErr(`unknown option '${opt}' for this subcommand.`);
        if (opt === "--replace") {
          o.replace = true;
          i++;
          continue;
        }
        let val;
        if (eq >= 0) {
          val = a.slice(eq + 1);
          i++;
        } else {
          if (args.length - i < 2)
            this.usageErr(`${opt} needs a value.`);
          val = args[i + 1];
          i += 2;
        }
        if (val === "")
          this.usageErr(`${opt} needs a non-empty value.`);
        switch (opt) {
          case "--dir":
            o.dir = val;
            break;
          case "--url":
            o.url = val;
            break;
          case "--model":
            o.model = val;
            break;
          case "--context":
            o.context = val;
            break;
          case "--thinking":
            o.thinking = val;
            break;
          case "--key-var":
            o.keyVar = val;
            break;
          case "--small-model":
            o.small = val;
            break;
          case "--max-output":
            o.maxOut = val;
            break;
          case "--description":
            o.desc = val;
            break;
          default:
            o.perm = val;
        }
        continue;
      }
      o.args.push(a);
      i++;
    }
    this.opts = o;
  }
  needNames(min) {
    if (this.opts.args.length < min)
      this.usageErr("missing argument (a provider name).");
  }
  validName(n) {
    if (n === "" || /[^a-z0-9_-]/.test(n) || n.startsWith("-"))
      this.usageErr(`'${n}' is not a valid provider name (a-z, 0-9, - and _).`);
  }
  perm = "";
  prov = null;
  desc = "";
  select(name) {
    this.prov = loadProvider(name, this.share, this.env);
    this.perm = this.opts.perm || "ask";
    this.desc = this.prov.get("DESCRIPTION");
    if (!["ask", "allow", "skip"].includes(this.perm))
      this.usageErr(`'${this.perm}' is not a permission mode (ask, allow or skip).`);
  }
  static vmDir(d) {
    return /\/\.(nvm|volta|asdf|fnm)\/|\/node_modules\/|\/versions\//.test(`${slashes2(d)}/`);
  }
  firstWrapperDir() {
    for (const d of this.pathEntries()) {
      if (d === "" || !isDir6(d) || !writable2(d))
        continue;
      if (Wrappers.vmDir(d))
        continue;
      let names;
      try {
        names = readdirSync10(d);
      } catch {
        continue;
      }
      for (const n of names) {
        if (!n.startsWith("claude_with_") || n.includes("."))
          continue;
        const a = this.absdir(d);
        if (a !== "")
          return a;
        return null;
      }
    }
    return null;
  }
  scanPathFor(file) {
    for (const d of this.pathEntries()) {
      if (d === "" || !isDir6(d))
        continue;
      if (present2(join9(d, file))) {
        const a = this.absdir(d);
        return a === "" ? null : a;
      }
    }
    return null;
  }
  targetDir() {
    if (this.opts.dir !== "")
      return this.abspath(this.opts.dir);
    const first = this.firstWrapperDir();
    if (first !== null)
      return first;
    const claude = findClaude(this.env);
    if (claude !== null && claude.includes("/")) {
      let cdir = claude.slice(0, claude.lastIndexOf("/"));
      if (cdir !== "" && isDir6(cdir) && writable2(cdir)) {
        cdir = this.absdir(cdir);
        const cphys = this.physical(cdir);
        for (const h of [`${this.home}/.local/bin`, `${this.home}/bin`]) {
          if (!isDir6(h))
            continue;
          const a = this.absdir(h);
          if (cdir === a || cphys !== null && cphys === this.physical(h))
            return cdir;
        }
      }
    }
    return `${this.home}/.local/bin`;
  }
  findWrapperDir(name) {
    if (this.opts.dir === "") {
      const d = this.scanPathFor(`claude_with_${name}`);
      if (d !== null)
        return d;
    }
    return this.targetDir();
  }
  static squeeze(p) {
    return p.replace(/\/{2,}/g, "/");
  }
  dataAbs() {
    const d = slashes2(this.dataDir);
    if (`/${d}/`.includes("/../")) {
      this.err(`ack-wrappers: ACK_DATA_DIR (${this.dataDir}) contains a '..' component.`);
      this.err("ack-wrappers: give an absolute path without '..', or unset ACK_DATA_DIR.");
      throw new Quit(2);
    }
    return Wrappers.squeeze(this.abspath(d));
  }
  fileState(f) {
    if (isLink3(f))
      return { state: "foreign", perm: "-" };
    if (!present2(f))
      return { state: "absent", perm: "-" };
    if (!isFile4(f))
      return { state: "foreign", perm: "-" };
    let text = "";
    try {
      text = head(f);
    } catch {}
    const l2 = (text.split(`
`)[1] ?? "").replaceAll("\r", "");
    if (l2.startsWith(`# ${MARK2}`) || l2.startsWith(`rem ${MARK2}`)) {
      const k = l2.indexOf("permissions=");
      let perm = k >= 0 ? l2.slice(k + "permissions=".length) : l2;
      const sp = perm.indexOf(" ");
      if (sp >= 0)
        perm = perm.slice(0, sp);
      return { state: "installed", perm };
    }
    if (l2.startsWith(`# ${SETUP_MARK}`) || l2.startsWith(`rem ${SETUP_MARK}`))
      return { state: "setup", perm: "-" };
    return { state: "foreign", perm: "-" };
  }
  starterState(file) {
    const st = this.fileState(file);
    if (st.state !== "foreign" && this.isWindows && this.fileState(`${file}.cmd`).state === "setup")
      return { state: "setup", perm: "-" };
    return st;
  }
  wrapperText(name, perm, data) {
    return `#!/usr/bin/env bash
# ${MARK2} provider=${name} permissions=${perm}
exec "${Wrappers.dq(this.bashPath(data))}/claude-with" --provider ${name} --permissions ${perm} -- "$@"
`;
  }
  bashPath(p) {
    if (!WIN)
      return p;
    const m = /^([A-Za-z]):\/?(.*)$/.exec(slashes2(p));
    return m ? `/${m[1].toLowerCase()}/${m[2]}` : slashes2(p);
  }
  bashWindows() {
    const b = onPath("bash", this.env);
    if (b === "")
      return null;
    let w = b.replaceAll("/", "\\");
    const m = /^(.*)\\usr\\bin\\bash\.exe$/i.exec(w);
    if (m && isFile4(`${m[1]}\\bin\\bash.exe`))
      w = `${m[1]}\\bin\\bash.exe`;
    return w;
  }
  cmdText(name, perm, bashW) {
    return `@"${bashW}" "%~dp0claude_with_${name}" %*\r
rem ${MARK2} provider=${name} permissions=${perm}\r
`;
  }
  foreignNote(p) {
    if (isLink3(p))
      return `${p} (a symbolic link)`;
    if (!isFile4(p))
      return `${p} (not a regular file)`;
    let st;
    try {
      st = statSync16(p);
    } catch {
      return p;
    }
    const d = new Date(st.mtimeMs);
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()];
    const now = Date.now();
    const recent = st.mtimeMs >= now - 15778476000 && st.mtimeMs <= now;
    const tm = recent ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : String(d.getFullYear());
    return `${p} (${st.size} bytes, last changed ${mon} ${d.getDate()} ${tm})`;
  }
  showForeign(p) {
    this.out(`foreign	${p}`);
    if (isLink3(p))
      this.out(`symlink	${p}	${readlinkSync3(p)}`);
    this.err(`ack-wrappers: ${this.foreignNote(p)} was not created by agent-construction-kit, so it was left alone.`);
  }
  foreignMsg(what, hint) {
    this.err(`ack-wrappers: ${what} was not created by agent-construction-kit, so it was left alone.`);
    this.err(`ack-wrappers: ${hint}`);
  }
  backup(p) {
    const t = new Date;
    const day = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    let b = `${p}.bak-${day}`;
    let n = 1;
    while (present2(b)) {
      n++;
      b = `${p}.bak-${day}-${n}`;
    }
    try {
      renameSync2(p, b);
    } catch {
      return null;
    }
    return `backup	${p}	${b}`;
  }
  resolve(path) {
    let p = Wrappers.squeeze(this.abspath(slashes2(path)));
    while (p.endsWith("/") && p.slice(0, -1) !== "")
      p = p.slice(0, -1);
    let d = p;
    while (!isDir6(d) && d !== "/") {
      d = d.slice(0, d.lastIndexOf("/"));
      if (d === "")
        d = "/";
    }
    let out = this.physical(d) ?? d;
    let rest = p.slice(d.length);
    if (rest.startsWith("/"))
      rest = rest.slice(1);
    for (const c of rest.split("/")) {
      if (c === "" || c === ".")
        continue;
      if (c === "..") {
        out = out.slice(0, out.lastIndexOf("/"));
        if (out === "")
          out = "/";
      } else
        out = `${out.replace(/\/$/, "")}/${c}`;
    }
    return Wrappers.squeeze(out);
  }
  static within(a, b) {
    return `${a.replace(/\/$/, "")}/`.startsWith(`${b.replace(/\/$/, "")}/`);
  }
  checkData(data, unlocked) {
    const r = this.resolve(data);
    const h = this.resolve(this.home);
    if (Wrappers.within(h, r)) {
      this.err(`ack-wrappers: ${data} is your home directory or contains it, so it cannot be the data directory.`);
      this.err("ack-wrappers: unset ACK_DATA_DIR or point it at an empty folder of its own.");
      throw new Quit(2);
    }
    for (const which of ["config", "state"]) {
      const dir = which === "config" ? this.cfg : this.state;
      const o = this.resolve(dir);
      if (Wrappers.within(r, o) || Wrappers.within(o, r)) {
        this.err(`ack-wrappers: ${data} is, contains or lies inside the kit's ${which} directory ${dir}, so it cannot be the data directory.`);
        this.err("ack-wrappers: set ACK_DATA_DIR to a folder apart from ACK_CONFIG_DIR and ACK_STATE_DIR (or XDG_DATA_HOME apart from XDG_CONFIG_HOME and XDG_STATE_HOME).");
        throw new Quit(2);
      }
    }
    if (existsSync9(data)) {
      let ok = isDir6(data);
      if (ok) {
        try {
          accessSync5(data, constants7.R_OK | (WIN ? 0 : constants7.X_OK));
        } catch {
          ok = false;
        }
      }
      if (!ok) {
        this.err(`ack-wrappers: ${data} is not a readable directory, so it cannot be the data directory.`);
        this.err("ack-wrappers: point ACK_DATA_DIR at an empty or new folder, or fix its permissions.");
        throw new Quit(2);
      }
      if (!unlocked && !isFile4(`${data}/.ack-data`) && readdirSync10(data).length > 0) {
        this.err(`ack-wrappers: ${data} exists, is not empty and was not made by agent-construction-kit.`);
        this.err("ack-wrappers: point ACK_DATA_DIR at an empty or new folder, or empty this one.");
        throw new Quit(2);
      }
    }
  }
  static alive(pid) {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  }
  readPid(l) {
    try {
      return (readFileSync15(`${l}/pid`, "utf8").split(`
`)[0] ?? "").replace(/\r$/, "");
    } catch {
      return "";
    }
  }
  lockTake(l, pid) {
    const aside = `${l}/pid.${process.pid}`;
    try {
      renameSync2(`${l}/pid`, aside);
    } catch {
      return false;
    }
    let got = "";
    try {
      got = (readFileSync15(aside, "utf8").split(`
`)[0] ?? "").replace(/\r$/, "");
    } catch {}
    if (got !== pid) {
      try {
        renameSync2(aside, `${l}/pid`);
      } catch {}
      return false;
    }
    rmSync5(aside, { force: true });
    try {
      rmdirSync(l);
    } catch {}
    return true;
  }
  async lockData(data) {
    const l = `${data.replace(/\/$/, "")}.lock`;
    let wait = Number(this.env["ACK_LOCK_WAIT"] ?? "60");
    if (!/^[0-9]+$/.test(this.env["ACK_LOCK_WAIT"] ?? "60"))
      wait = 60;
    let n = 0;
    try {
      mkdirSync5(dirname6(l), { recursive: true });
    } catch {}
    for (;; ) {
      try {
        mkdirSync5(l);
        this.lock = l;
        try {
          writeFileSync5(`${l}/pid`, `${process.pid}
`);
        } catch {
          if (!isDir6(l)) {
            this.lock = "";
            continue;
          }
        }
        return;
      } catch {}
      const pid = /^[0-9]*$/.test(this.readPid(l)) ? this.readPid(l) : "";
      if (pid !== "" && (pid === String(process.pid) || !Wrappers.alive(Number(pid))) && this.lockTake(l, pid))
        continue;
      n++;
      if (n >= wait) {
        if (pid === "") {
          try {
            rmdirSync(l);
            n = 0;
            continue;
          } catch {}
        }
        this.err(`ack-wrappers: another install holds the lock ${l}${pid !== "" ? ` (process ${pid})` : ""} and did not finish within ${wait} seconds.`);
        this.err(`ack-wrappers: run install again once it is done; if no install is running, remove ${l}.`);
        throw new Quit(1);
      }
      await sleep3(1000);
    }
  }
  extraCopies() {
    return [
      [join9(this.root, "bootstrap"), "bootstrap"],
      [join9(this.root, "dist", "ack.js"), "dist/ack.js"]
    ];
  }
  syncShare(data) {
    try {
      mkdirSync5(data, { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${data}.`);
      this.err("ack-wrappers: check its permissions or set ACK_DATA_DIR.");
      throw new Quit(1);
    }
    if (this.physical(this.share) === this.physical(data))
      return;
    writeFileSync5(`${data}/.ack-data`, `agent-construction-kit data directory; the kit overwrites its files here
`);
    if (isDir6(`${data}/providers`)) {
      for (const n of readdirSync10(`${data}/providers`)) {
        if (!(n.endsWith(".conf") || n.endsWith(".mcp.json")))
          continue;
        const f = `${data}/providers/${n}`;
        if (isFile4(f) && !existsSync9(`${this.share}/providers/${n}`))
          rmSync5(f, { force: true });
      }
    }
    try {
      cpSync(this.share, data, { recursive: true, force: true });
      for (const [src, rel] of this.extraCopies()) {
        if (!present2(src))
          continue;
        mkdirSync5(dirname6(`${data}/${rel}`), { recursive: true });
        if (!WIN)
          chmodSync2(dirname6(`${data}/${rel}`), 493);
        cpSync(src, `${data}/${rel}`, { recursive: true, force: true });
      }
    } catch {
      this.err(`ack-wrappers: copying the shared files to ${data} failed.`);
      this.err("ack-wrappers: check free space and permissions there.");
      throw new Quit(1);
    }
    const fix = (srcBase, dstBase) => {
      const walk = (rel) => {
        const dir = rel === "" ? srcBase : `${srcBase}/${rel}`;
        chmodSync2(rel === "" ? dstBase : `${dstBase}/${rel}`, 493);
        for (const e of readdirSync10(dir, { withFileTypes: true })) {
          const r = rel === "" ? e.name : `${rel}/${e.name}`;
          if (e.isDirectory())
            walk(r);
          else if (e.isFile())
            chmodSync2(`${dstBase}/${r}`, head(`${dstBase}/${r}`, 2).startsWith("#!") ? 493 : 420);
        }
      };
      walk("");
    };
    if (!WIN) {
      fix(this.share, data);
      for (const [src, rel] of this.extraCopies()) {
        if (!present2(src))
          continue;
        if (isDir6(src))
          fix(src, `${data}/${rel}`);
        else
          chmodSync2(`${data}/${rel}`, head(`${data}/${rel}`, 2).startsWith("#!") ? 493 : 420);
      }
    }
    rmSync5(`${data}/.ack-sum`, { force: true });
    const sum = kitSum(this.root);
    if (sum !== null)
      writeFileSync5(`${data}/.ack-sum`, `${sum}
`);
  }
  async run(argv) {
    this.installSignalHandlers();
    if (argv.length < 1)
      this.usageErr("missing subcommand.");
    const [sub, ...rest] = argv;
    switch (sub) {
      case "list":
        return this.cmdList(rest);
      case "install":
        return this.cmdInstall(rest);
      case "uninstall":
        return this.cmdUninstall(rest);
      case "path-fix":
        return this.cmdPathFix(rest);
      case "dir":
        return this.cmdDir(rest);
      case "key-template":
        return this.cmdKeyTemplate(rest);
      case "key-edit":
        return this.cmdKeyEdit(rest);
      case "set":
        return this.cmdSet(rest);
      case "test":
        return this.cmdTest(rest);
      case "probe-local":
        return this.cmdProbeLocal(rest);
      case "new-provider":
        return this.cmdNewProvider(rest);
      case "-h":
      case "--help":
      case "help":
        return this.help();
      default:
        return this.usageErr(`unknown subcommand '${sub}'.`);
    }
  }
  help() {
    let text;
    try {
      text = readFileSync15(join9(this.root, "bin", "ack-wrappers"), "utf8");
    } catch {
      return 0;
    }
    const ls = text.split(`
`);
    for (let n = 1;n < ls.length; n++) {
      const l = ls[n];
      if (!l.startsWith("#"))
        break;
      const t = l.slice(1);
      this.out(t.startsWith(" ") ? t.slice(1) : t);
    }
    return 0;
  }
  cmdList(args) {
    this.parse(args, "--dir");
    const names = providerNames(this.share, this.env);
    for (const n of names) {
      let desc = "(definition error)";
      try {
        desc = loadProvider(n, this.share, this.env).get("DESCRIPTION");
      } catch {}
      const file = `${this.findWrapperDir(n)}/claude_with_${n}`;
      const st = this.starterState(file);
      this.out(`${n}	${st.state}	${st.perm}	${file}	${desc}`);
    }
    if (!names.includes("danger")) {
      const file = `${this.findWrapperDir("danger")}/claude_with_danger`;
      const st = this.starterState(file);
      if (st.state === "installed")
        this.out(`danger	${st.state}	${st.perm}	${file}	${DANGER_DESC}`);
    }
    return 0;
  }
  async cmdInstall(args) {
    this.parse(args, "--permissions --dir --replace");
    this.needNames(1);
    const name = this.opts.args[0];
    this.validName(name);
    if (name === "danger") {
      this.err("ack-wrappers: 'danger' is not offered any more.");
      this.err("ack-wrappers: install a provider by its name from ack-wrappers list; ack-wrappers uninstall danger removes an old one.");
      throw new Quit(2);
    }
    this.select(name);
    let dir = this.targetDir();
    let file = `${dir}/claude_with_${name}`;
    let cmdf = `${file}.cmd`;
    const data = this.dataAbs();
    this.checkData(data, true);
    await this.lockData(data);
    this.checkData(data, false);
    let bashW = "";
    if (this.isWindows) {
      const b = this.bashWindows();
      if (b === null) {
        this.err("ack-wrappers: cannot determine the path of this bash (cygpath failed).");
        this.err("ack-wrappers: run it from Git Bash.");
        return 1;
      }
      bashW = b;
    }
    this.tmp = mkdtempSync(join9(this.env["TMPDIR"] || tmpdir(), "tmp."));
    const newWrapper = this.wrapperText(name, this.perm, data);
    const newCmd = this.isWindows ? this.cmdText(name, this.perm, bashW) : "";
    if (!this.opts.replace) {
      let rc = 0;
      if (this.fileState(file).state === "foreign") {
        this.showForeign(file);
        rc = 3;
      }
      if (this.isWindows && this.fileState(cmdf).state === "foreign") {
        this.showForeign(cmdf);
        rc = 3;
      }
      if (rc === 3) {
        this.err("ack-wrappers: re-run with --replace to keep a .bak-YYYY-MM-DD copy and install over it, or pick another --dir.");
        return 3;
      }
    }
    try {
      mkdirSync5(dir, { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${dir}.`);
      this.err("ack-wrappers: pass --dir with a writable directory.");
      return 1;
    }
    const abs = this.absdir(dir);
    if (abs !== "")
      dir = abs;
    file = `${dir}/claude_with_${name}`;
    cmdf = `${file}.cmd`;
    if (!writable2(dir)) {
      this.err(`ack-wrappers: ${dir} is not writable.`);
      this.err("ack-wrappers: pass --dir with a folder you can write to.");
      return 1;
    }
    this.syncShare(data);
    for (const kind of ["wrapper", "cmd"]) {
      let p = file;
      let text = newWrapper;
      if (kind === "cmd") {
        if (!this.isWindows)
          continue;
        p = cmdf;
        text = newCmd;
      }
      const s = this.fileState(p);
      let st = "installed";
      if (s.state === "setup") {
        const b = this.backup(p);
        if (b === null)
          return 1;
        this.out(b);
      } else if (s.state === "foreign") {
        if (this.opts.replace) {
          const b = this.backup(p);
          if (b === null)
            return 1;
          this.out(b);
        } else
          return 3;
      } else if (s.state === "installed")
        st = "updated";
      try {
        writeFileSync5(p, text);
      } catch {
        this.err(`ack-wrappers: cannot write ${p}.`);
        this.err(`ack-wrappers: check the permissions of ${dir}.`);
        return 1;
      }
      if (kind === "wrapper" && !WIN)
        chmodSync2(p, 493);
      this.out(`${kind}	${st}	${name}	${p}`);
    }
    if (!this.dirOnPath(dir)) {
      if (this.pathPending(dir))
        this.out(`path	pending	${dir}`);
      else
        this.out(`path	missing	${dir}`);
    }
    if (this.prov.get("UNTESTED") === "1") {
      this.out(`note	untested	${name}`);
      this.err(`ack-wrappers: ${name} is set up the way its provider documents it, but nobody has tried it with this kit yet; it may still need a change.`);
    }
    return 0;
  }
  cmdUninstall(args) {
    this.parse(args, "--dir");
    this.needNames(1);
    const name = this.opts.args[0];
    this.validName(name);
    const dir = this.findWrapperDir(name);
    const file = `${dir}/claude_with_${name}`;
    const cmdf = `${file}.cmd`;
    const files = [file];
    if (this.isWindows)
      files.push(cmdf);
    let rc = 0;
    let bad = "";
    for (const p of files) {
      if (this.fileState(p).state === "foreign") {
        this.out(`foreign	${p}`);
        rc = 3;
        bad = `${bad !== "" ? `${bad} and ` : ""}${p}`;
      }
    }
    if (rc === 3) {
      this.foreignMsg(bad, "If your wrapper lives elsewhere, pass its folder with --dir; otherwise remove the file by hand.");
      return 3;
    }
    for (const p of files) {
      const kind = p === cmdf ? "cmd" : "wrapper";
      const s = this.fileState(p).state;
      if (s === "setup") {
        const b = this.backup(p);
        if (b === null)
          return 1;
        this.out(b);
        this.out(`${kind}	removed	${name}	${p}`);
      } else if (s === "installed") {
        rmSync5(p, { force: true });
        this.out(`${kind}	removed	${name}	${p}`);
      } else if (s === "absent" && kind === "wrapper")
        this.out(`wrapper	absent	${name}	${p}`);
    }
    return 0;
  }
  cmdDir(args) {
    this.parse(args, "--dir");
    if (this.opts.args.length !== 0)
      this.usageErr("dir takes no argument.");
    const t = this.targetDir();
    if (this.dirOnPath(t))
      this.out(`dir	ok	${t}`);
    else
      this.out(`dir	missing	${t}`);
    return 0;
  }
  pathProfile(dir) {
    let shell = (this.env["SHELL"] ?? "").replace(/^.*\//, "");
    let files = "";
    if (shell === "zsh")
      files = `${this.home}/.zshrc`;
    else if (shell === "bash" || shell === "") {
      shell = "bash";
      files = `${this.home}/.bashrc`;
      if (this.ostype().startsWith("darwin")) {
        files = `${this.home}/.bash_profile`;
        for (const f of [".bash_profile", ".bash_login", ".profile"]) {
          if (isFile4(`${this.home}/${f}`)) {
            files = `${this.home}/${f}`;
            break;
          }
        }
      }
    }
    const h = this.home.replace(/\/+$/, "");
    const line = dir.startsWith(`${h}/`) ? `export PATH="$HOME/${Wrappers.dq(dir.slice(h.length + 1))}:$PATH" # agent-construction-kit` : `export PATH="${Wrappers.dq(dir)}:$PATH" # agent-construction-kit`;
    return { files, line, shell };
  }
  pathPending(dir) {
    if (this.isWindows)
      return false;
    if (!this.home.startsWith("/"))
      return false;
    const p = this.pathProfile(dir);
    if (p.files === "" || !isFile4(p.files))
      return false;
    return lines2(readFileSync15(p.files, "utf8")).includes(p.line);
  }
  cmdPathFix(args) {
    this.parse(args, "--dir");
    const dir = this.targetDir();
    if (this.dirOnPath(dir)) {
      this.out(`path	ok	${dir}`);
      return 0;
    }
    if (this.isWindows) {
      const shown = dir.replaceAll("/", "\\");
      this.out(`path	manual	${shown}`);
      this.out("ack-wrappers: Windows keeps PATH in the user environment, which this script does not change.");
      this.out(`ack-wrappers: in PowerShell run: [Environment]::SetEnvironmentVariable('Path', [Environment]::GetEnvironmentVariable('Path','User') + ';${shown.replaceAll("'", "''")}', 'User') -- then open a new terminal.`);
      return 0;
    }
    if (!this.home.startsWith("/"))
      this.usageErr("HOME is not set to an absolute path.");
    const { files: f, line, shell } = this.pathProfile(dir);
    if (f === "") {
      this.out(`path	manual	${line}`);
      this.err(`ack-wrappers: path-fix writes the startup files of bash and zsh only, and the login shell here is ${shell}.`);
      this.err(`ack-wrappers: add the line above to the startup file of ${shell} (in its own syntax if it has another), then open a new terminal.`);
      return 0;
    }
    if (isFile4(f)) {
      const have = lines2(readFileSync15(f, "utf8")).find((l) => /^export PATH=.*# agent-construction-kit$/.test(l));
      if (have !== undefined) {
        if (have === line)
          this.out(`path	unchanged	${f}`);
        else
          this.out(`path	exists	${f}	${have}`);
        return 0;
      }
    }
    try {
      let prefix = "";
      if (isFile4(f)) {
        const b = readFileSync15(f);
        if (b.length > 0 && b[b.length - 1] !== 10)
          prefix = `
`;
      }
      const fd = openSync6(f, "a");
      try {
        writeFileSync5(fd, `${prefix}${line}
`);
      } finally {
        closeSync6(fd);
      }
    } catch {
      this.err(`ack-wrappers: cannot write ${f}.`);
      this.err(`ack-wrappers: add the line yourself: ${line}`);
      return 1;
    }
    this.out(`path	fixed	${f}`);
    return 0;
  }
  keyTemplate(name) {
    this.validName(name);
    const prov = loadProvider(name, this.share, this.env);
    const v = prov.get("KEY_FILE_VAR");
    const f = prov.get("KEY_FILE");
    if (prov.get("KEY_REQUIRED") === "0" || v === "") {
      this.err(`ack-wrappers: provider '${name}' needs no key file.`);
      this.err(`ack-wrappers: run 'ack-wrappers test ${name}' to check that it works.`);
      throw new Quit(2);
    }
    if (isLink3(f) && !existsSync9(f)) {
      this.err(`ack-wrappers: ${f} is a symlink to nothing.`);
      this.err("ack-wrappers: remove the link or create what it points to.");
      throw new Quit(2);
    }
    if (!existsSync9(f)) {
      const kd = f.includes("/") ? f.slice(0, f.lastIndexOf("/")) : ".";
      try {
        mkdirSync5(kd, { recursive: true });
      } catch {
        this.err(`ack-wrappers: cannot create the folder of ${f}.`);
        this.err("ack-wrappers: check its permissions.");
        throw new Quit(1);
      }
      try {
        writeFileSync5(f, `${v}=
`, { mode: 384 });
      } catch {
        this.err(`ack-wrappers: cannot write ${f}.`);
        this.err("ack-wrappers: check its permissions.");
        throw new Quit(1);
      }
      try {
        chmodSync2(f, 384);
      } catch {}
    }
    return f;
  }
  cmdKeyTemplate(args) {
    this.parse(args, "");
    this.needNames(1);
    this.out(this.keyTemplate(this.opts.args[0]));
    return 0;
  }
  openEditor(f) {
    const editor = this.env["EDITOR"] ?? "";
    const run = (cmd, args, inherit) => {
      const l = launchable(cmd, args, this.env);
      const r = spawnSync13(l.cmd, l.args, { stdio: inherit ? "inherit" : "ignore", env: this.env });
      return r.status === 0;
    };
    if (editor !== "" && isatty2(0)) {
      const words = editor.split(/[ \t\n]+/).filter((w) => w !== "");
      const bin = words[0] !== undefined ? onPath(words[0], this.env) : "";
      if (bin !== "" && run(words[0], [...words.slice(1), f], true))
        return true;
    }
    if (this.isWindows) {
      const n = onPath("notepad", this.env);
      return n !== "" && run(n, [f.replaceAll("/", "\\")], false);
    }
    if (this.ostype().startsWith("darwin")) {
      return onPath("open", this.env) !== "" && run("open", ["-t", f], false);
    }
    if ((this.env["DISPLAY"] ?? "") === "" && (this.env["WAYLAND_DISPLAY"] ?? "") === "")
      return false;
    return onPath("xdg-open", this.env) !== "" && run("xdg-open", [f], false);
  }
  cmdKeyEdit(args) {
    this.parse(args, "");
    this.needNames(1);
    const f = this.keyTemplate(this.opts.args[0]);
    this.out(f);
    if (!this.openEditor(f)) {
      this.err("ack-wrappers: no editor could be started.");
      this.err(`ack-wrappers: open ${f} yourself and put the key after the '='.`);
    }
    return 0;
  }
  static confPut(text, k, v) {
    const out = [];
    let done = false;
    for (const line of lines2(text)) {
      const t = trim(line);
      let key = "";
      if (t.includes("=") && !t.startsWith("#"))
        key = trim(t.slice(0, t.indexOf("=")));
      if (key === k) {
        if (!done)
          out.push(`${k}=${v}`);
        done = true;
      } else
        out.push(line);
    }
    if (!done)
      out.push(`${k}=${v}`);
    return `${out.join(`
`)}
`;
  }
  static confWrite(dest, text) {
    if (isLink3(dest))
      writeFileSync5(dest, text);
    else {
      const tmp = `${dest}.new.${process.pid}`;
      writeFileSync5(tmp, text, { mode: 384 });
      renameSync2(tmp, dest);
    }
  }
  cmdSet(args) {
    this.parse(args, "");
    this.needNames(2);
    const name = this.opts.args[0];
    this.validName(name);
    let prov = loadProvider(name, this.share, this.env);
    const keyvar = prov.get("KEY_VAR");
    const ks = [];
    const vs = [];
    for (const kv of this.opts.args.slice(1)) {
      if (!kv.includes("="))
        this.usageErr(`'${kv}' is not KEY=VALUE.`);
      const k = kv.slice(0, kv.indexOf("="));
      const v = trim(kv.slice(kv.indexOf("=") + 1));
      if (kv.includes(`
`) || kv.includes("\r"))
        this.usageErr(`the value of ${k} must be a single line.`);
      if (k === "" || /[^A-Z_]/.test(k))
        this.usageErr(`'${k}' is not a definition key (only A-Z and _).`);
      if (k.includes("API_KEY") || k.includes("SECRET") || k === keyvar) {
        this.err(`ack-wrappers: ${k} looks like an API key, and keys never go into a definition.`);
        this.err(`ack-wrappers: run 'ack-wrappers key-edit ${name}' and put the key into the key file.`);
        throw new Quit(2);
      }
      if (k === "AUTH_TOKEN" && v !== "" && !isWord(v)) {
        this.err("ack-wrappers: AUTH_TOKEN takes only a short word such as local or proxy (small letters only, at most 16), and keys never go into a definition.");
        this.err(`ack-wrappers: put a key into the key file with 'ack-wrappers key-edit ${name}'; for a local model without one, run new-provider again with --key-var and --replace.`);
        throw new Quit(2);
      }
      if (k !== "PREFIX" && !ACK_KNOWN_KEYS.includes(k) && !prov.keys.includes(k)) {
        this.err(`ack-wrappers: ${k} is not a key that a definition knows, so nothing was changed.`);
        this.err("ack-wrappers: check its spelling against the keys in the providers reference of /agent-machine.");
        throw new Quit(2);
      }
      if (k === "PROXY_PORT" && !validPort(v)) {
        this.err("ack-wrappers: PROXY_PORT takes a port number from 1 to 65535, so nothing was changed.");
        this.err("ack-wrappers: give digits only, e.g. PROXY_PORT=18765.");
        throw new Quit(2);
      }
      this.checkHash(k, v);
      ks.push(k);
      vs.push(v);
    }
    const f = `${this.cfg}/providers/${name}.conf`;
    if (isLink3(f) && !existsSync9(f)) {
      this.err(`ack-wrappers: ${f} is a symlink to nothing.`);
      this.err("ack-wrappers: remove the link or create what it points to.");
      return 2;
    }
    try {
      mkdirSync5(dirname6(f), { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${dirname6(f)}.`);
      this.err("ack-wrappers: check its permissions.");
      return 1;
    }
    let prev = null;
    let text = "";
    if (isFile4(f)) {
      try {
        prev = readFileSync15(f, "utf8");
      } catch {
        return 1;
      }
      text = prev;
    }
    ks.forEach((k, i) => {
      text = Wrappers.confPut(text, k, vs[i]);
    });
    try {
      Wrappers.confWrite(f, text);
    } catch {
      this.err(`ack-wrappers: cannot write ${f}.`);
      this.err("ack-wrappers: check its permissions.");
      return 1;
    }
    try {
      chmodSync2(f, 384);
    } catch {}
    try {
      prov = loadProvider(name, this.share, this.env);
      prov.mcpPath();
    } catch (e) {
      if (e instanceof Error && "lines" in e)
        for (const l of e.lines)
          this.err(l);
      if (prev !== null)
        Wrappers.confWrite(f, prev);
      else
        rmSync5(f, { force: true });
      this.err(`ack-wrappers: those values break the definition of '${name}', so nothing was changed.`);
      this.err("ack-wrappers: fix the value the message above names (a ${KEY} reference, a file name) and run set again.");
      return 2;
    }
    ks.forEach((k, i) => {
      const v = k === "BASE_URL" ? stripUrl(vs[i]) : vs[i];
      this.out(`set	${k}	${v}`);
    });
    return 0;
  }
  hostOf() {
    let u = this.prov?.get("BASE_URL") ?? "";
    const i = u.indexOf("://");
    if (i >= 0)
      u = u.slice(i + 3);
    u = u.split("/")[0];
    u = u.slice(u.lastIndexOf("@") + 1);
    return u || "the provider";
  }
  static maskKey(line, key) {
    if (key === "")
      return line;
    let r = line.replaceAll(key, "***");
    const n = key.length;
    let i = 0;
    while (i + 8 <= n) {
      let sub = key.slice(i, i + 8);
      if (r.includes(sub)) {
        let l = n - i;
        while (l > 8) {
          if (r.includes(key.slice(i, i + l)))
            break;
          l--;
        }
        sub = key.slice(i, i + l);
        r = r.replaceAll(sub, "***");
        i += l;
      } else
        i++;
    }
    return r;
  }
  async cmdTest(args) {
    this.parse(args, "--dir");
    this.needNames(1);
    const name = this.opts.args[0];
    this.validName(name);
    const timeoutText = this.env["ACK_TEST_TIMEOUT"] ?? "120";
    if (!/^[1-9][0-9]*$/.test(timeoutText))
      this.usageErr("ACK_TEST_TIMEOUT must be a positive whole number of seconds.");
    this.opts.perm = "";
    this.select(name);
    const file = `${this.findWrapperDir(name)}/claude_with_${name}`;
    const st = this.starterState(file).state;
    if (st === "setup") {
      this.out(`test	missing	the setup starter at ${file} is not the kit's yet \u2014 run: ack-wrappers install ${name}`);
      return 1;
    }
    if (st !== "installed") {
      this.out(`test	missing	no wrapper installed at ${file} \u2014 run: ack-wrappers install ${name}`);
      return 1;
    }
    this.tmp = mkdtempSync(join9(this.env["TMPDIR"] || tmpdir(), "tmp."));
    const outFile = `${this.tmp}/out`;
    const fd = openSync6(outFile, "w");
    const bash = onPath("bash", this.env);
    const [cmd, cargs] = bash !== "" ? [bash, [file, "-p", PROMPT]] : [file, ["-p", PROMPT]];
    const child = spawn3(cmd, cargs, { stdio: ["ignore", fd, fd], env: this.env });
    closeSync6(fd);
    this.child = child;
    let exited = false;
    let wst = 0;
    const done = new Promise((resolve) => {
      child.on("exit", (code, sig) => {
        exited = true;
        wst = code ?? 128 + { SIGHUP: 1, SIGINT: 2, SIGTERM: 15, SIGKILL: 9 }[sig ?? ""];
        resolve();
      });
      child.on("error", () => {
        exited = true;
        wst = 127;
        resolve();
      });
    });
    const limitMs = Number(timeoutText) * 1000;
    let rc = 0;
    let timerHandle;
    const timer = new Promise((r) => {
      timerHandle = setTimeout(() => r("timeout"), limitMs);
    });
    const first = await Promise.race([done.then(() => "done"), timer]);
    clearTimeout(timerHandle);
    if (first === "timeout") {
      child.kill("SIGTERM");
      rc = 124;
      for (let t = 0;t < 10 && !exited; t++)
        await sleep3(200);
      if (!exited)
        child.kill("SIGKILL");
      await done;
    }
    this.child = null;
    if (rc !== 124)
      rc = wst;
    const ans = this.hostOf();
    const body = readFileSync15(outFile, "utf8");
    const ls = lines2(body);
    let line = "";
    for (const l of ls) {
      const t = trim(l);
      if (t !== "") {
        line = t;
        break;
      }
    }
    if (rc === 0) {
      for (const l of ls) {
        if (/(^|[^A-Za-z])ok([^A-Za-z]|$)/i.test(l)) {
          line = trim(l);
          break;
        }
      }
    }
    const prov = this.prov;
    const kv = prov.get("KEY_VAR");
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(kv))
      line = Wrappers.maskKey(line, this.env[kv] ?? "");
    line = Wrappers.maskKey(line, keyRead(prov.get("KEY_FILE"), prov.get("KEY_FILE_VAR")) ?? "");
    const at = prov.get("AUTH_TOKEN");
    if (!isWord(at))
      line = Wrappers.maskKey(line, at);
    let s = prov.get("BASE_URL");
    const i = s.indexOf("://");
    if (i >= 0)
      s = s.slice(i + 3);
    s = s.split("/")[0];
    if (s.includes("@")) {
      s = s.slice(0, s.lastIndexOf("@"));
      if (s !== "")
        line = line.replaceAll(s, "***");
    }
    line = line.replaceAll("\t", " ");
    if (line.length > 80)
      line = `${line.slice(0, 77)}...`;
    const kit = ls.some((l) => /^(claude-with|ack):/.test(l));
    const grep = (re) => ls.some((l) => re.test(l));
    let reason = "";
    if (rc === 124)
      reason = `could not reach ${ans} (no answer after ${timeoutText}s)`;
    else if (rc === 3 && kit)
      reason = `no key yet \u2014 add it to ${this.prov.get("KEY_FILE")}`;
    else if (rc === 4 && kit)
      reason = "claude is not installed \u2014 install Claude Code, or set ACK_CLAUDE_BIN";
    else if (rc === 5 && kit) {
      if (grep(/claude-code-proxy is not installed/i))
        reason = "claude-code-proxy is not installed";
      else if (grep(/sign(ed)? ?in|log(ged)? ?in/i))
        reason = "the proxy is not signed in";
      else
        reason = "the proxy did not start";
    } else if (rc !== 0 || ls.some((l) => l.includes("API Error"))) {
      if (grep(/(^|[^0-9])40[13]([^0-9]|$)|invalid.*(api.?key|x-api-key)|authentication|unauthori/i))
        reason = "the provider rejected the key";
      else if (grep(/(^|[^0-9])402([^0-9]|$)|insufficient.?(balance|credit|fund|quota)|payment.?required|billing/i))
        reason = "the account has no credit";
      else if (grep(/ECONNREFUSED|ENOTFOUND|ETIMEDOUT|connect|resolve|time.?out|network/i))
        reason = `could not reach ${ans}`;
      else
        reason = line !== "" ? line : `claude exited with status ${rc} and no output`;
    }
    if (reason === "") {
      const ok = ls.some((l) => /^[Oo][Kk]$/.test(l.replace(/[ \t\n\v\f\r!-/:-@[-`{-~]/g, "")));
      if (!ok)
        reason = `unexpected answer: ${line !== "" ? line : "(empty)"}`;
    }
    if (reason !== "") {
      this.out(`test	missing	${reason}`);
      return 1;
    }
    this.out(`test	ok	${line}`);
    return 0;
  }
  static modelIds(body) {
    let flat = body.replace(/[\n\r\t]/g, " ");
    if (!/"data" *: *\[/.test(flat))
      return null;
    if (/"error" *:/.test(flat))
      return null;
    flat = flat.replace(/"permission" *: *\[[^\]]*\]/g, "");
    let ids = [...flat.matchAll(/\{ *"id" *: *"([^"]*)"/g)].map((m) => m[1]);
    if (ids.length === 0)
      ids = [...flat.matchAll(/"id" *: *"([^"]*)"/g)].map((m) => m[1]);
    return ids.length > 0 ? ids : null;
  }
  static fetchBody(url) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (r) => {
        if (!settled) {
          settled = true;
          resolve(r);
        }
      };
      const timer = setTimeout(() => {
        req.destroy();
        finish(null);
      }, 2000);
      const req = httpRequest(url, { method: "GET", agent: false }, (res) => {
        const parts = [];
        res.on("data", (c) => parts.push(c));
        res.on("end", () => {
          clearTimeout(timer);
          finish(Buffer.concat(parts).toString("utf8"));
        });
        res.on("error", () => {
          clearTimeout(timer);
          finish(null);
        });
      });
      req.on("error", () => {
        clearTimeout(timer);
        finish(null);
      });
      req.end();
    });
  }
  async cmdProbeLocal(args) {
    this.parse(args, "");
    if (this.opts.args.length !== 0)
      this.usageErr("probe-local takes no arguments.");
    const ports = (this.env["ACK_PROBE_PORTS"] ?? "").split(",").filter((p) => validPort(p));
    for (const port of ports.length > 0 ? ports : ["11434", "1234", "8000", "8080"]) {
      const url = `http://127.0.0.1:${port}`;
      const body = await Wrappers.fetchBody(`${url}/v1/models`);
      if (body === null)
        continue;
      const ids = Wrappers.modelIds(body.replace(/\n+$/, ""));
      if (ids === null)
        continue;
      const seen = new Set;
      for (const id of ids) {
        if (id === "" || id.includes("\\") || seen.has(id))
          continue;
        seen.add(id);
        this.out(`local	${url}	${id}`);
      }
    }
    return 0;
  }
  prefixOf(name) {
    let prefix = "";
    for (const f of [`${this.share}/providers/${name}.conf`, `${this.cfg}/providers/${name}.conf`]) {
      if (!isFile4(f))
        continue;
      for (const raw of lines2(readFileSync15(f, "utf8"))) {
        const line = trim(raw);
        if (line === "" || line.startsWith("#"))
          continue;
        const eq = line.indexOf("=");
        if (eq < 0)
          break;
        const key = trim(line.slice(0, eq));
        if (key === "" || /[^A-Z_]/.test(key))
          break;
        if (key === "PREFIX") {
          const val = line.slice(eq + 1);
          const m = /[ \t\n\v\f\r]#/.exec(val);
          prefix = trim(m ? val.slice(0, m.index) : val);
        }
      }
    }
    return prefix;
  }
  cmdNewProvider(args) {
    this.parse(args, "--url --model --context --thinking --key-var --small-model --max-output --description --replace");
    this.needNames(1);
    const o = this.opts;
    if (o.args.length !== 1)
      this.usageErr("new-provider takes exactly one name.");
    const raw = o.args[0];
    const name = /^[a-z][a-z0-9_-]*$/.test(raw) ? raw : "";
    if (name === "")
      this.usageErr(`'${raw}' is not a valid provider name (start with a-z, then a-z, 0-9, - and _).`);
    if (name === "danger")
      this.usageErr("'danger' is a reserved name; pick another.");
    if (o.url === "")
      this.usageErr("new-provider needs --url (try 'ack-wrappers probe-local' to find one).");
    if (o.model === "")
      this.usageErr("new-provider needs --model (try 'ack-wrappers probe-local' to find one).");
    if (!/^https?:\/\//.test(o.url))
      this.usageErr("--url must start with http:// or https://.");
    if (/[ \t\n\v\f\r]/.test(o.url))
      this.usageErr("--url must not contain whitespace.");
    if (o.model.includes(`
`) || o.model.includes("\r"))
      this.usageErr("--model must be a single line.");
    o.model = trim(o.model);
    if (o.model === "")
      this.usageErr("--model must not be empty.");
    this.checkHash("--model", o.model);
    this.checkHash("DESCRIPTION", `Local model ${o.model} at ${o.url}`);
    if (o.model.startsWith("#"))
      this.usageErr("--model must not start with '#', where the loader cuts the line.");
    if ((o.url + o.model).includes("${"))
      this.usageErr("--url and --model must not contain a ${...} reference.");
    for (const n of ["small-model", "description"]) {
      let other = n === "small-model" ? o.small : o.desc;
      if (other === "")
        continue;
      if (other.includes(`
`) || other.includes("\r"))
        this.usageErr(`--${n} must be a single line.`);
      other = trim(other);
      if (other === "")
        this.usageErr(`--${n} must not be empty.`);
      this.checkHash(`--${n}`, other);
      if (other.startsWith("#"))
        this.usageErr(`--${n} must not start with '#', where the loader cuts the line.`);
      if (other.includes("${"))
        this.usageErr(`--${n} must not contain a \${...} reference.`);
      if (n === "small-model")
        o.small = other;
      else
        o.desc = other;
    }
    for (const [n, v] of [["context", o.context], ["thinking", o.thinking], ["max-output", o.maxOut]]) {
      if (v !== "" && !/^(0|[1-9][0-9]*)$/.test(v))
        this.usageErr(`--${n} must be a whole number without a leading zero.`);
    }
    if (o.keyVar !== "") {
      if (/^(PATH|HOME|SHELL|USER)$|^(ANTHROPIC_|CLAUDE_|ACK_)/.test(o.keyVar)) {
        this.usageErr(`--key-var ${o.keyVar} is a variable the system or the kit uses; pick another name.`);
      }
      if (!/^[A-Z][A-Z0-9_]*$/.test(o.keyVar))
        this.usageErr("--key-var must be upper case letters, digits and _, starting with a letter.");
    }
    if (existsSync9(`${this.share}/providers/${name}.conf`)) {
      this.err(`ack-wrappers: '${name}' is the name of a shipped provider and would hide it.`);
      this.err(`ack-wrappers: pick another name; 'ack-wrappers set ${name} KEY=VALUE' changes the shipped one.`);
      return 2;
    }
    const pfx = name.replace(/[a-z]/g, (c) => c.toUpperCase()).replaceAll("-", "_");
    for (const other of providerNames(this.share, this.env)) {
      if (other === name)
        continue;
      if (this.prefixOf(other) === pfx) {
        this.err(`ack-wrappers: '${name}' would get the PREFIX ${pfx}, which provider '${other}' already uses.`);
        this.err("ack-wrappers: pick a name that differs in more than - and _.");
        return 2;
      }
    }
    if (/^(ANTHROPIC|CLAUDE|ACK)$|^(ANTHROPIC_|CLAUDE_|ACK_)/.test(pfx)) {
      this.err(`ack-wrappers: '${name}' would get the PREFIX ${pfx}, and an outer ${pfx} variable would override the definition.`);
      this.err("ack-wrappers: pick another name that does not start with anthropic, claude or ack.");
      return 2;
    }
    const f = `${this.cfg}/providers/${name}.conf`;
    if (present2(f) && !o.replace) {
      this.out(`foreign	${f}`);
      let ours = false;
      try {
        ours = isFile4(f) && readFileSync15(f, "utf8").includes('# Written by "ack-wrappers new-provider"');
      } catch {}
      if (ours) {
        this.err(`ack-wrappers: a definition named ${name} exists already; pass --replace to overwrite it`);
        return 3;
      }
      this.foreignMsg(f, "Re-run with --replace to keep a .bak copy and write the new definition, or pick another name.");
      return 3;
    }
    try {
      mkdirSync5(dirname6(f), { recursive: true });
    } catch {
      this.err(`ack-wrappers: cannot create ${dirname6(f)}.`);
      this.err("ack-wrappers: check its permissions.");
      return 1;
    }
    const shown = stripUrl(o.url);
    let desc;
    if (o.desc !== "")
      desc = o.desc;
    else if (o.keyVar !== "")
      desc = `${o.model} at ${shown}`;
    else
      desc = `Local model ${o.model} at ${shown}`;
    let t = "";
    t += `# ${desc}, served at ${shown}.
`;
    t += `# Written by "ack-wrappers new-provider"; edit freely, or change single values with "ack-wrappers set ${name} KEY=VALUE".
`;
    t += `DESCRIPTION=${desc}
PREFIX=${pfx}
BASE_URL=${o.url}
MODEL=${o.model}
`;
    t += "OPUS_MODEL=${MODEL}\nSONNET_MODEL=${MODEL}\n";
    if (o.small !== "")
      t += `HAIKU_MODEL=${o.small}
SMALL_MODEL=\${HAIKU_MODEL}
`;
    else
      t += "HAIKU_MODEL=${MODEL}\nSMALL_MODEL=${MODEL}\n";
    t += "CO_AUTHORED_BY=${MODEL}\n";
    t += `UNKNOWN_MODEL_WINDOW=1
DISABLE_NONESSENTIAL_TRAFFIC=1
DISABLE_EXPERIMENTAL_BETAS=1
TOOL_SEARCH=false
`;
    t += `MAX_THINKING_TOKENS=${o.thinking !== "" ? o.thinking : "0"}
`;
    if (o.context !== "")
      t += `CONTEXT_WINDOW=${o.context}
MAX_CONTEXT_TOKENS=${o.context}
AUTOCOMPACT_PCT=70
`;
    if (o.maxOut !== "")
      t += `MAX_OUTPUT_TOKENS=${o.maxOut}
`;
    if (o.keyVar !== "")
      t += `KEY_VAR=${o.keyVar}
`;
    else
      t += `KEY_REQUIRED=0
AUTH_TOKEN=local
`;
    let bak = "";
    if (present2(f)) {
      const b = this.backup(f);
      if (b === null)
        return 1;
      this.out(b);
      bak = b.slice(b.lastIndexOf("\t") + 1);
    }
    try {
      writeFileSync5(f, t, { mode: 384 });
    } catch {
      rmSync5(f, { force: true });
      if (bak !== "")
        renameSync2(bak, f);
      this.err(`ack-wrappers: cannot write ${f}.`);
      this.err(`ack-wrappers: check the permissions of ${dirname6(f)}.`);
      return 1;
    }
    this.out(`conf	created	${name}	${f}`);
    return 0;
  }
}
var maskKey = Wrappers.maskKey;
var modelIds = Wrappers.modelIds;

// src/ack.ts
var root = dirname7(import.meta.dir);
async function main3(argv) {
  const [command] = argv;
  if (command === "doctor")
    return runDoctor(root, argv.slice(1));
  if (command === "survey")
    return runSurvey(argv.slice(1), root);
  if (command === "feedback")
    return runFeedback(argv.slice(1), root);
  const ctx = { env: process.env, io: consoleIo, root, share: shareOf(root) };
  if (command === "lib-check") {
    const tmp = mkdtempSync2(join10(tmpdir2(), "ack-lib-check-"));
    try {
      const lines = libCheck(join10(root, "share"), { ...process.env, ACK_CONFIG_DIR: join10(tmp, "none") });
      for (const l of lines)
        console.log(`${l.name}	${l.status}	${l.detail}`);
      return lines.some((l) => l.status !== "ok") ? 1 : 0;
    } finally {
      rmSync6(tmp, { recursive: true, force: true });
    }
  }
  if (command === "repo")
    return repoMain(argv.slice(1));
  if (command === "team")
    return runTeam(argv.slice(1), process.env, undefined, join10(root, "share"));
  if (command === "proxy")
    return runProxy(argv.slice(1), ctx);
  if (command === "claude-with")
    return runClaudeWith(argv.slice(1), ctx);
  if (command === "wrappers")
    return runWrappers(argv.slice(1), ctx);
  if (command === "machine")
    return runMachine(argv.slice(1), ctx);
  console.error(`ack: unknown command '${command ?? ""}'.`);
  console.error("ack: run one of: claude-with, doctor, feedback, lib-check, machine, proxy, repo, survey, team, wrappers");
  return 2;
}
process.exit(await main3(process.argv.slice(2)));
