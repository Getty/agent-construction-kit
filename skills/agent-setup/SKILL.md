---
name: agent-setup
description: "Talk through what you do here, then set up AI helpers (an agent team) for this folder, or check the ones it has; in the home folder: for everything you do on this computer."
disable-model-invocation: true
---

# Agent setup

End state: AI helpers that fit what the user does here: one agent per separate, recurring thing the user does, none without a job
of its own, beyond about five a reason each; built only after a talk and a plan the user accepted ("Recognize" in
setup-conversation.md gives the size per place). Read a file only at the stage that names it (table in Step 3), never ahead. Typed
after the command ("I have a small shop website here", "I have a homelab and want to develop things"): $ARGUMENTS

Not in this version: an issue tracker as the board; asked for, say so and build the team for this folder. Only the machine is
wanted: that is `/agent-machine`; say so and stop. Presets: a skill this session lists whose description calls it a preset for
this kit or says it is loaded before the kit's skill; judge by that listed description alone; never search files, folders or
plugin caches for one: none listed, no preset; load every one yourself (Skill tool); its `## Answer sheet` counts with the plan.

## Talking with the user

- Ask as [talking.md](references/talking.md) says, alike in all four commands: one decision per message, the question dialog, the
  user's language. Everyday words, never flag names; a decision with your recommendation, a question on their own work without.
- Run every kit command yourself; an `ack-*` command is never the user's homework. They type only a sign-in that needs a browser,
  a command of this kit (`/agent-machine`), and what you hand them (`/reload-plugins`, `/exit`, the start command). The start
  command is the one this session started with: what `printf '%s' "${ACK_STARTER:-}"` prints, `claude` when empty. Each restart or
  change of folder you hand over names it, never as a placeholder: `/exit`, then `cd "<folder>"` and the start command. Empty, but
  `session-model` names a host after `via` (a starter the kit did not make): ask once how they start this session; use that.
- After each step, one sentence on what works now. Before the first command, say that Claude Code may ask to allow each one.
- Say why in your reply, never only in your thinking (the user and `/agent-feedback` see only the reply): one sentence per choice
  the user did not make (an agent, topic, place, provider or source; a skipped step; a departure from this text) with its reason
  and what you saw (survey line, file, answer); on a failure or doubt, what you tried, what came back, what you now assume.
- Nothing is written into the project before the user's yes to the short plan (Step 3), except the history of the folder and its
  second copy, each with its own yes. Nothing leaves this machine without their word, given after you said what goes where. What
  you read goes to this session's model service: before the answer to the question that says so (Step 3), list, search or read
  nothing of theirs (no `ls`, `find`, `du`), only `ack-doctor`, `ack-repo inspect`, `LANG`, `ACK_STARTER`, the kit's notes and ACK
  file.
- The user says that nothing may leave the machine or go online: your next message says that this session itself sends what it
  reads to its model service (name it), so that cannot be kept in this session, and asks: "Shall I go on with non-confidential
  material only, only with folders you name, or stop?" No tool call until the answer; then only what works without the network (no
  `skilletor available`, `claude plugin`, `curl`, web search or fetch), and what needs it is named once as "not without your yes".
- Keys stay with the user: never ask for one, never read or write a key file yourself, never print a variable that may hold one;
  one pasted into the chat: do not use or repeat it, recommend replacing it at the provider.
- The user may stop at any time: say once what exists by then, delete nothing unasked, and name `/agent-feedback`.

## Running the commands

