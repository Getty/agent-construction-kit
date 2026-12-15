# The second copy: hosted or on a drive

Question 2 of [team-analysis.md](team-analysis.md), asked only once this folder has a
repository of its own (`git` `ok`, or `created` by question 1) and `ack-repo inspect`
printed no `remote` line: a second copy of the history, so that a broken disk loses
nothing. Offer it with your recommendation; each way needs the user's yes. A folder of code:
run `ack-repo accounts` first, then offer the first way below that fits. A folder without
code (documents, letters, photos): a drive first, and a hosted copy only when the user asks
for one (then `ack-repo accounts`), since it puts those files on a service's computers.

## Contents

- A hosted copy
- A copy on a drive
- Only on this computer

## A hosted copy

`ack-repo accounts` is part of reaching this question, so it runs only after the yes of
"What you read" in [setup-conversation.md](setup-conversation.md). It prints one
`account<TAB><service><TAB><source><TAB><name>` line per account at `github`, `gitlab` or
`codeberg` on this machine: source `gh` or `glab`, that tool is signed in as `<name>`; `ssh`
or `gitconfig`, only the host is known. No line: no account. The lines decide:

- An `account` line with source `gh`: "You have an account at GitHub as `<name>`. I
  suggest a private copy of this project there. Shall I create it? That sends only the
  project's name there; no file is uploaded without your word." Yes:
  `gh repo create <folder name> --private --source . --remote origin` (an empty private
  repository named after the folder). No: as without an account.
- Source `glab`: the same for GitLab ("… at GitLab as `<name>` …"). Yes: in the project
  folder `glab repo create --private` (named after the folder; it adds the remote
  `origin`). No: as without an account.
- Source `ssh` or `gitconfig`, or the user names an account: "Please create an empty
  private repository on the website and give me its address." Then
  `git remote add origin <address>`.

Nothing is pushed there until the hand-over asks ([using-the-team.md](using-the-team.md)).

## A copy on a drive

No account, or a folder without code: look for drives yourself, the folders in
`/media/$USER/` and `/run/media/$USER/` (Linux), in `/Volumes/` (macOS, except the system
disk), drive letters other than `C:` (Windows). A drive whose kind you cannot tell (a
letter, a network share): ask what it is before offering it ("Is '<label>' a USB drive, a
second disk, a network drive or a cloud drive?"). A cloud drive is a hosted copy: only on
the user's request. "I see a drive '<label>'. Shall I keep a second copy of this
project there? I recommend it, and I would update that copy after every saved change,
without asking each time. OK?" Several: name them, ask which. None: "Do you have a USB
drive, a second disk or a network drive for a copy? Plug it in and tell me; I will look
again."

After a yes, `ack-repo disk-remote <drive folder>` creates `<project>.git` there, writes
the remote's push lines and prints `remote<TAB>created<TAB><name><TAB><path>`, then
`push<TAB>ok<TAB>all branches` or `push<TAB>skipped<TAB>no commit yet` (normal). The push
line's third field names what was carried: `all branches`, then `, tags` and `, refs/karr`
when there were any. From then on a plain `git push <name>` carries branches and tags, and
karr's cards to any name but `origin`, which karr syncs itself; a card deleted here stays
on the copy. Exit 2 (folder missing, not writable, inside the project, a name a remote
cannot have) or 3 (a remote of that name points elsewhere, or the folder exists but is not
this remote's copy; nothing changed): relay it, ask for another folder or name; exit 2
because this folder has no repository of its own: question 1 first. Exit 1 after a `remote`
line: only the push failed; the next push repeats it. Without one: relay it and do what its
second line says.

A drive copy made by an older kit, without push lines: [more/team-repair.md](more/team-repair.md).

The yes covers the updates after every commit: the project rules write that down ("A copy
on a drive" in [team-rules.md](team-rules.md)), and build item 10 makes the first push.

## Only on this computer

Allowed, and an option of the copy question, never a message of its own: its text names the
risk ("Only on this computer: if the disk fails, the history is gone."). Chosen, it holds;
never ask again.
