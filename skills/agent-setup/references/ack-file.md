# The ACK file: what the setup decided for this project

One small file per project folder keeps the setup's decisions with their reasons, so that an
update, a repair or `/agent-tune` knows them without asking again.

## Contents

- Where it lies
- What goes in
- What never goes in
- Who reads and writes it

## Where it lies

In the project folder, looked for in this order: `ack.md`, `.ack.md`, `.claude/ack.md`; the
first that exists counts. More than one exists: say so, name them and ask which counts; the
others stay as they are. None: a new one is `.ack.md` in the project folder, since it
belongs to no harness (Codex and Hermes work in the same folder) and stays small. A file
the user renamed or moved to one of the three places counts there.

## What goes in

Written in plain words in the user's language ("The language" in [talking.md](talking.md));
the user may change it, and an update keeps their changes. Each entry with its reason:

- the agents, and each one left out on purpose, and why;
- each agent offered and not picked: declined, or optional and when it would help;
- the folders the user closed, and the `private` areas;
- what the user declined (a history, a second copy, karr, a topic), so that no update offers
  it again as new;
- where the team's files go, when "Whose repository" in [team-analysis.md](team-analysis.md) asked: into the
  repository's history, or only on this computer; a copy the user created in the second-copy question: their own;
- preferences for the setup: the light form, the language, few questions;
- whether the project is shared or own ("Reading the repository" in [team-analysis.md](team-analysis.md)): one line
  `Project: shared` or `Project: own`, a comma, then the evidence; those two words stay English in any language,
  since `ack-team check` reads them.

The reasons of "Say why in your reply" (SKILL.md) that concern the team go here as well.

```markdown
# Agent setup of harbor

Written by agent-construction-kit; yours to change. Only the kit's commands read it.

- Agents: `harbor-worker` changes the code; `harbor-reviewer` checks it and runs `npm test`.
- Not built: a scout, since the shop is small enough for the worker to read.
- Offered, not picked: `harbor-docs`, optional: worth it once the help pages grow.
- Closed: `customers/`, never opened.
- Declined: karr (the file board is enough); a hosted copy (the drive copy is enough).
- Project: shared, public on GitHub, with a LICENSE and CONTRIBUTING.md.
- Setup: in English, few questions.
```

## What never goes in

No key or token, no content of the user's files, no customer data, and no path to the notes
at user level ("Projects never point here" in [system-knowledge.md](system-knowledge.md)).
The model services, the starters, the system and the yes to the scan stay in those notes.

## Who reads and writes it

- Only the kit's commands read it: `/agent-setup` at its start (new, existing, update),
  before its first question, and `/agent-tune`. `CLAUDE.md` neither imports nor names it:
  the team works without it.
- The plan names it as a line; build item 6 writes it, item 9 commits it with the team, if at all
  ([team-analysis.md](team-analysis.md)). The light form writes it too, without a commit.
- `ack-team check` names the one that counts, or each when there are several; with `Project: shared` it checks the
  fixed files (`shared` in [team-rules.md](team-rules.md)).
