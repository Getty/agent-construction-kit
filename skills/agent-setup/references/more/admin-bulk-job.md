# The bulk job: one change in many areas

Way 4 of "Handing work to an area" in [../kind-admin.md](../kind-admin.md). Read when the admin's
skill `<prefix>-hub` is written: the section below goes into it, so that a session in the admin
follows it without this kit. Examples: bring the teams to a new version of the kit, remove a
retired plugin, rename a shared skill.

```markdown
## A bulk job

One and the same change in several areas is the one exception to "never edit or commit in an
area's folder", and only under one yes of the user, given for its scope:

- Before: one message says what changes; in which areas (`AREAS` rows by folder, or a filter on
  them, such as every `software` row); how (this session itself in each area's folder, or a
  headless run there), and for headless runs their permission mode; what it costs (each headless
  run is a paid session of its own); and whether each area gets a local commit (of team files only
  where "Whose repository" in [../team-analysis.md](../team-analysis.md) allows it). Then one yes/no
  question. That yes covers every area and every headless run in that scope, with no question per
  area or per run. Anything outside it is a new question: another area, another change, a fix the
  change turns out to need.
- Never with that yes: push, tag, release, publishing. Each needs the user's own word.
- Per area, one after another: first `ack-team check "<folder>"` and
  `git -C "<folder>" status --short` (in a `private` row only its line count); uncommitted work
  there: skip the area, the user's work is not mixed in. Then the change: by a headless run there
  (way 3, on a card there, with that area's own team), or by this session itself, which then
  works as that area's main agent: by its committed rules, `OWNERS` and commit style, never
  starting its agents from here. In a `private` row only the team's own files (`.claude/`,
  `CLAUDE.md`, `OWNERS`, the board, the ACK file), nothing else read. Then
  `ack-team check "<folder>"` again, and the check the area's rules name. This session commits
  its own work in an area only where the yes said so and the area's rules header says
  `committer=main`; another committer gets a card there to commit it. A headless run's card and
  prompt carry the yes's commit choice: no local commit, the run does not commit; a commit
  allowed, the area's team commits by its own life cycle (its committer).
- This job's card holds one line per area: folder, check before and after, the commit or why
  none (skipped, failed, left to its committer). A failure stops only its own area, left as it
  is: report it, go on with the next.
```

Filled: `<folder>` stays, each area's folder from `AREAS` at run time. Without `headless=on` in
the admin's rules header ("The rules header" in kind-admin.md) the headless parts are left out:
the admin does each area itself. The bulk job's yes stands in for way 3's yes per run inside its
scope and sets up nothing, so way 3's setup (`claude-headless`) is still needed. The lines go
into the card's `Notes`, joined by `<br>`; with karr into its `--body`. Claude Code may still ask
before it writes outside the admin's folder: the yes is the go-ahead for the job, not a
permission setting.
