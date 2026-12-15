# Minimal Settings Guards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make ACK add and check only the two direct-push permission prompts for eligible public repositories, while non-public repositories and disabling presets receive no ACK permission rules.

**Architecture:** Add `settings_guard` to the answer-sheet contract and persist it in the first-line ACK rule header. The skill procedure derives `public-push` from confirmed public remote visibility unless a preset chooses `none`; the checker reads that committed project header and validates only the matching contract. Existing-team repair removes only known legacy ACK rules from committed project settings, preserving unrelated settings and never touching local, user, or managed settings.

**Tech Stack:** Markdown skill procedure, TypeScript on the pinned getty-bun runtime, committed Bun bundle, Python unittest and Bun tests.

**Spec:** hub brief `docs/briefs/2026-12-14-ack-minimal-settings-guards.md` (outside this repository)

## Global Constraints

- `settings_guard=public-push` only for a confirmed public repository without a preset override; private, internal, local, and preset-disabled repositories use `settings_guard=none`; unknown visibility is a question.
- `Project: shared` is independent of public visibility and must not determine `settings_guard`.
- `public-push` adds only `Bash(git push …)` and `Bash(git … push …)` forms; it adds no delete, reset, clean, sudo, shell, publishing, or secret-file rules.
- `none` adds no `permissions.ask` or `permissions.deny` entry. Repair removes known legacy ACK entries only, preserves unrelated array entries and other keys, and does not replace arrays wholesale.
- `.claude/settings.local.json`, user settings, and managed settings are never changed.
- The checker reads settings and rule headers as text, with and without `\r`; it does not install dependencies or require JSON tooling.
- Every source change under `src/` is accompanied by a rebuilt `dist/ack.js` using the pinned Bun runtime.
- Repository text, code, tests, and messages remain English. Paths are quoted. No private machine data enters committed files.
- Work runs in the shared `main` working tree through the named repo agents, one lane at a time. Only `ack-release-manager` commits.
- Run all local Python and Bun checks on Linux. macOS and Windows remain unverified because this job must not push the review branch.

## Review Focus

- A rule header without `settings_guard` must produce a clear migration warning, never resurrect the old broad guard requirements.
- CRLF/BOM and unrelated text around the ACK header must not change the selected guard mode.
- `public-push` must require both direct-push forms while accepting unrelated user-authored permission entries without replacing them.
- `none` must inspect committed project settings only; a local settings file with permission rules must remain untouched and must not trigger the committed-project repair warning.
- Legacy repair must remove known ACK list entries without losing plugins, marketplaces, unrelated settings keys, or foreign permission entries.

---

### Task 1: Red Python Contract Tests

**Files:**
- Modify: `tests/test_team.py`
- Modify: `tests/test_team_text.py`
- Modify: `tests/test_skill.py`

**Interfaces:**
- Consumes: the brief's `settings_guard` contract and existing sandbox helpers.
- Produces: failing acceptance tests for the checker, answer sheet, header, procedure, handoff, legacy repair, and this repository's own `none` configuration.

- [ ] **Step 1: Replace the old broad-list checker expectations in `tests/test_team.py`**

Add focused cases for: `public-push` with both required forms; each required form missing; `none` with no permissions; `none` warning on committed `ask`/`deny`; local settings ignored for this warning; and a legacy header without `settings_guard` returning the migration hint.

- [ ] **Step 2: Pin the new skill and own-team contract in text tests**

In `tests/test_skill.py` and `tests/test_team_text.py`, assert the answer-key values, the rule-header field, public/private/unknown visibility derivation, preset `none`, preservation of foreign settings, exact legacy-list repair, the two-rule public template, the private-project explanation, and this repository's `settings_guard=none` header with no committed permission lists.

- [ ] **Step 3: Run the targeted Python tests and record the expected red result**

Run: `python3 -m unittest discover -s tests -p 'test_team.py' -v`, `python3 -m unittest discover -s tests -p 'test_team_text.py' -v`, and `python3 -m unittest discover -s tests -p 'test_skill.py' -v`.

Expected: failures identify the old checker and old broad-list procedure; no syntax/import errors.

