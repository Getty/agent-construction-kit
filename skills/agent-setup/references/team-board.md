# The board

Every team has a board: each job that goes to an agent is a card on it, so the user and
the next session can see what is open, who has it and what is done. The default is one
file, `BOARD.md`, which needs nothing installed. karr is the recommendation for more:
several repositories, many agents at once, cards passed between repositories.

## Contents

- The file board: `BOARD.md`
- Card lines for the agent files (file board)
- The board section of the project rules (file board)
- karr: what it needs, setting it up, its skills and rule
- Issue trackers

## The file board

`BOARD.md` in the top folder of the repository, committed with the team, or in no commit where the
team stays out of the history ("Team files kept local" in [team-rules.md](team-rules.md)):

```markdown
# Board

Cards for <project>. Only the main agent and the committer change this file, one at a
time. A card moves by moving its row to another table.

## Todo

| ID | Card | Owner | Notes |
|---|---|---|---|
| c1 | <the first job> | <prefix>-<role> | |

## In progress

| ID | Card | Owner | Notes |
|---|---|---|---|

## Review

| ID | Card | Owner | Notes |
|---|---|---|---|

## Done

| ID | Card | Owner | Notes |
|---|---|---|---|
```

The four headings are fixed (`ack-team check` looks for them). Cards are numbered `c1`,
`c2`, …; a new card takes the highest number plus one, never a used one.

The first cards, on either board: what the analysis found that is work (a gap, a bug, a
missing decision) becomes a `Todo` card, at most five, the most useful first; without
tests, the tests come first. Each is named in the hand-over. A card that needs the user's
input says which, in `Notes` ("needs: your choice of …"; with karr in its `--body`).
Nothing found: `Todo` stays without rows.

How a card moves:

1. The main agent writes the row into `Todo`. In a project with authentication, payments or
   user input, a card that touches them says so; the reviewer checks the diff for it.
2. Handing it out: the row goes to `In progress`. A card is one checkable result; the main
   agent hands out its steps (failing test, fix, check, commit) one at a time, `Owner` is
   the agent of the current step, `Notes` names that step. The hand-over names the result
   and the command that proves it; the paths the agent may change (from `OWNERS`) and what
   it must not touch; where to look and the skills to load; the report's shape (what
   changed, each command with its output, what was not checked). It points to the card,
   plan, ADR or commit by path instead of copying it, and carries no secrets or personal data.
3. The agent reports in that shape. A step that leaves the card unfinished, such as a
   failing test, keeps it in `In progress` and the next step goes to its owner; the
   finished result moves the row to `Review`, the result into `Notes`.
4. Whoever checks before the commit says ready: the reviewer when the plan selected one,
   otherwise the main agent. The committer commits exactly the checked state and moves
   the row to `Done`, the commit hash into `Notes`; that edit of `BOARD.md` goes into the
   next commit, never amended into this one (team files kept local: into none). A change
   after the check needs a new check.
   Changes needed: back to `In progress`, the finding in `Notes`. A card goes back from
   `Review` to `In progress` at most twice; the third time the main agent asks the user.

Only the main agent and the committer write the file, one at a time, since two writers
at once lose rows; with `committer` `user`, the main agent moves the row to `Done` after
the user's commit. Workers never edit it: they report their state. A finding outside a
card goes into the report; the main agent makes a card of it.

## Card lines for the agent files

The `<card lines>` of the templates in [team-agents.md](team-agents.md), file board (the release-manager's
change with "Team files kept local" in [team-rules.md](team-rules.md)):

| Role | Card lines |
|---|---|
| worker, test-writer, doc-writer, adr-auditor | "Your card is the one you were handed, in `BOARD.md`. Never edit that file: your report carries the state, the main agent moves the card." |
| reviewer | "Your verdict, naming the files and the check you ran, goes into your report; the main agent moves the card." |
| release-manager | "move the card's row from `Review` to `Done` in `BOARD.md`, the commit hash in `Notes`; that edit goes into your next commit, never `git commit --amend`" |
| scout, researcher | none |

## The board section of the project rules

Into the section `## Board` of [team-rules.md](team-rules.md)'s template, file board (its "goes into the
next commit" changes with "Team files kept local" there):

