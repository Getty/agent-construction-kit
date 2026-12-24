# A family of repositories

A family is several repositories around a common core (`harbor-core`, `harbor-web`,
`harbor-cli`): each keeps its own team in its own folder, side by side, never one inside
another ("Where folders go" in [team-home.md](team-home.md)), and work that crosses from one
to another goes as a card to the repository that owns it, never as an edit there. The family's name is the
common start of the names (`harbor`); each repository keeps its own `prefix` for its
agents. `shape` is `family`; karr is the recommended board when it is ready on this
machine ([team-board.md](team-board.md)).

## Contents

- The core repository as a skilletor source
- The skill `<family>-coordination`
- The agent `<family>-coordinator`
- Build order for a family
- Cards between repositories

## The core repository as a source

The core holds what every member needs, in its own `.claude/skills/`: the skill
`<family>-coordination`, and, if the members share conventions, a skill
`<family>-conventions`. The other repositories install them from the core through
skilletor, which reads a repository's own `.claude/skills/` like a published source:

- During the build the core's new skills exist only on this computer (nothing is pushed
  before the user's yes), so each member takes the core from its folder first:
  `.claude/skilletor.local.json` (not committed), `"sources"` with
  `"<family>": { "local": "<core folder>" }` and an `install` entry for
  `<family>-coordination@<family>` (and `<family>-conventions` if it exists), then
  `skilletor sync`.
- Only once the user allowed the core's upload and it is pushed: `skilletor add <family>
  <core address> --project`, with the `<url>` of the `remote` line for `origin` that
  `ack-repo inspect <core folder>` prints, credentials already stripped
  (`https://github.com/acme/harbor-core.git`), the source other machines use; every member
  then runs `skilletor install <family>-coordination@<family> --project`, the same for
  `<family>-conventions`, and drops its local entries. A fresh clone on another machine asks
  once: `skilletor trust <family>`.

A core without a hosted remote (no `remote` line, or only one of kind `disk`: a copy on a
drive) has no address another machine could use: the local source stays.

## The skill `<family>-coordination`

`.claude/skills/<family>-coordination/SKILL.md` in the core, committed:

```markdown
---
name: <family>-coordination
description: Use when work in one <family> repository touches another one: which repository owns what, the order of changes, how a card goes to another repository.
---

# <family>: who owns what

| Repository | Owns | Agents |
|---|---|---|
| `<family>-core` | <the shared code, in one line> | `<prefix>-worker`, … |
| `<family>-web` | <what it owns> | `<prefix>-worker`, … |

## Order of changes

A change in `<family>-core` comes first and is committed before the repositories that
use it change; <and released first, if they install it from a package registry>.

## A card for another repository

Never edit another repository's files for its work. Write a card for it: <with karr,
on that repository's board (skill `kanban-issues-karr-coordination`); with the file
board, a row under `Todo` in its `BOARD.md`, `from <repository> c<N>` in Notes>.
```

Fill the table from the `sibling` lines and from what each repository says of itself.

## The agent `<family>-coordinator`

When the accepted family plan selects actual cross-repository card routing, this read-only
capability exists only in the core repository. It proposes where a card belongs; the main agent
moves or writes the card and makes every `OWNERS` change.

```markdown
---
name: <family>-coordinator
description: "Family <family> only: reads the board and reports which repository owns each card. Changes nothing: no file, no card, no git state."
model: sonnet
disallowedTools: Edit, Write, NotebookEdit
skills:
  - <family>-coordination
  - kanban-issues-karr-coordination
---
You are the <family>-coordinator for **the <family> family**. Read the board; for each
card decide which repository owns it, by the skill `<family>-coordination`, and report
"card, repository, reason" for each one that belongs elsewhere: the main agent passes it on.
Read-only holds for every tool, shell and MCP included: you change no file, card, board
or git state in any repository. Apply the skills above silently.
```

With the file board, drop `kanban-issues-karr-coordination` from the list.

## Build order for a family

1. For every selected family, build the shared knowledge skill `<family>-coordination` in the
   core, then build its project team as [team-analysis.md](team-analysis.md), "After the yes",
   says; commit.
2. Select the dedicated `<family>-coordinator` only when actual cross-repository card routing
   needs it; the knowledge skill remains available either way.
3. Then each other repository, one after another: its own analysis questions only where
   it differs ("Whose repository" in [team-analysis.md](team-analysis.md) for each one),
   `skilletor add` and `skilletor install` as above, its own team; commit.
4. `ack-team check` in each repository ("Verification" in [team-rules.md](team-rules.md)).

The project rules of every member carry one line in `## Lanes`: "Work owned by another
`<family>` repository: a card for it, by skill `<family>-coordination`."

## Cards between repositories

With karr, a card goes to the other repository's board and keeps its own id there;
karr was made for this. With the file board, the main agent appends a row under `Todo` in
the other repository's `BOARD.md` (`from harbor-web c4` in Notes) and tells the user; that
repository's committer commits it with its next commit. Two sessions writing one
`BOARD.md` at the same time lose rows: that is why karr is the recommendation for a family.
