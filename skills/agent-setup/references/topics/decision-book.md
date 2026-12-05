# Topic card: a book of decisions in plain words

## When it fits

A complex situation without code: the user states rules again and again, and new work drifts
from earlier choices. For developers the `adr-auditor` pattern stays as it is
([team-patterns.md](../team-patterns.md)). Ask: "Are there decisions you want kept, so new
work is checked against them?"

## Structure

A decision book: one file of short entries in everyday words, "we decided X because Y",
written by the AI from what the user says. A watcher agent (read-only) checks new work
against the book and reports contradictions; it decides nothing. The book is a rule in a
different form than a prompt rule, so the AI stays on track.

A decision about the project itself (who may change what, approvals, style) is written into
the project in the project's own words. Choices about the user's machine stay in the
user-level knowledge ([system-knowledge.md](../system-knowledge.md)), never in the project.

## Questions to deepen

Which decisions matter most? Who may change one? What counts as a contradiction?

## Depth

Entry, checklist and handling of contradictions:
[decision-book-templates.md](depth/decision-book-templates.md).

## Gates

Writing a decision and changing one need the user's yes; nothing leaves the machine without it.
