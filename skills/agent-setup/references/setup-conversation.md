# The setup conversation: understand first, then build

Instructions for you, the AI that sets up. Nothing here is a program: you read, ask and
decide with the user. Every stage ends with the user's yes; "only the bare minimum" may be
said at any time and means: the smallest team for this place, no admin, no extras.

## Contents

- The stages
- Recognize
- Scan
- Understand
- Topics
- Skills, then brainstorming
- The standard block
- The plan and the admin
- Hub mode
- What to write where

## The stages

1. Recognize where the command was typed. 2. Scan. 3. **Understand** (mandatory).
4. Topics and skill search. 5. Brainstorming. 6. A plan the user accepts. 7. Build. No stage
is skipped; the head of the whole procedure is [house-and-goals.md](house-and-goals.md).

## Recognize

`ack-repo inspect` and `ack-survey` say where you are. The place sets the size:

| Place | Size |
|---|---|
| a single folder, no repository | one agent or a skill with a short `CLAUDE.md`; no board, no admin, no look at the home folder |
| a repository | one team: worker and reviewer, more only with a stated reason; no admin |
| several repositories the user names | a team each; a lead over them only with the user's yes |
| the home folder | the machine first, then the areas the user confirms; an admin only for several areas ([team-home.md](team-home.md)) |

Offer from below upwards, never force from above: a second area named later is a new offer.

## Scan

Read what the user already told the kit first ([system-knowledge.md](system-knowledge.md)),
so nothing is asked twice. Then, each source after its own yes and saying what is read:
`ack-doctor`, `ack-survey`, `ack-survey signals` (names, counts and dates; `--read SOURCE`
only after a yes for that source). The scan finds hints; a hint is a guess and is said as one.
Never read keys, tokens, `.env` files, password stores or browser profiles.

Two questions belong to the scan, asked in your words, one after the other:

- "Which services are there to manage here? Do you run services of your own?" Sort each
  answer as own (the user runs and answers for it), other's (a provider, an employer or the
  family runs it; only noted: name, what for, where the access lives, never touched) or
  unclear (ask, never guess). Confirm what the scan saw ("I see containers `service-1` and
  `service-2` on `host-a`: are they yours?"); note only a place for access, never a value.
- "Can I reach other systems from here?" with the hints of the scan (host names in the SSH
  configuration, Docker and Kubernetes contexts, mounted network drives). What follows is in
  [reaching-systems.md](reaching-systems.md): one yes per system, nothing connected without it.

## Understand

After the scan you do not fire the next stage. You want to know what the user does and
wants, and you ask them in person.

1. **Mirror back**: say in plain words what you saw and what you conclude ("I see server
   access, Docker and many git folders: it looks as if you run services of your own. Is
   that right?"). Hints are guesses and are said so.
2. **Ask openly before the catalogue asks**: "What do you mainly do here? What annoys you?
   What should the AI do for you?" Only then the catalogue questions. One question per
   message, never a form.
3. **Press until the picture holds**: a contradiction between scan and answer is cleared
   with the user, not silently. What you do not know you ask; what you may not ask or the
   user will not say is recorded as unknown.
4. **Confirm**: sum it up in a few sentences ("This is what I understood: ..."). Only when
   the user says it is right do you go on; otherwise back to 3. The confirmed picture goes,
   with date, into the user-level knowledge ([system-knowledge.md](system-knowledge.md)).

Few good questions, no interrogation; what the scan knows for sure is confirmed, not asked.
The user may stop at any time.

## Topics

Now load `share/activities.yaml` (the path is next to `bin/`: `../../share/activities.yaml`
from this skill's base directory). It lists what you can ask about: signals, an entry
question with your recommendation, a form, the gates, a card and outside skill sources per
topic. You do the matching, not a program: a signal is a hint; the user decides; you may
propose a topic the file does not list. A topic with `platform: windows` only on a Windows
computer, and then you ask whether the user wants it.

Load the card of a confirmed topic, never of all
([topics/](topics/researcher.md) holds one file per topic, named by its `id`); a card points
at deeper files that you load only when you need them. Examples in public texts use
decoration names and the address blocks `192.0.2.0/24`, `198.51.100.0/24` or `192.168.x.x`.

## Skills, then brainstorming

Before the brainstorming, [skill-search.md](skill-search.md): look for skills that help the
confirmed topics, rate them, propose few, bind them sparingly. Then brainstorm with
`superpowers:brainstorming` (Skill tool; on Hermes `skill_view("superpowers:brainstorming")`,
fallback `read_file` on its `SKILL.md`, because the bootstrap is lost after a compaction).
Do not copy that skill's text. Give it: the standard block below, the confirmed picture, the
scan results with the user's yes to each source, and the cards of the confirmed topics.
Brainstorming and the plan stay with you, the main agent: they need the user.

## The standard block

Give the brainstorming these rules, derived from how teams work and not yet measured:

1. The core is a worker and a reviewer; everything else needs a reason in one sentence.
2. Split only at a boundary that helps: other context, other access or authority, or real
   parallelism. Parts that always change together stay with one agent.
3. Group by what the user is responsible for, not by tool; one lead per area holds its
   context and works with specialists for the parts.
4. No split by phase (planner, coder, tester); no catch-all agent; planned agents mostly
   never run, so each role is justified or left out.
5. Long work in an area runs as its own session in that area's folder; short work is a call.
6. A hub needs two things: several areas and the user's yes.
7. Non-developers: the same, with deliverable for code and the user's acceptance list as check.

## The plan and the admin

The plan is one message the user can accept with one yes; it lists the teams, per team the
agents with their one-sentence reasons, the skills and where they attach, the rules, what
is installed and what is not built (proposals). Only after the yes anything is written
([team-analysis.md](team-analysis.md), "The plan" and the build order).

After the brainstorming, propose an admin only where it fits; the form follows the topic
(`shape` in the overview), and agents are named by their purpose, not by a scheme:

- a folder or one repository: no admin;
- several projects on one topic, or a lasting topic: propose a `<topic>-admin`, saying that
  existing projects can hang below it as setups of their own, unchanged;
- a single agent or a skill is often enough, with no admin at all.

An admin is a result like any project: its own folder, team and `CLAUDE.md`. It does not
know this kit's knowledge about the machine; what it needs for its topic is written into its
own files in its own words. The user may refuse any proposal.

## Hub mode

In the home folder or an admin folder the stages run before the questions of
[team-home.md](team-home.md); its survey yes also covers `ack-survey signals`, and what the
understanding stage answered is not asked again there.

## What to write where

Knowledge about the user's system (answers, services, hosts, what is set up) stays in one
place outside every project, at user level ([system-knowledge.md](system-knowledge.md)).
Into a project go only results (agents, rules, skills, `CLAUDE.md`), each line readable
without this kit: no host name, service or answer about the user's system that is not the
project's own, and no pointer to that place. A decision that is the project's own (who may
change what, approvals, style) is written into the project, in its language.
