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
uses it ([skill-search.md](../skill-search.md)).

## Questions to deepen

How is work checked? Who publishes, and where? What may never be pushed unasked?

## Gates

Push, release, publish and a write on a public tracker wait for the user's word; local
commits do not.

## Freshness

Tools and versions: first from the project's own files (lock file, CI), then from the
current release page; never from memory.
