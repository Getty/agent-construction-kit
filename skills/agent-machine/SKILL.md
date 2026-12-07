---
name: agent-machine
description: "Set up this machine for agent teams: plugins, and claude_with_<provider> starters for other model services."
disable-model-invocation: true
---

# Agent machine

End state: the machine is ready for agent teams and, if the user wants other model
services, one working `claude_with_<name>` starter per service (a ChatGPT subscription,
DeepSeek, a local model); they need to know nothing about the kit. Open a reference when
its step names it, not before. Steps 0 to 2, then offer `/agent-setup`. Typed in any
folder, a project's subfolder too, it checks the machine the same way: the folder changes
nothing here.

Presets: a skill this session lists whose description calls it a preset for this kit (it
may name `/agent-setup`) or says it is loaded before the kit's skill; judge by that listed
description alone; never search files, folders or plugin caches for one: none listed, no
preset; load every one yourself (Skill tool) and take its `provider` line from its
`## Answer sheet`
([team-answer-sheet.md](../agent-setup/references/team-answer-sheet.md)). Step 2 of machine.md
asks openly: start from the preset's providers (offer those first), then ask whether
anything else is wanted. `none`: no starters from the preset.

A look at what is on this computer (projects, services, other systems) belongs to
`/agent-setup` typed in the home folder. Asked for: say so in a sentence and go on here.

## Talking with the user

- Run every kit command yourself; an `ack-*` command is never the user's homework. They
  type only a sign-in that needs a browser, their key into an editor, and what you hand
  them to type (`/reload-plugins`, `/exit`, the start command, `/agent-setup`).
- The start command is the one this session started with: what
  `printf '%s' "${ACK_STARTER:-}"` prints, `claude` when empty. Each restart or change of
  folder you hand over names it, never as a placeholder: `/exit`, then `cd "<folder>"` and
  the start command. Empty, but `session-model` names a host after `via` (a starter the kit
  did not make): ask once how they start this session; use that.
- Ask as [talking.md](../agent-setup/references/talking.md) says, alike in all four commands:
  one decision per message, the question dialog, the user's language. Each with your
  recommendation, in everyday words ("Should this starter ask you before it changes files?
  I recommend yes."), never flag names.
- After each step, one sentence on what works now. Before the first command, say that
  Claude Code may ask them to allow each command: that is its normal safety question.
- Say why in your reply, never only in your thinking (the user and `/agent-feedback` see
  only the reply): one sentence per choice the user did not make (an agent, topic, place,
  provider or source; a skipped step; a departure from this text) with its reason and what
  you saw (survey line, file, answer); on a failure or doubt, what you tried, what came
  back, what you now assume.
- Nothing leaves this machine without their word, given after you said what goes where.
- Keys stay with the user: never ask for one, never read or write a key file yourself,
  never print a variable that may hold one. If they paste a key into the chat, do not
  use or repeat it; recommend replacing it at the provider, as it now sits in the chat.
- The user may stop at any time: say once what exists by then, delete nothing unasked, and
  name `/agent-feedback`.
- After the setup, one line per starter you created: the name to type and what it
  is for, e.g. "`claude_with_minimax`: Claude Code on MiniMax, asks before each action."
  If PATH was changed, add once that the starters work from a new terminal window on.

## Running the commands

The base directory of this skill is shown when it loads; the commands are in `../../bin/`
from there. Call each by that full path with `bash` in front, which also works on
Windows: `bash "<skill base dir>/../../bin/ack-doctor"`. They print tab-separated lines;
a non-zero exit is part of the answer, not a crash; each line and exit code, with its
next step, is in the step's reference (`ack-doctor`, `ack-wrappers`: [references/providers.md](references/providers.md)).
If `bash` itself is not found (Windows without Git for Windows), say exactly that, offer
to run `winget install Git.Git`, and start over in a new Claude Code session afterwards.

## Step 0: the model of this session

Run `ack-doctor` (it changes none of the user's files; skilletor may fetch and cache its
program). Line `session-model` names the model (`default`: the name your system prompt
gives) and, after `via`, a provider's host. Judge it by that name alone: no web search or
fetch, no search in the kit's files or the machine's configuration.

- The name says Opus or Fable, no host after `via`: go on.
- Any other name, or none: one sentence (a smaller model gets more of the setup's lasting
  decisions wrong, unnoticed) and one question: "Shall I go on with this model? (For Opus or
  Fable, which I recommend, type `/model` first.)" Then wait; never decide yourself that the
  model is good enough. In the finished team, the model follows the work.
- A host after `via` (a starter for another service): the same question without the `/model`
  part; say that Opus and Fable need a Claude account, and that a provider's model slots are
  often one and the same model.

## Step 1: the machine

The kit was here before (a `wrapper:<name>` line with `ok`: a starter it made): an update.
Before machine.md, first one question: what to refresh now: the plugins, a starter (named:
test it, its permissions, its key), a new model service, the Start-menu entry (Windows:
`ack-machine shortcut --show` names it), the daily update (its state from
`ack-machine upgrade --status`: a schedule or none, the last run ok, with warnings or failed,
its date, a login warning), or everything checked once; then only the steps that way needs,
and the same end as below.

[references/machine.md](references/machine.md) from its step 1 (it opens
[references/openai-proxy.md](references/openai-proxy.md) and [references/other-services.md](references/other-services.md)
where they apply); on Windows, step 5 of machine.md (a Start-menu entry); then Step 2.

## Step 2: the daily update

Run `ack-machine upgrade --status` (it changes nothing); its lines and next steps (a schedule
already there, no scheduler, the Linux linger hint): step 6 of machine.md. No schedule yet: ask
"Should this computer update Claude Code, the plugins and the skills by itself every day? I
recommend yes." in the user's language, and before the question one sentence: the method
(Windows Task Scheduler, a systemd user timer, a launchd agent), the time (04:00 suggested),
what runs (Claude Code, the plugins, the skills through skilletor), where the log is (the `log`
line, by default `upgrade.log` below `~/.getty`) and how to remove it (they ask in any
session; you run `ack-machine upgrade --remove`). Set it up only after their yes:
`ack-machine upgrade --schedule` (another time: `--schedule=<HH:MM>`). Never a Claude Code
mechanism for it (no scheduled tasks or routines of Claude, no `/loop`, no hooks, no Claude
session as the clock): those need a valid login and a session, while the update must run with
an expired login too and report exactly that.

Then one line per starter (above), and the offer of a team: "Shall I also build a team of
agents for one of your projects? I recommend it." Claude cannot start a command, so the user
types it: `/agent-setup` (in full `/agent-construction-kit:agent-setup`). For this folder: if a
plugin was installed, they type `/reload-plugins` first. Another folder: they type `/exit`, then
`cd "<folder>"` and the start command there, then `/agent-setup`.
