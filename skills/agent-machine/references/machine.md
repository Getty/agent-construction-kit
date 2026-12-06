# Machine setup: plugins and starters

The steps for the machine, after Step 0 of the skill (the model of this session). Talk
with the user and run the commands as SKILL.md says; `/agent-setup` opens step 1 only.
Its step 2 below says which of steps 3 and 4 apply.

## Contents

- 1. Prerequisites: the `ack-doctor` lines and their fixes (skilletor included)
- superpowers: required, on Claude Code, Codex and Hermes
- 2. Starters for other services
- 3. OpenAI with a ChatGPT subscription
- 4. Local models
- 5. A Start-menu entry (Windows)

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
| `plugin:superpowers` (required) | `claude plugin install superpowers@claude-plugins-official`: planning, brainstorming, test-first work, review; see "superpowers" below |
| `plugin:superpowers:codex`, `plugin:superpowers:hermes` (only when that harness is installed; a warning) | no stop, exit 0: `codex plugin add superpowers@openai-curated-remote` / `hermes plugins install obra/superpowers --enable`, after a yes |
| `plugin:mattpocock-skills` (optional) | `claude plugin install mattpocock-skills@claude-plugins-official`: a few extra skills for design words; the team builds without it |

Claude Code's installer: `curl -fsSL https://claude.ai/install.sh | bash`; on Windows
`powershell -Command "irm https://claude.ai/install.ps1 | iex"`. Re-run `ack-doctor` until
no required line is `missing`. New plugins work once the user types `/reload-plugins`, or
in the next Claude Code session; the setup goes on now. `kit-data` `warn` (the starters
run an old copy): `install` one starter a `wrapper:` line shows, with its permissions.
`wrapper:<name>` `warn` (the starter `SETUP-PROVIDER.md` had written): step 2 installs that
service, and `install` replaces it.

## superpowers

Building a team and brainstorming need the plugin superpowers. There is no reduced version
of the kit's own: on Claude Code it is a hard requirement (`plugin.json` `dependencies`, and
`ack-doctor` says `missing`, exit 1); on Codex and Hermes `ack-doctor` only warns, loudly
("without it the brainstorming runs much worse"), with the install command, exit 0.
Offer it with its purpose ("The team is planned and checked with a free add-on for Claude
Code, superpowers. May I install it? I recommend yes."), install it only after a yes. On
Claude Code a no means the kit cannot load: say so and stop. On Codex and Hermes a no means
go on without it: say honestly what is missing; the warning comes back on every run until it
is installed. mattpocock-skills is an extra:
offer it after, never instead of superpowers, and the build never waits for it. The rule
"With superpowers" in the project rules is written on Claude Code without looking at a
`plugin:superpowers` line; on Codex or Hermes without superpowers it is left out.

| Harness | Install | Check (read the JSON; the exit code is 0 also when it is absent). Not run on a host unless marked: the Codex and Hermes forms come from their documentation and source |
|---|---|---|
| Claude Code | `claude plugin install superpowers@claude-plugins-official`, then `/reload-plugins` (without that marketplace, first `claude plugin marketplace add anthropics/claude-plugins-official`) | `claude plugin list --json`: an `id` starting `superpowers@`, `enabled` true |
| Codex | `codex plugin add superpowers@openai-curated-remote`, or the app, Plugins | `codex plugin list --json`: `installed[]` with `name` `superpowers`, `enabled` true; Codex has no dependency field, so nothing enforces it |
| Hermes | `hermes plugins install obra/superpowers --enable`, then new sessions | `hermes plugins list --json`: `name` `superpowers`, `status` `enabled`; `requires_plugins` only warns in a log |

Call the skill by its full name: `superpowers:brainstorming` (Claude Code; Codex the same
name as a skill call). On Hermes call it explicitly, `skill_view("superpowers:brainstorming")`
(fall back to `read_file` on its `SKILL.md`): its start text is lost when the first turn is
compacted. Hermes is then "start text not secured", not an error.

On Claude Code the kit declares superpowers in `.claude-plugin/plugin.json` as a dependency
from the marketplace `claude-plugins-official`, so `claude plugin install` fetches it too.
That marketplace is not built in (the built-in one is `anthropic-plugin-directory`;
`claude plugin marketplace list` shows `claude-plugins-official` with "Source: GitHub
(anthropics/claude-plugins-official)"): an account without it runs
`claude plugin marketplace add anthropics/claude-plugins-official` first.
A plugin from another marketplace is installed as a dependency only when the marketplace
that lists the kit allows it (its `allowCrossMarketplaceDependenciesOn` must hold
`claude-plugins-official`), or the user has already installed superpowers in the same
scope. Tell the user in one sentence when this matters: "Claude Code only installs a
plugin from another source with this allowance; if the kit does not load, install
superpowers first, then reload." An install under the old name: run
`claude plugin install superpowers@claude-plugins-official` in the same scope, then
`claude plugin uninstall superpowers@anthropic-plugin-directory`; in a project's
`.claude/settings.json` the `enabledPlugins` key moves to the new name. Without superpowers
(disabled or removed) the kit does not load: `claude plugin enable superpowers`, or the
install line above; the `warn` line `plugin:superpowers` says "disabled".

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
  `ack-wrappers install <name> --permissions <mode>` and `ack-wrappers test <name>`.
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
