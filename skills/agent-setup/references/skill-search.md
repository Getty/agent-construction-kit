# Searching skills that help, and binding them sparingly

After the understanding and before the plan, you search for skills that improve the work of
the confirmed topics. Skills are instructions to the AI, so a skill from outside is an attack
surface as much as a help: nothing without the user's yes and an explanation.

## Contents

- Search and rate
- Trust and freshness
- Binding them sparingly

## Search and rate

Sources: the user's own skill sources (`skilletor available`), the outside sources the
topic names in `share/activities.yaml`, and a search of the web as the `researcher` pattern
does it ([web-research.md](web-research.md)). For each find, rate: use for this topic,
licence, maintainer, how current, and **size** (what it costs in context). Propose few, not
many, each with the reason.

## Trust and freshness

- Say it before the first one: "These are other people's instructions to the AI. I propose
  only these sources, because ..."
- Freshness first: before any proposal check that the source is maintained, its licence,
  its maintainer, the current version, and whether a better or official one exists. Say what
  you checked and when; mark the unchecked. A pointer in the overview is a place to check,
  never a promise; check each address at run time.
- Install through skilletor, one source at a time, and give the source `trust` only after
  the user's yes for it. Pin a tag or a commit, never a moving branch.
- Name a source and a skill only with the proof of the check.

## Binding them sparingly

Tell the user, and put it in the plan:

1. Install only the skills the topic really needs.
2. Attach a skill to the agent that uses it (`skills:` in that agent), not globally, so it
   loads only there.
3. Progressive disclosure: a short description, the rest in references.
4. Shrink long skills with the skill `skill-compressor` where the user's sources offer it;
   if not, say what it does and propose the shrinking by hand. Merge skills that overlap.
5. Bundles and switches per project (skilletor `vars`, bundles), so a skill is active only
   where it is needed.
6. Say honestly what a skill costs in context.
