# The talk in a repository with code

Instructions for you, the AI that sets up; nothing here is a program. This is the way of one
place: a repository with code (`ack-repo inspect` printed `git<TAB>ok` and a `signal` or
`tests` line) that has no team yet. Load it at the scan stage, after the answer to the scan's
question ("Scan" in [setup-conversation.md](setup-conversation.md)). The home folder, an admin
folder, a folder without code and an existing team keep the stages of setup-conversation.md.
The consent before reading, the closed folders, the goal, who commits and the yes before
anything is written stay as there; only their order changes. The last two sections hold for
every repository; "A folder inside a repository" is read at Step 2 already, when an `inside`
line sends you to team-analysis.md. Ask as [talking.md](talking.md) says.

## Contents

- Read at once
- The message after the reading
- After the answer
- The plan
- A folder inside a repository
- Neighbour repositories

## Read at once

After the yes to the scan's question, read at once what it allowed, in this repository only;
a closed folder stays closed, its names included, and so does everything the table "What you
read" in setup-conversation.md keeps shut (keys, `.env` files). Ask git for these names only,
never for the whole tree: `git ls-files --` with the names below as pathspecs, and `':!<folder>'`
for each closed folder, `':!*.env*'`, `':!*.pem'` and `':!*.key'`, so no key file is ever
listed. The scan's yes covers this command; it is not asked again. It also covers the read-only
git queries this path needs, in this repository only; `ack-repo evidence` asks them, with
`--skip <folder>` for each closed folder: its `identity` lines say whether `user.name` and
`user.email` are set, its `authors` line the number of authors (`0` without a commit), never a
value or a name; item 5 of "Understand" in setup-conversation.md still holds for other systems
and every other command, except the `gh` or `glab` query of the remote's visibility that "What
you read" covers. Then read:

