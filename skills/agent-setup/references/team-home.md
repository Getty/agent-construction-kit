# Hub mode: the home start

`/agent-setup` typed in the home folder, or in an admin folder, builds a checked team in
each area the user confirms and, for two or more areas or on request, one folder that steers
them, the admin ([kind-admin.md](kind-admin.md)). Steps 0 to 3 of SKILL.md run as
everywhere: this file gives the survey for the scan and, after the confirmed picture, the
questions, the plan and the build in place of Steps 4 to 6.

## Contents

- When hub mode runs
- The survey
- The questions, in order
- The plan
- The build and the hand-over
- An area under an admin
- What is built, what becomes a proposal
- A team added later

## When hub mode runs

`ack-repo inspect` printed `home<TAB><dir>` (the home folder itself, in git or not), or this
folder's committed rules file (`.claude/rules/*.md`, not `.local.*`) has a rules header
holding `shape=hub`: an admin folder ("A team added later"). The `team` lines are then not
read as a team, and "An existing team" of team-analysis.md does not apply: in the home
folder `~/.claude/` is Claude Code's configuration for every session, its agents the user's
own; in an admin folder the team is the admin. Before the survey's yes nothing of the home
folder is read, not even `README*` or `CLAUDE.md` ("Then read, without asking" of
team-analysis.md does not apply), and no `account` lines are looked for.

## The survey

Ask once, in these words: "May I look at the folder names in your home folder? I read names,
whether files exist and the date of each repository's last commit, never what is inside a
file." No: questions only; the user names the folders, the platform is the one your system
prompt names. Yes: `ack-survey "<dir>"` with the `<dir>` of the `home` line; it only reads,
offline; exit 2 comes with two lines on stderr: say what they say. Its lines (those of its
signals section: "Scan" in [setup-conversation.md](setup-conversation.md)):

- `platform<TAB>linux|macos|windows`: this system.
- `hub<TAB><dir>`: an admin is there (a repository with an `AREAS` file). In the home folder
  no second one is built: say so and stop; the user types `/exit`, starts Claude there
  (`cd "<dir>"`, then `claude`) and types `/agent-setup`. In an admin folder the line is its
  own.
- `project<TAB><dir><TAB><date>|none<TAB>team|none`: a repository one or two levels down,
  the date of its last commit (`none`: no commit, or not asked), `team` when it has an agent
  file in `.claude/agents/`. Newest first.
- `family<TAB><prefix><TAB><n>`: `<n>` projects whose names start with the word `<prefix>`,
  a family to offer as `sibling` lines are ([team-analysis.md](team-analysis.md)).
- `signal<TAB><kind><TAB><evidence>`: a sign of an area, by names only, `<evidence>` the
  names found. `operations` (`.kube`, `.docker`, `.ssh/config`, `.ansible`): servers,
  containers, a network or a lab; `fleet` (evidence `perl: `, `python: ` or `node: `):
  packages released in that language; `content` (`posts`, `drafts`): writing to publish;
  `pipeline` (`inbox`, `drop`, `incoming`): material that comes in to be processed;
  `machine` (`windows`): on Windows the computer itself needs care.
- `partial<TAB><seconds>`: the look stopped at its time bound; projects not asked yet show
  `none` as their date. Say that the look stopped early.

The mirror of the understanding starts from one sentence on what it saw, as: "I see 23
projects, 4 of them with a team, and signs of servers you run and of Perl releases."

## The questions, in order

After the confirmed picture ("Understand" in setup-conversation.md); what it answered is not
asked again, nor what the survey, the user's words or a preset say ("Presets" in
[team-answer-sheet.md](team-answer-sheet.md): load them now).

1. Signs the picture did not cover, in one question: "I also see signs of <a> and <b>. Do
   you work on those here?" (in everyday words: "servers you run", "Perl releases"). A sign
   the user does not confirm is no area, only a proposal.
2. Per confirmed area, only where still open: its folder. An area is one folder with one
   team, named by topic and job: `<topic>-developer` for code, `<topic>-admin` for
   operations (a team for that topic, no admin over others); the user may pick another name.
   - The work lives in one folder (a repository, or `~/Documents/posts`): its team is built
     there, as the folder start builds it. Nothing moves; a `team` it has stays.
   - Many repositories under one parent (`~/dev`). The parent is no area: ask which get a
     team now, recommending the ones the user named, else the most recently committed; each
     is built as a project team, a confirmed `family` by [team-family.md](team-family.md).
   - No folder yet, but a concrete aim: a new folder, named in the plan; no aim: a proposal.
3. Customers, unless already said: "Do you work for customers on this computer? I recommend
   a folder of its own for each, so that a session sees one customer only." `customers` is a
   boundary, not a kind: each customer's folder is an area like any other, and no folder,
   board or card holds two customers' work.
4. The admin, only with two or more confirmed areas or when the user asked for one place for
   everything: "Shall I add one folder, `~/admin`, that keeps the list of your teams, passes
   work between them and looks after this computer? I recommend <yes where the areas hand
   each other work, else no>." (`admin` exists and is no admin: another name.) One area: no
   admin; its team is built as the folder start builds it.

Then, once for all folders, only where they apply, questions 1, 2, 4 and 6 of
team-analysis.md: the history (for every area folder without one), the second copy (for
every folder without a `remote` line), the name in the history, the board (with an admin
recommend karr when it is ready: the admin writes onto other boards, two writers on one
`BOARD.md` lose rows). Past seven questions: no board question; the plan says "karr can come
later".

