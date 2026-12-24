# Hub mode: the home start

`/agent-setup` typed in the home folder builds a checked team per confirmed area and, where the
plan names one, an admin that steers them ("The admin on top", [kind-admin.md](kind-admin.md)),
after Steps 0 to 3 of SKILL.md, the survey included ("Scan" in
[setup-conversation.md](setup-conversation.md)). In an admin folder: "Again in the admin" first.

## Contents

- When hub mode runs
- Where folders go
- The questions, in order
- The plan
- The build and the hand-over
- An area under an admin
- What is built, what becomes a proposal
- Again in the admin

## When hub mode runs

`ack-repo inspect` printed `home<TAB><dir>` (the home folder itself, in git or not), or this
folder's rules file (`.claude/rules/*.md`, not `.local.*`; committed, or hidden by git's
`info/exclude`) has a rules header holding `shape=hub`: an admin folder. The `team` lines are then
not read as a team, and "An existing team" of team-analysis.md does not apply, except to this
admin's own agents ("Again in the admin"): in the home folder `~/.claude/` is Claude Code's
configuration for every session, its agents the user's own; in an admin folder the team is the
admin. Before the survey's yes nothing of it is read, not even `README*` or `CLAUDE.md`, and
`ack-repo accounts` does not run. `hub` lines in the home folder: ask whether to continue in one of
those admins or build one beside them ([survey-lines.md](survey-lines.md)).

## Where folders go

The one rule wherever the kit creates a folder or a repository, or a step would clone one:

- Agent folders (an admin, a topic team) and project checkouts lie side by side, directly in
  the home folder (`~/<name>`), so that their agents reach each other by a short path. The
  user already keeps projects in one place (`~/dev`, `~/src`, ...): ask, and lean there for
  project checkouts, but recommend that agent folders stay directly in the home folder.
- A folder the user named as the place of a team is a plan line. One you inferred (from the
  survey, a sign) is one yes/no question with your recommendation, never taken unasked.
- On Windows the home folder is the user profile (`%USERPROFILE%\<name>`, in Git Bash
  `~/<name>`), never `Documents`, `Desktop` or another folder a service keeps online: `.git`
  and session files there bring sync conflicts and uploads. A place where `ack-repo inspect`
  (on it, or its parent while it is new) prints `sync<TAB><service>`: say so and propose the
  profile. Short names: a path stops at 260 characters without `LongPathsEnabled`.
- Never one repository inside another, between project and agent repositories: no clone into
  an existing repository, no new one inside one, and the user's repositories are never moved
  under an admin or topic folder. No git submodule to order the user's repositories or
  agents; an outside module a project takes in itself (an engine plugin, a library without a
  package) may be one where that is simplest there, with the user's yes. What already lies
  elsewhere stays where it is. The home folder itself kept in git (dotfiles) is no project
  repository: a new folder there gets `ack-repo init --own`, as before.
- A subfolder only for a group whose repositories are unclear by name (`core`, `api`, ...):
  `~/<group>/<repo>`. Otherwise flat, with a prefix: `git.example.org/acme-ops/admin`
  becomes `~/ao-admin` (the group's initials, or a short name the user picks).

## The questions, in order

After the confirmed picture ("Understand" in setup-conversation.md); what it answered is not
asked again, nor what the survey, the user's words or a preset say ("Presets" in
[team-answer-sheet.md](team-answer-sheet.md): load them now), except a folder as a team's place.

1. Signs the picture did not cover, in one question: "I also see signs of <a> and <b>. Do
   you work on those here?" (in everyday words: "servers you run", "Perl releases"). A sign
   the user does not confirm is no area, only a proposal.
2. Per confirmed area: its folder. One the user named is a plan line; one the survey
   suggested gets the yes/no question of "Where folders go". An area is one folder with one team,
   named by topic and job: `<topic>-developer` for code, `<topic>-admin` for operations (a team
   for that topic; over others only as "The admin on top").
   - The work lives in one folder (a repository, or `~/posts`): after the question of "Where folders
     go", its team is built there as the folder start builds it; nothing moves, a `team` stays.
   - Many repositories under one parent (`~/dev`). The parent is no area: ask which get a
     team now, recommending the ones the user named, else the most recently committed; each
     is built as a project team, a confirmed `family` by [team-family.md](team-family.md).
   - No folder: a concrete aim gets a new folder in the plan ("Where folders go"), else a proposal.
