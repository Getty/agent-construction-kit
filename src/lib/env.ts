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

// The variables that point git at one repository whatever folder it is asked about.
const GIT_REPO_VARS = new Set(["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY"]);

/** ENV for a git call without the caller's exported repository, so the folder asked about decides. */
export function gitEnv(env: Env = process.env): Env {
  const out: Env = {};
  for (const [k, v] of Object.entries(env)) {
    // Windows reads a variable's name in any case
    if (!GIT_REPO_VARS.has(process.platform === "win32" ? k.toUpperCase() : k)) out[k] = v;
  }
  return out;
}
