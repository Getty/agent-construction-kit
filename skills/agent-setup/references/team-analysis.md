# Analysis, questions and plan

Read first, then ask only what the repository, `ack-doctor`, the understanding or a preset cannot tell (SKILL.md counts
the questions), and explain a word like "worker" in half a sentence the first time. The decisions and their keys:
[team-answer-sheet.md](team-answer-sheet.md).

## Contents

- Reading the repository: `ack-repo inspect`
- An existing team
- From one sentence to a structure
- The questions, in order
- The plan
- After the yes: build order

## Reading the repository

Run `ack-repo inspect` in the project folder; it only reads, offline. One fact per line:

- `git<TAB>ok<TAB><dir>`: the top of a repository. `git<TAB>missing<TAB><dir>`: none yet, or a bare one (no work files).
- `git<TAB>inside<TAB><top>`: the folder lies inside the repository `<top>`. First ask as "A folder inside a
  repository" in [repository-talk.md](repository-talk.md) says: the team for `<top>` or this folder alone (question 1).
  `git<TAB>home<TAB><top>`: the user's home folder, kept in git; never build in it: question 1, or Step 2 of SKILL.md
  when `<top>` is this folder (hub mode). Neither prints `commits`, `branch`, `dirty` or `remote`; any other line is
  this folder's. `home<TAB><dir>`: the home folder itself, in git or not; no line follows: hub mode, Step 2 of SKILL.md.
- `git<TAB>refused<TAB><dir><TAB><reason>`: git refuses `<dir>/.git` (dubious ownership, broken). Tell the user and stop
  until it is fixed, by them: nothing is built or initialised there; never change their global git config.
- `branch<TAB><name>`: `detached` means no branch is checked out; ask which branch the team commits to. `dirty<TAB><n>`:
  files changed or untracked now (not local edits in a submodule); keep the list `git status --short -uall` prints (each
  time with `-- . ':!<folder>'` per closed folder, so no name below one is listed): they stay the user's (build item 9),
  named in the plan. `commits<TAB>0` (normal when new): every file is the user's, for a first commit.
- `remote<TAB><name><TAB><kind><TAB><url><TAB><owner>`: where copies of the history go; `<kind>` is `github`, `codeberg`, `gitlab`,
  `forge` (a self-hosted server), `disk` or `other`; `<owner>` is whom the URL names, `-` for nobody ("Whose repository" below).
- `signal<TAB><kind><TAB><file>`: how it is built; that file has the build, test and release commands. None: question 5.
- `tests<TAB><dir><TAB><n><TAB>nested`: tests in subfolders (not helpers like `fixtures/`), which many runners skip:
  check that the test command reaches them. `flat`: one folder.
- `team<TAB>agents<TAB><n>`, `team<TAB>rules<TAB><n>`, `team<TAB>skills<TAB><n>`: team parts. `team<TAB>board<TAB>karr`,
  `file` or `none`: the board that exists; keep it. `team<TAB>skilletor<TAB>yes`: a skilletor config; read
  `.claude/skilletor.json` for sources, skills and bundles; load an installed skill with the Skill tool to read it.
  An agent names one only for a named gap, usually none to two per agent ("Search and rate" in [skill-search.md](skill-search.md)).
- `sync<TAB><service>`: a folder that `onedrive`, `icloud` or `dropbox` keeps in step online: no history (question 1).
- `sibling<TAB><dir>`: a neighbour repository, same name start; at most ten, then `sibling-more<TAB><n>`: `<n>` more.
  `prefix<TAB><name>`: from the folder name; a name in the project's manifest wins (`prefix` in [team-answer-sheet.md](team-answer-sheet.md)).