- [ ] **Step 4: Leave the tree uncommitted for the owning implementation lanes**

Do not change source or skill files and do not commit.

### Task 2: Header-Driven Checker and Bundle

**Files:**
- Modify: `src/cmd/team.ts`
- Modify: `src/cmd/team.test.ts`
- Modify: `bin/ack-team`
- Modify: `dist/ack.js`

**Interfaces:**
- Consumes: the first-line `<!-- ack: ... -->` header in committed `.claude/rules/*.md`, `settings_guard=public-push|none`, and top-level permission arrays parsed by `permRules()`.
- Produces: `ack-team check` guard output for `public-push`, `none`, and missing legacy keys; no settings mutation.

- [ ] **Step 1: Add Bun tests before changing the checker**

Add Bun counterparts for public success/missing forms, private `none`, committed permission warning under `none`, ignored local permission lists, legacy-header migration, and CRLF/header parsing.

- [ ] **Step 2: Run the focused Bun tests and verify they fail for the old contract**

Run: `bun test --timeout=30000 ./src/cmd/team.test.ts`.

Expected: only the new settings-guard cases fail for the missing header-driven behavior.

- [ ] **Step 3: Implement the minimum header parser and `checkGuard()` contract**

Read the current project's non-local `.claude/rules/*.md` ACK header as text. For `public-push`, require exactly the two named forms to be present in top-level committed `permissions.ask`; do not demand a deny list or a nonempty generic list. For `none`, require no permission list and warn on committed top-level `ask`/`deny`; do not inspect local settings for this contract. For a header without `settings_guard`, emit the explicit migration warning and make no old-list demand.

- [ ] **Step 4: Update the shim help and rebuild the bundle**

Describe the three checker outcomes in `bin/ack-team`, then run `bun run build` so `dist/ack.js` matches `src/`.

- [ ] **Step 5: Run focused and full script checks**

Run: `bun test --timeout=30000 ./src/cmd/team.test.ts`, then `bun run check`.

Expected: all tests pass; typecheck, `check-dist`, and starter checks pass, with any intentional skips named.

- [ ] **Step 6: Leave the tree uncommitted**

Do not edit Python tests beyond coordinating a demonstrably incorrect assertion; do not commit.

### Task 3: Agent-Setup Procedure and Legacy Repair

**Files:**
- Modify: `skills/agent-setup/references/team-answer-sheet.md`
- Modify: `skills/agent-setup/references/more/preset-format.md`
- Modify: `skills/agent-setup/references/team-analysis.md`
- Modify: `skills/agent-setup/references/team-rules.md`
- Modify: `skills/agent-setup/references/more/team-guard.md`
- Modify: `skills/agent-setup/references/using-the-team.md`
- Modify if required by the existing hub template: `skills/agent-setup/references/kind-admin.md`
- Modify only if the new contract needs first-screen wording: `README.md`

**Interfaces:**
- Consumes: confirmed remote visibility, optional preset answer `settings_guard`, existing team header, and the known legacy ACK entries documented by the old guard reference.
- Produces: a deterministic answer and build/repair/check/handoff procedure that writes `settings_guard` into every ACK header and preserves foreign settings.

- [ ] **Step 1: Extend the answer sheet and preset grammar**

Document values `public-push` and `none`, kit-alone derivation, unknown-visibility question, and scalar preset override. Include `settings_guard` in every rule-header template and existing-team answer recovery.

- [ ] **Step 2: Separate public visibility from `Project: shared`**

Update analysis so confirmed remote visibility alone selects the default, with private/internal/local mapping to `none`, and make explicit that `shared` is a different classification.

- [ ] **Step 3: Replace the broad guard recipe with the minimal contract**

For `public-push`, merge only the two push patterns while keeping user-authored additions. For `none`, add no permission arrays. In existing-team repair, remove known legacy ACK entries individually, preserve foreign entries and all other settings keys, and never modify `.claude/settings.local.json` or settings outside the repository.

- [ ] **Step 4: Update verification, handoff, and private-project explanation**

