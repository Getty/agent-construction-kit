# `/agent-setup` Host Scope Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Keep `/agent-setup` limited to the current host and project team while leaving all cross-host machine diagnosis and repair to `/agent-machine`.

**Architecture:** This is a procedure-text correction, not a command-code change. Conversation tests define the routing contract first; the `agent-setup` procedure and its existing-team/admin handoffs then adopt that contract, while `ack-doctor` and `agent-machine` remain unchanged.

**Tech Stack:** Markdown skills and Python `unittest` text/conversation tests.

**Spec:** `/home/getty/dev/agent-developer/docs/briefs/2026-12-14-ack-agent-setup-host-scope.md`

## Global Constraints

- Work only on card c121; leave c120 in Todo.
- Use the repository team: Sonnet workers, Opus reviewer, release-manager commit.
- Follow TDD: targeted tests must fail for the old contract before skill text changes.
- Keep `ack-doctor` and `/agent-machine` cross-host diagnosis and repair intact.
- Preserve project-related Codex/Hermes agent-file creation when the project develops those hosts.
- Run the full Python suite and `bun run check`; report that macOS and Windows did not run without a review-branch push.
- Commit locally, move c121 to Done, write the requested report, and do not push, tag, release, or use pattern-based `pkill`/`killall`.

## Review Focus

- Codex/Hermes doctor findings must not become setup blockers or repair questions.
- Step 0 must filter findings rather than promise to explain every machine finding.
- Existing-team and admin refresh choices must remain project/team scoped.
- The final handoff may point to `/agent-machine` for other hosts, but must not enter a diagnosis or repair loop.
- Current-host scoping must be stated symmetrically without removing project agent files for repositories that develop other hosts.

---

### Task 1: Pin the host-scoped setup contract

**Files:**
- Modify: `tests/test_skill.py`
- Modify: `tests/test_conversation.py`

**Interfaces:**
- Consumes: the target contract in the brief and current section helpers in both test files.
- Produces: failing tests that reject cross-host setup repair and machine/model-service refresh while retaining the complete `/agent-machine` contract.

- [ ] **Step 1: Rewrite the doctor documentation assertion**

Update `SkillTest.test_every_superpowers_line_of_the_doctor_is_documented` so `plugin:superpowers:codex` and `plugin:superpowers:hermes` are absent from `agent-setup` Step 1 and remain documented in `agent-machine`.

- [ ] **Step 2: Rewrite the repeated-run conversation assertion**

Update `ConversationTest.test_a_second_run_asks_first_what_to_refresh` so both normal and admin paths offer only this team/project or another area, never machine state, model services, or another `ack-doctor` repair loop.

- [ ] **Step 3: Add focused Step 0 and handoff assertions**

Assert that setup filters doctor findings to current-host prerequisites, cross-host findings are neither blocking nor repaired, and any final pointer routes later machine work to `/agent-machine` without a repair question. Include the symmetry/project-agent-file preservation rule.

- [ ] **Step 4: Run targeted tests and capture the red result**

Run: `python3 -m unittest discover -s tests -p 'test_skill.py' -v` and `python3 -m unittest discover -s tests -p 'test_conversation.py' -v`

Expected: the new/rewritten assertions fail against the current procedure for the specific cross-host and refresh wording.

### Task 2: Scope `/agent-setup` to the current host and project

**Files:**
- Modify: `skills/agent-setup/SKILL.md`
- Modify: `skills/agent-setup/references/team-home.md`
- Modify: `skills/agent-setup/references/using-the-team.md`

**Interfaces:**
- Consumes: Task 1's assertions.
- Produces: a setup procedure that repairs only current-host prerequisites and delegates all machine/provider/other-host work to `/agent-machine`.

- [ ] **Step 1: Filter Step 0 and Step 1**

Make Step 0 explain only findings relevant to the current host/project setup. Remove Codex/Hermes repair exceptions from Step 1, state the current-host-only rule symmetrically, and keep project-related host agent files out of that machine-prerequisite filter.

- [ ] **Step 2: Narrow existing-team refresh choices**

In `SKILL.md` and `team-home.md`, keep refresh options to this team/project and another area. Remove machine state, model services, and repeated doctor repair from `/agent-setup`.

- [ ] **Step 3: Clarify the final handoff**

In `using-the-team.md`, permit only a non-blocking pointer that later work for other hosts belongs to `/agent-machine`; do not start a diagnosis or repair loop.

- [ ] **Step 4: Run targeted tests to green**

Run the two Task 1 commands. Expected: all tests pass, with existing skips reported rather than counted as passes.

### Task 3: Verify, review, commit, and report

**Files:**
- Modify: `Changes`
- Modify: `BOARD.md`
- Create: `/home/getty/dev/agent-developer/docs/briefs/2026-12-14-ack-agent-setup-host-scope.report.md`

**Interfaces:**
- Consumes: the complete uncommitted candidate from Tasks 1 and 2.
- Produces: independent review evidence, one local commit, c121 Done, c120 unchanged in Todo, and the requested report.

- [ ] **Step 1: Run implementer verification**

Run: `python3 -m unittest discover -s tests -v`

Run: `bun run check`

Expected: both suites pass; record exact pass/skip counts and platform limits.

- [ ] **Step 2: Obtain independent Opus review**

The `ack-reviewer` reads the brief and full diff, runs both complete checks itself, and reports findings with file and line. One fix round is allowed only for a real defect; any changed candidate is reviewed again.

- [ ] **Step 3: Commit through `ack-release-manager`**

The release-manager adds the user-visible `Changes` entry under `{{$NEXT}}`, stages only named task files, commits locally with the required attribution, moves c121 to Done with the commit hash, and leaves c120 in Todo. Do not push.

- [ ] **Step 4: Write the hub report**

Record what changed and why, every verification command and result, review outcome, commit hash, deviations, `## Nicht geprüft`, and the final board state in the report path from the brief.