- `README*`, `CONTRIBUTING*`, `CLAUDE.md`, `AGENTS.md`;
- the manifests (`package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `cpanfile`, ...)
  and the files the `signal` lines name;
- CI (`.github/workflows/`, `.gitlab-ci.yml`, ...);
- build and test definitions (`Makefile`, the test runner's configuration);
- design notes (`docs/adr/`, design material), where they exist.

Take from them: deliverables; planned and existing parts of code and runtime; commands, traps,
release path, conventions, checks, dependencies, tools and data; authority (who decides, who
commits); and the next work the repository names (a roadmap, open points in the README).

There is no `ack-survey signals` in a repository with code: `ack-repo inspect` and this reading
say more, and the survey adds the machine's hardware, which no step here needs. Nothing beyond
these files: what they point to and do not show is unknown, never a further look.

After a no to the scan's question nothing is read and no `ack-repo evidence` runs: the message
below has nothing to rest on, so items 1 to 4 of "Understand" in setup-conversation.md take
its place ("What you read" there).

## The message after the reading

There is no tool call between this reading and the next message. It is one message, in plain
words, and it ends with its only question:

1. **What you found**, each fact marked as seen, concluded or unknown: seen in a named file
   ("the README names CSV import and an explanation page as the next work"), concluded from
   several facts ("one author and no remote: your own project"), or unknown. An unknown is
   asked later only where its answer changes the plan. Name the topic in one sentence ("a
   Python command-line tool"): no question to confirm the topic when the repository shows code.
2. **The team**, a provisional team: for code a worker and a reviewer, and one agent per
   further job the files show, each with its reason in one sentence; the worker and reviewer
   core is no question. Explain "worker" and "reviewer" in half a sentence each.
3. **The goal**: exactly one open question about the goal, derived from what you read, without
   a recommendation: "The README names CSV import and the explanation page as next work, in no
   order. Which first, or something else?" Files that name no next work: ask from what they do
   show ("The tests cover only the parser. Is the next work there, or elsewhere?"); never the
   blank "What would you most like help with here?".

## After the answer

The answer to the goal question is the confirmed picture that SKILL.md and the later stages
speak of: no separate yes to the understanding. A point it leaves open gets at most two
follow-ups ("Press until the picture holds" in setup-conversation.md). Then, with no question of
their own unless named here:

- **Topics**: the topic named in the message counts as confirmed; load `share/activities.yaml`
  and that topic's card as stage 3 says; a second topic only when the answer names one.
- **Skills and sources**: a skill only for a named gap ("Search and rate" in
  [skill-search.md](skill-search.md)); the kit's own sources and bundles are plan lines with
  their effect, never questions ("These follow their branch, so the team's rules stay in step
  with the kit: ..."); a source of anyone else keeps its own yes, asked once its revision,
  licence and check ("Trust and freshness" in skill-search.md) are there.
- **Brainstorming** (`superpowers:brainstorming`, stage 4) runs short: where the picture
  leaves no choice of structure (one part, no split between agents), it is no separate round of
  questions and ends in the provisional team; a real choice of structure is one question, never
  the family: "Neighbour repositories" and question 3 decide that.
- **Agents to pick**: the dialog of [agents-to-pick.md](agents-to-pick.md) only when an
  optional agent with a real trade-off exists; without one the plan's yes covers the agents.
- **More**: another system (a server, a service the code talks to) waits for its own question
  ([reaching-systems.md](reaching-systems.md)), as everywhere.

## The plan

Now load [team-analysis.md](team-analysis.md) to the end of "The plan", and what its questions
name, as stage 5 says. In this path none of its questions is a message of its own, except one
the full dialog below has no room for:

- Its head: the plan opens with "This is what I understood", then the picture in a few
  sentences, the answer to the goal included; a correction changes the plan, it starts no new
  round.
- What has a good default is a plan line with that default: own or shared (from the authors,
  the remote and `CONTRIBUTING*`; a question only when they contradict each other), the board
  (question 6 said as a line with its recommendation), the notes, the team's name, the ACK
  file, the kit's sources. "Own" there does not settle whether the team's files may be
  committed: "Whose repository" in [team-analysis.md](team-analysis.md) does.
- After the plan's text one dialog with at most three questions: who commits, the second copy
  and "Shall I build it?". The second copy comes only without a `remote` line
  ([team-second-copy.md](team-second-copy.md)); the option text of the copy question names the
  risk ("Only on this computer: if the disk fails, the history is gone").
- A further question only on a real occasion: no name in the history (question 4), a remote
  whose visibility `gh` or `glab` cannot tell, a remote not shown to be the user's own
  ("Whose repository" in [team-analysis.md](team-analysis.md)), a test runner to install
  (question 5), work for clients or under professional secrecy, a family (question 3, once
  the look of "Neighbour repositories" has shown the neighbours). It joins that dialog,
  which takes four in all ([talking.md](talking.md)); what does not fit goes first, in a
  dialog of its own, so that "Shall I build it?" stays the last question. An optional agent
  is no such occasion: its dialog came before the plan ("After the answer").
- Remote Control and other machine or phone options wait for the hand-over
  ([using-the-team.md](using-the-team.md)); none is a question of the setup.

## A folder inside a repository

`ack-repo inspect` printed `git<TAB>inside<TAB><top>`: the scope is that repository. Before the
scan's question, say the repository root you found ("This folder lies inside the repository
`<top>`.") and ask only whether the team is for the whole repository or for this subpath. The
whole repository: the user starts Claude in `<top>` (Step 2 of SKILL.md); this subpath: the
light form here, as question 1 of [team-analysis.md](team-analysis.md) says for `inside`, with
no second offer of `<top>`. Inside a repository, never ask about the rest of the home folder
and never offer a home survey: a team for several areas is `/agent-setup` in the home folder,
a next step of the hand-over.

## Neighbour repositories

`sibling` lines are a hint from names and metadata; their contents stay unread, since the yes to the
scan's question covers this repository only. No `sibling` line: no family question. Only when the
prefix or a signal makes a family plausible, ask one question that names exactly those neighbours (a
plausible family: the neighbour carries this project's `prefix`, a `-core` name, or a file read here
names it). It is a message of its own, after the answer to the goal and before the plan, and the
only place of this question: what the neighbours show shapes the plan and its recommendation, so
they are read before it is written, never after its dialog. "May I look at `<a>` and `<b>` to see
whether they share a core with this project? I would read their README and manifests only." Read
their contents only after that yes, as this repository's list above; then question 3 of
team-analysis.md decides the family, in the plan's dialog. There is never a general question
about the home folder from inside a project, and a neighbour that yes did not name stays unread.
