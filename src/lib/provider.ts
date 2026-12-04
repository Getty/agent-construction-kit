// Provider definitions: share/providers/*.conf (KEY=VALUE, `#` comments, ${KEY} references),
// the user's overlay and the <PREFIX>_<KEY> environment layer. Port of ack_provider_load and
// its helpers; the definitions stay data. The loaded provider is a value, not a set of
// ACK_C_* variables.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { ackPaths, homeOf, type Env } from "./env.ts";
import { AckError } from "./errors.ts";
import { stripComment, trim } from "./text.ts";

/** Keys a definition may carry besides its own; used to accept env overrides (<PREFIX>_<KEY>). */
export const ACK_KNOWN_KEYS: readonly string[] =
  "DESCRIPTION KEY_VAR KEY_FILE KEY_FILE_VAR KEY_REQUIRED AUTH_TOKEN API_KEY_EMPTY UNTESTED PREFLIGHT PROXY_PORT BARE MCP_CONFIG BASE_URL MODEL OPUS_MODEL SONNET_MODEL HAIKU_MODEL FABLE_MODEL OPUS_MODEL_NAME SONNET_MODEL_NAME HAIKU_MODEL_NAME FABLE_MODEL_NAME SMALL_MODEL SUBAGENT_MODEL CO_AUTHORED_BY API_TIMEOUT_MS CONTEXT_WINDOW MAX_CONTEXT_TOKENS AUTOCOMPACT_PCT MAX_OUTPUT_TOKENS MAX_THINKING_TOKENS EFFORT_LEVEL MAX_TOOL_CHAR_BUDGET TOOL_SEARCH DISABLE_NONESSENTIAL_TRAFFIC DISABLE_EXPERIMENTAL_BETAS UNKNOWN_MODEL_WINDOW".split(" ");

/** Besides every exportable name: keys and switches to another backend an outer session may carry. */
export const ACK_CLEAR_VARS: readonly string[] =
  "ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_CUSTOM_HEADERS CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_FOUNDRY".split(" ");

const EXPORT_NAMES: Record<string, string> = {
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
  UNKNOWN_MODEL_WINDOW: "CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT",
};

/** ack_export_name: the variable a definition key exports, undefined for control keys. */
export function exportName(key: string): string | undefined {
  return Object.hasOwn(EXPORT_NAMES, key) ? EXPORT_NAMES[key] : undefined;
}

/** ack_clear_env: unset everything a provider's session must not inherit. */
export function clearEnv(env: Env = process.env): void {
  for (const k of ACK_KNOWN_KEYS) {
    const n = exportName(k);
    if (n !== undefined) delete env[n];
  }
  for (const n of ACK_CLEAR_VARS) delete env[n];
}

