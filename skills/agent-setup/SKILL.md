---
name: agent-setup
description: "Talk through what you do here, then set up AI helpers (an agent team) for this folder, or check the ones it has; in the home folder: for everything you do on this computer."
disable-model-invocation: true
---

# Agent setup

End state: AI helpers that fit what the user does here, as small as the place allows: one agent with a short `CLAUDE.md`, a
checked team for this folder's project, or, typed in the home folder, a team for each area the user confirms; built only
after a talk and a plan the user accepted. The user need not know the kit. Open a reference only when its step names it.
Typed after the command ("I have a small shop website here", "I have a homelab and want to develop things"): $ARGUMENTS

Not in this version: an issue tracker as the board; asked for, say so in a sentence and build the team for this folder. Only
the machine is wanted: that is `/agent-machine`; say so and stop. Presets: a skill this session lists whose description calls
it a preset for this kit or says it is loaded before the kit's skill (it sees this plugin when `ack-doctor` is on PATH); load
every one yourself (Skill tool) and use its `## Answer sheet` ([team-answer-sheet.md](references/team-answer-sheet.md)).

## Talking with the user

- A question ends your message. Run nothing and decide nothing until the answer is there; what you asked in a message is not
  answered by your next tool call. One question per message, in everyday words, never flag names, never again what the user
  already said; a decision with your recommendation (as in Step 0), a question about the user's own work without one. Count
  every asking message, consents included: after seven, say how many remain and offer the minimum.
- Run every kit command yourself; an `ack-*` command is never the user's homework. They type only a sign-in that needs a
  browser, a command of this kit (`/agent-machine`), and what you hand them (`/reload-plugins`, `/exit`, then `claude`).
- After each step, one sentence on what works now. Before the first command, say that Claude Code may ask them to allow
  each command: that is its normal safety question.
- Nothing is written into the project before the user's yes to the short plan (Step 3), except the history of the folder
  and its second copy, each with its own yes. Nothing leaves this machine without their word, given after you said what goes
  where; what you read already goes to this session's model service, and you say that once before the scan (Step 3).
- Keys stay with the user: never ask for one, never read or write a key file yourself, never print a variable that may hold
  one. If they paste a key into the chat, do not use or repeat it; recommend replacing it at the provider.
- The user may stop at any time: say once what exists by then, and delete nothing unasked.

## Running the commands

The base directory of this skill is shown when it loads; the commands are in `../../bin/` from there. Call each by that full
path with `bash` in front, which also works on Windows: `bash "<skill base dir>/../../bin/ack-doctor"`. They print
tab-separated lines; a non-zero exit is part of the answer, not a crash; a line or exit code the step does not explain is in
the step's reference (`ack-doctor`, `ack-wrappers`: [providers.md](../agent-machine/references/providers.md)). If `bash`
itself is not found (Windows without Git for Windows), say exactly that, offer to run `winget install Git.Git`, and start
over in a new Claude Code session afterwards. No doctor line, exit 1, stderr starting with `getty-bun:`: the starter could
not load Bun (often neither curl nor wget): pass the message on word for word, have one installed with a yes, run again.

## Step 0: the model of this session

