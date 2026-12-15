import { afterAll, describe, expect, test } from "bun:test";
import { chmodSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Sandbox } from "../lib/testlib.ts";
import { CAP, clean, flowList, goModule, isExcluded, jsonKeyLines, makeChecks, MIB, normSkip, packageFacts, scalar, scanCi, scanDir, sectionName } from "./evidence.ts";

const posix = process.platform !== "win32";
const sb = new Sandbox();
afterAll(() => sb.cleanup());
let n = 0;
function dir(files: Record<string, string>): string {
  const d = join(sb.root, `d${n++}`);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(join(d, rel, ".."), { recursive: true });
    writeFileSync(join(d, rel), text);
  }
  mkdirSync(d, { recursive: true });
  return d;
}

describe("clean", () => {
  test("control characters and tabs become spaces", () => {
    expect(clean("a\tb\u0001c\u001bd\u007fe")).toBe("a b c d e");
  });
  test("a URL loses its user part, everything else stays", () => {
    expect(clean("git clone https://u:p@w@github.com/o/r.git x@y")).toBe("git clone https://github.com/o/r.git x@y");
  });
  test("a token is redacted only at a word start", () => {
    for (const p of ["ghp_", "gho_", "ghu_", "ghs_", "ghr_", "github_pat_", "glpat-", "sk-", "xox"]) expect(clean(`echo ${p}Ab1-x_2 done`)).toBe("echo <redacted> done");
    expect(clean("make task-runner ghost_town ask-me")).toBe("make task-runner ghost_town ask-me");
    expect(clean("TOKEN=ghp_abc")).toBe("TOKEN=<redacted>");
  });
  test("over 200 characters: cut to 200 with ..., 200 stay whole", () => {
    expect(clean("y".repeat(200))).toBe("y".repeat(200));
    const v = clean("x".repeat(201));
    expect(v.length).toBe(200);
    expect(v.endsWith("...")).toBe(true);
  });
});

describe("normSkip", () => {
  test("slashes of both kinds, ./ and a trailing slash", () => {
    for (const raw of ["docs", "docs/", "./docs", "docs\\", ".\\docs\\", "docs//"]) expect(normSkip(raw, false)).toEqual({ ok: true, path: "docs" });
    expect(normSkip(".github\\workflows", false)).toEqual({ ok: true, path: ".github/workflows" });
    expect(normSkip("DOCS", false)).toEqual({ ok: true, path: "DOCS" });
  });
  test("absolute: / and \\ everywhere, a drive letter on Windows only", () => {
    for (const raw of ["/docs", "\\docs", "\\\\server\\share"]) expect(normSkip(raw, false)).toEqual({ ok: false, why: "absolute" });
    for (const raw of ["C:/docs", "C:\\docs", "D:docs", "c:"]) expect(normSkip(raw, true)).toEqual({ ok: false, why: "absolute" });
    expect(normSkip("C:/docs", false)).toEqual({ ok: true, path: "C:/docs" });
  });
  test("'..' anywhere and an empty path are refused", () => {
    for (const raw of ["..", "../x", "docs/../../x", "docs\\..\\..\\x", "a/.."]) expect(normSkip(raw, false)).toEqual({ ok: false, why: "parent" });
    for (const raw of ["", ".", "./", "\\."]) expect(normSkip(raw, raw.startsWith("\\") ? true : false).ok).toBe(false);
  });
});

describe("isExcluded", () => {
  test("the path and everything below it, case-blind, not a name that only starts the same", () => {
    expect(isExcluded("docs", ["DOCS"])).toBe(true);
    expect(isExcluded("docs/CONTRIBUTING.md", ["Docs"])).toBe(true);
    expect(isExcluded("docs-extra/CONTRIBUTING.md", ["docs"])).toBe(false);
    expect(isExcluded("docs", ["doc"])).toBe(false);
    expect(isExcluded(".github/workflows/a.yml", [".github/workflows"])).toBe(true);
    expect(isExcluded(".github/CONTRIBUTING.md", [".github/workflows"])).toBe(false);
  });
});

describe("YAML pieces", () => {
  test("scalar: quotes off, a comment cut", () => {
    expect(scalar(' "3.11" # c')).toBe("3.11");
    expect(scalar("'a b'")).toBe("a b");
    expect(scalar("ubuntu-latest # main")).toBe("ubuntu-latest");
    expect(scalar("a#b")).toBe("a#b");
  });
  test("flowList: items, quotes and commas in quotes", () => {
    expect(flowList('[a, "b, c", \'d\']')).toEqual(["a", "b, c", "d"]);
    expect(flowList("a")).toBeNull();
  });
  test("scanCi github: run scalars and blocks with their lines, runs-on, matrix os, -version keys", () => {
    const text = ["jobs:", "  t:", "    runs-on: ${{ matrix.os }}", "    strategy:", "      matrix:", "        os: [a, b]", "        node-version:", "          - 18", "    with:", "      os: not-matrix", "      x-version-file: f", "    steps:", "      - run: |", "          one", "          # no", "", "          two", "      - run: three # c"].join("\r\n");
    expect(scanCi(text, "github")).toEqual([
      { key: "ci", line: 6, value: "os=a" },
      { key: "ci", line: 6, value: "os=b" },
      { key: "ci", line: 8, value: "node-version=18" },
      { key: "run", line: 14, value: "one" },
      { key: "run", line: 17, value: "two" },
      { key: "run", line: 18, value: "three" },
    ]);
  });
  test("scanCi gitlab and woodpecker: list items, a block item, image scalars only", () => {
    const gl = ["image: python:3.12", "job:", "  image:", "    name: x", "  script:", "  - a", "  - |", "    b", "    c", "  - d", "after_script: [e, f]"].join("\n");
    expect(scanCi(gl, "gitlab").map((f) => `${f.key}:${f.line}:${f.value}`)).toEqual(["ci:1:image=python:3.12", "run:6:a", "run:8:b", "run:9:c", "run:10:d", "run:11:e", "run:11:f"]);
    expect(scanCi("steps:\n  - image: alpine\n    commands:\n      - go test\n", "woodpecker").map((f) => f.value)).toEqual(["image=alpine", "go test"]);
    expect(scanCi("image: x\nscript: [a]\n", "github")).toEqual([]);
  });
});

