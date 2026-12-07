---
name: ack-core
description: "Use when working in agent-construction-kit: the test commands and their traps, how the scripts, the skill text and the tests depend on each other, commit, Changes and release path."
---

# agent-construction-kit: what the code does not tell you

## Build and check

- `dist/ack.js` is committed and must be rebuilt (`bun run build`) with every change under `src/`;
  `bun run check-dist` fails when it is stale (`scripts/check-dist.ts`, `.claude/rules/ack-rules.md`).
- `check-dist` refuses any Bun but the pinned `gettyBun.bunVersion`: another version builds other
  bytes (`scripts/check-dist.ts`, `package.json`).
- `bun run check` is typecheck, `bun test --timeout=30000 ./src/`, `check-dist`, `check-starters`;
  run `bun install --frozen-lockfile` first (`package.json`, `.github/workflows/ci.yml`).

## Python tests

- The check that gates a card: `python3 -m unittest discover -s tests -v` (`CLAUDE.md`,
  `.claude/rules/ack-rules.md`).
- One file: `python3 -m unittest discover -s tests -p 'test_team.py' -v`;
  `python3 -m unittest tests.test_team` fails, the tests import `helpers` from `tests/`
  (`tests/test_team.py`).
- CI calls `python`, not `python3`: Windows has no `python3` name (`.github/workflows/ci.yml`).
- Without PyYAML, `tests/test_skill_index.py` skips its parse check; CI installs it
  (`.github/workflows/ci.yml`).
- `tests/test_skill.py` binds the skill text, `README.md`, `docs/*.md` and the scripts: a change to
  a script's output or to the text needs both sides in one card (`.claude/rules/ack-rules.md`,
  `tests/test_skill.py`).
- A green Linux run says nothing about macOS or Windows; those run in CI only after a push to
  `review/<topic>` (`.claude/rules/ack-rules.md`).

## Shell and the bash original

- Bash 3.2 is the floor for the shims in `bin/` and `share/claude-with` only; the commands are
  TypeScript (`CLAUDE.md`, `.claude/rules/ack-rules.md`).
- `share/lib.sh` is no shim's source, yet stays: `tests/fixtures/lib/gen.sh` takes the expected
  answers of `src/lib` from it, and `ack-wrappers install` copies it into the data folder
  (`tests/fixtures/lib/gen.sh`, `tests/test_wrappers.py`).

## Commits, `Changes`, releases

- Summary line `<component>: <what>` or imperative; a board move is `BOARD.md: c<n> to Done with
  <hash>`; every commit ends with a `Co-Authored-By` line naming the model (`git log`).
- `Changes` keeps entries under `{{$NEXT}}` until a release; `.claude-plugin/plugin.json` carries no
  `version`, it comes from the commit (`CLAUDE.md`).
- A release is one commit `Release <version>: <what>` plus a tag `v<version>`, from v0.11.0 on; the
  older tags `v1.0.0-rc.1` to `rc.3` sit on `Stamp 1.0.0-rc.N: …` commits, rc.2 on `ACK 1.0.0-rc.2: …`
  (`git log`, `git tag`).
- Tags, releases and pushes to `main` wait for the user's word; reviewed commits may go to
  `review/<topic>` on `origin` unasked (`.claude/rules/ack-rules.md`).
