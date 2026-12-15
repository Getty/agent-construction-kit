# Agents to pick: the list after the brainstorming

What the brainstorming of [setup-conversation.md](setup-conversation.md) found becomes a list
the user clicks, after the brainstorming and before the plan; the plan then holds the pick.

## Contents

- The dialog
- What goes into the list
- What happens with the pick

## The dialog

One dialog with two questions ([talking.md](talking.md)). In a repository with code it comes
only when an optional agent with a real trade-off exists; without one the plan's yes covers the
agents ([repository-talk.md](repository-talk.md)).

1. "I recommend these agents: <A>, <B>, <C>. Take them so?" Options: "Yes (recommended)" and
   "Without some" (then ask which); the user's own text comes with the dialog. The dialog
   cannot pre-select an option, so the recommended ones are a question of their own: one
   click takes them all.
2. "Optional, add any?" with `multiSelect`: <D>, <E>, each with one sentence on what it is for
   and why it is optional. The user writes an agent of their own into "Other". More than four
   optional ones: a further question in the same call (up to four questions in all).

Without the dialog (Codex, Hermes, `claude -p`): the same list as text, numbered, the
recommended ones marked, and one line on how to answer ("Answer e.g. `yes, and 5`").

## What goes into the list

- The recommended ones: what the brainstorming settled, each with its one-sentence reason.
- The optional ones follow the same rule: one agent per separate, recurring thing the user
  does, each with a job of its own. No filler: rather two real ones than four made up.
- Each optional one with its reason for being optional, said as when it would help
  ("`homelab-backup`: if you want restores tested").

## What happens with the pick

- An agent the user wrote in is checked like the others: a job of its own? an overlap with
  one already picked? Where it is unclear, one question back.
- The plan names the picked agents. What was not picked goes into the ACK file with its
  reason, as declined or as optional ([ack-file.md](ack-file.md)); an update does not offer
  it again as new.
