# Using the team: the hand-over

What you tell the user when the team is built and checked, in plain words, and what
stays in `CLAUDE.md` for later (its section: [team-rules.md](team-rules.md)). Say it in
one message; offer Remote Control at the end, in a sentence, only when the start command is
`claude`, and explain it only on a yes.

## Contents

- The hand-over message
- Giving work
- Nothing leaves without your word
- Remote Control: the team on the phone
- The Start menu
- Next steps
- With a hub

## The hand-over message

Example for `harbor`, started with `claude_with_minimax`, with a copy on the drive 'BACKUP':

> The team for `harbor` is ready and checked.
> - Start Claude in this folder. The session you talk to hands the work to the right
>   agent.
> - First type `/exit`, then start `claude_with_minimax` in this folder again: the agents
>   exist only for sessions started after they were written.
> - Always start with `claude_with_minimax`, never with `claude`: only it reaches MiniMax.
> - Give work in one sentence, as you would to a colleague. Small things, like a typo or
>   a question, the session does itself; everything else becomes a card in `BOARD.md`,
>   goes to an agent, is checked by `harbor-reviewer` and saved as a commit.
> - The first cards in `BOARD.md`: c1 "Tests for the checkout", c2 "Decide the shipping
>   costs", which needs your answer: which countries you ship to.
> - Nothing is uploaded, released or posted without your word. The one exception you
>   allowed: the copy on 'BACKUP' is updated after every saved change.
> - "Only reads" or "only this server" in an agent's text, and the git commands the house
>   rules keep from the agents, are instructions they follow; enforced are the tools an agent
>   does not get, the rights of the access it uses, and the commands `.claude/settings.json`
>   blocks or asks about, in the forms it names.
> - Everything I set up is saved as one commit, here and on 'BACKUP'.
> - Following the team from your phone (Remote Control) needs Claude itself with a
>   subscription; through MiniMax it does not work.
> - Something went wrong or felt odd: type `/agent-feedback`. It writes one file for the
>   kit's developer, on this computer; nothing is sent.

The start sentence is fixed: "Start Claude in this folder. The session you talk to hands
the work to the right agent." Say it in the user's language, translated faithfully; in
`CLAUDE.md` it stays English, like the rest of that file. Every `/exit` line names the start
command ("Talking with the user" in SKILL.md), filled in; when it is not `claude`, the line
"Always start with ..., never with `claude`" says it once, plainly, with the service it reaches.
Say once which limits are instructions (read only, only this system, the git commands of
the house rule `git-shared-tree`) and which are enforced (whole tools named in
`disallowedTools` of an agent file, the rights of the access an agent uses, and the two
`public-push` forms in `.claude/settings.json` when the header selects them); for another system,
recommend an access with read rights only where it has one. `publish-gate` remains a behavioral
rule: A private project has no enforced settings prompt. Name each first card
([team-board.md](team-board.md)) and, for one that needs the user's input, what it needs;
none: say the board is empty. Name what `ack-team check` reported as `warn` in one
sentence each, and what you left out on purpose (a second copy declined, no tests yet).
Media, archives or files over about 50 MB left out of the history: "These files have no undo
and are not in the second copy."
The last lines follow the second copy:

- The team's files kept out of the history ("Whose repository" in [team-analysis.md](team-analysis.md)):
  in place of the commit line and the lines below, "Everything I set up stays on this computer
  only: it is in no commit and in no copy of this repository."
- A copy at GitHub or a similar service, file board: "It is not uploaded yet: shall I?"
  After a yes, `git push -u origin <branch>`.
- The same with karr, which sends only its cards: "The board's cards are already in that
  copy, as you allowed. Your files, the team's files and their history are not uploaded
  yet: shall I?"
- A copy on a drive: "Everything is saved here and on <drive>" (with karr the cards too).
- Only on this computer: "It is saved on this computer only."

## Giving work

- One sentence is enough: "The checkout page should show the total with tax." The
  session makes a card, resolves its touched or planned paths through `OWNERS`, hands it to
  that owner, and comes back when the selected check has passed and the committer has saved it.
- "What is open?": the session reads the board and answers; the user can also open
  `BOARD.md` (with karr: `karr board`).
- The session does something itself that an agent should do: "Give that to the
  worker." The project rules say which work goes where.
- An agent does not start: type `/exit` and the start command again. Still not: the
  session runs the check ("Verification" in [team-rules.md](team-rules.md)) and says what
  is wrong.
- A card for something an issue tracker or an error report says: the user copies the
  part that matters into the request; the team never reads those systems on its own.