```markdown
`BOARD.md` holds the cards (`c1`, `c2`, …); a card moves by moving its row. Only the main
agent and <the committer> write it, one at a time, since two writers lose rows; workers
report their state. A card is one checkable result: the main agent hands out its steps
(failing test, fix, check, commit) one at a time, each to the owner of its paths, and
names the current step in Notes. A hand-over names the result and its check command, the
paths the agent may change and what not to touch, where to look and the skills to load, and
the report (what changed, each command with its output, what was not checked); it points
to files by path and carries no secrets or personal data. A card goes back from review at
most twice; the third time, ask the user. A card is done only after its commit, its hash
in Notes; that edit goes into the next commit, never amended. Write ids as `c12`, never
`#12`: hosting services link that to their issue 12.
```

## karr

karr keeps the board inside git (`refs/karr/*`) instead of a file, lets many agents
claim cards at once, and passes cards between repositories. Source:
https://github.com/Getty/karr. With a remote `origin`, each change to the board is pulled
from and sent to it, with the e-mail of whoever made it: anyone who can read that copy can
read the cards. Without `origin` the board stays in this repository and karr sends nothing.
The board question says so ([team-analysis.md](team-analysis.md)); choosing karr is the
user's word for those board pushes.

### What it needs

A ready program exists only for Linux; elsewhere karr needs Perl, so the analysis asks
about karr only when it is ready ("karr can come later"). How to install it on each system:
[more/karr-install.md](more/karr-install.md). `ack-doctor` shows `tool:karr` `ok` once
`karr` is on the `PATH`.

### Setting it up

After `dir<TAB>missing`, this session's `PATH` still lacks that folder (path-fix holds for
new terminals): call karr by its full path, `<dir>/karr`, as `ack-wrappers dir` printed
`<dir>`. In the top folder of the repository, after the user's yes:

1. `karr init --name "<project>"` creates the board. It adds `tasks/` and `config.yml` to
   `.gitignore`, which would hide every such folder and file in the project: change the
   two lines to `/tasks/` and `/config.yml`, then check `git status --short`.
2. Per first card (as above): `karr create "<card>" --priority high` (or without
   `--priority`). A new card waits in the backlog: `karr move <id> todo` makes it ready.
3. `karr board` shows it; show the user.

No `BOARD.md` then: one board, not two.

### Its skills and its rule

`sources` gains `karr=Getty/karr`: `skilletor add Getty/karr --project` (source name
`karr`), then `skilletor install kanban-issues-karr-ticket@karr kanban-issues-karr-coordination@karr --project`.

| Skill | Covers | Into `skills:` of |
|---|---|---|
| `kanban-issues-karr-ticket` | working one handed-over card: read, note, block, hand on | worker, test-writer, reviewer, release-manager, doc-writer, adr-auditor |
| `kanban-issues-karr-coordination` | reading the board, creating and claiming cards, cards between repositories | coordinator; the main agent loads it itself |

The rule `board-karr`, only with karr: `skilletor install board-karr@getty --project`,
unless a bundle brought it (`.claude/rules/.local.board-karr.md` exists). It tells the
main agent to make board changes one after another and not to poll the board, and to
write a card id in text as karr does: `k12`, never `#12`.

Card lines with karr:

| Role | Card lines |
|---|---|
| worker, test-writer, doc-writer, adr-auditor | "Work the karr card you were handed: note progress on it, block it with a reason when stuck, hand it to `review` when the card's result is complete, not after a step that leaves it unfinished (a failing test). Never `done`, never create cards." |
| reviewer | "Your verdict, naming the files and the check you ran, goes into your report; the main agent notes it on the card. Never write to the board." |
| release-manager | "move the card to `done` with a note naming the commit hash" |
| scout, researcher | none |

The board section of the project rules, with karr:

```markdown
The board is karr (`karr board`); a card id in text is `k12`, as karr writes it. Only
the main agent creates and hands out cards; <the committer> moves a card to done after
its commit. A card is one checkable result: the main agent hands out its steps (failing
test, fix, check, commit) one at a time, each to the owner of its paths, and notes the
current step on the card. A hand-over names the result and its check command, the paths
the agent may change and what not to touch, where to look and the skills to load, and the
report (what changed, each command with its output, what was not checked); it points to
files by path and carries no secrets or personal data. A card goes back from review at
most twice; the third time, ask the user. karr sends each board change to `origin`;
allowed when karr was chosen.
```

Without a remote `origin`, the last sentence reads: "The board stays in this repository;
karr sends it nowhere."

## Issue trackers

An issue tracker (GitHub issues, GitLab, Jira) as the team's board comes with a later
version of the kit. Until then the board is the file or karr, and the user brings single
issues in as cards: anyone can write into a public tracker, and a model cannot reliably
tell a submitted text from an order.