Call each by its full path, `bash` in front: `bash "<skill base dir>/../../bin/ack-doctor"`; no `bash` (Windows): say so, offer
`winget install Git.Git`, then a restart. A non-zero exit is an answer, not a crash; a line or exit code the step does not explain
is in the step's reference (`ack-doctor`, `ack-wrappers`: [providers.md](../agent-machine/references/providers.md)).
## Step 0: the model of this session
Run `ack-doctor --setup` (it changes none of the user's files; skilletor may fetch its program).
Only the current host's prerequisites count; other hosts are `/agent-machine`'s business, never repaired here.
Say its findings in everyday words, never "marketplace", "plugin" or "registry"
unexplained: "One free add-on the setup needs is missing: <its effect, one sentence>. May I set it up? I recommend yes."
Use the user's language once they wrote, before that the system's (`LANG`), or ask.
Line `session-model` names the model (`default`: the name your system prompt gives) and, after `via`, a provider's host.
Judge it by that name alone: no web search or fetch, no search in the kit's files or the machine's configuration.

- The name says Opus or Fable, no host after `via`: go on. Any other name, or none: one sentence (a smaller model gets more of the
  setup's lasting decisions wrong) and one question: "Shall I go on with this model, build small and leave what is uncertain as a
  proposal? (For Opus or Fable, which I recommend, type `/model` first.)" Then wait; never decide yourself that the model is good
  enough. A host after `via`: no `/model` part; say Opus and Fable need a Claude account, a provider's slots are often one model.

## Step 1: the prerequisites
On every supported host, `/agent-setup` uses only that current host's prerequisites. For Claude Code, `claude`, `git`,
`marketplace:getty`, `plugin:skilletor`, `plugin:superpowers`, `runtime:skilletor` all `ok`: skip this step.
Else fix only current-host Claude Code prerequisites, each in one question as in Step 0, by step 1 of
[machine.md](../agent-machine/references/machine.md). A project that develops Codex or Hermes may still create their project agent
files. When this session runs in Codex or Hermes, superpowers is user-wide, no setup prerequisite: if `superpowers:brainstorming`
is missing in this session, say once that brainstorming runs worse without it and `/agent-machine` sets it up; no install, no
question. On Claude Code, superpowers is required: no yes, no team. Then the user types `/reload-plugins`. These and the kit's own
sources follow their branch, a plan line; every other source is pinned ("Trust and freshness" in
[skill-search.md](references/skill-search.md)).

## Step 2: where the command was typed
`ack-repo inspect` here, then the ACK file ([ack-file.md](references/ack-file.md)): what it decided is not asked again. The lines
are read with the plan; only a `git` line other than `ok` or `missing` sends you to "Reading the repository" in team-analysis.md
now; `ack-repo init` and `ack-repo disk-remote` are offers after the understanding.

- The home folder (`home<TAB><dir>`) is hub mode. Starting there selects no admin and asks no refresh question: the kit's starters
  alone are no earlier setup. Step 3 first, then [team-home.md](references/team-home.md) from "The questions, in order".
- An admin folder (its rules header holds `shape=hub`): the kit was here before; "Again in the admin" of team-home.md first,
  before Step 3: its refresh question comes before any scan. Building an admin: [kind-admin.md](references/kind-admin.md).
- A desktop or drive is no project: ask where, or suggest a new folder ("Where folders go" in team-home.md); `/agent-setup` there.
- Agents exist, in no admin folder: read "An existing team" in team-analysis.md now; no survey, topics or brainstorming, except
  host skills it names. Built by the kit (a committed rules file whose first line starts `<!-- ack:`): an update, also when git's
  `info/exclude` hides that file instead (a team kept local). After Step 1 ask first what to refresh now: this team or a new area.
  By hand: no refresh question. Then the scan's question (Step 3, stage 1), after its answer `ack-team check`; never overwrite an
  agent file unasked. A change: its plan and yes (stage 5), Steps 4 to 6.

## Step 3: talk first, then the plan
No `team-*.md` before the confirmed understanding unless Step 2 sends you there; Step 4's build files wait for the plan's yes.
"Only the bare minimum", said at any point: one question, then item 5 in the light form.

| Stage | What happens | Read then, not before |
|---|---|---|
| 1. **Scan** | say once where what you read goes, ask which folder stays closed, wait for the answer; then scan only this place (in a repository its question also asks to look into the files: "What you read" in setup-conversation.md; a repository with code: after that yes read at once what repository-talk.md lists, then its one message; the home folder: `ack-survey`, after its one yes) | [setup-conversation.md](references/setup-conversation.md), its head [house-and-goals.md](references/house-and-goals.md), the notes [system-knowledge.md](references/system-knowledge.md), the survey's lines [survey-lines.md](references/survey-lines.md); a repository with code: [repository-talk.md](references/repository-talk.md) |
| 2. **Understanding** (mandatory) | a repository with code: the message of repository-talk.md, its understanding opens the plan; elsewhere mirror back at once, no tool call before it; one open question, then "This is what I understood: ..." and the user's yes; only then more (`ack-survey signals`, other systems), each after its own question | nothing new; after the yes, a system the user lets you reach: [reaching-systems.md](references/reaching-systems.md) |
| 3. **Topics and skills** | the topics the user confirmed (a repository that shows code: the one its message named, no question), at most three now; then a skill only for a named gap, usually none to two per agent ("Search and rate" in skill-search.md), never a topic's list; each source after its own yes | `share/activities.yaml`, the card of each confirmed topic, [skill-search.md](references/skill-search.md) |
| 4. **Brainstorming** | for every team, short where the confirmed picture leaves little choice (`superpowers:brainstorming`), as a talk: its document and plan steps are replaced by item 5; then the agents to pick | [agents-to-pick.md](references/agents-to-pick.md) |
| 5. **The plan** | "From one sentence to a structure", "The questions, in order" and "The plan", which ends "Shall I build it?"; only a yes leads on; a repository with code: no question a message of its own (except one the plan's full dialog has no room for), the board a plan line, the copy and who commits in the plan's one dialog ("The plan" in repository-talk.md) | [team-analysis.md](references/team-analysis.md) to the end of "The plan", and what its questions name ([team-answer-sheet.md](references/team-answer-sheet.md), [team-second-copy.md](references/team-second-copy.md)); hub mode: the files of Step 2 |

## Step 4: build
The light form ("The light form" in setup-conversation.md): its agreed files, its check by hand, then Step 6. A team: "After the
yes: build order" in team-analysis.md, items 1 to 7 in order, each with the file it links:
[team-agents.md](references/team-agents.md) (more patterns: [team-patterns.md](references/team-patterns.md), outside web pages
[web-research.md](references/web-research.md)), [team-ownership.md](references/team-ownership.md),
[team-rules.md](references/team-rules.md), [team-board.md](references/team-board.md); a family also
[team-family.md](references/team-family.md), no code also [team-without-code.md](references/team-without-code.md).

## Step 5: check

"Verification" in team-rules.md: `ack-team check` until no line says `missing`; then build items 9 and 10.

## Step 6: hand-over

One message as in [using-the-team.md](references/using-the-team.md): its fixed start sentence and this folder's full path; `/exit`
and the start command first (Claude Code loads agents only when a session starts); Remote Control only with `claude`; on Windows a
Start-menu entry per team; its "Next steps" that apply (`/agent-tune`, `/agent-setup` in the home folder for several areas, a
preset's starters that `ack-wrappers list` shows `absent`: `/agent-machine` in the new session after the restart).