After the yes of "What you read" in [setup-conversation.md](setup-conversation.md), a folder with code is read as [repository-talk.md](repository-talk.md) lists, at once after that yes.
A folder without code: only after the yes that names the kind of files; a folder the user closed, never. `ack-repo evidence [--skip <path>]... [<dir>]`, too, runs only after the yes of "What you read": it reads a few fixed files and asks git, never runs project code.
Its status `declared`: written in a file, not run or checked; `observed`: seen; `unknown`: not found where it looked, or it could not look. `skipped<TAB><path><TAB><reason>` and `partial<TAB><file><TAB><n>` (`<n>` more lines left out) mean not examined, never absent.
`check<TAB>declared<TAB><file>:<line><TAB><command>` a test or check, `run<TAB>declared<TAB><file>:<line><TAB><command>` a CI step, `ci<TAB>declared<TAB><file>:<line><TAB><key>=<value>` a platform or version, never one that ran, `prefix<TAB>declared<TAB><file>:<line><TAB><name>` per manifest;
`identity<TAB>observed<TAB>user.name<TAB>set|missing` (also `user.email`; `identity<TAB>unknown<TAB>user.name<TAB>-`: git could not answer), `authors<TAB>observed<TAB>git<TAB><n>`, `contributing<TAB>observed<TAB><file><TAB>yes|no`, `license<TAB>observed<TAB><file><TAB>yes|no`; `evidence<TAB><dir>` and `read<TAB><file>` open and list the reading.
`ack-doctor` `tool:karr` decides the board; superpowers is the base (Step 1), `plugin:mattpocock-skills` only an extra.

**Shared or own.** `Project: shared` is independent of `settings_guard` and remote visibility; it has outside contributors; `Project: own` has only the user or their team.
Evidence includes `LICENSE`, `CONTRIBUTING*`, a release to a registry or marketplace, and remote visibility from `gh` or `glab` when `ack-repo accounts` names an account of that source; it runs after the yes of "What you read", and only where its answer is needed: here, for "Whose repository" and for the second copy.
From confirmed remote visibility, `public` sets `settings_guard=public-push`; private, internal or local sets `settings_guard=none`; unknown or unclear visibility: ask one question before setting `settings_guard`.
The ACK file keeps `Project: shared` or `Project: own`. Shared: never ask about the test environment; own: you may (Hazards in [team-rules.md](team-rules.md)).

**Whose repository.** Before any team file is committed, in every path and whatever "Shared or own" says, compare the `<owner>` of each `remote` line with the names `ack-repo accounts` prints for the same service, offline, ignoring case. The same: the user's own, no question. `-` on a local path or a `disk` copy: nobody else's service holds it, no question. A copy the user just created in the second-copy question ([team-second-copy.md](team-second-copy.md)): their own, no question; the ACK file notes it.
Anything else is asked: another owner (an organization, a customer, someone else), or no name to compare (an empty one, no `account` line, `accounts` not run, a self-hosted server, a GitLab outside gitlab.com included), which is no proof of "own". One such remote is enough: "This repository's copy at `<url>` belongs to <`<owner>`, or: an account I cannot match to you>. Shall the team's files stay out of its history, only on this computer? I recommend yes. Or shall they go into its history, or the team into a folder of your own (a hub)?" The answer decides, since an organization may be the user's own; the ACK file keeps it, and an update does not ask again. Out of its history (the default): before the build writes them, every team path goes into the file `git rev-parse --git-path info/exclude` names, build item 9 commits nothing, and a new board is the file board (karr sends its cards to `origin`). That file does not hide a file git already tracks (a `CLAUDE.md`, an existing team's files): its change stays uncommitted, and the plan says so. The project rules and a release-manager's body say all this for later sessions ("Team files kept local" in [team-rules.md](team-rules.md)). Or the team lives in the user's own hub ([team-home.md](team-home.md)).

## An existing team

