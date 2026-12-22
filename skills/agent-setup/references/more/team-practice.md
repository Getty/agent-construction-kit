# Team practice: hazards, settings, Codex, the live check, an existing team

Read when a step names it: wording the Hazards section of the project rules, a team on Codex,
checking an agent in a later session, or bringing an existing team in line.

## Contents

- Wording the hazards
- Settings stay out of `settings.local.json`
- Agents for Codex
- The live check of a briefed agent
- An existing team: what the check does not see

## Wording the hazards

The one part of the project rules no template fills. Mine it from what already went wrong:
incidents the user tells, review comments that repeat, reverts in `git log`, a check that was
green when it should not have been. Each hazard is one line with three parts:

1. The mechanism, not the moral: "the live tests run against the real database on a small
   shared machine; parallel runs have exhausted its memory", not "never run tests in parallel".
2. The trap that makes the wrong thing look right: a driver loaded only on first use, a test
   runner that does not descend into subfolders, a suite that stays green after a breaking change.
3. The fix in one clause, with its command.

A discipline point that holds only in this project ("originals are read-only", "every claim
names its source") is a hazard too: it goes into this section, not into a list of general rules.

## Settings stay out of `settings.local.json`

`.claude/settings.local.json` holds one machine's permission answers, not team decisions: never
create it, never put a decision into it, never commit it. A decision found there (an enabled
plugin, a setting the team needs) belongs in `.claude/settings.json`; tell the user and move it
only on their yes. Commits stage files by path, so the local file stays out of them.

## Agents for Codex

Codex reads its agents from `.codex/agents/*.toml` in the project (`~/.codex/agents/` for the
user), one file per agent: `name`, `description` and `developer_instructions`, which carries what
the body of a Claude Code agent file says. This comes from Codex's source (`codex-rs/agent-roles`),
not run on a host. Write `name` with underscores (`<prefix>_worker`).

## The live check of a briefed agent

Claude Code reads agent files when a session starts: an agent written in this session cannot be
started in it, so the build ends with `ack-team check`. In a later session the check is
behavioural: ask the agent a question only its preloaded skills answer (a command or trap from
`<prefix>-core`) and watch its tool calls. It answers without calling the `Skill` tool: its
`skills:` loaded. It reaches for `Skill`: they did not; compare each name in its `skills:` with
the skill folders and enabled plugins (the check's `skill` lines), and the plugins in
`.claude/settings.json`; Claude Code preloads only the first 32 names of the list.

## An existing team: what the check does not see

Report each finding with its file first; edit only after the user's yes, file by file:

- An agent body that restates a skill from its own `skills:`: cut it to lane, return, boundary
  and the project's traps ("Frontmatter contract and body" in [team-agents.md](../team-agents.md)).
- Commit, changelog or release skills on a worker, test-writer or doc-writer: remove them. The
  committer carries them; the others leave a commit-ready tree.
- A doc-writer briefed with a whole release skill only for the documentation format: brief the
  skill that describes the format instead.
- With karr, the old `kanban-issues-karr-cli`: a working role gets `kanban-issues-karr-ticket`, a
  coordinator `kanban-issues-karr-coordination` alone: it is read-only, and work on a card goes to a
  working role ("Its skills and its rule" in [team-board.md](../team-board.md)).
- A command pattern in an agent's `disallowedTools` (`Bash(git stash:*)`): that agent has no Bash
  at all. Remove it; the house rule `git-shared-tree` carries the rule ([team-guard.md](team-guard.md)).
- A project rules file that repeats a skill or a house rule: cut it to what differs in this
  project; a point that holds only here goes to its Hazards.
- A read-only release checker: the pattern is the release-manager ([team-agents.md](../team-agents.md));
  with `committer` `main` or `user`, its variant that never commits.
