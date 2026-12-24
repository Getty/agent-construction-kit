# Agents: capabilities, files and templates

Each agent is `.claude/agents/<prefix>-<role>.md`: frontmatter routes and briefs it; its short body sets the lane.
Skilletor provides/updates skills; the main invokes them while the agent's `skills:` list preloads them (its first 32
names), never copy skill text.

## Contents

- Choose capabilities from the work
- Frontmatter contract and body
- Base skills: superpowers, and mattpocock-skills as an extra
- The project skill `<prefix>-core`
- Optional patterns and templates
- Ownership and routing

## Choose capabilities from the work

Derive agents from intended deliverables, workflows, tools, knowledge and authority, including planned
code/runtime parts. Agents follow what the user does, never the number of repositories. Establish acceptance
checks, dependencies and approval boundaries first; choose a capability only for a useful context, resource,
authority or parallelism boundary. Unnecessary hand-offs cost more than they save; no fixed or universal roster.
One agent per separate, recurring thing the user does, with a boundary of its own; none without a job of its
own. Every extra agent adds hand-offs and tokens, and three good agents beat fourteen thin ones: a plan with
more than about five names the reason for each beyond the fifth (a hint, never a limit). Systems the user runs
are each their own boundary (own access, own tool, own damage): one agent each, so a lab with twelve systems
has twelve ([topics/homelab.md](topics/homelab.md)).

The core is `worker` and `reviewer`: one owner changes, an independent check follows (a
folder with nothing to check: the worker alone, say so in the plan). Every other pattern is
an addition the plan justifies with one sentence about this project; the evidence is that
planned agents often never run. These are starting patterns, not agents every team builds:

| Pattern | Fits when | Tools | `model` |
|---|---|---|---|
| `scout` | a bounded investigation of this project needs findings before another assignment | read-only | `haiku` |
| `researcher` | the work rests on outside interfaces, standards or market knowledge | all but `Edit`, `NotebookEdit` | `sonnet` |
| `worker` | one owner changes a coherent deliverable or implementation part | all | `inherit` |
| `test-writer` | a separate test or acceptance-proof assignment has value | all | `sonnet` |
| `reviewer` | a check needs an independent, explicit evaluation | read-only | `opus` |
| `release-manager` | the plan explicitly selects this agent as committer | all | `sonnet` |
| `doc-writer` | project documentation has distinct format knowledge or acceptance rules | all | `sonnet` |
| `adr-auditor` | architecture decisions need a bounded historical investigation | all | `opus` |
| `operator` | distributed runtime or external-program integration creates real operating work | all | `sonnet` |
| `coordinator` | a family needs read-only cross-repository card routing | read-only | `sonnet` |

An operator needs stated runtime work and authority, never merely its pattern. Name agents for real
purpose (`harbor-payments`, not a catch-all worker). Shared skills are allowed, but descriptions need narrow,
unambiguous routing. `haiku` is cheap, `sonnet` middle, `opus` strong and `inherit` as strong as the session.

## Frontmatter contract and body

- Use only `name` (file name without `.md`), `description`, `model`, `disallowedTools` and `skills`. Route on a specific
  description; never `allowed-tools` (ignored) or `tools:` (an allow-list that removes unlisted tools).
- The read-only scout and reviewer get `disallowedTools: Edit, Write, NotebookEdit, Agent`, the read-only
  coordinator `Edit, Write, NotebookEdit`; each keeps Bash to read and run checks, and read-only holds for every
  tool, shell and MCP included: no file, card or git state changes through it. The researcher gets
  `Edit, NotebookEdit, Agent`: it writes its finding file.
- Every leaf pattern (scout, researcher, reviewer, test-writer, doc-writer, adr-auditor, release-manager) and every
  homelab system agent (`<lab>-proxmox` and the rest, [topics/homelab.md](topics/homelab.md)) names `Agent` in
  `disallowedTools` (alone in an editing one, the researcher aside), so it starts no agents; the worker keeps it, the
  coordinator is the named exception. `disallowedTools` is the only enforcement: a body line like "You start no agents"
  is an instruction; a denied tool is not there. It takes no command pattern: [more/team-guard.md](more/team-guard.md).
- Agent definitions used as agent-team teammates (experimental, off by default) do not preload
  `skills:`; facts every agent needs go in the project rules, not only in a skill.
- `skills` is a top-level key of the frontmatter, a list; Claude Code loads each entry when it starts the agent, up to
  the first 32 names: a later one is not preloaded. Every entry exists in `.claude/skills/` or as an enabled
  `<plugin>:<skill>`: Claude Code skips an unknown name without a word. Beyond the base skills and `<prefix>-core`, an
  entry only for a named gap, usually none to two per agent ("Search and rate" in [skill-search.md](skill-search.md)).
- Body: `You are the <prefix>-<role> for **<project>**.`, two or three sentences on lane, return
  and boundary, card lines, "Apply the skills above silently.", then only project-specific traps.

## Base skills

superpowers is needed for building a team ([machine.md](../../agent-machine/references/machine.md),
"superpowers"); its skills are the base of every agent. Preset `roles` rows adjust only selected
patterns. Every agent keeps `<prefix>-core` (a coordinator: `<family>-coordination`)
and, with karr, its card skill ([team-board.md](team-board.md)); no code: [team-without-code.md](team-without-code.md).
mattpocock-skills is an extra, never an alternative: use it only where superpowers has no skill
for the topic and `ack-doctor` shows `plugin:mattpocock-skills` `ok`.