Agent files in `.claude/agents/` mean a team exists: `team<TAB>agents` above `0`, or `.local.*.md` files there (agents
skilletor installed; that line does not count them). A `CLAUDE.md` with at most one agent file and no rules file is
the light form: read it by hand, no `ack-team check`; it grows into a team only when the user wants that. Never build
a second team; without a repository of its own, question 1 comes first. Reading its files follows "What you read" in
setup-conversation.md; only after the scan's question `ack-team check`, then say what the team has and what is missing
("The team has <its agents, the board>. N things are missing: <each in a few words>."). Only what it lacks is built,
the check's findings and what the user asks for, as for a new team: questions, a plan naming the fixes and their one
commit (made only after this yes), only where "Whose repository" allows it, build order, Verification, the commit, the full hand-over. An existing agent file changes only with its own yes. Recover earlier answers, including `settings_guard`, from a rules header starting `<!-- ack: ... -->`; ask only what the user wants changed.
A legacy header without `settings_guard` gets the check's migration warning: ask for its visibility before adding the value. A project rules file without the section "Print runs" gets it, word for word as in [team-rules.md](team-rules.md), as one of the plan's fixes, even when the check does not name it; a `.claude/rules/` without one of the four house rules gets them by the install line of "House rules" there. A project that builds an agent or a host extension: read `## Agent hosts` in [topics/software-development.md](topics/software-development.md); the host skills its agents lack are proposed among the plan's fixes. Beyond the check: [more/team-practice.md](more/team-practice.md).

## From one sentence to a structure

Propose a structure from the confirmed picture (an empty folder: what will be made), existing design material and
planned work; the user confirms or changes it. For every deliverable or workflow, identify acceptance, dependencies,
tools/data, knowledge and authority; choose agents only for a useful boundary.

| The user says, or the repository shows | Propose |
|---|---|
| one project here ("I have a small web shop in this folder") | a project team, with only the capabilities the work needs; several areas, each in a folder of its own: [team-home.md](team-home.md) |
| clearly separate existing or planned parts (`frontend/` and `backend/`, `packages/*`) | a purpose-specific owner for each part only where their work, knowledge or authority differs |
| distributed runtime or external integration | an operator capability if its operating work and approval boundary are concrete |
| foreign APIs or hosts, standards or rule books, market or subject research, or non-developer work such as research | a researcher ([team-patterns.md](team-patterns.md)) for outside sources; the scout stays for this project |
| `sibling` lines that share a core | a family ([team-family.md](team-family.md)) |

## The questions, in order

First load the presets this session lists ("Presets" in [team-answer-sheet.md](team-answer-sheet.md)). Questions 1 and 2
are offers in plain words, made after the understanding; a no ends nothing. In a repository with code none is a message
of its own: 6 is a plan line; 2 to 5 and who commits join the plan's dialog, what does not fit goes before it ([repository-talk.md](repository-talk.md)).

1. **Repository**, only with `git<TAB>missing`, `home`, or `inside` for this folder alone. A `sync` line: no history
   (the service would copy each saved version); the light form in place, never moving the user's files. `missing`: "Shall
   I keep a history of this folder, like undo for its files (not for big media files and archives)? It stays on this
   computer. I recommend yes." No: the light form ("The light form" in setup-conversation.md); say once what it lacks.
   Yes, and git is new to the user: [topics/git-start.md](topics/git-start.md). Yes: `ack-repo init` prints
   `git<TAB>created<TAB><dir>` and writes a `.gitignore` (local settings, key files), or `git<TAB>ok<TAB><dir>` for a
   bare one: nothing changed; ask for the folder with the files. `home`: "Your home folder keeps a history of its own,
   `<top>`. A team needs one of its own; your files stay where they are. May I create it? I recommend yes." (No: the
   light form; its files then lie in `<top>`.) Then `ack-repo init --own`; exit 3 means `<top>` already tracks files
   here: say so and stop. `inside` for this folder alone: no repository inside another ("Where folders go" in
   [team-home.md](team-home.md)): the light form here, never `--own`; `<top>` was the other answer. Exit 2 of either
   init for the home folder: Step 2 of SKILL.md. A new repository: from here on treat it as `commits<TAB>0`.
2. **A second copy**, only once `git` is `ok` or `created`, without a `remote` line:
   [team-second-copy.md](team-second-copy.md).
3. **A family**, only with `sibling` lines, after the neighbour look of [repository-talk.md](repository-talk.md); read
   nothing of them before the yes of that question. "Next to this folder are `<a>` and `<b>`. Do they belong together
   around a common core? Then each gets its own team, and they pass work to each other. I recommend that if they share
   code." Offer as one family the siblings with a sign of one (a `-core` name such as `harbor-core`, a file that ties
   them); name the rest "probably unrelated". Yes: `shape` is `family`; the user's no drops a sibling.
