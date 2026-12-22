# The setup conversation: understand first, then build

Instructions for you, the AI that sets up; nothing here is a program. Ask as
[talking.md](talking.md) says. Every stage ends with the user's yes or the answer that stands for
it. The understanding is never skipped; the head is [house-and-goals.md](house-and-goals.md).

## Contents

- Recognize
- Scan
- Understand
- Topics
- Skills, then brainstorming
- The plan and the admin
- The light form

## Recognize

`ack-repo inspect` says where you are. The place sets the size:

| Place | Size |
|---|---|
| a single folder, no repository | first the history question of team-analysis.md: no, or a sync folder (an `ack-repo inspect` line `sync`): the light form ("The light form"), no board, no admin, no look at the home folder; yes: as a repository |
| a repository | one team: for code a worker and a reviewer, and one agent per further job the work has, each said in one sentence; no admin |
| several repositories the user names | a team each; a lead over them only with the user's yes |
| the home folder | a team for each area the user confirms; on top, for two or more or on request and while no admin exists, the admin of the area that covers the rest, else the assistant, only as an offer |

Offer from below upwards, never force from above: a second area named later is a new offer.

## Scan

First read what an earlier talk kept ([system-knowledge.md](system-knowledge.md)) and the ACK file
([ack-file.md](ack-file.md)): a folder closed there stays closed, and is not asked again.
`ack-repo inspect` before the yes is metadata only and authorises no reading of contents. Before you
read anything of the user's, say once where it goes: "What I read here is sent to <the model service
of the `session-model` line> so that I can work with it. Is there a folder I must never open?" (the
home folder: item 2). In a repository the question is "May I look into the files here? Name any
folder I must never open." Then wait: the scan, a listing included, starts only after the answer; in
a repository with code [repository-talk.md](repository-talk.md) replaces items 1 and 3, and this yes
covers its git queries (no item 5 question). A folder the user names is never opened and becomes
a hazard line in the plan and in `CLAUDE.md`; say that an instruction is not a lock: what must stay
unread belongs outside the folders the AI works in. A yes for one thing only ("only host-a") closes
everything else. A limit holds from the message that sets it, kept as a list in this talk, not first
in a file; every summary of a stage repeats it. If the user allows no traffic to that service and no
local model can take the session (`/agent-machine`), stop before you read any of their data.

