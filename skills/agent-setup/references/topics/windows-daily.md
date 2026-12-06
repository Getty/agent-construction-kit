# Topic card: everyday Windows problems

## When it fits

Only where the platform line says `windows`. Say that a pattern exists (a main agent with
one specialist per everyday problem, here called the Windows agent) and ask whether the user
wants it; never create it unasked. Ask: "What bothers you on this computer, or should be looked
after: updates, backup, disk space, printer, office, browser, text from images, dictation? I
recommend one helper for each problem you name."

## Structure

A main agent in a folder of its own: it coordinates and commits; changes to the machine only
through the specialists. One specialist per problem the user names, without an upper limit:
many agents are right here, each clearly tied to one thing the user does. Examples: updates
and drivers, backup, WSL, disk space and clean-up, PATH and Git for Windows, printer, office,
browser, text from images, dictation; problems not named stay out. With an admin, the card
for this computer of [kind-admin.md](../kind-admin.md) is this topic: the team is built from
that card later, in a folder of its own like any area; the assistant only points to it. The
kit ships no skill of verified facts for any of them: each specialist starts with the card
"collect and verify the facts for <problem>", and its skill is written from that finding. A
start-menu shortcut of its own and a scheduled watcher are later cards, only on request.
Results go to a fixed folder.

## Rules to carry

Never read profile or key files; never close a program unasked; a copy before a settings
change; an elevation prompt (UAC) is never confirmed by the agent: give the human the
finished command.

## Questions to deepen

Which problems, in which order? Where should results land? What may never be touched?

## Freshness

Every tool, command and setting: from the vendor's current documentation for this Windows
version.

## Gates

Anything that changes settings, installs or closes software waits for the user's yes.