Each confirmed area to build, and only a confirmed one, is read before the plan as the
folder start reads it (`ack-repo inspect DIR`, "Reading the repository"). Its questions 3
and 5 are not asked: what they decide (the family, the check, a test runner for that project
only) is your recommendation on its plan line, covered by the plan's yes.

## The plan

One message, every folder on its own line with what lands in it, then "Shall I build it?";
the user may take out or change any line; only a yes leads on. It names each area (folder,
kind or topic, team, check, gate, a new repository or test runner where they apply), the
admin if one is built (folder, repository, team, board, `AREAS` with one row per area with a
team), the proposals in groups, never every project, the answers for all folders, and one
commit per folder. For a user with the web shop `harbor` and its servers:

> Here is my plan. Nothing is written into your home folder itself.
> - `~/dev/harbor-shop`: a team for the shop: `harbor-checkout` changes the code,
>   `harbor-review` checks it and runs the tests (`pytest`).
> - `~/harbor-admin`, new: one agent, `harbor-servers`, reads the state of the shop's two
>   servers and changes nothing there without your word.
> - `~/admin`, new: it keeps the list of both teams, passes work between them and looks
>   after this computer; a read-only helper, `admin-scout`, reports what is open in them.
> - Not built, kept as cards in `~/admin`: the 19 other projects without a team.
> - Each folder gets the file `BOARD.md`; karr can come later. Everything stays on this
>   computer, as you chose. One commit per folder.

## The build and the hand-over

After the yes, one folder after another, each command with that folder as its working
directory (`cd "<folder>"` first) or directory argument (`ack-repo inspect DIR`,
`ack-team check DIR`); `skilletor … --project` acts on the working directory. Nothing is
written into the home folder itself.

1. The areas first, each by "After the yes: build order" in
   [team-analysis.md](team-analysis.md), items 1 to 10 (the light form by its section in
   setup-conversation.md), its hand-over left for step 4. A new folder: create it, then
   `ack-repo init DIR`; it prints `git<TAB>inside` or `git<TAB>home` when the folder lies in
   another repository: then `ack-repo init --own DIR`. Each repository the build creates
   gets the second copy the user chose ([team-second-copy.md](team-second-copy.md)) before
   build item 10 pushes: never a push to a remote nobody made.
2. With an admin ([kind-admin.md](kind-admin.md)): each area's
   `.claude/rules/.local.admin.md` ("An area under an admin"), then the admin's repository
   and second copy, team, rules, `AREAS` with one row per area that now has a team, and its
   board with the proposal cards; so its check runs once, against finished areas.
3. `ack-team check` in the admin, without one in each area ("Verification" in
   [team-rules.md](team-rules.md)), until no line is `missing`, then build items 9 and 10:
   one commit per folder in all.
4. The hand-over, one message ([using-the-team.md](using-the-team.md)): one line per area
   (folder, team, first cards), the proposals, the "Next steps" that apply. With an admin:
   its first cards and its "With a hub" sentences with the real folder names in place of the
   fixed start sentence; first `/exit`, then `cd "<admin folder>"` and `claude`: agents load
   when a session starts. Without one: the fixed start sentence for the first area.

## An area under an admin

The relation to the admin is never written into an area's committed files: many area
repositories are shared or public, and the admin is private to this computer.

- Every steered area gets `.claude/rules/.local.admin.md`, kept out of git, holding one
  line: "Work for another area: a card on the admin's board in `<admin folder>`."
  (`<admin folder>` as `AREAS` writes folders: `~/admin`).
- Then `git status --short` there must not show it; skilletor's `.claude/.gitignore`
  (`rules/**/.local.*`) ignores it in every team set up with skilletor. Shown: add the line
  `/.claude/rules/.local.admin.md` to the file `git rev-parse --git-path info/exclude` names
  there (create it if missing), which changes no committed file; check again.
- No committed file of the area names the admin; its rules header keeps `manager=none`. An
  existing team is not changed: steering it adds its `AREAS` row and this file only.
- Its board stays its own; the admin writes cards there by way 1 of kind-admin.md.

## What is built, what becomes a proposal

Built, for an area the user confirmed: software ([team-agents.md](team-agents.md)), a family
([team-family.md](team-family.md)), a folder without code
([team-without-code.md](team-without-code.md)), the light form, the admin. A confirmed topic
that has a card is built from it: its "Structure" gives the agents, its "Rules to carry" and
"Gates" the hazards and gates of the rules file, on the frame of team-without-code.md where
the folder holds no code; what the card leaves open is asked, or left out and named in the
plan. The survey's kinds point at topics the user confirms: `operations` at home network and
servers, `content` at social media or documents, `machine` at everyday Windows problems,
`fleet` at software development (release work across packages; each package's repository is
a team of its own, never one team over all).

Only an area with neither a card nor a built kind (`pipeline` today) becomes a proposal that
names what is missing: with an admin a card on its board ("The first cards" in
[kind-admin.md](kind-admin.md)), without one a line in the plan and the hand-over. It is
never built with another kind's rules: servers get no software team's rules.

## A team added later

With an admin the user starts Claude in its folder from then on. Asked there for a new team,
the admin says that the user types `/agent-setup` there: Claude cannot start it. Then:

1. `ack-team check` there; say what the admin has and what is missing.
2. List the open proposal cards (`Todo` in `BOARD.md`, with karr `karr board`); the user
   picks one or names a new area. New projects: the question of "The survey", then that
   survey.
3. Build the chosen one by the three sections from "The questions, in order" on, asking only
   what applies to it, then its `.claude/rules/.local.admin.md` and its `AREAS` row.
4. `ack-team check` in the area and the admin until no line is `missing`; one commit per
   folder, the card to `Done` ([team-board.md](team-board.md)); then the hand-over.
