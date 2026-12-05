# Templates for a decision book

Loaded only when the book is being set up. The book is a file in the project, in the
project's words.

## An entry

```markdown
## <short title>   (<date>)
We decided: <the decision in one sentence>.
Because: <the reason in one or two sentences>.
It applies to: <what work it covers>.
Until: <a date or an event, or "until changed by the user">.
```

## The checklist of the watcher

For new work: does it touch something an entry covers? Does it follow the entry? If not,
name the entry and the difference. The watcher reports; it changes no file and decides
nothing.

## A contradiction

Two entries that disagree, or work that disagrees with an entry: show both in plain words
and ask the user which holds. Write the answer as a new entry; mark the old one as replaced
(date and reason), never delete it.
