// Finding programs: ack_find_claude, ack_find_proxy, ack_proxy_name, and the `type -P`
// they rest on.
import { accessSync, constants, statSync } from "node:fs";
import { delimiter } from "node:path";
import { homeOf, type Env } from "./env.ts";

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    return false;
  }
}

/** A regular file the user can run. */
export function isExecutable(p: string): boolean {
  if (!isFile(p)) return false;
  if (process.platform === "win32") return true; // no exec bit there
  try {
    accessSync(p, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** `type -P NAME`: the first executable file called NAME on PATH (NAME, NAME.exe, NAME.cmd, NAME.ps1 on Windows), or "". */
export function onPath(name: string, env: Env = process.env): string {
  const exts = process.platform === "win32" ? ["", ".exe", ".cmd", ".ps1"] : [""];
  for (const dir of (env["PATH"] ?? "").split(delimiter)) {
    if (dir === "") continue;
    for (const ext of exts) {
      const p = `${dir.replace(/[/\\]$/, "")}/${name}${ext}`;
      if (isExecutable(p)) return p;
    }
  }
  return "";
}

/** ack_find_claude: ACK_CLAUDE_BIN (no fall through when set but not executable), PATH, ~/.local/bin, ~/bin. */
export function findClaude(env: Env = process.env): string | null {
  const own = env["ACK_CLAUDE_BIN"];
  if (own) return isExecutable(own) ? own : null;
  const p = onPath("claude", env);
  if (p) return p;
  const home = homeOf(env);
  for (const c of [`${home}/.local/bin/claude`, `${home}/bin/claude`]) if (isExecutable(c)) return c;
  return null;
}

export interface FoundProxy {
  path: string;
  /** The binary is what PATH finds (the bare name works). */
  onPath: boolean;
}

/**
 * ack_find_proxy: $ACK_PROXY_BIN (set but not executable: no fall through), PATH,
 * ~/.local/bin, ~/bin (the upstream installer's fallback directories, which a running
 * Claude Code session often lacks on PATH).
 */
export function findProxy(env: Env = process.env): FoundProxy | null {
  const ext = process.platform === "win32" ? ".exe" : "";
  const found = onPath("claude-code-proxy", env);
  const own = env["ACK_PROXY_BIN"];
  if (own) return isExecutable(own) ? { path: own, onPath: own === found } : null;
  if (found) return { path: found, onPath: true };
  const home = homeOf(env);
  for (const p of [`${home}/.local/bin/claude-code-proxy`, `${home}/bin/claude-code-proxy`]) {
    if (isExecutable(p)) return { path: p, onPath: false };
    if (ext && isExecutable(p + ext)) return { path: p + ext, onPath: false };
  }
  return null;
}

/** ack_proxy_name: what a human types to run the proxy: the bare name when PATH finds it, else the quoted-if-needed path. */
export function proxyName(found: FoundProxy): string {
  if (found.onPath) return "claude-code-proxy";
  return /[ \t\n\v\f\r]/.test(found.path) ? `"${found.path}"` : found.path;
}
