# A folder without code

For a folder that holds no code and no tests (notes, texts, documents, a collection), or
an empty one for something other than software. Derive the selected capabilities from its
deliverables, workflow, knowledge and authority rather than a fixed or universal roster; use
[team-agents.md](team-agents.md) only for optional patterns. The checklist replaces a program
test where that is the observable acceptance check.

## Contents

- The check: a checklist
- Capabilities and base skills
- Words in the templates
- The secrets hazard

## The check: a checklist

`<check>` is `git diff --check` (no stray spaces, no conflict marks left over) and a
checklist of three to six points in `<prefix>-core`, section `## Check`. The points come
from the answer to "How can you tell that a piece of work here is right?" ("How work is
checked" in [team-analysis.md](team-analysis.md)), from what you read, and in an empty folder from what
the user said will be made here. Derive them from the result first: every expected document
is there, sums and units agree, each claim has a source, open exceptions stay visible. A
receipt collection: complete, no duplicates, the sums match the statements; research: every
claim sourced, uncertainty marked; an export: schema, types, nothing missing. Form points (a
naming scheme, a title line, a date format) follow where they serve the result. Each point
is one line a reader can tick off: "Every receipt in the list has its file." A point that
can be measured is checked by a command where one exists (a count, a sum); a judgement call
stays marked as one. The plan names the checklist; the user may change any point.
Rules the user keeps repeating, and work that drifts from earlier choices: offer a book of
decisions next to the checklist ([topics/decision-book.md](topics/decision-book.md)).

In the project rules, "Check and commits" reads: "`git diff --check` and the checklist in
`<prefix>-core` are the check; a card is done only when both pass, because <reason>."
The worker and whoever checks before the commit (the reviewer when the plan selected one,
otherwise the main agent) go through the checklist point by point and report each one.

## Capabilities and base skills

Choose only capabilities justified by the material's deliverables, workflow, knowledge and
authority. A direct, well-bounded update can have one owner; use an independent check only
when the checklist or approval boundary needs it. Do not add a test-writing pattern when
nothing runs as a program, and do not fill a fixed roster.

Give a selected author or reviewer `superpowers:verification-before-completion` for proof
before "done"; no team is built without superpowers (Step 1), so it is always there. A selected committer,
documentation specialist, researcher or investigator follows its accepted routing, not a default role name.

## Words in the templates

Where a selected optional pattern speaks of code, tests or a changelog, these replacements are
allowed, and only these; everything else stays as written.

| Template | Here |
|---|---|
| "code" (plan, Lanes, `CLAUDE.md`: "changes the code") | the folder's material, in the user's word: "the notes", "the texts" |
| worker `description`: "implements, refactors and debugs code" | "writes, updates and reorganizes <material>" |
| reviewer `description` and `CLAUDE.md`: "runs the tests" | "runs the check" |
| Lanes: "code under `<paths>`" | "<material> under `<paths>`" |
| release manager: "and the changelog entry", "changelog" | dropped when the folder keeps no changelog |
| Lanes: "commits, changelog, release check" | "commits", plus "release check" only when something is released |

## The secrets hazard

A folder about accounts, portals, banking, insurance or personal documents, or one where
such things turn up while reading: the Hazards section of the project rules always gets
this line, and `<prefix>-core` repeats it:

```markdown
- Login names, passwords, PINs, account and card numbers never go into notes, lists,
  cards or commits, not even in part: git keeps every version, so a secret once committed
  stays in the history. Write where it is kept instead ("in the password manager").
```

A secret you find while reading, in a file the first commit would take: never quote it;
name the file in the plan as one to keep out (into `.gitignore`), and tell the user why.
