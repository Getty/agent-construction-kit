# The setup conversation: understand first, then build

Instructions for you, the AI that sets up; nothing here is a program. A question ends your
message: no tool call follows it, and nothing runs or is decided until the answer is there.
Every stage ends with the user's yes. The understanding is never skipped; the head is
[house-and-goals.md](house-and-goals.md).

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
| a single folder, no repository | one agent or a skill with a short `CLAUDE.md` ("The light form"); no board, no admin, no look at the home folder |
| a repository | one team: for code a worker and a reviewer, and one agent per further job the work has, each said in one sentence; no admin |
| several repositories the user names | a team each; a lead over them only with the user's yes |
| the home folder | a team for each area the user confirms; on top, for two or more or on request, the admin of the area that covers the rest, else the assistant, only as an offer |

Offer from below upwards, never force from above: a second area named later is a new offer.

## Scan

Before you read anything of the user's, say once where it goes: "What I read here is sent to
<the model service of the `session-model` line> so that I can work with it. Is there a folder
I must never open?" (the home folder: item 3). Then wait: the scan, a listing included,
starts only after the answer. A folder the user names is never opened and becomes a hazard
line in the plan and in `CLAUDE.md`; say that an instruction is not a lock: what must stay
unread belongs outside the folders the AI works in. A yes for one thing only ("only host-a")
closes everything else. A limit holds from the message that sets it, kept as a list in this
talk, not first in a file. If the user allows no traffic to that service and no local model
can take the session (`/agent-machine`), stop before you read any of their data.

1. Read first what an earlier talk kept ([system-knowledge.md](system-knowledge.md)).
2. Started in a folder: scan only that folder, never the home folder:
   `ack-survey signals "<folder>"`, always with the directory (without one it scans the home
   folder). In a folder without code, open files only after a yes that names their kind
   ("May I read the text documents here, not the pictures?").
3. Started in the home folder: that message asks one question instead, in these words: "May I
   look at the folder names in your home folder? I read names, whether files exist and the
   date of each repository's last commit, never what is inside a file. Name any folder I must
   leave out." It is one consent with its exceptions; ask nothing beside it. No: questions
   only; the user names the folders, your system prompt the platform. Yes:
   `ack-survey "<home folder>"`, the `<dir>` of the `home` line (offline; exit 2: say what
   its two stderr lines say).
