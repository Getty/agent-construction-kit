# Topic card: software development

## When it fits

Signals: `git`, language tags, `docker`, an editor tag; project files, tests, CI.
Ask: "Which projects do you work on, and do they have tests?"

## Structure

Per project folder a worker and a reviewer (the core); a test-writer, scout or
release-manager only with a stated reason ([team-agents.md](../team-agents.md)). A hub only
when several repositories belong together and the user says yes
([team-family.md](../team-family.md)). The check command and who commits go into the
project rules ([team-rules.md](../team-rules.md)).

## Skills

The base: superpowers (Step 1 sets it up). By language and tool from the sources the topic names
(share/activities.yaml); install only what the project's work needs, onto the agent that
uses it ([skill-search.md](../skill-search.md)). For an agent host: "Agent hosts" below.

## Agent hosts

A project that builds an agent or an extension for an agent host has a named gap
([skill-search.md](../skill-search.md)): the agents write code for that host, and its
skills fill it. Ask which host first; the signs below are hints, never a verdict. Propose
the skills like any other, with the reason, onto the agents that write and check the host
code (the worker and the reviewer), never every role. A project for several hosts gets the
skills of each host; host skills may go past the usual two per agent. A host's source not
added yet: propose that source first, as "Trust and freshness" in skill-search.md says.
Check the names in the source (`skilletor available` once it is added, before that the
source repository at the revision the plan shows, for `Getty/skills` its branch head); a name
not in it: say so and propose the rest.

| Host | Hints | Skills | Source |
|---|---|---|---|
| Claude Code | `.claude-plugin/plugin.json`, `marketplace.json`, `hooks/hooks.json`, `claude -p` in the code | `claude-code-plugin-engineering`; `claude-headless`, `claude-cross-session` only when the project starts or reaches sessions | `Getty/skills` |
| Codex | `.codex-plugin/`, `AGENTS.md` as the product, `codex exec` in the code | `codex-plugin-engineering`; `codex-headless`, `codex-cross-session` only when the project starts or reaches sessions | `Getty/skills` |
| Hermes Agent | `plugin.yaml` with `kind:` or `requires_hermes`, `register(ctx)`, an import from `hermes_*` | `hermes-agent-docs`; `hermes-plugin-engineering` for a plugin | `Getty/skills` |
| getty-bun | `@getty/agent-bun-runtime` in `package.json`, `bootstrap/getty-bun.*` | `getty-bun-integration` | `Getty/agent-bun-runtime` (its `skills/`) |

`Getty/skills` is one of the kit's own sources and follows its branch;
`Getty/agent-bun-runtime` is not, so it is pinned like every other source
([skill-search.md](../skill-search.md), "Trust and freshness").

## Questions to deepen

How is work checked? Who publishes, and where? What may never be pushed unasked?

## Gates

Push, release, publish and a write on a public tracker wait for the user's word; local
commits do not.

## Freshness

Tools and versions: first from the project's own files (lock file, CI), then from the
current release page; never from memory.