## Nothing leaves without your word

Commits stay on this computer. Pushing to a remote, releasing, deploying, and writing on
public trackers wait until the user says so, each time; a yes covers what it names
(house rule `publish-gate`). The exceptions are what the project rules write down
with the user's yes: the copy on a drive, updated after every commit, and with karr and a
remote `origin` the board, which karr sends there with every change.

## Remote Control

With Remote Control the user follows a running session from the phone or another
computer: read along, give tasks, answer questions. The kit does not switch it on; it
says how:

- In a running session type `/remote-control`, or start Claude with
  `claude --remote-control`.
- Then open the same session in the Claude app (iOS, Android) under "Code", or on
  claude.ai/code.
- For every session: `/config`, then "Enable Remote Control for all sessions".

It needs the same claude.ai account in both places, a subscription (it does not work
with an API key), and the computer stays on with Claude running. It works only with the
normal `claude`, not with a starter for another service (`claude_with_<name>`): with such a
start command the hand-over says that in one sentence instead of the offer, as above.

## The Start menu

On Windows, after the lines above, one question for all teams built now (the dialog; several
teams: `multiSelect`): "Shall I add an entry to the Start menu that opens <team> in its folder?
I recommend yes." The entry's name is in the user's language ("Open <team>" in English).
Each yes: `ack-machine shortcut --open --dir "<team folder>" --name "<name>"`, with
`--with <p>` when the start command is `claude_with_<p>`. It answers
`shortcut<TAB>created|updated<TAB><path>`, then a `launch` line; a click then starts the start
command in that folder, with no command typed. Exit 2 or 3 (a name Windows cannot take, an
entry of that name the kit did not make): as step 5 of
[machine.md](../../agent-machine/references/machine.md) says. Elsewhere it prints
`shortcut<TAB>skipped`: nothing to offer. The admin's own entries (kind `setup`) follow
team-home.md.

## Next steps

After the hand-over, a sentence or two each, for what applies; nothing else:

- Always: "Something went wrong or felt odd? Type `/agent-feedback`: it writes one file for
  the kit's developer, on this computer; nothing is sent."

- Later work for any other host belongs to `/agent-machine`; it is outside this setup.

- After real work has accumulated, recommend: "You can manually type `/agent-tune`
  (in full `/agent-construction-kit:agent-tune`) to review this team's project-scoped work
  and propose improvements before any change." Claude cannot start it; the user types it. It
  is an explicitly invoked, read-only review; it does not edit, publish or change permissions.
- When project knowledge can help another project, offer once: "You can collect reusable skills in your
  own local, private or shared repository; I can show you how when you want." First look through
  installed skills and trusted source catalogs, then load a relevant one before authoring. An optional
  personal or shared skill collection may be a local or private repository with `skills/<name>/SKILL.md`;
  edit it at the source, then run `skilletor sync`, never hand-edit an installed copy. Choosing one does
  not create a remote, publish or push it.
- The analysis saw several repositories or areas, or the user asked about their machines or
  services, and no admin steers this folder (no `.claude/rules/.local.admin.md`): "Type
  `/agent-setup` in your home folder: it looks, with your permission, at what is on this
  computer and sets up a team for each area you confirm; for several areas it can add one
  folder, the admin, that keeps track of them."
- Only where the user wants this computer itself looked after: "In your home folder,
  `/agent-setup` can set up an assistant that holds a card for this computer's care, on every
  platform; the team for that care you build when you want." On Windows add: "That care
  (updates, installed programs, the search path (PATH) and other settings, services, WSL, Git
  for Windows) is the Windows team, one helper per problem, built from that card; the
  assistant only points to it. A project agent hands such work over instead of changing the
  system on the side."
- Only if the user asked for it, an issue tracker as the board: "That comes with a later
  version of the kit; until then you bring single entries in as cards."
- A preset named starters (`provider`): nothing of that was installed during the build.
  Name each one whose state `ack-wrappers list` shows as `absent` and say that `/agent-machine`
  sets them up: the user types it in the new session, after the `/exit` and the start
  command above.
  Do not set them up inside `/agent-setup`.

## With a hub

Hub mode ([team-home.md](team-home.md)) says these two sentences in its hand-over, with
the real folder names in place of `admin` (the admin's folder) and `developer` (an area's
folder; one sentence per area, or the areas named together); so does the hand-over of a
team the admin adds later:

- With a hub: "Start Claude always in `admin`; it steers the others."
- With a hub: "Start directly in `developer` only to talk with it alone; it then knows
  nothing about the agents around it; it can find out, but never guaranteed."