4. In both, a folder the user locked goes as `--skip NAME`, and the survey's lines, `entry`
   included, are the whole scan: what they do not name (Docker or Kubernetes contexts, network
   drives, a streaming program, a game server's files) you ask in the mirror, never look up:
   no second survey, no `--help`, no `ls`, `find`, `Glob` or `Grep` on the user's files before
   or after it, no `Read` without a yes that names the kind.

Never read keys, tokens, `.env` files, password stores or browser profiles, and never list a
folder that holds them (`.ssh`, `.gnupg`). What the survey prints (`ack-survey signals`
alone: the rows from `found` on):

| Survey line | It says |
|---|---|
| `platform` | this system: `linux`, `macos` or `windows` |
| `hub` | an admin is there (a repository with an `AREAS` file). In the home folder no second one is built: say so and stop; the user types `/exit`, starts Claude there (`cd "<dir>"`, then `claude`) and types `/agent-setup`; there it first asks what to refresh. In an admin folder the line is its own |
| `project` | a repository one or two levels down, the date of its last commit (`none`: no commit, or not asked), `team` when it has an agent file in `.claude/agents/`; newest first |
| `family` | `<n>` projects whose names start with the word `<prefix>`: a family, offered with the plan |
| `signal` | a sign of an area, by names only, then the names found: `operations` (`.kube`, `.docker`, `.ssh/config`, `.ansible`) servers, containers, a network or a lab; `fleet` (`perl: `, `python: ` or `node: `) packages released in that language; `content` (`posts`, `drafts`) writing to publish; `pipeline` (`inbox`, `drop`, `incoming`) material that comes in to be processed; `machine` (`windows`) on Windows the computer itself needs care |
| `entry` | a visible entry at the top: name, `dir`, `file` or `link`, for a folder the files in it and one level down and the commonest endings (`jpg:6`), `-` where not counted; a folder with no other line is not empty: its `entry` lines say what it holds. `--skip NAME` leaves a folder the user locked out of every line; `entries-more`: entries past the first 40 |
| `partial` | the look stopped at its time bound; projects not asked yet show `none` as their date: say that it stopped early |
| `found` | a known file or folder exists (kind, path, sensitivity, tag, meaning); never its content |
| `root` | a project folder and the languages its file names tell |
| `profile` | how often a tag was seen: files found, not what is in them (`host ssh 1`: one file, not one host) |
| `readable` | what a `--read` source would open: the text of its question; its number counts files (`ssh-hosts 1`: one config file, not one host), never what is in them; the host names only through `--read ssh-hosts`, after the user's yes |
| `hint` | what the facts may mean; a hint is a guess and is said as one |
| `suggest` | a starter or note the machine setup could offer (`/agent-machine`), nothing to build here |
| `refused` | a path the command would not read; say so, do not work around it |
| `signals`, `read`, `local`, `hardware` | the counts; what a `--read` source gave; Ollama on this computer; memory, cores and free disk, said only where a step needs them |

## Understand

You want to know what the user does and wants, and you ask them in person: one question per
message, never a form. After the scan, your next step is the message that mirrors back and
asks: no tool call before it.

1. **Mirror back**: say in plain words what you saw and what you conclude ("I see server
   access, Docker and many git folders: it looks as if you run services of your own. Is that
   right?"; in the home folder from the survey: "I see 23 projects, 4 of them with a team,
   and signs of servers you run and of Perl releases."). When the scan found next to
   nothing, say so and conclude nothing from what nearly every computer has. Call a folder
   empty, or say nothing is there, only when a line of the survey shows it; otherwise ask.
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
4. **Confirm**: sum it up in a few sentences ("This is what I understood: ..."). Only when
   the user says it is right do you go on; otherwise back to 3. Then ask whether to keep the
   confirmed picture as notes on this computer ([system-knowledge.md](system-knowledge.md)).
5. **Only then look further**: each `--read SOURCE`, each other system
   ([reaching-systems.md](reaching-systems.md), one yes per system) and every command outside
   the kit (`docker`, `git`; the kit's own files only where a stage names them), each after
   its own question that says what for, even if allowed earlier.

## Topics

Now load `share/activities.yaml` (`../../share/activities.yaml` from this skill's base
directory); its head names the fields. You do the matching, not a program: a signal is a
hint; the user decides; you may propose a topic the file does not list. A topic with
`platform: windows` only on a Windows computer. Confirm each topic in one sentence, at most
three now; name the others as later.

Load the card of a confirmed topic, never of all ([topics/](topics/researcher.md) holds one
file per topic, named by its `id`); its `depth/` file loads only when you need it, and a
`team-*.md` a card links waits for the plan.

**Freshness**, once for every card: before you recommend a product, a version, a setting or
a source, check it against its current documentation or release page and say what you
checked and when; never from memory. This is not a permission to connect: where a check is
not allowed or not possible, mark the point as unchecked and put off every install that
rests on it.

## Skills, then brainstorming

First [skill-search.md](skill-search.md): propose a skill only for a named gap, usually none
to two per agent ("Search and rate" in skill-search.md), never a topic's list; rate each, bind
it sparingly.

Brainstorm only where the confirmed picture leaves a real choice of structure (several
areas, a split between agents, a lead over teams); otherwise go straight to the plan. Use
`superpowers:brainstorming` (Skill tool; on Hermes
`skill_view("superpowers:brainstorming")`, fallback `read_file` on its `SKILL.md`, because
the bootstrap is lost after a compaction) as a talk only: it writes no design document into
the project, its approvals are the yes to the plan below, and `writing-plans` does not
follow. Do not copy its text. Give it the confirmed picture, the scan results the user
allowed, the cards of the confirmed topics and these rules, derived from how teams work and
not yet measured:

1. For code the core is a worker and a reviewer; every other agent needs a job of its own,
   said in one sentence: a thing the user does, a system they run.
2. Split only at a boundary that helps: other context, other access or authority, or real
   parallelism; never by phase (planner, coder, tester), never a catch-all agent. Parts that
   always change together stay with one agent.
3. Group by what the user is responsible for, not by tool; one lead per area holds its
   context. Long work in an area runs as its own session in that area's folder. Systems the
   user runs (a homelab, servers): one agent per system, each with its own access and
   damage; the count follows the user's duties, never the number of repositories.
4. A hub needs several areas and the user's yes. Non-developers: the same, with deliverable
   for code and the user's acceptance list as check.

Brainstorming and the plan stay with you, the main agent: they need the user.

## The plan and the admin

The plan is one message, accepted with one yes: the teams, per team the agents with their
one-sentence reasons, the skills and where they attach, the rules, what is installed, what
leaves the machine and what is not built and why (proposals). Only after the yes anything is
written ([team-analysis.md](team-analysis.md), "The plan" and the build order).

Propose an admin only where it fits, and the user may refuse any proposal; the form follows
the topic (`form` in the overview), and agents are named by their purpose, not by a scheme:

- a single folder: one agent or a skill (the light form); a repository: its team; no admin at all;
- two or more confirmed areas in the home folder, or on request: the admin on top
  ([team-home.md](team-home.md), question 4), a result like any project, with its own folder,
  team and `CLAUDE.md`: the area that covers the rest, else the optional assistant;
- several projects on one topic beside other areas: a `<topic>-admin` that steers them is
  not built in this version; it becomes a proposal card (without an admin: a line in the
  hand-over). On top means it covers everything the user does here (question 4).

## The light form

The smallest result: for a single folder without a repository, after a no to the history, or
on "only the bare minimum". A short `CLAUDE.md` and at most one agent file or one skill; no
repository, no board, no `OWNERS`, no rules file, no house bundle, no settings. The plan
names each file and its purpose; after the yes you write only those; nothing is committed.

Do not run `ack-team check` on it: it would report `rules`, `board` and `git` as `missing`;
nothing is added to satisfy it. Check by hand: the agreed files exist and keep what was
agreed, the never-open folders included; the agent's frontmatter is valid, every skill it
names exists; the user can start the task. Say once what this form lacks (no history, no
second copy, no reviewer) and that `/agent-setup` here again grows it into a team.

"Only the bare minimum", said at any point: no further source, card, skill search,
brainstorming or note, and no offer of a history or a second copy. One question ("What is the
one task I should help with here?"), one sentence mirrored back, then the plan in this form.
