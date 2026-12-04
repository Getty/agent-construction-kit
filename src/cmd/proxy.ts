// ack-proxy: manage the claude-code-proxy behind the openai provider. Port of bin/ack-proxy.
//   ack-proxy status | ensure | models [provider] | check-slots | service install|remove
// Exit codes: 0 ok, 1 check-slots found an unknown model, 2 usage error,
// 3 a foreign unit file sits at the target (nothing changed), 5 the proxy or
// its binary is missing, or another program answers on its port (ensure; that
// program is left running), 6 no user service manager on this platform,
// 7 the service manager refused (service install/remove). `models` and
// `check-slots` also exit 5 when `claude-code-proxy models` fails or times out;
// `check-slots` exits 1 only for an unknown slot model.
import { spawnSync } from "node:child_process";
import { launchable } from "../lib/winexec.ts";
import { lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  ACK_PROXY_UNIT,
  findProxy,
  hasUserService,
  loadProvider,
  proxyEnsure,
  proxyName,
  proxyReachable,
  proxyUnitFile,
  runBounded,
  trim,
  validPort,
  type FoundProxy,
  type Provider,
} from "../lib/index.ts";
import { guarded, Quit, type Ctx } from "./console-io.ts";

const MARK = "# agent-construction-kit unit v1";

export async function runProxy(argv: string[], ctx: Ctx): Promise<number> {
  return guarded(ctx.io, () => main(argv, ctx));
}

function usageErr(ctx: Ctx, msg: string): never {
  ctx.io.err(`ack-proxy: ${msg}\n`);
  ctx.io.err("ack-proxy: usage: ack-proxy status|ensure|models [provider]|check-slots|service install|remove\n");
  throw new Quit(2);
}

function loadOpenai(ctx: Ctx): Provider {
  return loadProvider("openai", ctx.share, ctx.env);
}

function needBinary(ctx: Ctx): FoundProxy {
  const found = findProxy(ctx.env);
  if (found === null) {
    ctx.io.err("ack-proxy: claude-code-proxy is not installed.\n");
    ctx.io.err("ack-proxy: install it (see the OpenAI proxy reference of /agent-machine), then try again.\n");
    throw new Quit(5);
  }
  return found;
}

/** fetch_models: run `claude-code-proxy models` (bounded), its output, or exit 5. */
async function fetchModels(ctx: Ctx, bin: string): Promise<string> {
  const r = await runBounded(20, bin, ["models"], ctx.env);
  if (r.code === 124) {
    ctx.io.err("ack-proxy: 'claude-code-proxy models' timed out after 20 s.\n");
    ctx.io.err("ack-proxy: run it by hand to see the problem.\n");
    throw new Quit(5);
  }
  if (r.code !== 0) {
    ctx.io.err(`ack-proxy: 'claude-code-proxy models' failed${r.err !== "" ? `: ${r.err}` : ""}.\n`);
    ctx.io.err("ack-proxy: run it by hand to see the problem.\n");
    throw new Quit(5);
  }
  return r.out;
}

/** model_list: the models of one provider from the raw output; null when no line names that provider. */
function modelList(raw: string, want: string): string[] | null {
  let found = false;
  const out: string[] = [];
  for (const rawLine of `${raw}\n`.split("\n").slice(0, -1)) {
    const line = trim(rawLine);
    const colon = line.indexOf(":");
    if (colon < 0) continue;
    if (trim(line.slice(0, colon)) !== want) continue;
    found = true;
    for (const m of line.slice(colon + 1).split(",")) {
      const t = trim(m);
      if (t !== "") out.push(t);
    }
  }
  return found ? out : null;
}

/** unit_port: the --port value of the ExecStart line of a unit, "" if none. */
function unitPort(file: string): string {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return "";
  }
  for (const line of text.split("\n")) {
    if (/^ExecStart=.*--port/.test(line)) {
      const rest = trim(line.slice(line.indexOf("--port") + "--port".length));
      return rest.split(/[ \t\n\v\f\r]/)[0] ?? "";
    }
  }
  return "";
}

