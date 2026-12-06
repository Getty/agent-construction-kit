# Topic card: a game server for friends

## When it fits

The user says so, or names its files: server binaries, SteamCMD, a game server image, mod
lists. Ask: "Do you run a game server for yourself and others? I recommend one folder per
server." A server at a hoster is another's service: noted, nothing is managed there.

## Structure

One folder per server (`<game>-server`) with one agent, `<game>-server`; no admin. For the
confirmed game, version and way of hosting it derives and checks how to save, stop, back up,
configure and update. An example, not a rule for every game: save, quit, back up, mirror the
live configuration into the folder; update and change configuration only while stopped.
"How do I set X?" and "what does mod Y do?" are research jobs for the same agent (vendor
documentation, wiki, mod pages, for the game version in use): it proposes the change with
its evidence and changes the file after the yes. An agent that answers players' questions,
read-only, only on request.

## Rules to carry

First find where the game keeps its passwords (admin, server, remote control): a file that
holds one is ignored or split off before the history begins. A backup before every change;
a restart with players online only after asking; nothing leaves the machine (no push, no
opened port) without a yes; Windows (PowerShell) and Linux (shell, systemd or Docker) are
equal.

## Questions to deepen

Which game and mods? How many players, when are they on? Where do backups go, and was a
restore tried? Who may interrupt the server?

## Freshness

Setting names and mod ids change with game versions: take them from the game's current
documentation, never from memory.
