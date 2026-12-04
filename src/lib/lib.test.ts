// The port against the bash original: tests/fixtures/lib/expected.tsv holds what
// share/lib.sh answered for every input (tests/fixtures/lib/gen.sh writes it). Each record is
// one test; a difference is a behaviour change of the port.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ACK_CLEAR_VARS, ACK_KNOWN_KEYS, AckError, exportName, isWord, kebab, keyRead, loadProvider, providerNames, shareSum, stripUrl, trim, validPort } from "./index.ts";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "../../tests/fixtures/lib").replaceAll("\\", "/");

function unesc(s: string): string {
  return s.replace(/\\([nrt\\])/g, (_, c: string) => ({ n: "\n", r: "\r", t: "\t", "\\": "\\" })[c]!);
}

interface Rec {
  kind: string;
  name: string;
  want: string;
}
const records: Rec[] = readFileSync(join(FIX, "expected.tsv"), "utf8")
  .split("\n")
  .filter((l) => l !== "")
  .map((l) => {
    const [kind, name, want] = l.split("\t") as [string, string, string];
    return { kind, name: unesc(name), want: unesc(want) };
  });
const of = (kind: string) => records.filter((r) => r.kind === kind);
const yesno = (b: boolean) => (b ? "yes" : "no");
const at = (s: string) => s.replaceAll(FIX, "@");

describe("text", () => {
  for (const r of of("trim")) test(`trim ${JSON.stringify(r.name)}`, () => expect(trim(r.name) + "|").toBe(r.want));
  for (const r of of("is_word")) test(`isWord ${JSON.stringify(r.name)}`, () => expect(yesno(isWord(r.name))).toBe(r.want));
  for (const r of of("valid_port")) test(`validPort ${JSON.stringify(r.name)}`, () => expect(yesno(validPort(r.name))).toBe(r.want));
  for (const r of of("strip_url")) test(`stripUrl ${JSON.stringify(r.name)}`, () => expect(stripUrl(r.name)).toBe(r.want));
  for (const r of of("kebab")) test(`kebab ${JSON.stringify(r.name)}`, () => expect(kebab(r.name)).toBe(r.want));
});

describe("share sum", () => {
  const tree = (name: string) => of("share_sum").find((r) => r.name === name)!;
  test("a tree: names and contents, dotfiles aside", () => expect(shareSum(`${FIX}/tree`)).toBe(tree("tree").want));
  test("a folder that is not there", () => {
    expect(tree("nonexistent").want).toStartWith("rc=1");
    expect(shareSum(`${FIX}/nonexistent`)).toBeNull();
  });
  test("the shipped providers", () => expect(shareSum(join(FIX, "../../../share/providers"))).toBe(tree("shipped-providers").want));
});

describe("key read", () => {
  for (const r of of("key_read")) {
    const [f, v = ""] = r.name.split(" ") as [string, string?];
    test(`${r.name}`, () => {
      const got = keyRead(`${FIX}/keys/${f}.env`, v);
      expect(got === null ? "none" : `[${got}]`).toBe(r.want === "found" ? "[]" : r.want);
    });
  }
});

describe("definitions", () => {
  test("export names", () => {
    for (const r of of("export_name")) expect(exportName(r.name) ?? "none").toBe(r.want);
  });
  test("the known keys and the cleared variables", () => {
    expect(ACK_KNOWN_KEYS.join(" ")).toBe(of("known_keys")[0]!.want);
    expect(ACK_CLEAR_VARS.join(" ")).toBe(of("clear_vars")[0]!.want);
  });
  test("provider names of the shipped and the user's folder, sorted", () => {
    const [r] = of("provider_names");
    expect(providerNames(`${FIX}/defs`, { ACK_CONFIG_DIR: `${FIX}/user`, HOME: "/home/ack-user" }).map((n) => n + " ").join("")).toBe(r!.want);
  });
});

/** The text the bash case printed for one provider load. */
function describeLoad(name: string, base: string, user: string, extra: string[]): string {
  const env: Record<string, string> = { HOME: "/home/ack-user", ACK_CONFIG_DIR: `${FIX}/${user}` };
  for (const kv of extra) env[kv.slice(0, kv.indexOf("="))] = kv.slice(kv.indexOf("=") + 1);
  let out = "";
  try {
    const p = loadProvider(name, `${FIX}/${base}`, env);
    out = `rc=0\nkeys= ${p.keys.join(" ")}\n`;
    for (const k of p.keys) out += `${k}=${p.get(k)}\n`;
    out += "exports:\n" + p.exports().map((l) => l + "\n").join("");
    try {
      const m = p.mcpPath();
      out += `mcp rc=0 path=${m}\n`;
    } catch (e) {
      out += (e as AckError).lines.map((l) => l + "\n").join("") + "mcp rc=2 path=\n";
    }
    out += `mcpdir=${p.mcpDir}`;
  } catch (e) {
    if (!(e instanceof AckError)) throw e;
    out = e.lines.join("\n") + `\nrc=${e.code}`;
  }
  return at(out);
}

describe("provider load", () => {
  for (const r of of("provider")) {
    const [name, base, user, ...extra] = r.name.split("|") as [string, string, string, ...string[]];
    test(r.name, () => expect(describeLoad(name, base, user, extra)).toBe(r.want));
  }
});
