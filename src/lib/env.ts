// The environment the library reads: a plain object, process.env by default, so tests
// hand in a sandbox instead of touching the real one.
import { homedir } from "node:os";

export type Env = Record<string, string | undefined>;

/** The user's home as the scripts see it: HOME (USERPROFILE on a native Windows shell). */
export function homeOf(env: Env): string {
  const h = env["HOME"] || env["USERPROFILE"] || homedir();
  // forward slashes on Windows, the way the output names folders (git, ack_shown)
  return process.platform === "win32" ? h.replaceAll("\\", "/") : h;
}

export interface AckPaths {
  dataDir: string;
  configDir: string;
  stateDir: string;
}

/** ack_paths: ACK_DATA_DIR, ACK_CONFIG_DIR, ACK_STATE_DIR, each from its override or XDG. */
export function ackPaths(env: Env = process.env): AckPaths {
  const home = homeOf(env);
  const pick = (own: string, xdg: string, fallback: string) =>
    env[own] || `${env[xdg] || `${home}/${fallback}`}/agent-construction-kit`;
  return {
    dataDir: pick("ACK_DATA_DIR", "XDG_DATA_HOME", ".local/share"),
    configDir: pick("ACK_CONFIG_DIR", "XDG_CONFIG_HOME", ".config"),
    stateDir: pick("ACK_STATE_DIR", "XDG_STATE_HOME", ".local/state"),
  };
}
