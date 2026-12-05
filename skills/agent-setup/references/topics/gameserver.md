# Topic card: a game server for friends

## When it fits

Signals: server binaries, SteamCMD, a game server image, `.ini` files, mod lists. Ask: "Do
you run a game server for yourself and others? I recommend one folder per server."

## Structure

One folder per server (`<game>-server`; an admin only if several servers or projects meet),
with agents named by purpose:

- `server` (operation): start; a clean stop in a fixed order (save, quit, back up, mirror
  the live configuration into the repository); backup with a retention count; update only
  while stopped; remote control (RCON) with the password from an ignored file, never in the
  repository; change configuration only while the server is stopped (a running server
  overwrites it on exit); a restart with players online only after asking.
- `settings` (adviser, research): answers "how do I set X?" and "what does mod Y do?" with
  browser and crawl access like [researcher.md](researcher.md) (vendor docs, wiki, mod
  pages, mind the game version); proposes the change in the file, names the evidence,
  changes it after the yes and writes a commit message that says what changed.
- `players` (optional): answers players' questions (connection, mods, rules); read-only.

## Rules to carry

Secrets (admin, server, RCON password) only in an ignored file or the user's key store;
a backup before every change; one commit per setting; nothing leaves the machine (no push,
no opened port) without a yes; the Windows variant (PowerShell) and the Linux variant
(shell, systemd or Docker) are equal.

## Questions to deepen

Which game and mods? How many players, when are they on? Where do backups go, and was a
restore tried?

## Freshness

Setting names and mod ids change with game versions: check them against the game's current
documentation before proposing.