3. Customers, unless already said: "Do you work for customers on this computer? I recommend
   a folder of its own for each, so that a session sees one customer only." `customers` is a
   boundary, not a kind: each customer's folder is an area like any other, its `AREAS` row
   `private` ([kind-admin.md](kind-admin.md)); no folder, board or card holds two customers' work.
4. The admin on top ([kind-admin.md](kind-admin.md)), only with two or more confirmed areas or when
   the user asked for one place for everything, and only while no admin exists; a new admin beside
   others steers the areas confirmed now: one that covers the rest, else a folder the user names.
   - One area clearly covers the rest (a homelab whose repositories serve it): its folder is
     the admin on top, the others its areas, said in the plan.
   - No area does: ask "Shall I add one folder, `~/assistant`, that keeps the list of your teams
     and passes work between them? Today it holds a card for this computer's care; that team you
     build later if you want. It is optional; I recommend <yes where the areas hand each other
     work, else no>." (`assistant` exists and is no admin: another name.)

   One area: nothing above it; its team is built as the folder start builds it (a lab by its card:
   no `shape=hub` and no `AREAS` until a second area joins). One area or a clear admin: only where
   the result is thin, one plan line offers the assistant, beside a clear admin (above it on a yes).

Then, once for all folders and bundled as [talking.md](talking.md) says, where they apply, of
team-analysis.md: the history (each area folder without one), the second copy (each folder
without a `remote` line), "Whose repository", the name in the history. The board is a plan
line with its default (with an admin karr, once ready: two writers on one `BOARD.md` lose rows).

Each confirmed area to build, no other, is read before the plan as the folder start reads it
(`ack-repo inspect DIR`, "Reading the repository", its files after the yes of "What you read" in
setup-conversation.md); its "A family" and "How work is checked" are not asked: what they decide
(the family, the check, a test runner for that project only) is recommended on its plan line.

## The plan

On Windows with an admin, first `ack-machine shortcut --show` (step 2 below). Then one message,
every folder on its own line with what lands in it, then "Shall I build it?"; the user may change or
drop any line; only a yes leads on. Per area: folder, topic, team, check, gate, new repository or
test runner, under an admin its `.local.admin.md`; the admin: folder, team, board, `AREAS`; the
proposals in groups, each with why it is not built; the answers. For a shop:

> Here is my plan. Nothing is written into your home folder itself.
> - `~/dev/harbor-shop`: a team for the shop: `harbor-checkout` changes the code,
>   `harbor-review` checks it and runs the tests (`pytest`). `.local.admin.md` names `~/assistant`.
> - `~/harbor-admin`, new: one agent per server, `harbor-web` and `harbor-db`; each reads
>   the state of its server and changes nothing there without your word. `.local.admin.md` too.
> - `~/assistant`, new, as you wanted: it keeps the list of both teams and passes work between
>   them; a card there holds this computer's care, a team you build later if you want.
> - Not built, kept as cards in `~/assistant`: the 19 other projects; you picked only the shop.
> - Each folder gets `BOARD.md`; karr can come later. All stays here. One commit per folder.

## The build and the hand-over

After the yes, folder by folder: `cd "<folder>"` first (`skilletor … --project` acts on the
working directory), or the folder as argument (`ack-repo inspect DIR`, `ack-team check DIR`).
Nothing is written into the home folder itself.