Work for clients or under professional secrecy (a law firm, a practice, a tax adviser, files of
customers, patients or staff), said or plain from the words after the command: ask before the
scan whether this service may receive such files ("Are you allowed to send your clients' files to
<the service>? I cannot tell for you."). No, or unsure: only material without them, a local model
(`/agent-machine`), or stop; the areas that hold them are `private` (kind-admin.md).

1. Started in a folder: scan only that folder, never the home folder: `ack-survey signals
   "<folder>"`, always with the directory (without one it scans the home folder).
2. Started in the home folder: that message asks one question instead, in these words: "May I
   look at the folder names in your home folder? I read names, whether files exist and the date
   of each repository's last commit, never what is inside a file. Name any folder I must leave
   out." It is one consent with its exceptions; ask nothing beside it. No: questions only; the
   user names the folders, your system prompt the platform. Yes: `ack-survey "<home folder>"`,
   the `<dir>` of the `home` line (offline; exit 2: say what its two stderr lines say). Either
   way its answer holds for the whole survey: no second question of the same kind.
3. In both, a folder the user locked goes as `--skip NAME`, and the survey's lines, `entry`
   included, are the whole scan: what they do not name (Docker or Kubernetes contexts, network
   drives, a streaming program, a game server's files) the mirror names as unknown; never
   look it up: no second survey, no `--help`, no `ls`, `find`, `Glob` or `Grep` on the user's files
   before or after it, no `Read` beyond the table below. Lines: [survey-lines.md](survey-lines.md).

Each row's yes holds for this talk; every way of `/agent-setup` (new, existing, update) reads by it:

| What you read | What allows it |
|---|---|
| names and metadata: folder and file names, sizes, dates, `git status`, counts (cards, commits), the survey's lines | the answer to the scan's question |
| contents: text in files, board cards, commit subjects, notes | a yes per folder and kind: "May I look into the files in `<folder>`?" A repository's yes (the scan's question, or this one for an area) covers "Reading the repository" in team-analysis.md, its `gh`/`glab` query of the remote's visibility too; its no: read nothing there, and go on by "Understand" with questions only, from `ack-repo inspect` and the answers; in a folder without code, a yes that names the kind ("May I read the text documents here, not the pictures?") |
| an `AREAS` row marked `private` (kind-admin.md) | names and counts only; its contents only on a yes in this talk for that folder |
| keys, tokens, `.env` files, password stores or browser profiles, a folder that holds them (`.ssh`, `.gnupg`), a folder the user closed | nothing: never read, never listed |

## Understand

You want to know what the user does and wants, and you ask them in person: one decision per
message, never a form ([talking.md](talking.md)). After the scan, your next step is the message
that mirrors back and asks: no tool call before it; in a repository with code, that message and
the understanding go as [repository-talk.md](repository-talk.md) says, instead of items 1, 2, 4.

1. **Mirror back**: say in plain words what you saw and what you conclude ("I see server
   access, Docker and many git folders: it looks as if you run services of your own."; in the
   home folder from the survey: "I see 23 projects, 4 of them with a team, and signs of servers
   you run and of Perl releases."), with no question of its own: the message ends with the open
   question of item 2, and a wrong guess shows in its answer. When the scan found next to
   nothing, say so and conclude nothing from what nearly every computer has. Call a folder
   empty, or say nothing is there, only when a line of the survey shows it; otherwise say unknown.
2. **Ask openly before the catalogue asks**: one open question, without a recommendation:
   "What would you most like help with here?" In a folder among several areas: ask which one
   this folder is for; in an empty folder: ask what will be made here.
3. **Press until the picture holds**: at most two follow-ups per open point; what the user
   will not say is recorded as unknown. What exists, the machine decides; what the user does
   and wants, the user decides; a contradiction is cleared with them, not silently. A
   narrower scan that misses something makes it unknown, not gone. Only where the scan or an
   answer points at them, in your words:
   - "Which services are there to manage here? Do you run services of your own?" Each answer
     is own (the user runs and answers for it), other's (a provider, an employer or the
     family runs it: noted, never touched) or unclear (ask, never guess). Note where an
     access lives, never its value.
   - "Can I reach other systems from here?" with the hints of the scan; reaching one waits
     for item 5.
4. **Confirm**: sum it up in a few sentences ("This is what I understood: ..."). Only when the user
   says it is right do you go on; otherwise back to 3. Keeping the confirmed picture as notes on
   this computer is a plan line with its default ([system-knowledge.md](system-knowledge.md)).
5. **Only then look further**: each `--read SOURCE`, each other system
   ([reaching-systems.md](reaching-systems.md), one yes per system) and every command outside
   the kit (`docker`, `git`; the kit's own files only where a stage names them), each after
   its own question that says what for, even if allowed earlier.

## Topics

Now load `share/activities.yaml` (`../../share/activities.yaml` from this skill's base
directory); its head names the fields. You do the matching, not a program: a signal is a
hint; the user decides; you may propose a topic the file does not list. A topic with
`platform: windows` only on a Windows computer. Confirm each topic in one sentence, at most
three now (a pick in the dialog: `multiSelect`); name the others as later; a repository with
code: no such question ([repository-talk.md](repository-talk.md)). A card whose helpers start
empty says so; say it when the topic is confirmed.

Load the card of a confirmed topic, never of all ([topics/](topics/researcher.md) holds one
file per topic, named by its `id`); its `depth/` file loads only when you need it, and a
`team-*.md` a card links waits for the plan.

**Freshness**, once for every card: before you recommend a product, a version, a setting or a
source, check it against its current documentation or release page and say what you checked and
when; never from memory. This is not a permission to connect: where a check is not allowed or not
possible, mark the point as unchecked and put off every install that rests on it.

## Skills, then brainstorming

First [skill-search.md](skill-search.md): propose a skill only for a named gap, usually none
to two per agent ("Search and rate" in skill-search.md), never a topic's list; rate each, bind
it sparingly.

Brainstorming runs before every plan for a team, short where the confirmed picture leaves little
choice and longer where it leaves a real choice of structure (several areas, a split between agents,
a lead over teams); only the light form goes without it. Brainstorming and the plan stay with you,
the main agent: they need the user. Use `superpowers:brainstorming` (Skill tool; on Hermes
`skill_view("superpowers:brainstorming")`, fallback `read_file` on its `SKILL.md`, because the
bootstrap is lost after a compaction) as a talk: it runs in full (a repository with code: as
[repository-talk.md](repository-talk.md) says), only its writing steps are replaced, since nothing
is written before the plan's yes: no design document in the project, its approvals are the yes to
the plan below, and `writing-plans` does not follow. Do not copy its text. Give it the confirmed
picture, the allowed scan results, the confirmed topics' cards and these rules (from how teams work,
not yet measured). Its result is the list of [agents-to-pick.md](agents-to-pick.md), then the plan.

1. One agent per separate, recurring thing the user does; none without a job of its own; beyond
   about five, each with its reason (a hint, never a limit). For code the core is a worker and a
   reviewer; every other agent is said in one sentence: a thing the user does, a system they run.
2. Split only at a boundary that helps: other context, other access or authority, or real
   parallelism; never by phase (planner, coder, tester), never a catch-all agent. Parts that
   always change together stay with one agent.
3. Group by what the user is responsible for, not by tool; one lead per area holds its
   context. Long work in an area runs as its own session in that area's folder. Systems the
   user runs (a homelab, servers): one agent per system the user names, each with its own
   access and damage; the count follows the user's duties, never the number of repositories.
4. A hub needs several areas and the user's yes. Non-developers: the same, with deliverable
   for code and the user's acceptance list as check.

## The plan and the admin

The plan is one message, accepted with one yes: the teams, per team the agents with their
one-sentence reasons, the skills and where they attach, the rules, what is installed, what
leaves the machine and what is not built and why (proposals); the lines with a default (the
notes, the team's name, the board, the ACK file); and the cost: "A team uses more of your plan
or credit than a chat; its reviewer runs on the strongest model." Only after the yes anything
is written ([team-analysis.md](team-analysis.md), "The plan" and the build order).

Propose an admin only where it fits, and the user may refuse any proposal; the form follows
the topic (`form` in the overview), and agents are named by their purpose, not by a scheme:

- a single folder: one agent or a skill (the light form); a repository: its team; no admin at all;
- two or more confirmed areas in the home folder, or on request, while no admin exists: the admin on
  top ([team-home.md](team-home.md), "The admin on top"), a result like any project, with its own
  folder, team and `CLAUDE.md`: the area that covers the rest, else the optional assistant;
- several projects on one topic beside other areas: a `<topic>-admin` that steers them is
  not built in this version; it becomes a proposal card (without an admin: a line in the
  hand-over). On top means it covers everything the user does here.

## The light form

The smallest result: for a single folder without a repository when the user says no to the
history question or the folder is a sync folder, or on "only the bare minimum". A short
`CLAUDE.md` and at most one agent file or one skill, and the ACK file; no repository, no
board, no `OWNERS`, no rules file, no house bundle, no settings. The plan names each file and
its purpose; after the yes you write only those; nothing is committed.

Do not run `ack-team check` on it: it would report `rules`, `board` and `git` as `missing`;
nothing is added to satisfy it. Check by hand: the agreed files exist and keep what was
agreed, the never-open folders included; the agent's frontmatter is valid, every skill it
names exists; the user can start the task. Say once what this form lacks (no history, no
second copy, no reviewer) and that `/agent-setup` here again grows it into a team.

"Only the bare minimum", said at any point: no further source, card, skill search,
brainstorming or note, and no offer of a history or a second copy. One question ("What is the
one task I should help with here?"), one sentence mirrored back, then the plan in this form.
