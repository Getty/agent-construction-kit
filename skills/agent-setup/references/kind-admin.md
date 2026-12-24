# The admin

The admin is the team hub mode builds last, and only when the plan names one
([team-home.md](team-home.md), "The admin on top"): a folder steering its areas' teams, each in its
own folder; by default admins stand side by side as equals, an area has exactly one. It follows the
build order of [team-analysis.md](team-analysis.md), with this file's parts in place of a project's.

## Contents

- The folder and its job
- The rules header, the rules and `CLAUDE.md`
- `AREAS`
- The first cards
- The skill `<prefix>-hub`
- The agents
- Handing work to an area
- The check

## The folder and its job

A clear admin is enough; the assistant is only a proposal:

- **A clear admin**: one area covers what the user does here (a homelab whose repositories serve
  it). That area's folder is the admin (`~/<lab>-admin`); its own job is its field, with an agent
  per system ([topics/homelab.md](topics/homelab.md)); the field's repositories are its areas.
- **The assistant**, only where no area is that clear admin or the result is thin, and only offered:
  `~/assistant`. Today it has a card for this computer's care, on every platform (updates, backup
  and disk encryption, disk space, toolchains, Claude Code and its plugins, `ack-doctor`); that care
  is a team the user builds later if they want, as an area (on Windows the team of its topic card, a
  helper per problem). Both only on the user's yes to that proposal: then side by side as equal
  admins, this computer's card the assistant's. The clear admin as an `AREAS` row of the assistant
  (kind `admin`) is the one exception, only on the user's own yes to that, never the default.

Either folder lies as "Where folders go" in team-home.md says, with its own repository. Its prefix
is its name; a clear admin's prefix is its field's name (`<lab>` for `~/<lab>-admin`), like its
agents (`<lab>-proxmox`, `<lab>-scout`). Read first; a change to a system only on the user's yes.
- It holds no other area's work: no area's files, code or notes live here. It reaches an
  area only by the four ways below and never spawns an area's agents: they start only in
  a session in their own folder, with that folder's rules and skills.
- It never edits, commits or pushes in an area's folder, so that the area's team and its `OWNERS`
  decide there: it writes there only a card (way 1), or edits and commits in a bulk job (way 4).
- Its cards carry no customer data: "work on X" and the folder; details stay on the area's board.

## The rules header, the rules and `CLAUDE.md`

The rules file follows [team-rules.md](team-rules.md). Its first line, with `board=file`
here (`board=karr` with karr; `board` and `outside_input` are answered as for any team), is:
```markdown
<!-- ack: shape=hub manager=none board=file committer=main outside_input=on headless=off settings_guard=none -->
```
- `shape=hub`: `/agent-setup` here is hub mode, and `ack-team check` here checks `AREAS`.
- `manager=none`: nothing steers it; `committer=main`: the main agent commits, no release manager.
- `headless=off`; `headless=on` only when the plan names way 3 below: then build item 4
  installs `claude-headless` and `model-routing`, and the rules carry their line.

Filled for the admin: `## Lanes` has the scout's row (a clear admin: its field's agents too).
`## What the main agent does itself`: answers, `AREAS`, the board and the cards it hands to areas.
`## Check and commits`: `ack-team check` is the check, since it holds each `AREAS` row to a finished
team. `## Hazards` gains "Never edit or commit in an area's folder, except in a bulk job (edits and
local commits): its team and `OWNERS` decide there. Push, tag and release need their own yes."
`OWNERS` ([team-ownership.md](team-ownership.md)) maps `AREAS`, `BOARD.md`, `CLAUDE.md`, `OWNERS`,
`.ack.md`, `.gitignore` and `.claude/` to `main`, a clear admin's field files to their agents.

`CLAUDE.md` gets team-rules.md's section and one line: "This folder <its own job> and steers
the folders in `AREAS`; work for an area goes there as a card (skill `<prefix>-hub`)."

## `AREAS`

At the admin's top, a table in the style of `OWNERS`: one `<folder><TAB><kind><TAB><board>`
row per steered folder, one tab between the fields; blank and `#` lines are skipped.

