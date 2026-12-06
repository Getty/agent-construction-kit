// Sync folders: whether a folder lies in a folder that OneDrive, iCloud Drive or Dropbox keeps
// in sync with a cloud copy (ack-repo inspect, the line sync<TAB>SERVICE). Read only, offline.
// Where each service keeps its folder (sources in the report of crosscheck round 2):
// - OneDrive: the variables OneDrive, OneDriveConsumer, OneDriveCommercial (Windows), the
//   accounts' UserFolder in HKCU\Software\Microsoft\OneDrive\Accounts (Windows; the known
//   folders Desktop and Documents moved into OneDrive lie below it), and on macOS 12.1 and
//   later ~/Library/CloudStorage/OneDrive-*.
// - iCloud Drive (macOS): ~/Library/Mobile Documents; with "Desktop & Documents Folders" on,
//   macOS puts relocation links com~apple~CloudDocs/Desktop and /Documents there that lead to
//   ~/Desktop and ~/Documents, so those two count when their link is there.
// - Dropbox: the "path" of each account in info.json (~/.dropbox/info.json; on Windows also
//   %APPDATA% and %LOCALAPPDATA%\Dropbox\info.json), and ~/Library/CloudStorage/Dropbox*.
import { spawnSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { physDir } from "./dirs.ts";
import type { Env } from "./env.ts";
import { onPath } from "./find.ts";

export type SyncService = "onedrive" | "icloud" | "dropbox";

export interface SyncRoot {
  service: SyncService;
  path: string;
}

export interface SyncProbe {
  env: Env;
  platform: NodeJS.Platform;
  /** The home folder; "" names none. */
  home: string;
  /** The output of `reg query HKCU\Software\Microsoft\OneDrive\Accounts /s /v UserFolder`; Windows only. */
  reg?: () => string;
}

const ONEDRIVE_KEY = "HKCU\\Software\\Microsoft\\OneDrive\\Accounts";

/** reg.exe's answer for the OneDrive accounts, "" when it fails or is not there. */
export function regOneDrive(env: Env): string {
  const reg = onPath("reg", env) || onPath("reg.exe", env);
  if (reg === "") return "";
  const r = spawnSync(reg, ["query", ONEDRIVE_KEY, "/s", "/v", "UserFolder"], {
    env: env as NodeJS.ProcessEnv,
    encoding: "utf8",
    timeout: 10000,
    windowsHide: true,
    stdio: ["ignore", "pipe", "ignore"],
  });
  return r.status === 0 ? `${r.stdout ?? ""}` : "";
}

const isLink = (p: string): boolean => {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
};

const names = (dir: string): string[] => {
  try {
    return readdirSync(dir);
  } catch {
    return [];
  }
};

/** The account folders in a Dropbox info.json: every top-level entry's "path". */
function dropboxPaths(file: string): string[] {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
  } catch {
    return [];
  }
  if (data === null || typeof data !== "object") return [];
  const out: string[] = [];
  for (const v of Object.values(data as Record<string, unknown>)) {
    const p = v !== null && typeof v === "object" ? (v as Record<string, unknown>)["path"] : undefined;
    if (typeof p === "string" && p !== "") out.push(p);
  }
  return out;
}

/** Every sync folder this machine names, in no particular order. */
export function syncRoots(p: SyncProbe): SyncRoot[] {
  const roots: SyncRoot[] = [];
  const add = (service: SyncService, path: string | undefined): void => {
    if (path !== undefined && path.trim() !== "") roots.push({ service, path: path.trim() });
  };
  const { env, home } = p;
  for (const v of ["OneDrive", "OneDriveConsumer", "OneDriveCommercial"]) add("onedrive", env[v]);
  const dropboxFiles: string[] = [];
  if (home !== "") dropboxFiles.push(`${home}/.dropbox/info.json`);
  if (p.platform === "win32") {
    for (const m of (p.reg?.() ?? "").matchAll(/^[ \t]*UserFolder[ \t]+REG_(?:EXPAND_)?SZ[ \t]+(.+?)[ \t]*\r?$/gm)) add("onedrive", m[1]);
    for (const v of ["APPDATA", "LOCALAPPDATA"]) if (env[v]) dropboxFiles.push(`${env[v]}/Dropbox/info.json`);
  }
  for (const f of dropboxFiles) for (const d of dropboxPaths(f)) add("dropbox", d);
  if (p.platform === "darwin" && home !== "") {
    const cloud = `${home}/Library/CloudStorage`;
    for (const n of names(cloud)) {
      if (/^OneDrive/i.test(n)) add("onedrive", `${cloud}/${n}`);
      else if (/^Dropbox/i.test(n)) add("dropbox", `${cloud}/${n}`);
    }
    const mobile = `${home}/Library/Mobile Documents`;
    add("icloud", mobile);
    for (const n of ["Desktop", "Documents"]) {
      const link = `${mobile}/com~apple~CloudDocs/${n}`;
      const own = physDir(`${home}/${n}`, env);
      if (isLink(link) && own !== null && physDir(link, env) === own) add("icloud", `${home}/${n}`);
    }
  }
  return roots;
}

/** The service whose folder holds DIR (an absolute path) or is DIR; null when none is known. */
export function syncService(dir: string, p: SyncProbe): SyncService | null {
  const blind = p.platform === "win32" || p.platform === "darwin";
  const norm = (s: string): string => {
    const f = s.replaceAll("\\", "/").replace(/\/+$/, "");
    return blind ? f.toLowerCase() : f;
  };
  // the folder as given and with its links resolved: ~/OneDrive may be a link into CloudStorage
  const forms = (s: string): string[] => {
    const out = [norm(s)];
    const phys = physDir(s, p.env);
    if (phys !== null && !out.includes(norm(phys))) out.push(norm(phys));
    return out;
  };
  const mine = forms(dir);
  for (const r of syncRoots(p)) {
    for (const root of forms(r.path)) {
      if (root === "") continue;
      if (mine.some((d) => d === root || d.startsWith(`${root}/`))) return r.service;
    }
  }
  return null;
}
