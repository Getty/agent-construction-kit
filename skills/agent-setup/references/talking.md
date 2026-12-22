# Talking with the user: the rules of all four commands

`/agent-setup`, `/agent-machine`, `/agent-tune` and `/agent-feedback` ask the same way. Each
command's "Talking with the user" points here; what it says itself comes on top.

## Contents

- One decision per message
- The question dialog
- Without the dialog
- The language
- What is worth asking
- When something goes wrong

## One decision per message

- A question ends your message: no tool call follows it, and nothing runs or is decided
  until the answer is there.
- One decision per message, never a form. Questions whose answers hang together go into
  that one message: the first asked openly or with your recommendation, the ones that
  follow from it as defaults beside it ("If yes, I take X and Y; say if not."). Two or
  three follow-ups with a good default once the first is known are no questions of their
  own.
- What has a good default is a plan line with that default, not a question: keeping the
  notes, the team's name, the board.
- A mirror of what you understood carries no question of its own when a question follows:
  the message ends with that one question.
- Count the asking messages silently; a consent (a yes to read, install, send or write)
  does not count. After seven, ask once whether to keep it shorter, and offer the minimum;
  never a number of questions still to come, since you cannot know it.
- Never ask again what the user already said. An answer that picks none of the ways you
  offered ("yes" to a choice of three) gets one short question back, never your guess.

## The question dialog

In Claude Code, a yes/no or a choice question goes through the tool `AskUserQuestion`
(`header` at most 12 characters; up to four questions in one call):

- Each question has 2 to 4 options. The field for the user's own text ("Other") comes by
  itself: never add one.
- Your recommendation is the first option; its label ends with "(recommended)" in the
  user's language.
- Topics and activities to pick: `multiSelect: true`.
- Up to four questions that hang together go into one call: the bundling above.
- Each question stands on its own: the dialog may hide your message, so it names what it
  asks about ("Keep a history of `~/tax-2026`?", not "This one?").

Text stays, never the dialog, for an open question ("What do you do here, and where do you
lose track?"), for the mirror of what you understood, and for the plan as a whole: the plan
stands as text in your message, and only its yes, with the few questions that hang on it,
may be the dialog after it.

## Without the dialog

Codex, Hermes, or a run where the tool is not allowed (`claude -p`): the same question as
text, its options numbered, your recommendation marked ("1. Yes (recommended)"), so the
user answers with a number or in words ("yes, and 5").

## The language

Talk in the user's language once they wrote; before that the system's (`LANG`), or ask. What
you write for the user is in that language too: cards, the checklist of a folder without
code, the ACK file ([ack-file.md](ack-file.md)), the team section of `CLAUDE.md`. Fixed
words stay English, since programs and agents read them: file and agent names, the board's
headings, keys and headers, frontmatter. The kit's own words stay the same in every message:
a team, an area (a folder with its team), the admin on top, the assistant.

## What is worth asking

- Never offer a choice the user cannot sensibly make: do the obvious default and say it as a plan
  line, with its effect ("The board is the file `BOARD.md`; karr can come later.").
- Say the status, never the internal mechanics: what works now and what the user gets, not
  which command, flag or file did it. The file a fact was seen in is no mechanics: name it.
- Ask only where the answer materially changes the result. Keep apart what you saw, what you
  concluded and what is unknown; an unknown that changes nothing stays a line, not a question.

## When something goes wrong

At every failure you report, when the user stops, and in the "Next steps" of a hand-over,
name the way to report it: "Type `/agent-feedback`: it writes one file for the kit's
developer, on this computer; nothing is sent."