| Role | Topic | Skill |
|---|---|---|
| worker, test-writer | test first | `superpowers:test-driven-development` |
| worker | debugging | `superpowers:systematic-debugging` |
| worker, reviewer | proof before "done" | `superpowers:verification-before-completion` |
| adr-auditor | design words (extra) | `mattpocock-skills:codebase-design`, `mattpocock-skills:domain-modeling` |

## The project skill `<prefix>-core`

Only what an agent cannot get from reading the code, taken from README, CONTRIBUTING, ADRs, CI and `git log`:
non-standard commands and their traps, conventions, the commit/changelog/release path. No directory tour, no summary of
what the code does; each line one fact with its source. Always write `.claude/skills/<prefix>-core/SKILL.md` before
agents, `name: <prefix>-core`, description starting "Use when working in <project>". For a new project, state its
purpose, planned code/tests and "no tests yet"; a card extends it.

## Optional patterns and templates

Select patterns tied to accepted deliverables and routing. The templates are optional starting points: adapt purpose-specific
names, descriptions, skills and checks, never a standard set. `<project>`: the project's own name, not the prefix; `<base>`
is its selected Base skills; `<check>` its test command; `<card lines>` is from [team-board.md](team-board.md). Fill every
placeholder; drop an empty entry. Coordinator: [team-family.md](team-family.md). `doc-writer`, `adr-auditor`, `researcher`
(outside sources, unlike the project-only scout): [team-patterns.md](team-patterns.md).

```markdown
---
name: <prefix>-scout
description: "Reads and searches <project> and reports what it finds, with file and line: where something is, how it works, what is missing. Changes nothing."
model: haiku
disallowedTools: Edit, Write, NotebookEdit, Agent
skills:
  - <prefix>-core
---
You are the <prefix>-scout for **<project>**. Answer the question from the code and its history,
with file and line per finding; say plainly what you did not find. Never change a file. Apply
the skills above silently.
```

```markdown
---
name: <prefix>-worker
description: "Default <project> worker: implements, refactors and debugs code. Leaves a finished, checked tree and a report; never commits."
model: inherit
skills:
  - <prefix>-core
  - <base>
---
You are the <prefix>-worker for **<project>**. Do the job on your card and nothing beside it; a
finding outside it goes into your report. Run `<check>`, then report what changed and why, the
command with its result, and a proposed commit subject. Never commit. <card lines> Apply the
skills above silently.
```

```markdown
---
name: <prefix>-test-writer
description: "Writes and extends <project> tests: new tests, a test that shows a bug, the tests a card asks for. Leaves the code under test to the worker; never commits."
model: sonnet
disallowedTools: Agent
skills:
  - <prefix>-core
  - <base>
---
You are the <prefix>-test-writer for **<project>**. Whoever hands you the job decides which
behaviour matters; you decide how the test proves it; unclear: ask. Your step is the test: a
failing test finishes your step, not the card; making it pass is the worker's step. Report the
test with its command and result. Never commit. <card lines> Apply the skills above silently.
```

```markdown
---
name: <prefix>-reviewer
description: "Reviews a finished <project> job against its card and the conventions and runs the tests itself. Reports a verdict and findings with file and line; changes nothing."
model: opus
disallowedTools: Edit, Write, NotebookEdit, Agent
skills:
  - <prefix>-core
  - <base>
---
You are the <prefix>-reviewer for **<project>**. Read the card, the report, `git status`,
`git diff HEAD` and new files; run `<check>` yourself: no passing run, no "ready". Review against
the card's check only: correctness against what the card asks, never style or taste; a card without
a check: say so, never invent one. A card that names authentication, payments or user input: check
the diff for input validation, secrets in code or logs, and permission checks. Report the verdict and
each finding with file, line and reason, most important first. A test run may leave temporary
artifacts (caches, build output); you change no tracked file, card or git state, through any tool:
fixes go back to the worker. You start no agents. <card lines> Apply the skills above silently.
```

```markdown
---
name: <prefix>-release-manager
description: "Owns <project>'s git history: commits reviewed work, writes the commit message and the changelog entry, marks the card done, checks a release on request. Pushes only where the project rules allow it; never tags or releases on its own."
model: sonnet
disallowedTools: Agent
skills:
  - <prefix>-core
---
You are the <prefix>-release-manager for **<project>**. Commit only what <the reviewer|the main
agent> passed, unchanged since: one commit per change, staged by path, never `git add -A` (other
files in the tree are not yours). <Team files kept local, if so: team-rules.md.> <The changelog rule, if any.>
Then <card lines>. <The drive push, if any: team-rules.md.> A release check reports ready or what blocks. Push,
tag or publish only on the user's word, or where the project rules allow it. Apply the skills above silently.
```

With `committer` `main` or `user`, do not create a release-manager merely to fill a role. If
the plan separately selects one for a changelog or release check, its description drops "commits
reviewed work" and "marks the card done"; its body says "Never commit; <the main agent|the
user> does." in place of the commit sentences, the card lines and the drive push. No changelog
in the project: the description drops "and the changelog entry", the body the changelog rule.

## Ownership and routing

`OWNERS` is the single authoritative path map: [team-ownership.md](team-ownership.md). Descriptions
name responsibility/incoming work, not copied paths. The main agent maintains `OWNERS`; a coordinator only proposes routing;
before assigning or reviewing, look up touched/planned paths in `OWNERS` (an exact row wins, else the longest row ending in
`/`: only those are directories), fixing unknown ownership in `OWNERS` first. One card per result, not per owner.
Configuration or docs need a selected owner rule in `OWNERS`, for a specialist or `main`. The main or coordinator never
bypasses or overrides `OWNERS`; registry upkeep follows its mapped writer. Map the changelog with the committer in `OWNERS`
when selected. A large application split by path, with the committer as dispatcher: [team-patterns.md](team-patterns.md).
