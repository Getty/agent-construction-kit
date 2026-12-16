# The `ack-*` commands

The `ack-*` commands the four slash commands run for you. Back to the [README](../README.md).

## The commands

The four commands ([What it is](teams.md#what-it-is)) run these for you; you never need to
type them. For the curious, they sit in the plugin's `bin/` folder:

- `ack-doctor` checks the machine and changes none of your files; skilletor may fetch and cache
  its program. `--setup` (what `/agent-setup` runs) leaves out superpowers in Codex and Hermes.
  One line per item:

  ```
  plugin:skilletor   ok    skilletor is installed and enabled
  ```

- `ack-wrappers` creates, tests and removes the starters:

  ```
  ack-wrappers install kimi --permissions ask
  ```

- `ack-repo` reads a folder before a team is built (git, tests, sibling projects, an
  existing team) and changes nothing; `init` and `disk-remote` create the repository
  and a copy on a second drive:

  ```
  ack-repo inspect
  ```

- `ack-survey` reads the names in a folder, the home folder by default, and nothing
  inside any file; it is what the home start looks with, after your yes. One line per
  fact (the platform, projects with their last commit and team, signs of an area):

  ```
  project    /Users/sam/dev/harbor-shop    2026-11-18    none
  ```

  A signals section follows (also alone: `ack-survey signals [--json]`). It lists the
  files in the home folder that say something about you, from the catalog
  `share/signals.yaml`: shell, tools, languages, hosts, cloud, editors, AI agents, and
  project roots, with what each one tells. It checks whether a path exists and its size and
  date, and opens no file. Keys, tokens, `.env` files, password stores, mail and browser
  profiles are never printed, and never opened, with one exception: `--read registry-keys`
  opens `.npmrc`, `.docker/config.json` and `.config/gh/hosts.yml` for their key names (the
  registry hosts) and drops every value at the read. A path that passes through a symbolic link
  is never opened either (a link on the way, a second hard link, a file that starts as a
  key), and cloud-sync folders are not entered (on macOS a file moved to the cloud is not
  opened either). On Linux the opened file must be the one that was checked; on Windows a
  sensitive file without a file id is not read, and the section says so (`refused` line).
  Content is read only for a source you said yes to (`--read ssh-hosts`, `git-remotes`,
  `project-names`, `history`, `registry-keys`, `env-names`, `ollama`), and then only host
  names, project names, command names with their counts, the names (never the values) of
  registry logins and provider key variables, and the model names of a local Ollama; a
  command name must be a shell built-in or a program on your `PATH`. That a publisher login
  exists (`.pypirc`, `.cargo/credentials`, `.gem/credentials`, `.pause`, ...) is told by its
  name alone, without a yes; it gives a hint, not a verdict, and the command line of a forge
  (`gh`, `glab`) counts as a login only when `registry-keys` names a host. The section also
  offers a wrapper for each provider key variable it saw (it creates none; for
  `OPENAI_API_KEY` it points to the proxy way instead), tells whether Ollama is installed,
  and gives the memory, cores and free disk space as numbers. Nothing leaves the machine;
  the one network touch is `--read ollama`, a request to `127.0.0.1:11434` and no other
  address.

- `ack-team` checks a finished team: every agent, every skill it names, the rules, the
  board, the ACK file, and the `settings_guard` named in the ACK rule header (`public-push`
  requires the two direct-push prompts; `none` requires no committed project permission list).
  In a shared project (`Project: shared` in `.ack.md`) it separately warns when `CLAUDE.md`
  or a file under `.claude/` that git keeps names a path in your home folder, one of your
  hosts or a private address:

  ```
  ack-team check
  ```

- `ack-proxy` looks after claude-code-proxy for the `openai` provider:

  ```
  ack-proxy status
  ```

- `ack-machine` puts the entry "Configure agents" into your Start menu on Windows, and one
  per team that opens its folder (`--open --dir`); it shows the entries it made (`--show`)
  and removes them again; on Linux and macOS it does nothing:

  ```
  ack-machine shortcut --name "Configure agents"
  ack-machine shortcut --open --dir "C:\Users\sam\tax-2026" --name "Open tax-2026"
  ```

  `ack-machine upgrade` runs the daily update of Claude Code, its plugins and the skills
  once; `--schedule[=HH:MM]` sets it up with the system's scheduler (default 04:00),
  `--status` shows the schedule and how the last run went, `--remove` takes it away again:

  ```
  ack-machine upgrade --status
  ```

  `ack-doctor` shows it on its line `upgrade`: `info` without a schedule (your choice),
  `warn` only when the schedule's last run failed or warned, is more than 48 hours old, or
  has not happened in the 48 hours since you set it up.

- `ack-feedback` lists the kit's sessions and writes the export described in
  [Give feedback](feedback.md#give-feedback); it changes no other file:

  ```
  file    /Users/sam/ack-feedback-2026-12-06-3f2a9c1e.md    48211
  session 3f2a9c1e-5b7d-4e8a-9c0f-1a2b3c4d5e6f
  hidden  token    3
  ```
