# Git for people who are no developers

Loaded only when the user needs the explanation. Plain words, no jargon.

## The explanation

A history keeps every state of a folder, so any change can be taken back and every change
has a date and a reason. It lives on this computer, in a hidden folder inside the project.
Agents change many files at once, so the history is the safety net.

## What never goes in

Passwords, keys, tokens, `.env` files, caches, media, archives, databases and other large
files: into `.gitignore` before the first save. Other people's documents only after asking.
If a secret was saved by mistake, say so at once: removing it from the history is the user's
decision, and the secret counts as leaked.

## A second copy

Offered with a recommendation, and only after you said what leaves the machine: a copy on a
plugged-in drive first ([team-second-copy.md](../../team-second-copy.md)); one on an account
of the user at a hosting service only on request. The user creates the account and signs in;
no key is written into a file.

## Words for the user

"save" for commit, "history" for log, "undo" for revert, "second copy" for remote.
