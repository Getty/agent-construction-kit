# Building a team

How `/agent-setup` builds a team, from your home folder or a project folder, and how to
tune it after real work. Back to the [README](../README.md).

## What you get

In each folder you work in: a few helpers with one job each (one sorts
the receipts, one checks the sums; one changes the code, one checks it), a list of open
work, and rules that hold for all of them. You keep talking to one Claude Code window; it
hands each job to the right helper. With several areas, an admin folder keeps track of them.

**An example without code.** A folder with a year's receipts for the tax return gets one
helper that turns them into an overview and one that checks the sums against the bank
statements and changes nothing ([the whole example](examples.md#example-a-team-that-does-not-write-software)).

## Three ways in

- **Everyday and documents** (receipts, letters, photos, writing): start in that folder.
  Without a history of its files it stays light: one helper and a checklist
  ([Your first team](#your-first-team)).
- **Computer and servers** (a homelab, a game server, everyday Windows trouble): start in
  your home folder; it looks at what you work on and builds a team for each area
  ([Start in your home folder](#start-in-your-home-folder)).
- **Software**: start in the repository; it reads how the project is built and tested
  ([Example: a team for a software project](examples.md#example-a-team-for-a-software-project)).

## What it is

A Claude Code plugin that turns one long chat into a team of agents. You keep talking to
one session; it puts each job on a board and hands it to an agent made for that kind of
work, which starts with exactly the know-how it needs. One agent changes the code, another
checks it, and nothing is pushed or published without your word.

You do not write the team yourself, and you need not know how agents, skills or hooks
work. The kit reads your project, asks a few plain questions and writes the team into
your repository. It also sets up your machine, including Claude Code on other model
services and on local models.

**Install the kit in the user scope**, not for one project or locally: it works across
folders, from your home folder, and a project install would exist in that one folder only
([Install](../README.md#install)). **Only an account at another model provider, no Claude
subscription?** Give **[SETUP-PROVIDER.md](../SETUP-PROVIDER.md)** to the AI you already use
(a chat or an agent): it gets Claude Code running on your provider and makes your
starter, `claude_with_<name>`, right away; type it wherever these pages say `claude`. Then
you install the kit, and `/agent-machine` replaces that starter with its own.

You work with it through four commands; each asks one question at a time and does the work:

- `/agent-setup` **builds or checks the team**, from two starts. In your home folder it
  looks at what you work on, talks it through with you and builds a team in each area you
  confirm; for several areas an admin folder keeps track of them: the admin of the area
  that covers the rest, or else, if you want one, an assistant
  ([Start in your home folder](#start-in-your-home-folder)).
  In a project folder it reads your project, asks what it cannot read, shows a short
  plan, and after your yes writes the agents, their skills, their rules and their board
  into the repository and checks them.
  [The example](examples.md#example-a-team-for-a-software-project) shows how that goes.
- `/agent-machine` **gets the machine ready.** It checks the plugins and tools agent teams
  build on, and creates starter commands such as `claude_with_kimi`: Claude Code running
  on another model provider, on a local model, or on OpenAI models through a ChatGPT
  subscription. At its end it offers `/agent-setup`.
- `/agent-tune` **reviews a team after real work** and proposes improvements; it only reads.
- `/agent-feedback` **writes the kit's sessions into one file** for you to send as
  feedback; it changes nothing else and sends nothing.

Claude never starts these four on its own: you type them. In full they are
`/agent-construction-kit:agent-setup`, `/agent-construction-kit:agent-machine`,
`/agent-construction-kit:agent-tune` and `/agent-construction-kit:agent-feedback`; the
short name works as long as no other plugin uses it.

## Start in your home folder

For someone who works on several things on one computer. One `/agent-setup` talks through
what you do here and builds a checked team in each area you confirm. While there is no admin
yet, for two or more areas or when you ask for it, one folder steers them from the top.
Where one area covers the rest (a homelab whose repositories serve it), that area's folder
is the admin; where none does, it offers an `assistant` folder that keeps the list of your
teams, passes work between them and holds a card for this computer. The assistant is
optional. Agent folders and new project checkouts lie side by side directly in your home
folder (it asks first if you keep projects somewhere, such as `~/dev`), never one repository
inside another.

1. Open a terminal (on Windows: Windows Terminal or PowerShell) and start Claude Code in
   your home folder: `cd ~`, then `claude`.
2. Type `/agent-setup`. It says once that what it reads goes to the model service this
   session runs on, and asks one question: "May I look at the folder names in your home
   folder? I read names, whether files exist and the date of each repository's last
   commit, never what is inside a file. Name any folder I must leave out." Your yes
   covers `ack-survey`, the command that looks, and it runs only after that yes; before
   it nothing of the home folder is read. On a no it asks only questions, and you name
   the folders.
3. It says what it saw, asks what you would most like help with, one question at a time,
   and sums up what it understood. Only when you say that is right does it go on: which
   folder each area lives in, whether you work for customers, and, with two or more
   areas and no admin yet, which folder is on top: the admin of your main area, or an
   optional assistant.
4. It shows a plan with every folder on its own line and asks "Shall I build it?". Nothing
   is written until your yes.
5. It builds the areas first, each with its team; then, where the plan holds one, the
   admin with `AREAS`, the list of the teams it steers, and its board. It checks them and
   saves one commit per folder.
6. Type `/exit`, then `cd assistant` (or the admin's folder; without one: the folder of
   your first area) and `claude`: Claude Code loads agents only when a session starts. On
   Windows it offers a Start-menu entry for each team, "Open <team>" in your language,
   that opens Claude Code in that folder with one click.

Afterwards, for a user with the web shop `harbor` and its servers:

```
~/
  dev/harbor-shop/                  the shop, now with a team of its own
  harbor-admin/                     the shop's servers, an agent for each
  assistant/                        looks after this computer and steers the areas
    AREAS                           one row per area with a team: folder, kind, board
    BOARD.md                        the board: this computer first, then proposals
    CLAUDE.md
    .claude/                        the assistant's rules, skill and read-only scout
```

Nothing is written into the home folder itself. With one area nothing sits above it: its
team is built as in a project folder (a homelab's team: an agent for each system), and an
assistant on top is only offered where the result is thin. The assistant holds a card for
this computer's care; that care becomes a team of its own when you want one (on Windows a
helper for each problem that comes back), built like any other area. If one or more admins
already exist, it lists their folders and asks: continue in one of them (start Claude in its
folder, `cd assistant` or the admin's folder, then `claude`, and type `/agent-setup` there)
or build a new admin beside them. Admins stand side by side as equals, each with its own
`AREAS`; an area belongs to exactly one, and moving it to another admin asks you first. An
admin under another is an exception, only on your yes and never the default: where one
area's folder is the admin (a homelab whose repositories serve it) and you also take the
assistant, the two stand side by side unless you say the assistant steers that admin, as one
of its `AREAS` rows. `harbor-admin` above is no admin, only an area with its own team: it
has no `AREAS`. The admin never edits, commits or pushes in an area: work for an area goes
there as a card, and you start Claude in that folder to have it done. The one exception is a
bulk job, one and the same change in several areas (a new kit version, a retired plugin):
one yes from you covers its scope, the admin checks each area's team before and after and
notes one line per area on its card, and it never pushes, tags or publishes. What the look
noticed and you did not confirm, or the kit does not build yet, becomes a card on the
admin's board: from then on, start Claude in the admin's folder, and type `/agent-setup`
there to add a team or refresh what is there; in any folder with a team the kit built,
`/agent-setup` typed again asks first what to refresh, and `/agent-machine` does the same
for the machine. In the home folder itself it asks no such question: the kit's starters
alone are no earlier setup, since `/agent-machine` offers this start at its end.

## Your first team

1. Open a terminal (on Windows: Windows Terminal or PowerShell) and start Claude Code in
   your project folder:
   `cd "<your project>"`, then `claude`. An empty folder works too; the kit then asks
   what will be made in it.
2. Type `/agent-setup`. A sentence after it helps:
   `/agent-setup I have a small shop website here`.
3. Answer its questions. It says once that what it reads goes to the model service this
   session runs on, reads first (how the project is built, tested and released, which
   conventions are written down, which repositories sit next to it), says what it
   understood and asks only what it could not read, one question at a time; after seven
   it offers the short way. "Only the bare minimum" is always an answer: then you get one
   helper, a short `CLAUDE.md` and the small `.ack.md`, nothing else.
4. It shows a short plan and asks "Shall I build it?". Nothing is written into the
   project before that yes, except a history of the folder (a git repository) and a
   second copy of it, each offered with a yes of its own; a no ends nothing.
5. It builds the team, checks it, saves it as one commit and tells you how to use it. What
   it decided, and why, it keeps in a small file `.ack.md` in the folder, so a later check
   does not ask again.
6. Type `/exit` and start `claude` in the same folder again: Claude Code loads agents
   only when a session starts.
7. Give work in one sentence, as you would to a colleague.

Good to know:

- The setup makes decisions every later session works with, so run it on a strong model:
  Opus or Fable (`/model` switches). On a smaller one the kit stops and says why, and goes
  on only if you tell it to. In the finished team, each agent's model follows its work.
- Claude Code may ask you to allow each command the kit runs. That is its normal safety
  question.
- A folder that already has agents: `/agent-setup` checks that team, says what is missing
  and builds only that; it changes an agent file only with your yes.
- A shared project (open to outside or external contributors) keeps no trace of your own
  machines: the team's files name no host, VM or path of yours, the kit does not ask how
  you test on other systems (the project's CI covers the platforms this computer lacks),
  and an environment you bring anyway goes into `.claude/rules/.local.<name>.md`, which
  git does not keep. In a project only you or your team work on, the kit may ask about
  your test machines and build them into the team. `.ack.md` keeps which of the two it is.
  Repository visibility is a separate settings-guard decision: public does not mean shared.
- `/agent-setup` checks what a team needs and, with your yes, installs what is missing.
  `/agent-machine` is for the starters on other model services and local models, before
  or after.

## Talking comes first

Before it plans anything, `/agent-setup` takes the time to understand you. It says once
that what it reads goes to the model service the session runs on, and asks which folders
it must never open. Then it looks at what is there (with your yes for each source), says
in plain words what it saw and what it guesses, and asks what you would most like help
with, one question at a time. It builds on nothing until it has said "This is what I
understood: ..." and you agreed. Then it checks a list of topics (a home lab, a game
server, documents, software, and a few more) for ones that fit, may look for skills that
help a job that has a gap and says what each costs in context, brainstorms the team with
you (briefly where the choice is clear), lets you pick its agents from a short list, and
shows a plan. Each stage ends with your yes. A repository with code goes faster: after
your yes it reads the project at once, says in one message what it found and which team it
would build, and asks one question about your goal; what it understood then opens the
plan, which ends in one short dialog (who commits, a second copy, "Shall I build it?").
"Only the bare minimum" is possible at any time, and nothing else leaves the computer
without your word.
What it learns about your system it keeps, with your yes, in one place under your own
user, which you can read, change and delete; the projects it sets up never refer to it.
The files are in `skills/agent-setup/references/`, the topic list is `share/activities.yaml`.

## What an agent team is

One Claude Code session that does everything fills its memory with everything: your
conventions, the test output, the release steps, the half-read files. A team splits the
work the way people do.

- **Agents are cut from the work.** The kit looks at what the project delivers, how work
  is checked and who may do what, and draws task-derived boundaries: in a code project
  a worker that changes the code and a reviewer that checks independently as the core,
  and only where the work shows a reason a scout that reads and reports, a researcher that
  checks outside sources and writes a finding, a test writer or a committer that saves the work. Each agent is a small file in `.claude/agents/`.
- **Skills are the knowledge.** Your conventions live in skills, once. Each agent names
  the skills its role needs in the `skills:` list of its file, and Claude Code loads exactly
  those before the agent's first step. A narrow agent has room left to think, and can run a cheaper model.
- **Rules are the discipline.** The session you talk to does not touch the code itself;
  it hands work to the right agent. Nothing is pushed, published or sent without your
  word.
- **A board holds the work.** Every task is a card, so nothing exists only in a chat
  that scrolls away.

An extra agent earns its place only when its own context, tools, knowledge or permissions
improve the result: unnecessary hand-offs cost more than they save.

## Tune a team after real work

Once real work has accumulated, type `/agent-tune` in the project. It reads the team's
past sessions in this project, which Claude Code keeps on your computer, from the day the
team was set up (or from a date you give): who did how much, what went wrong more than
once, where a skill or a split would help. You get a short report with the evidence for
each finding and, for each proposed change, the hand-over it would cost. It changes
nothing; a change you accept later goes to its usual owner and through the usual checks.
