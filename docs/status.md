# Status and roadmap

What is proven so far, and what comes next. Back to the [README](../README.md).

## Status

What is proven, and what is not yet:

- The kit is built for Linux, macOS and Windows alike. Its automated tests pass on all
  three (GitHub Actions); they run the scripts in a sandbox and check the skill text, not
  a live Claude Code session. Not yet confirmed: a fresh end-to-end run of the team build
  after the latest changes, the four commands started by typing them in a live session,
  and an interactive run of the machine setup and the team build on real macOS and
  Windows machines.
- The start in the home folder has had one real run: on Linux, in a sandbox home with
  sample folders, in a live Claude Code session, answered as a user with a web shop
  (`harbor`) and a home lab would. It built teams for the three `harbor` repositories
  (a family) and the admin, and the team check found nothing missing in them. The folder
  `ledger`, which already had a hand-made team, got only a `BOARD.md` (named in the
  plan); its own check still reports `settings` missing, which a card on the admin's
  board covers. Only today's kinds were built (software, a family, a folder without
  code); the lab and the blog posts became cards on the admin's board. Ways 2 to 4 of
  handing work over (a running session, a headless run, a bulk job) are not exercised. On
  macOS and Windows only the automated tests have run.
- The kit's own commands and skilletor are TypeScript on a shared Bun runtime (getty-bun),
  started by small bash files; the first start fetches it into `~/.getty`. Neither uses
  Node.js nor Python; the team check reads agent files, skill folders and `settings.json`
  as text.
- Six of the twelve providers are set up from their documentation and not yet tried with
  the kit ([Providers](machine.md#providers)).

## Roadmap

1. **Machine setup**: prerequisites, starters for any model service, local models,
   OpenAI through a proxy. Done.
2. **The team itself**: reading the project, the questions, agents, rules, skills,
   board, and the check at the end, also for folders without code. Done; [Status](#status)
   says what is proven.
3. Sample projects that teach the team your conventions, per-language knowledge, and
   more roles for work without code: a collector that fetches documents with the
   browser.
4. The management hub: an admin that steers several teams from one folder, started from
   the home folder: the area that covers the rest, or the optional assistant; several admins
   can stand side by side, each with its own areas. Done for the
   admin and for software, a family and a folder without code. An area whose topic has a
   card (a homelab with an agent for each system; writing to publish; everyday Windows
   problems) is built from that card, with no real run yet. Still to come: `pipeline` (material
   that comes in to be processed) and a lead over several projects on one topic beside
   other areas. Until then each is a card on the admin's board.
5. More boards: issue trackers.
