---
name: agent-setup
description: "Talk through what you do here, then set up AI helpers (an agent team) for this folder, or check the ones it has; in the home folder: for everything you do on this computer."
disable-model-invocation: true
---

# Agent setup

End state: AI helpers that fit what the user does here, one agent for each clearly separate thing the user does: many agents are
welcome, none without a job of its own; built only after a talk and a plan the user accepted ("Recognize" in setup-conversation.md
gives the size per place). Read a file only at the stage that names it (table in Step 3), never ahead.
Typed after the command ("I have a small shop website here", "I have a homelab and want to develop things"): $ARGUMENTS

Not in this version: an issue tracker as the board; asked for, say so and build the team for this folder. Only the machine is
wanted: that is `/agent-machine`; say so and stop. Presets: a skill this session lists whose description calls it a preset for
this kit or says it is loaded before the kit's skill; judge by that listed description alone; never search files, folders or
plugin caches for one: none listed, no preset; load every one yourself (Skill tool); its `## Answer sheet` counts with the plan.

## Talking with the user

- A question ends your message: no tool call follows it, and nothing runs or is decided until the answer is there. One question
  per message, a consent too, in everyday words, never flag names, never again what the user already said; a decision with your
  recommendation (as in Step 0), a question about the user's own work without one. An answer that picks none of the ways you
  offered ("yes" or "that's right" to a choice of three) gets one short question back, never your guess. Count asking messages
  silently, consents included; only after seven tell the user how many remain and offer the minimum.
- Run every kit command yourself; an `ack-*` command is never the user's homework. They type only a sign-in that needs a browser,
  a command of this kit (`/agent-machine`), and what you hand them (`/reload-plugins`, `/exit`, then `claude`).
- After each step, one sentence on what works now. Before the first command, say that Claude Code may ask to allow each one.
- Say why in your reply, never only in your thinking (the user and `/agent-feedback` see only the reply): one sentence per choice
  the user did not make (an agent, topic, place, provider or source; a skipped step; a departure from this text) with its reason
  and what you saw (survey line, file, answer); on a failure or doubt, what you tried, what came back, what you now assume.
- Nothing is written into the project before the user's yes to the short plan (Step 3), except the history of the folder and its
  second copy, each with its own yes. Nothing leaves this machine without their word, given after you said what goes where. What
  you read already goes to this session's model service: before the answer to the question that says so (Step 3), list, search or
  read nothing of theirs (no `ls`, `find`, `du`), only `ack-doctor`, `ack-repo inspect` and `LANG`.
- The user says that nothing may leave the machine or go online: your next message says that this session itself sends what it
  reads to its model service (name it), so that cannot be kept in this session, and asks: "Shall I go on with non-confidential
  material only, only with folders you name, or stop?" No tool call until the answer; then only what works without the network (no
  `skilletor available`, `claude plugin`, `curl`, web search or fetch), and what needs it is named once as "not without your yes".
- Keys stay with the user: never ask for one, never read or write a key file yourself, never print a variable that may hold one.
  If they paste a key into the chat, do not use or repeat it; recommend replacing it at the provider.
- The user may stop at any time: say once what exists by then, and delete nothing unasked.

## Running the commands

The commands are in `../../bin/` from this skill's base directory. Call each by that full path with `bash` in front: `bash "<skill
base dir>/../../bin/ack-doctor"`. A non-zero exit is part of the answer, not a crash; a line or exit code the step does not
explain is in the step's reference (`ack-doctor`, `ack-wrappers`: [providers.md](../agent-machine/references/providers.md)). No
`bash` at all (Windows without Git for Windows): say so, offer `winget install Git.Git`, then a new Claude Code session.

## Step 0: the model of this session

Run `ack-doctor` (it changes none of the user's files; skilletor may fetch its program). Say its findings in everyday words, never
"marketplace", "plugin" or "registry" unexplained: "One free add-on the setup needs is missing: <its effect, one sentence>. May I
set it up? I recommend yes." Use the user's language once they wrote, before that the system's (`LANG`), or ask. Line
`session-model` names the model (`default`: the name your system prompt gives) and, after `via`, a provider's host. Judge it by
that name alone: no web search or fetch, no search in the kit's files or the machine's configuration.

- The name says Opus or Fable: go on. Any other name, or none: one sentence (a smaller model gets more of the setup's lasting
  decisions wrong) and one question: "Shall I go on with this model, build small and leave what is uncertain as a proposal? (For
  Opus or Fable, which I recommend, type `/model` first.)" Then wait; never decide yourself that the model is good enough.

## Step 1: the prerequisites

