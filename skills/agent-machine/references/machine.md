# Machine setup: plugins and starters

The steps for the machine, after Step 0 of the skill (the model of this session). Talk
with the user and run the commands as SKILL.md says; `/agent-setup` opens step 1 only.
Its step 2 below says which of steps 3 and 4 apply.

## Contents

- 1. Prerequisites: the `ack-doctor` lines and their fixes (skilletor included)
- superpowers: checked and set up, on Claude Code, Codex and Hermes
- 2. Starters for other services
- 3. OpenAI with a ChatGPT subscription
- 4. Local models
- 5. A Start-menu entry (Windows)
- 6. The daily update

## 1. Prerequisites

Each of these lines with status `missing` (or, for the two add-on lines below, `warn` "not installed" or "not enabled") gets its fix: offer it, run it after a yes,
and offer the optional ones each in its own message (other statuses:
[providers.md](providers.md)).

| Line | Fix |
|---|---|
| `marketplace:getty` | `claude plugin marketplace add https://github.com/Getty/marketplace.git` (the https form) |
| `plugin:skilletor` | `claude plugin install skilletor@<marketplace>`, `<marketplace>` the name the line `marketplace:getty` says is configured (`getty`) |
| `git` | macOS: `xcode-select --install`. Linux: the user runs `sudo apt install git` (or their system's equivalent) in a terminal window, as it asks for their password |
| `claude` | not on PATH: Claude Code's installer, below the table |
| `plugin:superpowers` (required for a team) | `claude plugin install superpowers@claude-plugins-official`, its marketplace first if missing: planning, brainstorming, test-first work, review; see "superpowers" below |
| `plugin:superpowers:codex`, `plugin:superpowers:hermes` (only when that harness is installed; a warning) | no stop, exit 0 (`--setup` leaves them out): `codex plugin add superpowers@openai-curated-remote` / `hermes plugins install obra/superpowers --enable`, after a yes |
| `plugin:mattpocock-skills` (optional) | `claude plugin install mattpocock-skills@claude-plugins-official`: a few extra skills for design words; the team builds without it |

Claude Code's installer: `curl -fsSL https://claude.ai/install.sh | bash`; on Windows
`powershell -Command "irm https://claude.ai/install.ps1 | iex"`. Re-run `ack-doctor` until
no required line is `missing`, but for a no to superpowers ("superpowers" below). New
plugins work once the user types `/reload-plugins`, or in the next Claude Code session;
the setup goes on now. `kit-data` `warn` (the starters
run an old copy): `install` one starter a `wrapper:` line shows, with its permissions.
`wrapper:<name>` `warn` (the starter `SETUP-PROVIDER.md` had written): step 2 installs that
service, and `install` replaces it.

## superpowers

Building a team and brainstorming need the plugin superpowers. The kit loads without it and
checks for it as for its runtime: on Claude Code `ack-doctor` says `missing` (exit 1); on
Codex and Hermes it only warns, loudly ("without it the brainstorming runs much worse"),
with the install command, exit 0. Any active superpowers counts, from any marketplace (an
`id` `superpowers@<any>`, enabled): with one there, never propose a second.
Offer it with its purpose ("The team is planned and checked with a free add-on for Claude
Code, superpowers. May I install it? I recommend yes."), install it only after a yes. On
Claude Code a no leaves the kit loaded and the machine setup goes on, but `/agent-setup`
builds no team and brainstorms nothing without it: say so honestly and build no team. On
Codex and Hermes a no means go on without it: say honestly what is missing; the warning
comes back on every run until it is installed. mattpocock-skills is an extra:
offer it after, never instead of superpowers, and the build never waits for it. The rule
"With superpowers" in the project rules is written on Claude Code without looking at a
`plugin:superpowers` line (no team is built there without it); on Codex or Hermes without
superpowers it is left out.

| Harness | Install | Check (read the JSON; the exit code is 0 also when it is absent). Not run on a host unless marked: the Codex and Hermes forms come from their documentation and source |
|---|---|---|
| Claude Code | below the table: its marketplace only if missing, then the install, then `/reload-plugins` | `claude plugin list --json`: an `id` starting `superpowers@` (any marketplace), `enabled` true |
| Codex | `codex plugin add superpowers@openai-curated-remote`, or the app, Plugins | `codex plugin list --json`: `installed[]` with `name` `superpowers`, `enabled` true; Codex has no dependency field, so nothing enforces it |
| Hermes | `hermes plugins install obra/superpowers --enable`, then new sessions | `hermes plugins list --json`: `name` `superpowers`, `status` `enabled`; `requires_plugins` only warns in a log |

Call the skill by its full name: `superpowers:brainstorming` (Claude Code; Codex the same
name as a skill call). On Hermes call it explicitly, `skill_view("superpowers:brainstorming")`
(fall back to `read_file` on its `SKILL.md`): its start text is lost when the first turn is
compacted. Hermes is then "start text not secured", not an error.

On Claude Code you run the install yourself in the Bash tool after the yes, one command
at a time. First `claude plugin marketplace list`; only when it lacks
`claude-plugins-official` (not built in: the built-in one is `anthropic-plugin-directory`),
`claude plugin marketplace add https://github.com/anthropics/claude-plugins-official.git`,
always this https address: the short form tries SSH first. Then
`claude plugin install superpowers@claude-plugins-official` in the kit's scope (a kit in the
user scope: `--scope user`); then the user types `/reload-plugins`. An install under another
marketplace (e.g. `anthropic-plugin-directory`) counts: nothing to do (once
`claude plugin prune` removes 0.11.0's, as nothing depends on it any more, the line says
`missing`: offer the install as above). Disabled: the `warn`
line `plugin:superpowers` says "disabled"; `claude plugin enable <its id>` after a yes. Two
active from different marketplaces: `warn`; offer to keep one and, after a yes, run the command
the `warn` line gives (with `--scope` where the two sit in different scopes).

## Skilletor

The kit declares skilletor as a dependency: its one install (`agent-construction-kit@<marketplace>`)
brings both plugins, and the `plugin:skilletor` row above matters only when it was removed
or disabled. Neither the kit nor skilletor uses Node.js or Python 3: both run on the shared
runtime getty-bun, which the first start fetches into `~/.getty`.

`ack-doctor` takes `plugin:*` from `claude plugin list`; for `runtime:skilletor` it runs
`skilletor --version` and prints it. Found but silent: `warn` with the first error line,
and its advice follows that line: a program named as missing, install it; anything else,
`claude plugin update skilletor@<marketplace>`. Not found: `missing`, and its advice follows the
plugin's state: installed and enabled, update it; enabled only in a project scope,
`claude plugin enable skilletor --scope user` (or `--scope project` for this project only);
disabled, `claude plugin enable skilletor`; not installed,
`claude plugin install skilletor@<marketplace>`; state unknown, update or install. Each
`claude plugin` advice ends with `/reload-plugins`.

## 2. Starters for other services

Ask openly, not from a list: "Besides Claude, do you want to use other model services for
your agents (a ChatGPT or Codex subscription, an API service like DeepSeek or Kimi) or
models on your own hardware?" No: the machine setup is done; they go on starting with the
start command, as before. A ChatGPT or Codex subscription is step 3, own hardware step 4. A service
`ack-wrappers list` shows as `installed` is ready; any other: [other-services.md](other-services.md).

Then ask once, for all starters: may they act unasked? `ask`: each asks before it changes
files or runs commands (recommend this). `allow`: asks, but the user can switch the
questions off during a session. `skip` is never offered: only when the user asks for it
in their own words, and then first the sentence "It deletes and changes without asking."
Never `skip` for a starter that opens a folder whose agents reach other systems (a homelab,
servers, an admin): say so and keep `ask` there. The answer is `<mode>` everywhere below.
Per service:

1. `ack-wrappers install <provider> --permissions <mode>`. On `path<TAB>missing` (a new
   terminal would not find the starter): ask, then run `ack-wrappers path-fix`. On
   `path<TAB>pending`, or `missing` once you did path-fix's `manual` step: done, do not
   ask again. On exit 3 (`foreign`): a file of that name exists that this kit did not
   create. Say so; never open or paste it (it may hold a key). Ask whether to replace it
   (a backup is kept as `.bak-<date>`); add `--replace` only after a clear yes. A `setup`
   starter in `list` (written by `SETUP-PROVIDER.md`) needs no question: `install` replaces
   it and keeps a backup; tell the user "your starter from the setup is replaced by the
   kit's; you keep typing `claude_with_<name>`."
2. `ack-wrappers test <provider>`, with a command timeout of at least 200 seconds (it
   waits up to two minutes). It prints one line `test<TAB>ok|missing<TAB><reason>`.
   - `no key yet`: ask the user to get an API key on the provider's website, not to paste
     it here. Then run `ack-wrappers key-edit <provider>` (10-minute timeout; on Windows
     it returns when Notepad closes): in the editor (none appears: give them the path it
     printed) they paste the key after the `=`, save, close and tell you; then test again.
   - Any other reason: relay it in plain words and take the next step from
     [providers.md](providers.md); do not debug the provider.
   - `ok`: it works; in a new terminal window the user types the starter's name.

   This quick test asks for one word. After its `ok`, offer once, as voluntary, a test of the
   tool calls (Claude Code reads and changes files through them): most useful for local models
   and services the user added; it costs a few more API calls, so run it only on the user's yes:
   `ack-wrappers test <provider> --tools`, same timeout, same kind of line; on `ok`
   (`text and tool calls work`) say so.
   - `the model answers, but its tool calls do not work`: say "This model can chat, but it
     cannot work with your files in Claude Code; let us try another model." and help choose one.
   - Any other reason: as in the quick test.

MiniMax with `tool:uvx` not `ok`: see "MiniMax and uvx" in the providers reference.

## 3. OpenAI with a ChatGPT subscription

If the user wants OpenAI models, follow [openai-proxy.md](openai-proxy.md) in order.

## 4. Local models

Say first: local models are for work in the finished team, not for setting up.
`ack-wrappers probe-local` prints `local<TAB><url><TAB><model>` per model found (a local
Ollama too).

- Per model: ask whether they want a starter, suggesting a short name (lower case, first
  a letter, not a name `list` shows), and for its context window unless the model's
  description gives it (no number: leave `--context` out, never guess). Mode as in
  step 2. Run `ack-wrappers new-provider <name> --url <url> --model <model> --context <N>`,
  `ack-wrappers install <name> --permissions <mode>` and `ack-wrappers test <name>`; after
  its `ok`, offer the test of the tool calls (step 2).
- Nothing found: ask for a model server on another machine (address, model name) and go on
  the same way; a key or a failing test: [other-services.md](other-services.md).

## 5. A Start-menu entry (Windows)

Only on Windows, after the starters and before the offer of `/agent-setup`. First
`ack-machine shortcut --show`: one line per entry the kit made,
`shortcut<TAB><kind><TAB><name><TAB><program><TAB><arguments><TAB><folder>`, none when there is
none; kind `setup` is this entry, `open` one that opens a team (its hand-over offers those). A
`setup` entry is changed, never made twice: ask whether to change it, and keep its name and its
program (`claude_with_<provider>.cmd`: `--with <provider>`; `claude.exe`, or `claude.cmd` from
an npm install: no `--with`) unless the user changes them (a new name:
`ack-machine shortcut --remove --name "<its name>"` first).
Without one, one question, with the entry's name in the user's language: "Shall I put an
entry "Configure agents" into your Start menu? A click starts Claude Code with `/agent-setup`
in <your home folder, or your admin's folder where you have one>, so you can set up or change
your agents later without typing. I recommend yes." It goes into the user's own Start menu,
without administrator rights. Where there are starters, the question names the program and
recommends the start command ("Talking with the user" in SKILL.md): `claude_with_<p>` is
`--with <p>`, `claude` no `--with`.

On a yes: `ack-machine shortcut --name "<name>"`, with `--with <provider>` for a starter and
`--dir "<folder>"` when the user has an admin (this folder's rules header holds `shape=hub`, or
they name it); without `--dir` the entry opens the home folder. It opens in Windows Terminal
where that is installed.

- `shortcut<TAB>created|updated<TAB><path>`, then a `launch` line (program, arguments,
  folder): say where to find it ("Start menu, <name>").
- Exit 3, `foreign<TAB><path>`: an entry of that name the kit did not make; it stays. Ask for
  another name.
- Exit 2: a name Windows cannot take (`\ / : * ? " < > |`, or a dot or space at the end);
  propose one without them.
- Exit 1: two lines, what is missing and what to do; relay them.

`ack-machine shortcut --remove --name "<name>"` removes one (`shortcut<TAB>removed`, or
`absent` when there was none); without `--name` every entry the kit made, of both kinds, one
`removed` line each.

## 6. The daily update

Step 2 of SKILL.md. Each run updates Claude Code, the marketplaces and the user-scope plugins,
and the skills (skilletor), checks the login and writes the log. The system's own scheduler
starts it: Windows Task Scheduler, a systemd user timer (Linux), a launchd agent (macOS). Never
a Claude Code mechanism (no scheduled tasks or routines of Claude, no `/loop`, no hooks, no
Claude session as the clock): those need a valid login and a session, while the update must run
with an expired login too and report exactly that (its `claude auth` step only warns). No
daemon: the scheduler starts a command that runs and ends. The schedule starts a copy of the
starter and the update in a fixed folder of the shared runtime (`~/.getty` by default), never
the plugin's folder, which every plugin update replaces; each run refreshes that copy from the
installed kit.

First `ack-machine upgrade --status`; it changes nothing:

| Output | Next step |
|---|---|
| `schedule<TAB>yes<TAB><method><TAB><HH:MM>` | set up already: no offer; one sentence with the time and the last run |
| `schedule<TAB>no<TAB><method><TAB><HH:MM>` | the offer of Step 2 of SKILL.md, naming this method |
| `schedule<TAB>no-method<TAB><method><TAB><HH:MM>` | no scheduler the kit can use (Linux without a systemd user manager, as in WSL without systemd or a container; macOS without `launchctl`; Windows without `schtasks`): no daily offer; say so and ask instead whether to set up the update for a run by hand (recommend yes); on a yes, `--schedule` as below, exit 3 |
| `last-run<TAB>ok<TAB><date><TAB><detail>` | nothing to do |
| `last-run<TAB>none<TAB><date><TAB><detail>` | it has not run yet; nothing to do, unless `ack-doctor` warns on its `upgrade` line (set up more than 48 hours ago: its row in [providers.md](providers.md)) |
| `last-run<TAB>warn<TAB><date><TAB><detail>` | it ran, with warnings: name the date and the steps in the detail. `claude auth`: the login has lapsed or expires within days; the user signs in again (`/login` in Claude Code). Any other: relay its words |
| `last-run<TAB>failed<TAB><date><TAB><detail>` | a step failed: name it with the date and the log's path. `claude` or `skilletor` not found: the program moved since the setup; run `--schedule` again from this session (with `=<HH:MM>` for the time it had). Any other: relay the step's line from the log |
| `log<TAB><path>` | the log; name this path in the sentence before the question |

After the yes, `ack-machine upgrade --schedule` (04:00), or `--schedule=<HH:MM>` for the time
the user named, in 24 hours:

| Output | Next step |
|---|---|
| `copy<TAB>written<TAB><dir>` (or `kept`, when run from the copy itself) | the copy the schedule starts; nothing to do |
| `schedule<TAB>installed<TAB><method><TAB><HH:MM>` | set up: say so, with the method and the time |
| `runs<TAB><command>` | what the scheduler starts; name it only when asked |
| `log<TAB><path>` | where each run writes its result |
| stderr `loginctl enable-linger <user>` (Linux) | linger is off: the timer runs only while the user is logged in. Name the command: they run it themselves in a terminal if the update should run while they are logged out. Never run it yourself |
| exit 3: `schedule<TAB>no-method<TAB><reason>`, then `manual<TAB><command>` | nothing scheduled: say there is no schedule on this computer, the reason in plain words, and name the command of the `manual` line for a run by hand; it updates the same way and writes the same log |
| exit 2 | a time it cannot read: ask again for one like 04:00 |
| exit 1 | the setup failed: relay its message and take the next step it names |

Removing it, on the user's word: `ack-machine upgrade --remove`. It prints
`schedule<TAB>removed<TAB><method>` (or `absent`, when there was none) and
`copy<TAB>removed<TAB><dir>` (or `absent`); the log stays. Exit 1: the scheduler refused;
relay its message.
