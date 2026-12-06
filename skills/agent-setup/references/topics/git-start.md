# Topic card: bringing the user to git

## When it fits

A folder with a team and no history is risky: agents change a lot. `ack-repo inspect`
prints `git<TAB>missing`, or the user has never used git. The offer comes after the
understanding, in plain words: question 1 of [team-analysis.md](../team-analysis.md) asks it
(no history in a sync folder). This card is read after its yes, for a user new to git. A no
ends nothing: the light form.

## Structure

Only with a yes, in this order: create the repository (`ack-repo init`; never one inside
another, "Where folders go" in [team-home.md](../team-home.md)), a `.gitignore` that
keeps keys, caches, media, archives and other large files out, a first save of the user's
own files (listed first; other people's documents only after asking), and a second copy,
offered with a recommendation: a drive first, a hosted copy only on request
([team-second-copy.md](../team-second-copy.md)). Plain words for a user who
is no developer: "save", "history", "undo", not "commit", "branch". Usage and commit style
come from git skills of the user's skill sources, where they exist. A board that lives in
git (karr) follows the repository.

## Questions to deepen

Where do the user's files live today? Is there a drive or an account for a second copy?
What must never enter the history (keys, passwords, other people's documents)?

## Depth

[git-for-non-developers.md](depth/git-for-non-developers.md): the plain explanation, what
never goes in, setting up a second copy.

## Gates

Creating a remote and every push wait for an explicit yes, given after you said what leaves
the machine.