/** unit_word: PATH as one word of a systemd command line (no variables, no specifiers). */
function unitWord(s: string): string {
  let out = "";
  for (const c of s) {
    if (c === "\\" || c === "$" || c === "%") out += c + c;
    else if (c === '"') out += `\\"`;
    else out += c;
  }
  if (/[ \t\n\v\f\r"'\\]/.test(s)) out = `"${out}"`;
  return out;
}

function unitIsOurs(file: string): boolean {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return false;
  }
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines.length >= 2 && trim(lines[1]!) === MARK;
}

function present(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

async function cmdStatus(ctx: Ctx): Promise<number> {
  const { io, env } = ctx;
  const prov = loadOpenai(ctx);
  const port = prov.get("PROXY_PORT");
  const found = findProxy(env);
  if (found !== null) {
    io.out(`binary\tok\t${found.path}${found.onPath ? "" : " (not on PATH)"}\n`);
    const auth = await runBounded(20, found.path, ["codex", "auth", "status"], env);
    if (auth.code === 0) io.out("auth\tok\tcodex login present\n");
    else io.out(`auth\tmissing\trun: ${proxyName(found)} codex auth login\n`);
  } else if ((env["ACK_PROXY_BIN"] ?? "") !== "") {
    io.out(`binary\tmissing\tACK_PROXY_BIN is ${env["ACK_PROXY_BIN"]}, which is not an executable file\n`);
    io.out("auth\tmissing\tneeds claude-code-proxy\n");
  } else {
    io.out("binary\tmissing\tnot on PATH, in ~/.local/bin or in ~/bin\n");
    io.out("auth\tmissing\tneeds claude-code-proxy\n");
  }
  const unit = proxyUnitFile(env);
  if (!hasUserService(env)) {
    io.out("service\tinfo\tno user service manager here\n");
  } else if (present(unit)) {
    const uport = unitPort(unit);
    if (uport !== "" && uport !== port) {
      io.out(`service\tinfo\t${unit} (port ${uport}, but the provider uses ${port}; run: ack-proxy service install)\n`);
    } else {
      io.out(`service\tok\t${unit}${uport !== "" ? ` (port ${uport})` : ""}\n`);
    }
  } else {
    io.out("service\tmissing\tno unit; run: ack-proxy service install\n");
  }
  const reach = validPort(port) ? await proxyReachable(port) : "down";
  if (reach === "up") io.out(`reachable\tok\thttp://127.0.0.1:${port}/\n`);
  else if (reach === "taken") {
    io.out(`reachable\tmissing\tanother program answers on port ${port}, not the proxy; pick a free port: ack-wrappers set openai PROXY_PORT=<port>\n`);
  } else io.out(`reachable\tmissing\tnothing answers on port ${port}\n`);
  return 0;
}

async function cmdEnsure(ctx: Ctx): Promise<number> {
  const prov = loadOpenai(ctx);
  const rc = await proxyEnsure(prov.get("PROXY_PORT"), { err: (l) => ctx.io.err(`${l}\n`) }, ctx.env, "openai");
  return rc === 0 ? 0 : 5;
}

async function cmdModels(ctx: Ctx, args: string[]): Promise<number> {
  const prov = args[0] !== undefined && args[0] !== "" ? args[0] : "codex";
  const found = needBinary(ctx);
  const raw = await fetchModels(ctx, found.path);
  const list = modelList(raw, prov);
  if (list === null) {
    ctx.io.err(`ack-proxy: claude-code-proxy lists no models for '${prov}'.\n`);
    ctx.io.err("ack-proxy: run 'claude-code-proxy models' to see the providers it knows.\n");
    return 1;
  }
  for (const m of list) ctx.io.out(`${m}\n`);
  return 0;
}

async function cmdCheckSlots(ctx: Ctx): Promise<number> {
  const prov = loadOpenai(ctx);
  const found = needBinary(ctx);
  const raw = await fetchModels(ctx, found.path);
  const known = modelList(raw, "codex");
  if (known === null) {
    ctx.io.err("ack-proxy: claude-code-proxy lists no codex models.\n");
    ctx.io.err(`ack-proxy: log in with: ${proxyName(found)} codex auth login\n`);
    return 5;
  }
  let bad = 0;
  for (const slot of ["OPUS", "SONNET", "HAIKU", "FABLE", "SMALL"]) {
    const model = prov.get(`${slot}_MODEL`);
    if (model === "") continue;
    if (known.includes(model)) ctx.io.out(`${slot}_MODEL\tok\t${model}\n`);
    else {
      ctx.io.out(`${slot}_MODEL\tunknown\t${model}\n`);
      bad = 1;
    }
  }
  return bad;
}

function systemctl(ctx: Ctx, args: string[]): boolean {
  const l = launchable("systemctl", ["--user", ...args], ctx.env);
  const r = spawnSync(l.cmd, l.args, { stdio: "ignore", env: ctx.env as NodeJS.ProcessEnv });
  return r.status === 0;
}

function cmdService(ctx: Ctx, action: string): number {
  const { io, env } = ctx;
  if (action !== "install" && action !== "remove") usageErr(ctx, "service needs install or remove.");
  if (!hasUserService(env)) {
    io.err("ack-proxy: no user service manager here; the wrapper starts the proxy on demand\n");
    return 6;
  }
  const unit = proxyUnitFile(env);
  let existed = false;
  if (present(unit)) {
    existed = true;
    if (!unitIsOurs(unit)) {
      io.err(`ack-proxy: '${unit}' exists and was not written by agent-construction-kit.\n`);
      io.err("ack-proxy: leave it as it is, or move it away and run this again.\n");
      return 3;
    }
  }
  if (action === "remove") {
    if (!existed) {
      io.out("ack-proxy: no proxy service unit to remove.\n");
      return 0;
    }
    if (!systemctl(ctx, ["disable", "--now", ACK_PROXY_UNIT])) {
      io.err(`ack-proxy: systemctl --user could not disable ${ACK_PROXY_UNIT}, so the unit stays at ${unit}.\n`);
      io.err(`ack-proxy: stop it with 'systemctl --user disable --now ${ACK_PROXY_UNIT}', then run this again.\n`);
      return 7;
    }
    rmSync(unit, { force: true });
    systemctl(ctx, ["daemon-reload"]);
    io.out(`ack-proxy: removed ${unit}\n`);
    return 0;
  }
  const prov = loadOpenai(ctx);
  const port = prov.get("PROXY_PORT");
  if (!validPort(port)) {
    io.err(`ack-proxy: PROXY_PORT '${port}' of the openai provider is not a port number from 1 to 65535.\n`);
    io.err("ack-proxy: fix it with 'ack-wrappers set openai PROXY_PORT=18765' (or unset ACK_OPENAI_PROXY_PORT), then run this again.\n");
    return 2;
  }
  const bin = needBinary(ctx).path;
  if (!bin.startsWith("/") && !(process.platform === "win32" && /^[A-Za-z]:[\\/]/.test(bin))) {
    io.err(`ack-proxy: the claude-code-proxy path '${bin}' is not absolute, which a unit needs.\n`);
    io.err("ack-proxy: put claude-code-proxy on PATH by its full path and run this again.\n");
    return 5;
  }
  try {
    mkdirSync(dirname(unit), { recursive: true });
  } catch {
    return 2;
  }
  writeFileSync(
    unit,
    `[Unit]\n${MARK}\nDescription=claude-code-proxy for Claude Code\n\n` +
      `[Service]\nExecStart=${unitWord(bin)} serve --no-monitor --port ${port}\nRestart=on-failure\n\n` +
      `[Install]\nWantedBy=default.target\n`,
  );
  let step = "";
  if (!systemctl(ctx, ["daemon-reload"])) step = "daemon-reload";
  else if (!systemctl(ctx, ["enable", "--now", ACK_PROXY_UNIT])) step = "enable --now";
  if (step !== "") {
    if (!existed) {
      systemctl(ctx, ["disable", ACK_PROXY_UNIT]);
      rmSync(unit, { force: true });
      systemctl(ctx, ["daemon-reload"]);
    }
    io.err(`ack-proxy: systemctl --user ${step} failed, so the service is not set up.\n`);
    io.err("ack-proxy: nothing more is needed; the wrapper starts the proxy on demand anyway.\n");
    return 7;
  }
  io.out(`ack-proxy: installed and started ${unit}\n`);
  return 0;
}

async function main(argv: string[], ctx: Ctx): Promise<number> {
  if (argv.length < 1) usageErr(ctx, "no command given.");
  const [cmd, ...rest] = argv as [string, ...string[]];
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
