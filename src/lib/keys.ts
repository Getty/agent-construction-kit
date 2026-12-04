// ack_key_read: the value of VAR in a key file (KEY=value, `export KEY=value`, quotes,
// comments, BOM, CRLF); the last assignment wins. Never prints or logs the value itself.
import { readFileSync, statSync } from "node:fs";
import { stripComment, trim } from "./text.ts";

/** The value of `variable` in `file`, or null when the file, the variable or its assignment is missing. */
export function keyRead(file: string, variable: string): string | null {
  if (variable === "") return null;
  let text: string;
  try {
    if (!statSync(file).isFile()) return null;
    text = readFileSync(file, "utf8");
  } catch {
    return null;
  }
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  let out: string | null = null;
  lines.forEach((raw, i) => {
    let line = i === 0 ? raw.replace(/^﻿/, "") : raw;
    line = trim(line);
    if (/^export[ \t\n\v\f\r]/.test(line)) line = trim(line.slice("export".length));
    let rest = line.startsWith(variable) ? trim(line.slice(variable.length)) : "";
    if (!rest.startsWith("=")) return;
    rest = trim(rest.slice(1));
    let v: string;
    if (rest.startsWith('"')) {
      v = rest.slice(1);
      const q = v.indexOf('"');
      if (q >= 0) v = v.slice(0, q);
    } else if (rest.startsWith("'")) {
      v = rest.slice(1);
      const q = v.indexOf("'");
      if (q >= 0) v = v.slice(0, q);
    } else {
      v = trim(stripComment(rest));
    }
    out = v;
  });
  return out;
}