Run `ack-doctor` (it changes none of the user's files; skilletor may fetch and cache its program). Say its findings in
everyday words, never "marketplace", "plugin" or "registry" unexplained: "One free add-on the setup needs is missing: <its
effect, one sentence>. May I set it up? I recommend yes." Use the user's language once they wrote, before that the system's
(`LANG`), or ask. Line `session-model`: `default` is the account's default model, `via <host>` another provider; a line
without `via` proves no provider, so take the model your system prompt names, and ask once if provider or tier stay unknown.

- Anthropic's Opus or Fable tier, or another provider's largest model: go on.
- Anything else, local models included: stop. Say why in two sentences: setting up makes decisions every later session
  works with, and a smaller model gets more of them wrong unnoticed. Name the way out (`/model` to switch to Opus or Fable,
  or a restart with the provider's largest model); go on only on the user's explicit word, then with one small setup and
  every uncertain part left as a proposal. In the finished team, the model follows the work.

## Step 1: the prerequisites

`claude`, `git`, `marketplace:getty`, `plugin:skilletor`, `plugin:superpowers`, `runtime:skilletor` all `ok`: skip this step,
unless `plugin:superpowers:codex` or `plugin:superpowers:hermes` warns that superpowers is missing or not enabled ("could not
ask" offers no install: run `ack-doctor` again). Else, each in one question as in Step 0, fix only those by step 1 of
[machine.md](../agent-machine/references/machine.md). On Claude Code superpowers is required: no yes, no team. On Codex and
Hermes the doctor only warns (exit 0): offer it too; on a no go on without the brainstorming, say what is missing, and write
no rule that names superpowers as installed. After an install, the user types `/reload-plugins`.

## Step 2: where the command was typed

`ack-repo inspect` here (it only reads), then "Reading the repository" in [team-analysis.md](references/team-analysis.md).
Nothing is asked or created yet: the folder's history (`ack-repo init`) and its second copy (`ack-repo disk-remote`, or
hosted: [team-second-copy.md](references/team-second-copy.md)) are offers after the understanding.

- The home folder (`home<TAB><dir>`) or an admin folder (its rules header holds `shape=hub`) is hub mode. Starting there
  selects no admin: Step 3 runs first, to the confirmed picture; then [team-home.md](references/team-home.md)
  from "The questions, in order", and [kind-admin.md](references/kind-admin.md) only when the plan holds an admin.
- A desktop or drive is no project: ask where it is, or suggest a new folder for a new project; the user types `/exit`,
  starts Claude there (`cd "<folder>"`, then `claude`) and types `/agent-setup`.
- Agents exist ("An existing team" there): no scan, topics or brainstorming. The light form is read by hand; a team without a
  repository of its own, question 1 first. Then `ack-team check`: say what the team has and lacks; never overwrite an agent
  file unasked, never build a second team. A wanted change gets its plan and yes (Step 3, item 5), then Steps 4 to 6.

## Step 3: talk first, then the plan

Never build before you understand: [setup-conversation.md](references/setup-conversation.md) says how each
part goes; its head is [house-and-goals.md](references/house-and-goals.md). In this order:

1. **Scan**: say once where what you read goes, ask which folder stays closed, wait for the answer; then scan only this place
   (the home folder: `ack-survey`, after its one yes; more with `ack-survey signals`, each source after its own yes).
2. **Understanding** (mandatory): mirror back, one open question, then "This is what I understood: ..." and the user's yes.
3. **Topics and skills**: the cards of the topics the user confirmed, at most three now; then
   [skill-search.md](references/skill-search.md): few skills, each source after its own yes.
4. **Brainstorming**, only where the confirmed picture leaves a real choice of structure (`superpowers:brainstorming`; on
   Hermes `skill_view`), as a talk: its document and plan steps are replaced by item 5.
5. **The plan**: team-analysis.md, "From one sentence to a structure", "The questions, in order" and "The plan", which
   ends "Shall I build it?"; only a yes leads on.

"Only the bare minimum", said at any point: one question, then item 5 in the light form. What you learn about the system
stays at user level, never in a project ([system-knowledge.md](references/system-knowledge.md)); other systems
only with a yes each ([reaching-systems.md](references/reaching-systems.md)).

## Step 4: build

The light form ("The light form" in setup-conversation.md): its agreed files, its check by hand, then Step 6. A team:
"After the yes: build order" in team-analysis.md, items 1 to 7 in order, each with the file it links:
[team-agents.md](references/team-agents.md) (more patterns: [team-patterns.md](references/team-patterns.md), outside web pages [web-research.md](references/web-research.md)), [team-ownership.md](references/team-ownership.md), [team-rules.md](references/team-rules.md), [team-board.md](references/team-board.md); a family also [team-family.md](references/team-family.md), no code also [team-without-code.md](references/team-without-code.md).

## Step 5: check

"Verification" in team-rules.md: `ack-team check` until no line says `missing`, or one needs more than the plan holds (stop
that part and report it), and its skill probe once. Then build-order items 9 and 10: one commit, the drive copy if allowed.

## Step 6: hand-over

One message as in [using-the-team.md](references/using-the-team.md): its fixed start sentence and this folder's full path;
first `/exit` and `claude` here again, since Claude Code loads agents only when a session starts; at the end, Remote Control
in one sentence. Then its "Next steps" that apply, one sentence each: `/agent-tune` after real work, several areas
(`/agent-setup` in the home folder; this computer is then looked after by the admin on every platform), a preset's starters
that `ack-wrappers list` shows `absent`: `/agent-machine` sets them up, typed in the new session after the restart.