4. **The name in the history**, only when an `identity` line says `missing` or `unknown`, or there is none (no
   `ack-repo evidence` ran): "Your saved versions carry a name and an e-mail; both become visible if the project is ever
   published. Which shall I use? I recommend your name and an e-mail others may see; it is not checked." Set in build item 1.
5. **How work is checked**, only when no `signal` file names a test command.
   - Code files (`*.py`, `*.js`, ...) without a build file: take the test runner from the test files (`import pytest`,
     `import unittest`). Present: the plan names the command, which runs once after the plan's yes. Missing: "Your tests
     need the program <runner>, which is missing here. May I install it for this project only? I recommend yes." (build
     item 3). No tests: no question; the first cards are for them.
   - An empty folder: no question; the answer on what will be made here decides. Software: that language's usual test
     runner, named in the plan, installed by build item 3. Anything else: [team-without-code.md](team-without-code.md).
   - Files, but no code: "How can you tell that a piece of work here is right?" The answer feeds the checklist of
     [team-without-code.md](team-without-code.md).
6. **The board**, only when karr is ready here (`tool:karr` `ok`, or a ready program for this system in
   [team-board.md](team-board.md); else the file board, no question): "Each job becomes a card on a board. The file
   `BOARD.md` needs nothing installed. karr is a board program that also passes cards between projects; I would download
   and install it for you. karr sends the cards, with the e-mail of whoever changed them, to <the second copy> with
   every change: anyone who can see that copy can read them. I recommend <karr for a family, else the file>." Leave out
   the offer if karr is installed, the sending if there is no copy.

## The plan

One plain-language message. Where the talk gave the understanding no yes of its own (a repository with code,
[repository-talk.md](repository-talk.md)), the plan opens with "This is what I understood" and the picture. It ends
"Shall I build it?"; the user may take out or change any line. Besides the team itself, it names:

- `commits<TAB>0`: the first save of the user's own files: count files and size per top folder, list up to about 50
  files, beyond that folders with counts. Out by default, into `.gitignore`, each with its reason: caches and build
  output (`__pycache__/`, `node_modules/`), apparent keys (`.env`, `*.pem`), media, archives, databases, game worlds,
  files over about 50 MB; other people's documents only after asking. The user may move any file in or out. Media,
  archives, big files, a closed folder (never listed) out: say "These files have no undo and are not in the second copy."
- Files dirty before the build stay out of the team's commits; a build-changed `.gitignore`, `CLAUDE.md` or
  `.claude/settings.json` is named here, and the yes covers it. Where "Whose repository" above asks, its question comes before "Shall I build it?", and the plan names where the team's files go.
- Intended deliverables, planned parts and selected capabilities: purpose, routing, acceptance check, skills (a named
  gap each) and authority. Use [team-agents.md](team-agents.md) only for a useful boundary; agents may share skills, but routing
  stays narrow.