Make checker help match the implementation. State that the publish-gate remains a behavioral rule and does not force a settings prompt in a private project.

- [ ] **Step 5: Run the text suites**

Run: `python3 -m unittest discover -s tests -p 'test_skill.py' -v` and `python3 -m unittest discover -s tests -p 'test_team_text.py' -v`.

Expected: both pass.

- [ ] **Step 6: Leave the tree uncommitted**

Do not commit.

### Task 4: Own Configuration and Public Documentation

**Files:**
- Modify: `.claude/rules/ack-rules.md`
- Modify: `.claude/settings.json`
- Modify as required: `docs/commands.md`
- Modify as required: `docs/examples.md`

**Interfaces:**
- Consumes: the new documented header and checker behavior.
- Produces: Getty's own `settings_guard=none` configuration and consistent command/example documentation.

- [ ] **Step 1: Set the own-team header to `settings_guard=none`**

Add the field to the existing first-line ACK header without changing unrelated answers or the behavioral publish-gate.

- [ ] **Step 2: Remove only the old broad permissions block from committed settings**

Preserve `enabledPlugins` and `extraKnownMarketplaces` byte-for-byte apart from necessary JSON punctuation. Do not edit any local settings file.

- [ ] **Step 3: Align command and example documentation**

Update only pages that describe the old checker or old settings output. Do not restate the complete skill procedure.

- [ ] **Step 4: Run the targeted Python text tests and the checker on this repository**

Run: `python3 -m unittest discover -s tests -p 'test_skill.py' -v`, `python3 -m unittest discover -s tests -p 'test_team_text.py' -v`, and `bin/ack-team check .`.

Expected: text suites pass; the `guard` line is `ok` for `.claude/settings.json`. Existing unrelated checker warnings are reported, not silently called green.

### Task 5: Full Review Gate

**Files:**
- Review all uncommitted files from Tasks 1-4 and the brief.

**Interfaces:**
- Consumes: complete uncommitted candidate.
- Produces: independent Opus verdict and fresh full-suite evidence; no file changes.

- [ ] **Step 1: Move c120 to Review in `BOARD.md`**

Name the exact candidate and review step in Notes.

- [ ] **Step 2: Run the independent reviewer on Opus**

The reviewer compares `git diff HEAD`, untracked files, the brief, and this plan; it runs `python3 -m unittest discover -s tests -v` and `bun run check` itself.

- [ ] **Step 3: Apply at most one focused fix round if the reviewer finds a real defect**

Route each finding back to the owning Sonnet worker, rerun affected tests, then obtain a fresh Opus re-review. Put non-blocking nits on the board rather than polishing indefinitely.

- [ ] **Step 4: Record platform scope honestly**

Linux is local. macOS and Windows are not run because no review branch is pushed in this task.

### Task 6: Local Commits, Done Card, and Hub Report

**Files:**
- Modify: `Changes`
- Modify: `BOARD.md`
- Create outside this repository: the report beside the hub brief as `2026-12-14-ack-minimal-settings-guards.report.md`

**Interfaces:**
- Consumes: approved exact candidate and reviewer evidence.
- Produces: feature commit, separate board completion commit, Done card with feature hash, and the requested report; no push, tag, or release.

- [ ] **Step 1: Have `ack-release-manager` add the `{{$NEXT}}` changelog entry and commit the reviewed feature**

Stage by explicit path, inspect the entire staged diff, and use the repository commit style with `agent-developer c120` in the body and the required Claude Code co-author trailer.

- [ ] **Step 2: Move c120 from Review to Done with the feature hash**

Record the brief, Opus approval, exact Linux test totals/results, macOS/Windows not run, and no push. Commit this board move separately; do not amend.

- [ ] **Step 3: Write the hub report**

Include changed behavior and rationale, every verification command and outcome, review/fix history, commit hashes, deviations, `## Nicht geprüft`, and no private data.

- [ ] **Step 4: Verify final repository state without changing it**

Run: `git status --short --branch` and `git log -2 --oneline`.

Expected: clean ACK repository on `main`, two local commits visible, no push/tag/release performed; the external hub report exists.
