// claude-with: start claude with a provider's environment. Port of share/claude-with.
//   claude-with [--provider NAME] [--permissions ask|allow|skip] [--print-env] [--] [claude args...]
// Exit codes: 2 usage/definition error, 3 key missing, 4 no claude, 5 proxy unreachable,
// or another program answers on its port (that program is left running).
// With --provider NAME, claude gets ACK_STARTER=claude_with_NAME: the command that starts the
// session again (the skills name it for a restart); without one, an outer ACK_STARTER stays.
import { statSync } from "node:fs";
import {
  clearEnv,
  findClaude,
  isWord,
  keyRead,
  loadProvider,
  proxyEnsure,
  stripUrl,
  type Env,
  type Provider,
} from "../lib/index.ts";
import { replaceProcess } from "../lib/replace-process.ts";
import { guarded, Quit, type Ctx } from "./console-io.ts";

const USAGE = "claude-with: usage: claude-with [--provider NAME] [--permissions ask|allow|skip] [--print-env] [--] [claude args...]";

export async function runClaudeWith(argv: string[], ctx: Ctx): Promise<number> {
  return guarded(ctx.io, () => main(argv, ctx));
}

/** printf %q of bash: what a shell must read to get the string back. Non-ASCII goes as is only in a UTF-8 locale. */
export function bashQuote(s: string, env: Env = process.env): string {
  if (s === "") return "''";
  const utf8 = /utf-?8/i.test(env["LC_ALL"] || env["LC_CTYPE"] || env["LANG"] || "");
  const bytes = Buffer.from(s, "utf8");
  const control = (c: number) => c < 0x20 || c === 0x7f;
  let needsDollar = false;
  for (const b of bytes) if (control(b) || (b > 0x7f && !utf8)) needsDollar = true;
  if (needsDollar) {
    const names: Record<number, string> = { 7: "\\a", 8: "\\b", 9: "\\t", 10: "\\n", 11: "\\v", 12: "\\f", 13: "\\r", 27: "\\E" };
    let out = "$'";
    let i = 0;
    while (i < bytes.length) {
      const b = bytes[i]!;
      if (b === 0x27) out += "\\'";
      else if (b === 0x5c) out += "\\\\";
      else if (names[b] !== undefined) out += names[b];
      else if (control(b) || (b > 0x7f && !utf8)) out += `\\${b.toString(8).padStart(3, "0")}`;
      else {
        // a whole UTF-8 sequence stays as it is
        let len = 1;
        if (b >= 0xf0) len = 4;
        else if (b >= 0xe0) len = 3;
        else if (b >= 0xc0) len = 2;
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
    if (/[A-Za-z0-9%+\-./:=@_]/.test(c) || (c.codePointAt(0)! > 0x7f && utf8) || (!first && (c === "~" || c === "#"))) out += c;
    else out += `\\${c}`;
    first = false;
  }
  return out;
}

async function main(argv: string[], ctx: Ctx): Promise<number> {
  const { io } = ctx;
  const env = ctx.env;
  let provider = "";
  let permissions = "ask";
  let printEnv = false;
  let i = 0;
  const fail = (msg: string): never => {
    io.err(`${msg}\n`);
    io.err(`${USAGE}\n`);
    throw new Quit(2);
  };
  parse: while (i < argv.length) {
    const a = argv[i]!;
    if (a === "--provider" || a === "--permissions") {
      if (argv.length - i < 2) fail(`claude-with: ${a} needs a value.`);
      const v = argv[i + 1]!;
      if (a === "--provider") provider = v;
      else permissions = v;
      if (v === "") fail(`claude-with: ${a} needs a non-empty value.`);
      i += 2;
    } else if (a.startsWith("--provider=") || a.startsWith("--permissions=")) {
      const eq = a.indexOf("=");
      const v = a.slice(eq + 1);
      if (v === "") fail(`claude-with: ${a.slice(0, eq)} needs a non-empty value.`);
      if (a.slice(0, eq) === "--provider") provider = v;
      else permissions = v;
      i += 1;
    } else if (a.startsWith("--provider") || a.startsWith("--permissions")) {
      fail(`claude-with: unknown option '${a}' (did you mean --provider NAME or --permissions MODE?).`);
    } else if (a === "--print-env") {
      printEnv = true;
      i += 1;
    } else if (a === "--") {
      i += 1;
      break parse;
    } else break parse;
  }
  const rest = argv.slice(i);
  if (permissions !== "ask" && permissions !== "allow" && permissions !== "skip") {
    io.err(`claude-with: '${permissions}' is not a permission mode.\n`);
    io.err("claude-with: use --permissions ask, allow or skip.\n");
    return 2;
  }

  let exportList: string[] = [];
  let token = "";
  let tokenFromAuth = false;
  let bare = false;
  let mcp = "";
  let keyvar = "";
  let keyvarOk = false;
  let prov: Provider | null = null;
  if (provider !== "") {
    prov = loadProvider(provider, ctx.share, env);
    exportList = prov.exports();
    if (prov.get("BARE") === "1") bare = true;
    mcp = prov.mcpPath();
    keyvar = prov.get("KEY_VAR");
    keyvarOk = /^[A-Za-z_][A-Za-z0-9_]*$/.test(keyvar);
    const required = prov.get("KEY_REQUIRED") !== "0";
    if (required && !keyvarOk) {
      io.err(`claude-with: provider '${provider}' needs a key but has no valid KEY_VAR.\n`);
      io.err("claude-with: set KEY_VAR=NAME in its definition, or KEY_REQUIRED=0.\n");
      return 2;
    }
    const keyfile = prov.get("KEY_FILE");
    if (prov.get("AUTH_TOKEN") !== "" && !required) {
      token = prov.get("AUTH_TOKEN");
      tokenFromAuth = true;
    } else if (keyvarOk) {
      const fromEnv = env[keyvar] ?? "";
      if (fromEnv !== "") token = fromEnv;
      else {
        const filevar = prov.get("KEY_FILE_VAR") || keyvar;
        const v = keyRead(keyfile, filevar);
        if (v !== null && v !== "") {
          token = v;
          if (process.platform !== "win32") warnReadable(ctx, keyfile);
        }
      }
    }
    if (token === "" && required) {
      const fileVar = prov.get("KEY_FILE_VAR");
      if (printEnv) {
        io.err(`claude-with: warning: no key for provider '${provider}' (variable ${keyvar} is unset and ${keyfile} has no ${fileVar}); showing the dry run anyway.\n`);
        token = "***missing***";
      } else {
        io.err(`claude-with: no key for provider '${provider}': variable ${keyvar} is unset and ${keyfile} has no ${fileVar}.\n`);
        io.err(`claude-with: set ${keyvar} in your environment or put ${keyvar}=... into ${keyfile}.\n`);
        return 3;
      }
    }
  }

  const claudeArgs: string[] = [];
  if (bare) claudeArgs.push("--bare");
  else if (permissions === "allow") claudeArgs.push("--allow-dangerously-skip-permissions");
  else if (permissions === "skip") claudeArgs.push("--dangerously-skip-permissions");
  if (mcp !== "") claudeArgs.push("--mcp-config", mcp);
  claudeArgs.push(...rest);
  // the MCP file refers to the key as ${KEY_VAR}; claude hands it on to the server
  const mcpKey = mcp !== "" && !tokenFromAuth && token !== "" && keyvarOk;

  let claudeBin = findClaude(env);
  if (claudeBin === null) {
    if (printEnv) {
      io.err("claude-with: warning: no claude executable found; showing the dry run with the bare name.\n");
      claudeBin = "claude";
    } else {
      io.err("claude-with: no claude executable found (ACK_CLAUDE_BIN, PATH, ~/.local/bin, ~/bin).\n");
      io.err("claude-with: install Claude Code, or set ACK_CLAUDE_BIN to its path.\n");
      return 4;
    }
  }

  if (printEnv) {
    const lines: string[] = [];
    // what may carry a secret is masked: URL credentials, a token that is not a plain word
    for (const l of exportList) {
      const eq = l.indexOf("=");
      const name = l.slice(0, eq);
      const val = l.slice(eq + 1);
      lines.push(`export ${name === "ANTHROPIC_BASE_URL" ? `${name}=${stripUrl(val)}` : l}`);
    }
    if (provider !== "" && token !== "") {
      if (tokenFromAuth && isWord(token)) lines.push(`export ANTHROPIC_AUTH_TOKEN=${token}`);
      else lines.push("export ANTHROPIC_AUTH_TOKEN=***");
      if (mcpKey) lines.push(`export ${keyvar}=***`);
    }
    if (provider !== "" && prov!.get("API_KEY_EMPTY") === "1") lines.push("export ANTHROPIC_API_KEY=");
    lines.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    for (const l of lines) io.out(`${l}\n`);
    io.out(`exec ${bashQuote(claudeBin, env)}${claudeArgs.map((a) => ` ${bashQuote(a, env)}`).join("")}\n`);
    return 0;
  }

  if (prov !== null) {
    if (prov.get("PREFLIGHT") === "proxy") {
      const rc = await proxyEnsure(prov.get("PROXY_PORT"), { err: (l) => io.err(`${l}\n`) }, env, provider);
      if (rc !== 0) return 5;
    }
    // nothing of an outer starter's session (models, window, effort, backend) carries over
    clearEnv(env);
    for (const l of exportList) {
      const eq = l.indexOf("=");
      env[l.slice(0, eq)] = l.slice(eq + 1);
    }
    if (token !== "") env["ANTHROPIC_AUTH_TOKEN"] = token;
    if (mcpKey) env[keyvar] = token;
    // some gateways ask for an empty key, so that a stored Anthropic login is not sent
    if (prov.get("API_KEY_EMPTY") === "1") env["ANTHROPIC_API_KEY"] = "";
    // the command that starts this session again: the AI names it for a restart, never a bare claude
    env["ACK_STARTER"] = `claude_with_${provider}`;
  }
  // set by the getty-bun starter for the Bun that runs this, not for claude
  delete env["BUN_RUNTIME_TRANSPILER_CACHE_PATH"];
  const failure = await replaceProcess(claudeBin, claudeArgs, env);
  io.err(`claude-with: cannot start ${claudeBin}: ${failure.message}.\n`);
  io.err("claude-with: check that it is an executable file, or set ACK_CLAUDE_BIN to another one.\n");
  return failure.code === "ENOENT" ? 127 : 126;
}

/** The key file is the user's: a group or other readable one is a warning. */
function warnReadable(ctx: Ctx, keyfile: string): void {
  try {
    const mode = statSync(keyfile).mode;
    if ((mode & 0o040) !== 0 || (mode & 0o004) !== 0) {
      ctx.io.err(`claude-with: warning: key file '${keyfile}' is readable by other users.\n`);
      ctx.io.err(`claude-with: restrict it with: chmod 600 '${keyfile}'\n`);
    }
  } catch {
    // unreadable: the key was read anyway
  }
}
