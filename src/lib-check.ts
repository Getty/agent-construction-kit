// `ack lib-check`: the shipped data read through the library.
import { readFileSync } from "node:fs";
import { shareSum } from "./lib/dirs.ts";
import { AckError } from "./lib/errors.ts";
import type { Env } from "./lib/env.ts";
import { loadProvider, providerNames } from "./lib/provider.ts";

export interface Line {
  name: string;
  status: "ok" | "fail";
  detail: string;
}

/** One line per shipped provider (loads, MCP file present), one for share/VERSION, one for the share checksum. */
export function libCheck(share: string, env: Env): Line[] {
  const out: Line[] = [];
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
    out.push({ name: "version", status: "ok", detail: readFileSync(`${share}/VERSION`, "utf8").trim() });
  } catch {
    out.push({ name: "version", status: "fail", detail: "share/VERSION is missing" });
  }
  const sum = shareSum(share);
  out.push(sum === null ? { name: "share-sum", status: "fail", detail: "share/ cannot be read" } : { name: "share-sum", status: "ok", detail: sum });
  return out;
}