- `<folder>`: absolute, or `~/…` for a folder below the home folder (the kit writes `~/…`).
- `<kind>`: one lowercase word; this version writes `software`, `family`, `no-code` (a folder
  without code) or `admin` (a clear admin under the assistant, the exception on the user's yes). An
  existing team gets the kind its rules header or files show.
- `<board>`: `file` or `karr`, the area's own board.
- `private`, an optional fourth field: set it for customer, client, patient or staff data, or when
  the user asks, and say why; the admin then reads only counts and dates there (the scout), and in a
  bulk job under the user's yes the team's own files too.

```text
# folder	kind	board	[private]
~/dev/harbor-shop	software	file
~/clients/mueller	no-code	file	private
```

A row exists only for a folder that has a team: one the home start built, or an existing team the
user chose to steer. Proposals are cards, never rows. `AREAS` is the single table of who is steered:
the skill `<prefix>-hub` and `CLAUDE.md` point to it, never copy it. A team added later gets its row
when it is built ("Again in the admin" in team-home.md).

## The first cards

The admin's board ([team-board.md](team-board.md)) starts with the proposals of the plan;
for an admin they replace the "at most five" first cards of team-board.md. Each is a `Todo`
card with owner `main`, in everyday words, what is missing and the folder in `Notes`:

- one card for this computer, on every platform (its care, as above). On Windows that card is
  the topic [topics/windows-daily.md](topics/windows-daily.md), `signal<TAB>machine<TAB>windows`
  the hint: name the problems seen there (PATH, WSL, Git for Windows) on it, each one a helper;
- one per sign the user did not confirm, per area that could not be built, and per lead
  over several projects on one topic (folder suggestion `~/<topic>-admin`);
- one per family (a `family` line) that was not built;
- one per teamless project for the five most recently committed (`project` lines ending
  in `none`, in their order) that the user did not pick;
- one card for all other teamless projects, and one for the existing teams the user did not
  choose, each with its count and that `ack-survey` lists them again.

File board, for example:

```markdown
| c1 | This computer: updates, programs, disk space, backup | main | read first |
| c2 | Material that comes in: no team for it yet | main | folder `~/inbox` |
```

## The skill `<prefix>-hub`

`.claude/skills/<prefix>-hub/SKILL.md` in the admin, committed: the admin's project skill,
in place of `<prefix>-core` (its facts are the areas, not code).

```markdown
---
name: <prefix>-hub
description: Use when work in the admin concerns this computer or an area: which folder owns it, how work goes there, what the admin does itself.
---

# <prefix>: the admin

This folder <its own job: this computer (<the platform>), or its field's systems> and steers the
folders `AREAS` lists, one row each: folder, kind, board. Read it, never copy it.

## Handing work to an area

Never edit, commit or push in an area's folder, nor start its agents here: its team, rules and
`OWNERS` decide there; a bulk job allows edits and local commits. <The four ways of "Handing work to
an area" in kind-admin.md, one line each, with this admin's board and folder; then "A bulk job" from
more/admin-bulk-job.md.>

## Gates

- Each area's own rules hold its gate: what may be pushed, released or posted there.
- Nothing leaves this computer without the user's word (`publish-gate`).
- Cards carry no customer data: "work on X" and the folder.
```

## The agents

Derived like any team's ([team-agents.md](team-agents.md)): at least a read-only scout; a
clear admin also its field's agents, by its topic card, with `<prefix>-hub` as their project
skill. No agent edits an area's repository. Committer: the main agent. With karr,
`kanban-issues-karr-coordination` joins `skills:` ([team-board.md](team-board.md)).

```markdown
---
name: <prefix>-scout
description: "Reads AREAS and each steered area's board and last commits (a private area only counted), and reports their state, with folder and file. Changes nothing."
model: haiku
disallowedTools: Edit, Write, NotebookEdit, Agent
skills:
  - <prefix>-hub
---
You are the <prefix>-scout for **<prefix>, the admin**. For each `AREAS` row read, in its
folder, the board (`BOARD.md`, with karr `karr board --done`) and `git log -3 --oneline`; for a
`private` row only the counts per column and `git log -1 --format=%cs`, the board piped into
`awk '/^## /{s=$0} /^([|] c[0-9]|- [0-9])/{n[s]++} END{for (k in n) print k, n[k]}'`: no titles,
subjects or files, unless your task brings the user's yes to that area in this conversation.
Report per area what is open, in progress and done, and what you could not read. Change nothing,
here or in an area, through any tool, shell and MCP included. Apply the skills above silently.
```

## Handing work to an area

1. **A card**, always possible: with karr on the area's board (`kanban-issues-karr-coordination`),
   else a `Todo` row in its `BOARD.md`, committed with the area's next commit (in none with "Team
   files kept local", [team-rules.md](team-rules.md)). It names no admin; the admin's card notes
   `handed to <folder> c<M>`. The user starts there: `/exit`, `cd "<folder>"`, the start command.
2. **A card and a running session.** Only when this session has Claude Code's own tools for local
   sessions (list them, send one a message); the kit installs none. If one runs in that folder:
   send it the card, wait for its report, then check the area's board and commit. Else way 1.
3. **A headless run** in the area's folder through the skill `claude-headless`, only after the
   user's yes for this run, naming the folder, the permission mode and that the run costs. It is its
   own session, in the mode named in the yes (not the admin's), on its own quota, with the area's
   team; the admin reads the result from the area's board and commit: the run's report is its own
   account, not the check.
4. **The bulk job** ([more/admin-bulk-job.md](more/admin-bulk-job.md)): the same change in several
   areas under one yes for its scope, the one exception to the folder rule; never a push or tag.

Work between two areas goes the same way, as a card the admin hands over: no direct route.

## The check

`ack-team check` in the admin's folder ([more/team-check.md](more/team-check.md), its `areas` row):
the usual lines and one line per `AREAS` row. `areas<TAB>ok<TAB><folder>`: the folder exists, is the
top of a repository, has an agent file and the board its row names.
`areas<TAB>missing<TAB><folder>`: its text says which fails; build or finish that area's team, or
correct the row. `areas<TAB>missing<TAB>AREAS`: the table is missing or wrong, as its text says.
`areas<TAB>warn<TAB>AREAS`: no row yet, only its `#` line: an assistant beside a clear admin steers
nothing yet. `areas<TAB>warn<TAB><folder>`: its `.local.admin.md` names another admin whose `AREAS`
lists it too: ask which one keeps it. Run it after the areas are built, until no line is `missing`.