- Who commits: explicitly select `<prefix>-release-manager` (not always built), the session (`committer` `main`) or the user.
- Ready skills: superpowers (Step 1; no team without it), mattpocock-skills, if installed, only as an extra; and each
  skill source with what "Trust and freshness" in [skill-search.md](skill-search.md) shows for it (pinned; superpowers,
  the kit's marketplace, `Getty/skills` and karr follow their branch).
- The ACK file ([ack-file.md](ack-file.md)); the default and cost lines of "The plan" in setup-conversation.md.
- The name and e-mail from "The name in the history", the copy on a drive and its updates, the board (karr, downloaded into the folder
  `ack-wrappers dir` prints, and with `dir<TAB>missing` the line `ack-wrappers path-fix` adds to the shell's startup
  file), and what is not included that the user might expect, each with why ("karr can come later": not ready here).

Example for a new web shop `harbor`, with a copy on a USB drive:

> Here is my plan for `harbor`.
> - First your own files, saved as they are: `shop.py`, `templates/`, `tests/`, `README.md`. Tell me if one should stay out.
> - Three helpers: `harbor-catalog` owns the product catalogue, `harbor-checkout` checkout changes and their tests,
>   `harbor-review` checks both. All share `harbor-core`; `OWNERS` says which files each may change.
> - No release manager: I save reviewed work as one commit each (`committer` `main`).
> - A board: the file `BOARD.md`; karr can come later. Public issue trackers stay outside: anyone can write there.
> - Saved work carries "Sam Doe <sam@example.org>", in this project only; the copy on 'BACKUP' is updated after every
>   saved change, as you allowed. At the end I save all of this as one commit.

## After the yes: build order

1. "The name in the history" asked: `git config user.name "<name>"`, `git config user.email "<e-mail>"`, without `--global`, so it
   holds for this repository only.
2. `commits<TAB>0`: the user's files first. Add the plan's lines below what `.gitignore` already holds;
   `git status --short -uall` must show exactly the listed files (a key file: into `.gitignore`, tell the user);
   `git add` them by path, then `git commit -m "Add the project files"`.
3. Plugins the plan installs: superpowers is already there (Step 1; no team without it); an extra the user chose,
   `mattpocock-skills`, `claude plugin install mattpocock-skills@claude-plugins-official`; then `ack-doctor --setup` again: its
   new `plugin:` lines decide the extras. A missing test runner, for this project only: Python `python3 -m venv .venv`,
   `.venv/bin/python -m pip install <runner>`, `.venv/` into `.gitignore`, check command `.venv/bin/python -m <runner>`
   (Windows `.venv\Scripts\python`); Node `npm install --save-dev <runner>`; others the ecosystem's project-local way;
   never system-wide, `sudo` or `--break-system-packages`. No `venv`: give the user the one command to type (Debian,
   Ubuntu `sudo apt install python3-venv`); wait. Then the check command runs once: a trap it shows (slow, the network)
   is a hazard.
4. Skills, before any agent names them. Per source in `sources`, shown, accepted and pinned as "Trust and freshness" in
   [skill-search.md](skill-search.md) says: `skilletor add <name> <address> --project` (the kit's own source,
   `Getty/skills`, is named `getty`; [team-answer-sheet.md](team-answer-sheet.md)); a user-level source of that name
   wins over the project's: if `skilletor source list` shows it with another address, tell the user. House rules:
   [team-rules.md](team-rules.md). Per bundle: `skilletor install bundle:<bundle>@<source> --project`. `headless` `on`:
   `skilletor install claude-headless@getty model-routing@getty --project`. Board `karr`: karr itself, its board,
   source, skills and rule ([team-board.md](team-board.md)). A met `roles` row's skill not in `.claude/skills/`:
   `skilletor install <skill>@<source> --project` ([team-answer-sheet.md](team-answer-sheet.md) names the source); none
   has it: stop before any agent file, tell the user which. Then `<prefix>-core` ([team-agents.md](team-agents.md)).
5. Agents: select only the accepted capabilities ([team-agents.md](team-agents.md)).
6. `OWNERS`, project rules (with the selected `settings_guard` in its ACK header), `.claude/settings.json`, `CLAUDE.md`, the ACK file ([ack-file.md](ack-file.md)): the accepted map after agents exist; [team-ownership.md](team-ownership.md), then [team-rules.md](team-rules.md).
7. The file board: [team-board.md](team-board.md); a family also [team-family.md](team-family.md).
8. Check: "Verification" in [team-rules.md](team-rules.md), until no line is `missing`.
9. Unless "Whose repository" keeps the team out of the history: one commit of what the build created or changed, with no changelog entry (the team is no change for the project's
   users): the files you wrote (the ACK file too) and those skilletor reported (`commit it`: `.claude/skilletor.json`,
   `.claude/.gitignore`, `.worktreeinclude`, `.claude/settings.json`). `git status --short -uall` first, against the
   list from before the build: a file on that list stays out, unless the plan named it as one the build changes.
10. A copy on a drive: `git push <name>` (`<name>` from `ack-repo`; no push lines yet:
    [more/team-repair.md](more/team-repair.md)). Then [using-the-team.md](using-the-team.md).