1. The areas first, each by "After the yes: build order" in [team-analysis.md](team-analysis.md),
   items 1 to 10 (the light form by its section in setup-conversation.md), its hand-over left for
   step 4. A new folder (create it) or `git<TAB>missing` with the history's yes: `ack-repo init
   DIR`. `git<TAB>home`: `ack-repo init --own DIR`; `git<TAB>inside`: the place breaks "Where
   folders go"; stop and choose another with the user. A repository without a `remote` line, new or
   not, gets the second copy chosen ([team-second-copy.md](team-second-copy.md)) before build item
   10 pushes: never a push to a remote nobody made.
2. With an admin ([kind-admin.md](kind-admin.md)): each area's `.claude/rules/.local.admin.md` ("An
   area under an admin"), then the admin's repository and second copy, team, rules, `AREAS` with one
   row per area that now has a team, and its board with the proposal cards; so its check runs once,
   against finished areas. On Windows, each `setup` entry `ack-machine shortcut --show` printed
   before the plan (none is made here) gets a plan line: it opens the admin from now on, so that a
   click leads to "Again in the admin": `ack-machine shortcut --name "<its name>" --dir "<folder>"`,
   `--with <p>` for `claude_with_<p>`.
3. `ack-team check` in the admin only ("Verification" in [team-rules.md](team-rules.md)), until no
   line is `missing`, then build items 9, 10: one commit per folder, if "Whose repository" allows.
4. The hand-over, one message ([using-the-team.md](using-the-team.md)): one line per area (folder,
   team, first cards), the proposals, the "Next steps" that apply. With an admin: its first cards
   and its "With a hub" sentences with the real folder names in place of the fixed start sentence;
   first `/exit`, then `cd "<admin folder>"` and the start command: agents load when a session
   starts. Without one: the fixed start sentence for the first area. On Windows its Start-menu offer
   for each built team ("The Start menu" in using-the-team.md).

## An area under an admin

The relation to the admin is never written into an area's committed files: many area
repositories are shared or public, and the admin is private to this computer.

- Every steered area gets `.claude/rules/.local.admin.md`, kept out of git, holding one line:
  "Work for another area: a card on the admin's board in `<admin folder>`." (as `AREAS` writes
  it: `~/assistant`): one admin per area. One naming another admin is never overwritten: say
  which admin has the area and ask whether it moves here; on a yes its row leaves that admin's
  `AREAS` (a commit there) for this one's, the file is rewritten, `ack-team check` runs in both.
- `git status --short` there must not show it (skilletor's `.claude/.gitignore` ignores it).
  Shown: add `/.claude/rules/.local.admin.md` to the file `git rev-parse --git-path info/exclude`
  names (create it if missing), which changes no committed file; check again.
- No committed file of the area names the admin; its rules header keeps `manager=none`. An existing
  team is not changed: steering it adds its `AREAS` row and this file only. One without a board gets
  one first, as a plan line (team-board.md), or no row: it stays a proposal.
- Its board is its own: the admin writes a card there, files only in a bulk job (kind-admin.md).

## What is built, what becomes a proposal

Built, for an area the user confirmed: software ([team-agents.md](team-agents.md)), a family
([team-family.md](team-family.md)), a folder without code
([team-without-code.md](team-without-code.md)), the light form, the admin. A confirmed topic that
has a card is built from it: its "Structure" gives the agents, its "Rules to carry" and "Gates" the
hazards and gates of the rules file, on the frame of team-without-code.md where the folder holds no
code; what the card leaves open is asked, or left out and named in the plan. A `signal` kind points
at the topic the user confirms ([survey-lines.md](survey-lines.md)).

Only an area with neither a card nor a built kind (`pipeline` today) becomes a proposal that
names what is missing: with an admin a card on its board ("The first cards" in
[kind-admin.md](kind-admin.md)), without one a line in the plan and the hand-over. It is
never built with another kind's rules: servers get no software team's rules.

## Again in the admin

Asked in the admin's folder for a new team or an update, the admin says that the user types
`/agent-setup` there: Claude cannot start it. Then:

1. One question, what to refresh now, before the survey or any check:
   - this admin's own agents (a new system in the lab: a new agent for it, by its topic
     card): `ack-team check` here, then "An existing team" of team-analysis.md;
   - a team in an `AREAS` row: the user types `/agent-setup` in that folder, not here;
   - a new area: steps 2 to 4.
2. A new area: list the open proposal cards (`Todo` in `BOARD.md`, with karr `karr board`);
   the user picks one or names a new one. New projects: the survey after its question ("Scan").
3. Build the chosen one by the three sections from "The questions, in order" on, asking only
   what applies to it, then its `.local.admin.md` and `AREAS` row ("An area under an admin").
4. `ack-team check` in the area and the admin until no line is `missing`; one commit per folder, if
   "Whose repository" allows; the card to `Done` ([team-board.md](team-board.md)); the hand-over.
