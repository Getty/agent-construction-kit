// @bun
// src/ack.ts
import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";

// src/lib-check.ts
import { readFileSync as readFileSync3 } from "fs";

// src/lib/dirs.ts
import { lstatSync, readdirSync, readFileSync, realpathSync, statSync } from "fs";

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

// src/lib/dirs.ts
function shareSum(dir) {
  const files = [];
  const walk = (rel) => {
    for (const e of readdirSync(`${dir}/${rel}`, { withFileTypes: true })) {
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
      const [crc, size] = cksum(readFileSync(`${dir}/${f}`));
      parts.push(Buffer.from(`${f} ${crc} ${size}
`));
    }
    const [crc, size] = cksum(Buffer.concat(parts));
    return `${crc} ${size}`;
  } catch {
    return null;
  }
}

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

// src/lib/provider.ts
import { readdirSync as readdirSync2, readFileSync as readFileSync2, statSync as statSync2 } from "fs";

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

// src/lib/provider.ts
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
  const lines = readFileSync2(file, "utf8").split(`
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
    return statSync2(p).isFile();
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
      entries = readdirSync2(dir);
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

// src/lib-check.ts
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
    out.push({ name: "version", status: "ok", detail: readFileSync3(`${share}/VERSION`, "utf8").trim() });
  } catch {
    out.push({ name: "version", status: "fail", detail: "share/VERSION is missing" });
  }
  const sum = shareSum(share);
  out.push(sum === null ? { name: "share-sum", status: "fail", detail: "share/ cannot be read" } : { name: "share-sum", status: "ok", detail: sum });
  return out;
}

// src/ack.ts
var root = dirname(import.meta.dir);
function main(argv) {
  const [command] = argv;
  if (command === "lib-check") {
    const none = join(mkdtempSync(join(tmpdir(), "ack-lib-check-")), "none");
    const lines = libCheck(join(root, "share"), { ...process.env, ACK_CONFIG_DIR: none });
    for (const l of lines)
      console.log(`${l.name}	${l.status}	${l.detail}`);
    return lines.some((l) => l.status !== "ok") ? 1 : 0;
  }
  console.error(`ack: unknown command '${command ?? ""}'.`);
  console.error("ack: run one of: lib-check");
  return 2;
}
process.exit(main(process.argv.slice(2)));