describe("Makefile and manifests", () => {
  test("makeChecks: rule lines only, first one per target", () => {
    expect(makeChecks(".PHONY: test\nT := 1\ntest := 2\nx ::= 3\n\techo test:\ntesting:\ncheck test:: x\ntest:\n")).toEqual([
      { line: 7, value: "make check" },
      { line: 7, value: "make test" },
    ]);
  });
  test("sectionName: the section's own name, quotes off; [[tables]] are other sections", () => {
    expect(sectionName('name = "top"\n[project]\nversion = "1"\nname = "p"\n', ["project"])).toEqual({ line: 4, value: "p" });
    expect(sectionName('[[project]]\nname = "x"\n', ["project"])).toBeNull();
    expect(sectionName("name = Foo\r\n[Gather]\nname = no\n", [""])).toEqual({ line: 1, value: "Foo" });
  });
  test("goModule: the last element, a /vN dropped, a quoted path", () => {
    expect(goModule("module github.com/a/W/v2\n")).toEqual({ line: 1, value: "W" });
    expect(goModule('// c\nmodule "example.com/t" // x\n')).toEqual({ line: 2, value: "t" });
    expect(goModule("module example.com/v2tool\n")?.value).toBe("v2tool");
  });
  test("jsonKeyLines and packageFacts: the line of each key, scripts test and check, the scope dropped", () => {
    const text = '{\n  "name": "@s/N",\n  "x": [{"test": 1}],\n  "scripts": {\n    "build": "b", "test": "t\\"q",\n    "check": ""\n  }\n}';
    const keys = jsonKeyLines(text);
    expect(keys.get("scripts\ntest")).toBe(5);
    expect(keys.get("x\n[]\ntest")).toBe(3);
    expect(packageFacts(text, JSON.parse(text))).toEqual({ check: [{ line: 5, value: 't"q' }], name: { line: 2, value: "N" } });
    expect(packageFacts("[]", [])).toEqual({ check: [], name: null });
  });
});

describe("scanDir", () => {
  test("read order, the cap of run and ci lines together, too large, not valid JSON", () => {
    const steps = Array.from({ length: CAP + 3 }, (_, i) => `      - run: s${i}\n`).join("");
    const d = dir({
      "package.json": "{",
      ".github/workflows/a.yml": `jobs:\n  a:\n    runs-on: x\n    steps:\n${steps}`,
      ".github/workflows/big.yml": "#".repeat(MIB + 1),
      ".gitlab-ci.yml": "image: i\n",
    });
    const s = scanDir(d, []);
    expect(s.read).toEqual([".github/workflows/a.yml", ".gitlab-ci.yml"]);
    expect(s.ci.map((f) => f.value)).toEqual(["runs-on=x", "image=i"]);
    expect(s.run.length).toBe(CAP - 1);
    expect(s.partial).toEqual([[".github/workflows/a.yml", 4]]);
    expect(s.skipped).toEqual([["package.json", "not valid JSON"], [".github/workflows/big.yml", "too large"]]);
  });
  test("names only for contributing and license; nothing at or below a skip is named", () => {
    const d = dir({ "LICENSE.md": "", "COPYING": "", "docs/CONTRIBUTING.md": "", ".github/CONTRIBUTING": "", "Docs2/CONTRIBUTING": "" });
    expect(scanDir(d, []).contributing).toEqual([".github/CONTRIBUTING", "docs/CONTRIBUTING.md"]);
    const s = scanDir(d, ["DOCS", "copying"]);
    expect(s.contributing).toEqual([".github/CONTRIBUTING"]);
    expect(s.license).toEqual(["LICENSE.md"]);
    expect(s.read).toEqual([]);
  });
  test.skipIf(!posix)("a link, on the way or at the end, is skipped and never read; unreadable is said", () => {
    const out = dir({ "w/ci.yml": "jobs:\n  a:\n    steps:\n      - run: leaked\n", "p.json": '{"name": "leaked"}' });
    const d = dir({ "Makefile": "test:\n" });
    symlinkSync(join(out, "w"), join(d, ".woodpecker"));
    symlinkSync(join(out, "p.json"), join(d, "package.json"));
    symlinkSync(join(out, "p.json"), join(d, "LICENSE"));
    const s = scanDir(d, []);
    expect(s.skipped).toEqual([["package.json", "link"], [".woodpecker", "link"], ["LICENSE", "link"]]);
    expect(JSON.stringify(s)).not.toContain("leaked");
    expect(s.read).toEqual(["Makefile"]);
    if (process.getuid?.() === 0) return;
    chmodSync(join(d, "Makefile"), 0);
    expect(scanDir(d, []).skipped).toContainEqual(["Makefile", "unreadable"]);
    chmodSync(join(d, "Makefile"), 0o644);
  });
});