`claude`, `git`, `marketplace:getty`, `plugin:skilletor`, `plugin:superpowers`, `runtime:skilletor` all `ok`: skip this step,
unless `plugin:superpowers:codex` or `plugin:superpowers:hermes` warns that superpowers is missing or not enabled. Else fix only
those, each in one question as in Step 0, by step 1 of [machine.md](../agent-machine/references/machine.md). On Claude Code
superpowers is required: no yes, no team. On Codex and Hermes the doctor only warns (exit 0): offer it; on a no go on without the
brainstorming, say what is missing, and no rule names superpowers as installed. Then the user types `/reload-plugins`.

## Step 2: where the command was typed

`ack-repo inspect` here. Its lines are read with the plan; only a `git` line other than `ok` or `missing` sends you to "Reading
the repository" in team-analysis.md now; `ack-repo init` and `ack-repo disk-remote` are offers after the understanding.

- The home folder (`home<TAB><dir>`) is hub mode. Starting there selects no admin and asks no refresh question: the kit's
  starters alone are no earlier setup. Step 3 first, then [team-home.md](references/team-home.md) from "The questions, in order".
- An admin folder (its rules header holds `shape=hub`): the kit was here before; "Again in the admin" of team-home.md first,
  before Step 3: its refresh question comes before any scan. Building an admin: [kind-admin.md](references/kind-admin.md).
- A desktop or drive is no project: ask where it is, or suggest a new folder ("Where folders go" in team-home.md); the user types
  `/exit`, starts Claude there (`cd "<folder>"`, then `claude`) and types `/agent-setup`.
- Agents exist, in no admin folder: read "An existing team" in team-analysis.md now; no scan, topics or brainstorming. Built by
  the kit (a committed rules file whose first line starts with `<!-- ack:`): an update. After Step 1 ask first what to refresh
  now: the machine and its model services (`/agent-machine`), a new area (`/agent-setup` in the home folder), this team, or
  everything checked once (`ack-doctor`, then this team). Built by hand (no such line): no refresh question. Then `ack-team
  check`; never overwrite an agent file unasked. A wanted change gets its plan and yes (Step 3, item 5), then Steps 4 to 6.

## Step 3: talk first, then the plan

No `team-*.md` before the confirmed understanding unless Step 2 sends you there; Step 4's build files wait for the plan's yes.

| Stage | What happens | Read then, not before |
|---|---|---|
| 1. **Scan** | say once where what you read goes, ask which folder stays closed, wait for the answer; then scan only this place (the home folder: `ack-survey`, after its one yes) | [setup-conversation.md](references/setup-conversation.md), its head [house-and-goals.md](references/house-and-goals.md), the notes [system-knowledge.md](references/system-knowledge.md) |
| 2. **Understanding** (mandatory) | mirror back at once, no tool call before it; one open question, then "This is what I understood: ..." and the user's yes; only then more (`ack-survey signals`, other systems), each after its own question | nothing new; after the yes, a system the user lets you reach: [reaching-systems.md](references/reaching-systems.md) |
| 3. **Topics and skills** | the topics the user confirmed, at most three now; then a skill only for a named gap, usually none to two per agent ("Search and rate" in skill-search.md), never a topic's list; each source after its own yes | `share/activities.yaml`, the card of each confirmed topic, [skill-search.md](references/skill-search.md) |
| 4. **Brainstorming** | only where the confirmed picture leaves a real choice of structure (`superpowers:brainstorming`; on Hermes `skill_view`), as a talk: its document and plan steps are replaced by item 5 | nothing new |
| 5. **The plan** | "From one sentence to a structure", "The questions, in order" and "The plan", which ends "Shall I build it?"; only a yes leads on | [team-analysis.md](references/team-analysis.md) to the end of "The plan", and what its questions name ([team-answer-sheet.md](references/team-answer-sheet.md), [team-second-copy.md](references/team-second-copy.md)); hub mode: the files of Step 2 |

"Only the bare minimum", said at any point: one question, then item 5 in the light form.

## Step 4: build

The light form ("The light form" in setup-conversation.md): its agreed files, its check by hand, then Step 6. A team: "After the
yes: build order" in team-analysis.md, items 1 to 7 in order, each with the file it links:
[team-agents.md](references/team-agents.md) (more patterns: [team-patterns.md](references/team-patterns.md), outside web pages
[web-research.md](references/web-research.md)), [team-ownership.md](references/team-ownership.md),
[team-rules.md](references/team-rules.md), [team-board.md](references/team-board.md); a family also
[team-family.md](references/team-family.md), no code also [team-without-code.md](references/team-without-code.md).

## Step 5: check

"Verification" in team-rules.md: `ack-team check` until no line says `missing`, and its skill probe; then build items 9 and 10.

## Step 6: hand-over

One message as in [using-the-team.md](references/using-the-team.md): its fixed start sentence and this folder's full path; `/exit`
and `claude` first (Claude Code loads agents only when a session starts); Remote Control; its "Next steps" that apply:
`/agent-tune`, `/agent-setup` in the home folder for several areas (the computer then looked after by the admin on every
platform), a preset's starters that `ack-wrappers list` shows `absent`: `/agent-machine` in the new session after the restart.
