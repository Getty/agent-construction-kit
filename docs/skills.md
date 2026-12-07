# Skills

How a team reuses skills you already have, and how to keep your own collection. Back to
the [README](../README.md).

## Reusing skills

Each team gets a project skill, `<prefix>-core` (`harbor-core` in
[the example](examples.md#example-a-team-for-a-software-project)), written from your
repository. Know-how you want in more than one project belongs in skills of its own:
skilletor installs them into each project and keeps them current. Before the kit writes a
skill, it uses what you already have: the skills installed here and the catalogs of the
sources you trust.

Beside your sources and `Getty/skills`, the kit brings an index of outside collections,
each read at a fixed commit with its licence, risks and a few chosen skills, each with its
topic ([share/skill-index.yaml](../share/skill-index.yaml)): `coreyhaines31/marketingskills`,
`phuryn/pm-skills`, `deanpeters/Product-Manager-Skills`, `K-Dense-AI/scientific-agent-skills`,
`anthropics/knowledge-work-plugins`, `anthropics/skills`, `alirezarezvani/claude-skills`,
`wondelai/skills`, `obsidianmd/obsidian-skills`, `jtydhr88/screenwriting-skills`,
`JimLiu/baoyu-skills`, `calesthio/generative-media-skills` and
`adriendelmas/pattern-making-skill`, and the list `VoltAgent/awesome-agent-skills` to browse
when you want more. The kit proposes one only for a gap no other source fills, checks it
again first and installs nothing without your yes.

A preset is a skill the session lists whose description names this kit's commands and
that has a `## Answer sheet` section: `/agent-setup` and `/agent-machine` load it
themselves and ask only what it leaves open. Nothing is searched for or installed on the
kit's own initiative. With a preset, every team of a company, or of one person, starts
from the same answers: board, skill sources, roles, starters. The format is in
[team-answer-sheet.md](../skills/agent-setup/references/team-answer-sheet.md).

You may keep your own collection of skills in a local folder, a private repository or a
hosted source; it holds `skills/<name>/SKILL.md`. Add it to a project and install from it
with `skilletor add mine "<local-directory-or-private-address>" --project` and
`skilletor install <name>@mine --project`. Edit a managed skill in its source, then run
`skilletor sync`; never hand-edit an installed copy. Choosing a collection does not create
a remote, publish or push it.
