# Searching skills that help, and binding them sparingly

After the understanding and before the plan, you search for skills that fill a gap in the
work of the confirmed topics. Skills are instructions to the AI, so a skill from outside is
an attack surface as much as a help: nothing without the user's yes and an explanation.

## Contents

- Search and rate
- Trust and freshness
- Binding them sparingly

## Search and rate

Search only for a gap: a task an agent of the plan has to do that neither the model alone,
the harness's built-in skills, the user's own sources nor `Getty/skills` cover well. Name
the gap in one sentence with the proposal ("the agent writes contracts; nothing here knows
NDA triage, so `triage-nda`"). No gap, no proposal; never a topic's whole list; usually none
to two per agent. Sources, in this order: the user's own skill sources
(`skilletor available`), then the kit's index of outside collections checked at a pin
(`share/skill-index.yaml`, a reserve to look a gap up in, not a list to offer: licence,
risks, the way in, candidates for a gap, each with its topic; one source per skill name;
its `pointers` are repositories to name for their gap, never to install), then the outside
sources the topic names in `share/activities.yaml`; a search of the web
([web-research.md](web-research.md)) only when the user asks for more. For each find, rate:
the gap it fills, licence, maintainer, how current, and **size** (what it costs in context).

## Trust and freshness

- Say it before the first one: "These are other people's instructions to the AI. I propose
  only these sources, because ..."
- Freshness first ("Topics" in [setup-conversation.md](setup-conversation.md)): check that
  the source is maintained, its licence, its maintainer, the current version, and whether a
  better or official one exists. A pointer in the overview is a place to check, never a
  promise. Name a source and a skill only with the proof of the check.
- `skilletor add` already trusts the source it adds, and trust runs that source's
  instructions and code on this machine. So before every command that adds or trusts a
  source (`skilletor add`, `skilletor trust`, a plugin install) show: who it is and its
  address, what it is for, the revision you reviewed (a tag or a commit, never a moving
  branch), its licence, and what trusting it means. Then the user's yes for this source; a
  preset proposes sources and replaces no yes. The kit's own source is shown the same way,
  as a line of the plan.
- One named exception to the pin: the kit's own sources (its marketplace, `Getty/skills`,
  karr) and the plugin a team needs (superpowers) follow their branch, so the kit and its
  rules stay in step; the plan says so in one line ("These follow their branch: ..."). The
  pin below holds for every other source.
- Pin what was accepted: add the source by the link of that tag or commit
  (`https://github.com/<owner>/<repo>/tree/<tag>`), or set `ref` in its entry. After the
  install its entry in `.claude/skilletor.json` must hold that address and `ref`; anything
  else: stop and say so. No pin, no install. A source from the index is added with its listed
  folders, one `--path` each: `skilletor add <id> <add> --path <dir> --path <dir> ... --project`
  (`<add>` the pinned link of its entry): a source added from the index offers only what the
  index lists, never the whole collection.
- A user who wants no skilletor may take a plain copy of the skill folder at that pinned
  commit into the agent's skills folder: after the same checks and the user's yes, it is
  then the user's own copy (no updates, its freshness is theirs), and the collection's
  licence file (the root LICENSE where the folder has none) and a source line (repository,
  commit) go with it, since MIT and Apache-2.0 require the notice; CC BY-NC-SA also wants
  the author, a link to the licence and what was changed.
  A file the skill points at outside its folder comes with neither (the index names them).

## Binding them sparingly

Tell the user, and put it in the plan:

1. Install only the skills that fill a named gap, never what merely fits the topic.
2. Attach a skill to the agent that uses it (`skills:` in that agent), not globally, so it
   loads only there.
3. Progressive disclosure: a short description, the rest in references.
4. A skill that is too long: first look for a smaller one that fits. Shrinking it (the skill
   `skill-compressor`, where the user's sources offer it) or merging two that overlap is
   separate work on a copy the user owns, never an edit of an installed copy.
5. Bundles and switches per project (skilletor `vars`, bundles), so a skill is active only
   where it is needed.
6. Say honestly what a skill costs in context.
