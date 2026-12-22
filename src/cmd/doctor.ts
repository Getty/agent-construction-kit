// ack-doctor: check this machine. The TypeScript port of bin/ack-doctor; the header of that
// file (kept in the shim) is the contract. Prints name<TAB>status<TAB>detail, status
// ok|missing|warn|info. Exit 0 when no required line is missing, 1 when one is, 2 when the
// install is broken (the share directory next to bin/ is missing).
import { spawnSync } from "node:child_process";
import { accessSync, constants, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import { ackPaths, findClaude, findProxy, gitEnv, onPath, physDir, runBounded, kitSum, shown, stripUrl, trim, type Bounded, type Env } from "../lib/index.ts";
import { launchable } from "../lib/winexec.ts";
import { stdio } from "./sysio.ts";
import { doctorLine, gettyHomeOf, logPathOf, readLastRun, scheduleState, upgradeHome } from "./upgrade.ts";

const NOASK = "could not ask claude";
const AGAIN = "; run the check again";

export interface DoctorIo {
  out(text: string): void;
  err(text: string): void;
}

export interface DoctorOpts {
  /** The plugin's folder: bin/, share/ are in it. */
  root: string;
  /** The program that asks the questions that take time; tests replace it. */
  bounded?: (secs: number, cmd: string, args: string[], env: Env) => Promise<Bounded>;
  /** The platform whose schedule the upgrade line reads; tests replace it. */
  platform?: NodeJS.Platform;
  /** The clock the upgrade line measures the last run's age with. */
  now?: Date;
  /** The command line after `doctor`: nothing, or --setup. */
  args?: string[];
}

const USAGE = "ack-doctor [--setup]";

/** url_host: the host without scheme, credentials, port and path. */
export function urlHost(url: string): string {
  let h = url;
  const i = h.indexOf("://");
  if (i >= 0) h = h.slice(i + 3);
  h = h.slice(h.lastIndexOf("@") + 1);
  const cut = h.search(/[/?#]/);
  if (cut >= 0) h = h.slice(0, cut);
  if (h.startsWith("[")) {
    const j = h.indexOf("]");
    h = (j >= 0 ? h.slice(0, j) : h) + "]";
  } else {
    const j = h.indexOf(":");
    if (j >= 0) h = h.slice(0, j);
  }
  return h;
}

export interface PluginEntry {
  id: string;
  status: "enabled" | "disabled";
  scope: string;
}

/**
 * parse_plugins: one entry per block of the text of `claude plugin list` ("  ❯ id@market",
 * then "Scope: user" and "Status: ✔ enabled" or "Status: ✘ disabled"). A block without a
 * recognizable status counts as disabled; the scope is the Scope line's first word, empty
 * without one.
 */
export function parsePlugins(text: string): PluginEntry[] {
  const entries: PluginEntry[] = [];
  let id = "";
  let st: "enabled" | "disabled" | "" = "";
  let sc = "";
  const flush = () => {
    if (id !== "") entries.push({ id, status: st || "disabled", scope: sc });
  };
  for (let line of text.split("\n")) {
    line = line.replaceAll("\r", "");
    if (line.includes("❯")) {
      flush();
      const rest = trim(line.slice(line.indexOf("❯") + 1));
      id = rest.split(/[ \t\n\v\f\r]/)[0]!;
      st = "";
      sc = "";
    } else if (/[Ss]tatus:/.test(line)) {
      if (id === "") continue;
      if (line.includes("disabled")) st = "disabled";
      else if (line.includes("enabled")) st = "enabled";
    } else if (/[Ss]cope:/.test(line)) {
      if (id === "") continue;
      const m = /[Ss]cope:/.exec(line)!;
      sc = trim(line.slice(m.index + m[0].length)).split(/[ \t\n\v\f\r]/)[0]!;
    }
  }
  flush();
  return entries;
}

/**
 * The project and local rows of `claude plugin list --json` that count in the project of CWD, "id
 * scope" to the scope they count in; null when TEXT is no such list. `claude plugin list` shows the
 * rows of every project (c132), and only its JSON names the project (`projectPath`; seen in
 * 2.1.356). A row belongs here when that is CWD or a folder above it, or when this project's
 * settings enable the plugin (`projectEnabled`); one that names no project counts too. `enabled`
 * and `projectEnabled` hold for CWD, not for the row's project: another project's row that is
 * `enabled` is enabled here by the user's settings, so it counts in the user scope.
 */
export function rowsHere(text: string, cwd: string, env: Env): Map<string, string> | null {
  const j = jsonOf(text);
  if (!Array.isArray(j)) return null;
  const key = (p: string): string => {
    const d = (physDir(p, env) ?? p).replace(/\/$/, "");
    return process.platform === "darwin" || process.platform === "win32" ? d.toLowerCase() : d;
  };
  const here = `${key(cwd)}/`;
  const out = new Map<string, string>();
  for (const e of j as Record<string, unknown>[]) {
    if (e === null || typeof e !== "object" || typeof e["id"] !== "string") continue;
    const p = e["projectPath"];
    const scope = String(e["scope"]);
    const row = `${e["id"]} ${scope}`;
    if (typeof p !== "string" || e["projectEnabled"] === true || here.startsWith(`${key(p)}/`)) out.set(row, scope);
    else if (e["enabled"] === true && !out.has(row)) out.set(row, "user");
  }
  return out;
}

export interface PluginState {
  state: "enabled" | "disabled" | "absent";
  /** project when every enabled entry is of the project or local scope, else all. */
  scope: "project" | "all";
}

/** plugin_state: a plugin counts as enabled if any entry is enabled. */
export function pluginState(entries: PluginEntry[], name: string): PluginState {
  let seen = false;
  let on = false;
  let wide = false;
  for (const e of entries) {
    if (!e.id.startsWith(`${name}@`)) continue;
    seen = true;
    if (e.status !== "enabled") continue;
    on = true;
    if (e.scope !== "project" && e.scope !== "local") wide = true;
  }
  return { state: on ? "enabled" : seen ? "disabled" : "absent", scope: on && !wide ? "project" : "all" };
}

export interface HarnessPlugin {
  name: string;
  enabled: boolean;
}

/** The text of a JSON answer, or null when it is not JSON (a banner or a warning before it is cut away). */
function jsonOf(text: string): unknown {
  const t = text.replaceAll("\r", "");
  for (const cand of [t, t.slice(Math.max(0, t.search(/[[{]/)))]) {
    try {
      return JSON.parse(cand);
    } catch {
      // try the next form
    }
  }
  return null;
}

/**
 * parse_codex_plugins: `codex plugin list --json` is {"installed":[{name, pluginId, enabled}], ...};
 * null when the text is not that shape. A missing `enabled` counts as disabled.
 */
export function parseCodexPlugins(text: string): HarnessPlugin[] | null {
  const j = jsonOf(text) as { installed?: unknown } | null;
  if (j === null || typeof j !== "object" || !Array.isArray(j.installed)) return null;
  const out: HarnessPlugin[] = [];
  for (const e of j.installed as Record<string, unknown>[]) {
    if (e === null || typeof e !== "object") continue;
    const id = typeof e["name"] === "string" ? e["name"] : typeof e["pluginId"] === "string" ? e["pluginId"].split("@")[0]! : "";
    if (id !== "") out.push({ name: id, enabled: e["enabled"] === true });
  }
  return out;
}

/**
 * parse_hermes_plugins: `hermes plugins list --json` is an array of {name, status, ...} (read in
 * hermes-agent's source, not run); a name may carry an owner prefix ("obra/superpowers").
 * null when the text is not an array.
 */
export function parseHermesPlugins(text: string): HarnessPlugin[] | null {
  const j = jsonOf(text);
  if (!Array.isArray(j)) return null;
  const out: HarnessPlugin[] = [];
  for (const e of j as Record<string, unknown>[]) {
    if (e === null || typeof e !== "object" || typeof e["name"] !== "string") continue;
    out.push({ name: e["name"].split("/").pop()!, enabled: e["status"] === "enabled" });
  }
  return out;
}

/** _missing_program: the program a first stderr line says is missing, or null. */
export function missingProgram(text: string): string | null {
  let t = text;
  const a = " is required but was not found";
  const b = ": command not found";
  if (t.includes(a)) t = t.slice(0, t.indexOf(a));
  else if (t.includes(b)) t = t.slice(0, t.indexOf(b));
  else return null;
  const k = t.lastIndexOf(": ");
  const r = trim(k >= 0 ? t.slice(k + 2) : t);
  return r === "" ? null : r;
}

/** `IFS=<TAB> read -r a b c`: runs of tabs are one separator, the last name takes the rest. */
export function readTabs(line: string, n: number): string[] {
  const out: string[] = [];
  let rest = line.replace(/^\t+/, "");
  for (let i = 0; i < n - 1; i++) {
    const m = /^([^\t]*)\t+/.exec(rest);
    if (m) {
      out.push(m[1]!);
      rest = rest.slice(m[0].length);
    } else {
      out.push(rest);
      rest = "";
    }
  }
  out.push(rest.replace(/\t+$/, ""));
  return out;
}

const firstLine = (s: string): string => s.split("\n")[0]!;

function isReadable(p: string): boolean {
  try {
    if (!statSync(p).isFile()) return false;
    accessSync(p, constants.R_OK);
    return true;
  } catch {
    return false;
  }
}

function runText(cmd: string, args: string[], env: Env): { ok: boolean; out: string } {
  const l = launchable(cmd, args, env);
  const r = spawnSync(l.cmd, l.args, { env: env as NodeJS.ProcessEnv, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  return { ok: r.status === 0 && !r.error, out: (r.stdout ?? "").replace(/\n+$/, "") };
}

export async function doctor(env: Env, io: DoctorIo, opts: DoctorOpts): Promise<number> {
  // --setup (for /agent-setup): leave out the lines of other hosts, and do not ask them.
  let setup = false;
  for (const a of opts.args ?? []) {
    if (a === "--setup") setup = true;
    else {
      io.err(`ack-doctor: ${a.startsWith("-") ? "unknown option" : "unexpected argument"} '${a}'.\nack-doctor: usage: ${USAGE} (see the header of bin/ack-doctor).\n`);
      return 2;
    }
  }
  const share = join(opts.root, "share");
  const bounded = opts.bounded ?? runBounded;
  try {
    if (!statSync(share).isDirectory()) throw new Error();
  } catch {
    io.err("ack-doctor: cannot find the share directory next to bin/.\nack-doctor: reinstall agent-construction-kit.\n");
    return 2;
  }
  const wrappers = join(opts.root, "bin", "ack-wrappers");
  const paths = ackPaths(env);
  let rc = 0;

  // emit NAME STATUS DETAIL [required]: one line; tabs and newlines in DETAIL become spaces.
  const emit = (name: string, status: string, detail: string, required = false): void => {
    const d = detail.replaceAll("\t", " ").replaceAll("\r", "").replaceAll("\n", " ");
    io.out(`${name}\t${status}\t${d}\n`);
    if (required && status === "missing") rc = 1;
  };

  // ---------------------------------------------------------------- platform
  const os = env["ACK_UNAME"] || runText("uname", ["-s"], env).out;
  const machine = () => runText("uname", ["-m"], env).out;
  if (os === "Linux") emit("platform", "ok", `linux ${machine()}`);
  else if (os === "Darwin") emit("platform", "ok", `macos ${machine()}`);
  else if (/^(MINGW|MSYS|CYGWIN)/.test(os)) {
    const bash = onPath("bash", env);
    const w = bash ? runText("cygpath", ["-w", bash], env) : { ok: false, out: "" };
    emit("platform", "ok", `windows ${w.ok && w.out !== "" ? w.out : bash}`);
  } else emit("platform", "warn", `unknown system ${os}; the kit supports linux, macos and windows`);

  // ---------------------------------------------------------------- wrapper-dir
  const wd = spawnSync("bash", [wrappers, "dir"], { env: env as NodeJS.ProcessEnv, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  const wdOut = (wd.stdout ?? "").replace(/\n+$/, "");
  if (wd.status === 0 && !wd.error && wdOut !== "") {
    const [, st, dd] = readTabs(firstLine(wdOut), 3);
    const dir = (dd ?? "").replaceAll("\r", "");
    if (st === "ok") emit("wrapper-dir", "ok", dir);
    else emit("wrapper-dir", "warn", `${dir} is not on PATH; the setup can add it to PATH`);
  } else emit("wrapper-dir", "warn", "could not ask ack-wrappers; check that bin/ack-wrappers is intact");

  // ---------------------------------------------------------------- claude, git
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
    if (gv.ok && gv.out !== "") emit("git", "ok", `${gitbin} (${gv.out})`, true);
    else emit("git", "warn", `${gitbin} did not answer --version`);
  } else {
    emit("git", "missing", "git is not installed or not on PATH; install git and run this again", true);
  }

  // ---------------------------------------------------------------- ask claude
  // One question each about the marketplaces and the plugins; the lines that use the
  // answers follow below (runtime:*, marketplace:getty, plugin:*).
  let markets = "";
  let entries: PluginEntry[] = [];
  let askedM = false;
  let askedP = false;
  if (claude !== "" && claudeOk) {
    const m = await bounded(15, claude, ["plugin", "marketplace", "list"], env);
    if (m.code === 0) {
      askedM = true;
      for (let line of m.out.split("\n")) {
        line = line.replaceAll("\r", "");
        if (!line.includes("❯")) continue;
        markets += ` ${trim(line.slice(line.indexOf("❯") + 1)).split(/[ \t\n\v\f\r]/)[0]}`;
      }
    }
    const p = await bounded(15, claude, ["plugin", "list"], env);
    if (p.code === 0) {
      askedP = true;
      entries = parsePlugins(p.out);
    }
  }

  // ---------------------------------------------------------------- skilletor
  // Not needed for the starters, needed to build and run an agent team, so a missing one
  // counts as missing (exit 1). Only an answer to --version counts: a command that is found
  // but does not answer is a warning that says to update, or to install the program its first
  // stderr line names as missing; one that is not found is missing, and the advice follows the
  // plugin's own state.
  const runtimeLine = async (n: string): Promise<void> => {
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
        if (prog !== null) emit(`runtime:${n}`, "warn", `${b} did not answer --version${why}. Install ${prog} and run this again.`);
        else emit(`runtime:${n}`, "warn", `${b} did not answer --version${why}. Update the plugin with: claude plugin update ${n}@getty${reload}`);
      }
      return;
    }
    // the plugin's own state decides the advice: update what is installed, install the rest
    let have = "";
    let scope = "all";
    if (askedP) {
      const s = pluginState(entries, n);
      have = s.state;
      scope = s.scope;
    }
    if (have === "enabled" && scope === "project") have = "project";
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

  // ---------------------------------------------------------------- repo
  if (gitbin === "") {
    emit("repo", "info", "git is not available");
  } else if (runText(gitbin, ["rev-parse", "--is-inside-work-tree"], gitEnv(env)).out === "true") {
    let remotes = "";
    for (let line of runText(gitbin, ["remote", "-v"], gitEnv(env)).out.split("\n")) {
      line = line.replaceAll("\r", "");
      if (!line.endsWith("(fetch)")) continue;
      if (line.endsWith(" (fetch)")) line = line.slice(0, -" (fetch)".length);
      const rn = line.split(/[ \t\n\v\f\r]/)[0]!;
      const ru = trim(line.slice(rn.length));
      remotes = `${remotes !== "" ? `${remotes}, ` : ""}${rn} ${stripUrl(ru)}`;
    }
    if (remotes !== "") emit("repo", "ok", remotes);
    else emit("repo", "info", "no remote");
  } else {
    emit("repo", "info", "the current directory is not inside a git work tree");
  }

  // ---------------------------------------------------------------- session-model
  const model = env["ANTHROPIC_MODEL"] ?? "";
  const host = env["ANTHROPIC_BASE_URL"] ? urlHost(env["ANTHROPIC_BASE_URL"]) : "";
  let detail = model || "default";
  if (host !== "") detail = `${detail} via ${host}`;
  emit("session-model", "info", detail);

  // ---------------------------------------------------------------- marketplace, plugins
  if (askedM) {
    // the kit and skilletor are listed in the marketplace getty; a longer name is another one
    if (markets.split(" ").includes("getty")) emit("marketplace:getty", "ok", "marketplace getty is configured", true);
    else emit("marketplace:getty", "missing", "marketplace getty is not configured; run: claude plugin marketplace add https://github.com/Getty/marketplace.git", true);
  } else {
    emit("marketplace:getty", "warn", `${NOASK}, so this required line is not counted as missing${AGAIN}`);
  }

  const pluginLine = (n: string, required: boolean): void => {
    if (!askedP) {
      if (required) emit(`plugin:${n}`, "warn", `${NOASK}, so this required line is not counted as missing${AGAIN}`);
      else emit(`plugin:${n}`, "warn", `${NOASK}${AGAIN}`);
      return;
    }
    const s = pluginState(entries, n);
    if (s.state === "enabled") {
      if (s.scope === "project") emit(`plugin:${n}`, "ok", `${n} is installed and enabled, but only in a project scope (this project's or another's)`);
      else emit(`plugin:${n}`, "ok", `${n} is installed and enabled`);
    } else if (s.state === "disabled") {
      emit(`plugin:${n}`, "warn", `${n} is installed but disabled; run: claude plugin enable ${n}`);
    } else if (required) {
      emit(`plugin:${n}`, "missing", `${n} is not installed; run: claude plugin install ${n}@getty`, true);
    } else {
      emit(`plugin:${n}`, "missing", `${n} is not installed (optional)`);
    }
  };
  pluginLine("skilletor", true);
  // superpowers is no plugin dependency (a fixed marketplace in the manifest kept the kit from
  // loading where that marketplace was never added): the kit loads without it, and /agent-setup
  // needs it, so on Claude Code a missing one is a missing line (exit 1), from any marketplace.
  // On Codex and Hermes it is advice only: a warning that does not turn the exit code, since the
  // kit still runs there. A harness that is not there is no error.
  if (claude === "") {
    emit("plugin:superpowers", "info", "claude is not installed, so superpowers is not checked for it");
  } else if (!askedP) {
    emit("plugin:superpowers", "warn", `${NOASK}, so this required line is not counted as missing${AGAIN}`);
  } else {
    const narrow = (e: PluginEntry): boolean => e.scope === "project" || e.scope === "local";
    let mine = entries.filter((e) => e.id.startsWith("superpowers@"));
    // rows of other projects do not count; asked only when there is a row that may be one, and
    // where claude does not say whose rows they are, all of them count
    let here: Map<string, string> | null = null;
    if (mine.some(narrow)) {
      const j = await bounded(15, claude, ["plugin", "list", "--json"], env);
      if (j.code === 0) here = rowsHere(j.out, process.cwd(), env);
      if (here !== null) {
        mine = mine.flatMap((e) => {
          const scope = narrow(e) ? here!.get(`${e.id} ${e.scope}`) : e.scope;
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
      // Keep the widest one (user, then project, then local), so no other folder loses it; among
      // equally wide ones the one from claude-plugins-official, else the first. In different
      // scopes, each one dropped is disabled in the scope it is enabled in; one enabled in
      // several scopes gets a command per scope, since the plain form turns off only one.
      const rank = (sc: string): number => (sc === "local" ? 0 : sc === "project" ? 1 : 2);
      const widest = (id: string): number => Math.max(...mine.filter((e) => e.id === id && e.status === "enabled").map((e) => rank(e.scope)));
      const top = Math.max(...on.map(widest));
      const wide = on.filter((id) => widest(id) === top);
      const keep = wide.includes("superpowers@claude-plugins-official") ? "superpowers@claude-plugins-official" : wide[0]!;
      const drop = on.filter((id) => id !== keep);
      const scoped = on.some((id) => widest(id) !== top);
      const cmds = drop.flatMap((id) => {
        const scopes = [...new Set(mine.filter((e) => e.id === id && e.status === "enabled").map((e) => e.scope))];
        if (!scoped && scopes.length === 1) return [`claude plugin disable ${id}`];
        return scopes.map((sc) => `claude plugin disable ${id}${["user", "project", "local"].includes(sc) ? ` --scope ${sc}` : ""}`);
      });
      const as = `${on.slice(0, -1).join(", ")} and ${on[on.length - 1]}`;
      emit("plugin:superpowers", "warn", `superpowers is enabled from ${on.length} marketplaces at once, as ${as}. Keep one and disable the ${drop.length > 1 ? "others" : "other"}; run: ${cmds.join(", then ")}`);
    } else if (s.state === "enabled") {
      emit("plugin:superpowers", "ok", `superpowers is installed and enabled${s.scope !== "project" ? "" : here !== null ? ", but only in this project's scope" : ", but only in a project scope (this project's or another's)"}`);
    } else if (s.state === "disabled") {
      emit("plugin:superpowers", "warn", `superpowers is installed but disabled, ${needs} To enable it, run: claude plugin enable ${mine[0]!.id}`);
    } else if (!askedM) {
      emit("plugin:superpowers", "missing", `superpowers is not installed, ${needs} If the marketplace claude-plugins-official is missing, first run ${add}, then run: ${install}`, true);
    } else if (markets.split(" ").includes("claude-plugins-official")) {
      emit("plugin:superpowers", "missing", `superpowers is not installed, ${needs} To install it, run: ${install}`, true);
    } else {
      emit("plugin:superpowers", "missing", `superpowers is not installed, ${needs} Add its marketplace with ${add}, then run: ${install}`, true);
    }
  }
  const others: { id: string; bin: string; args: string[]; parse: (t: string) => HarnessPlugin[] | null; install: string; enable: string }[] = [
    {
      id: "codex",
      bin: "codex",
      args: ["plugin", "list", "--json"],
      parse: parseCodexPlugins,
      install: "codex plugin add superpowers@openai-curated-remote (or search superpowers in /plugins)",
      enable: "enable superpowers in /plugins",
    },
    {
      id: "hermes",
      bin: "hermes",
      args: ["plugins", "list", "--json"],
      parse: parseHermesPlugins,
      install: "hermes plugins install obra/superpowers --enable",
      enable: "hermes plugins enable superpowers",
    },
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
    if (mine.some((e) => e.enabled)) emit(name, "ok", "superpowers is installed and enabled");
    else if (mine.length > 0) emit(name, "warn", `superpowers is installed but not enabled; run: ${h.enable}`);
    else emit(name, "warn", `superpowers is not installed; without it the brainstorming runs much worse in ${h.id}; run: ${h.install}`);
  }
  pluginLine("mattpocock-skills", false);

  // ---------------------------------------------------------------- tools
  const toolLine = (n: string, missingDetail: string, missingStatus: string): void => {
    const p = onPath(n, env);
    if (p !== "") emit(`tool:${n}`, "ok", p);
    else emit(`tool:${n}`, missingStatus, missingDetail);
  };
  toolLine("karr", "not installed (optional)", "info");
  const proxy = findProxy(env);
  if (proxy !== null) emit("tool:claude-code-proxy", "ok", proxy.onPath ? shown(proxy.path) : `${shown(proxy.path)} (not on PATH)`);
  else emit("tool:claude-code-proxy", "info", "not installed (optional)");
  toolLine("uvx", "needed only for the MiniMax MCP server", "info");

  // ---------------------------------------------------------------- kit-data
  // install leaves a checksum of the plugin's share/, bootstrap/ and dist/ in the copy the starters run
  const data = paths.dataDir;
  if (isReadable(`${data}/VERSION`)) {
    let have = "";
    if (isReadable(`${data}/.ack-sum`)) have = firstLine(readFileSync(`${data}/.ack-sum`, "utf8"));
    const same = (() => {
      try {
        return realpathSync(data) === realpathSync(share);
      } catch {
        return false;
      }
    })();
    if (same) emit("kit-data", "ok", `the plugin's own files in ${data}`);
    else if (kitSum(opts.root) === have && have !== "") emit("kit-data", "ok", `up to date in ${data}`);
    else emit("kit-data", "warn", `the starters' copy in ${data} is older than the plugin; the setup can refresh it`);
  } else {
    emit("kit-data", "info", `not installed in ${data}; ack-wrappers install creates it`);
  }

  // ---------------------------------------------------------------- wrappers
  const wl = spawnSync("bash", [wrappers, "list"], { env: env as NodeJS.ProcessEnv, encoding: "utf8", stdio: ["inherit", "pipe", "ignore"] });
  if (wl.status === 0 && !wl.error) {
    for (const line of (wl.stdout ?? "").replace(/\n+$/, "").split("\n")) {
      const [n, st, perm, path] = readTabs(line, 5);
      const p = (path ?? "").replaceAll("\r", "");
      if (st === "installed") emit(`wrapper:${n}`, "ok", `${p} (permissions ${perm})`);
      else if (st === "foreign") emit(`wrapper:${n}`, "info", `${p} (not made by this kit)`);
      // written by the AI from SETUP-PROVIDER.md before the kit was there: not done yet
      else if (st === "setup") emit(`wrapper:${n}`, "warn", `${p} (the starter from the setup guide; ack-wrappers install replaces it)`);
    }
  } else {
    emit("wrapper:list", "warn", "could not ask ack-wrappers; check that bin/ack-wrappers is intact");
  }

  // ---------------------------------------------------------------- upgrade
  // The daily update (ack-machine upgrade): its schedule and the last run in its log, read as
  // --status reads them. Advice only: ok, info (no schedule) or warn, never missing, never the
  // exit code. Windows' schedule is asked of schtasks through the bounded runner.
  const platform = opts.platform ?? process.platform;
  const home = upgradeHome(env, platform);
  const ask = async (cmd: string, args: string[]) => {
    const b = await bounded(15, cmd, args, env);
    return { code: b.code, out: b.out };
  };
  const sched = await scheduleState({ platform, home, run: ask, probe: false });
  const up = doctorLine(sched, readLastRun(logPathOf(gettyHomeOf(env, home))), opts.now ?? new Date());
  emit("upgrade", up.status, up.detail);
  return rc;
}

/** The entry `ack doctor`: ROOT is the plugin's folder. */
export function runDoctor(root: string, args: string[]): Promise<number> {
  return doctor(process.env, stdio, { root, args });
}
