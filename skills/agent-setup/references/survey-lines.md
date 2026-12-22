# What the survey prints

`ack-survey` (the home start, after its one yes) and `ack-survey signals "<folder>"` (a start
in a folder) print one fact per line; the scan of [setup-conversation.md](setup-conversation.md)
reads them by this table, never more than they say.

## Contents

- The lines

## The lines

`ack-survey signals` alone prints the rows from `found` on.

A `signal` kind points at a topic the user confirms: `operations` at home network and servers,
`content` at social media or documents, `machine` at everyday Windows problems, `fleet` at
software development (a team per package's repository, never one team over all); `pipeline`
has neither a card nor a built kind.

| Survey line | It says |
|---|---|
| `platform` | this system: `linux`, `macos` or `windows` |
| `hub` | an admin is there (a repository with an `AREAS` file), one line each: several admins may stand side by side, equal. In the home folder list each admin's folder and ask: continue in one of them (the user types `/exit`, then `cd "<dir>"`, the start command and `/agent-setup`; there it first asks what to refresh) or build a new admin beside them (hub mode goes on here, "When hub mode runs" in [team-home.md](team-home.md)). In an admin folder its own line is itself, any other an admin beside it |
| `project` | a repository one or two levels down, the date of its last commit (`none`: no commit, or not asked), `team` when it has an agent file in `.claude/agents/`; newest first |
| `family` | `<n>` projects whose names start with the word `<prefix>`: a family, offered with the plan |
| `signal` | a sign of an area, by names only, then the names found: `operations` (`.kube`, `.docker`, `.ssh/config`, `.ansible`) servers, containers, a network or a lab (other homelab tools show in `found` lines); `fleet` (`perl: `, `python: ` or `node: `) packages released in that language; `content` (`posts`, `drafts`) writing to publish; `pipeline` (`inbox`, `drop`, `incoming`) material that comes in to be processed; `machine` (`windows`) on Windows the computer itself needs care |
| `entry` | a visible entry at the top: name, `dir`, `file` or `link`, for a folder the files in it and one level down and the commonest endings (`jpg:6`), `-` where not counted; a folder with no other line is not empty: its `entry` lines say what it holds. In the home folder a `dir` with no `project` line below it may be work without git (a customer or lab folder): the mirror names it as unknown, by its name, and the open question's answer settles it. `--skip NAME` leaves a folder the user locked out of every line; `entries-more`: entries past the first 40 |
| `partial` | the look stopped at its time bound; projects not asked yet show `none` as their date: say that it stopped early |
| `found` | a known file or folder exists (kind, path, sensitivity, tag, meaning); never its content |
| `root` | a project folder and the languages its file names tell |
| `profile` | how often a tag was seen: files found, not what is in them (`host ssh 1`: one file, not one host) |
| `readable` | what a `--read` source would open: the text of its question; its number counts files (`ssh-hosts 1`: one config file, not one host), never what is in them; the host names only through `--read ssh-hosts`, after the user's yes |
| `hint` | what the facts may mean; a hint is a guess and is said as one |
| `suggest` | a starter or note the machine setup could offer (`/agent-machine`), nothing to build here |
| `refused` | a path the command would not read; say so, do not work around it |
| `signals`, `read`, `local`, `hardware` | the counts; what a `--read` source gave; Ollama on this computer; memory, cores and free disk, said only where a step needs them |