/** One parsed definition file: its keys in file order (a repeated key keeps its last value). */
export function readDef(file: string): Map<string, string> {
  const out = new Map<string, string>();
  const lines = readFileSync(file, "utf8").split("\n");
  if (lines.at(-1) === "") lines.pop();
  lines.forEach((raw, i) => {
    const line = trim(raw);
    if (line === "" || line.startsWith("#")) return;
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

/** A loaded provider: the resolved keys (ack_conf), where its MCP file lives. */
export class Provider {
  readonly name: string;
  /** The keys in the order the definitions and the environment set them. */
  readonly keys: string[];
  readonly conf: Map<string, string>;
  readonly mcpDir: string;

  constructor(name: string, keys: string[], conf: Map<string, string>, mcpDir: string) {
    this.name = name;
    this.keys = keys;
    this.conf = conf;
    this.mcpDir = mcpDir;
  }

  /** ack_conf: the resolved value, empty if unset. */
  get(key: string): string {
    return this.conf.get(key) ?? "";
  }

  /** ack_exports: NAME=VALUE for every set exportable key. */
  exports(): string[] {
    const out: string[] = [];
    for (const k of this.keys) {
      const n = exportName(k);
      const v = this.get(k);
      if (n !== undefined && v !== "") out.push(`${n}=${v}`);
    }
    return out;
  }

  /**
   * ack_mcp_path: absolute path of the MCP file next to the definition that sets MCP_CONFIG;
   * "" when MCP_CONFIG is unset. Throws for a name with a path in it or a missing file.
   */
  mcpPath(): string {
    const m = this.get("MCP_CONFIG");
    if (m === "") return "";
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

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

/** ack_provider_names: the shipped and the user's provider names, sorted bytewise, no duplicates. */
export function providerNames(base: string, env: Env = process.env): string[] {
  const { configDir } = ackPaths(env);
  const names = new Set<string>();
  for (const dir of [`${base}/providers`, `${configDir}/providers`]) {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      continue;
    }
    for (const e of entries) if (e.endsWith(".conf") && e !== ".conf" && isFile(`${dir}/${e}`)) names.add(e.slice(0, -5));
  }
  return [...names].sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

const REF = /^[A-Z_]+$/;

/** Resolves ${KEY} references of every key; the value of a key cannot refer to itself. */
function resolveAll(keys: string[], raw: Map<string, string>): Map<string, string> {
  const done = new Map<string, string>();
  const busy = new Set<string>();
  const one = (key: string): string => {
    const have = done.get(key);
    if (have !== undefined) return have;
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
  for (const k of keys) one(k);
  return done;
}

/**
 * ack_provider_load: the shipped definition, the user's overlay, then the environment layer
 * <PREFIX>_<KEY>, each overriding the one before; ${KEY} references resolved. Throws an
 * AckError (code 2) for a bad name, a missing definition, a bad PREFIX, a bad line.
 */
export function loadProvider(name: string, base: string, env: Env = process.env): Provider {
  const { configDir } = ackPaths(env);
  if (name === "" || /[^a-z0-9_-]/.test(name) || name.startsWith("-")) {
    throw new AckError([`ack: '${name}' is not a valid provider name (a-z, 0-9, - and _).`, "ack: pick a name from the list of providers."]);
  }
  const keys: string[] = [];
  const raw = new Map<string, string>();
  let mcpDir = `${base}/providers`;
  const shipped = `${mcpDir}/${name}.conf`;
  const user = `${configDir}/providers/${name}.conf`;
  let found = false;
  const merge = (file: string): Set<string> => {
    const def = readDef(file);
    for (const [k, v] of def) {
      if (!keys.includes(k)) keys.push(k);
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
    if (merge(user).has("MCP_CONFIG")) mcpDir = `${configDir}/providers`;
  }
  if (!found) {
    throw new AckError([
      `ack: no provider named '${name}' (looked for ${shipped} and ${user}).`,
      `ack: choose one of: ${providerNames(base, env).map((n) => n + " ").join("")}`,
    ]);
  }
  const prefix = raw.get("PREFIX") ?? "";
  if (!/^[A-Z][A-Z0-9_]*$/.test(prefix)) {
    throw new AckError([`ack: provider '${name}' has no valid PREFIX (A-Z, 0-9 and _, starting with a letter).`, "ack: set PREFIX=... in its definition."]);
  }
  for (const k of [...ACK_KNOWN_KEYS, ...keys]) {
    if (k === "PREFIX") continue;
    const v = env[`${prefix}_${k}`];
    if (v === undefined) continue;
    if (!keys.includes(k)) keys.push(k);
    raw.set(k, v);
    if (k === "MCP_CONFIG") mcpDir = `${configDir}/providers`;
  }
  const conf = resolveAll(keys, raw);
  if (!conf.get("KEY_FILE_VAR")) conf.set("KEY_FILE_VAR", conf.get("KEY_VAR") ?? "");
  if (!conf.get("KEY_FILE")) conf.set("KEY_FILE", `${configDir}/${name}.env`);
  const kf = conf.get("KEY_FILE")!;
  if (kf.startsWith("~/")) conf.set("KEY_FILE", `${homeOf(env)}/${kf.slice(2)}`);
  if (!conf.get("KEY_REQUIRED")) conf.set("KEY_REQUIRED", "1");
  for (const k of ["KEY_FILE_VAR", "KEY_FILE", "KEY_REQUIRED"]) if (!keys.includes(k)) keys.push(k);
  return new Provider(name, keys, conf, mcpDir);
}

