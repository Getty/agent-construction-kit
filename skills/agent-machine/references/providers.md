# Providers, starters and what the commands print

## Contents

- Results and next steps: `ack-doctor`, `ack-wrappers` (lines, reasons, exit codes)
- How a starter works
- Provider definitions: format, keys, layers
- A provider of your own
- Where the key comes from
- Exit codes of `claude-with`
- MiniMax and uvx

Relay every result in plain words and take the next step yourself; the user never types
a kit command.

## Results and next steps

### ack-doctor

Exit 1 means a required line (`claude`, `git`, `marketplace:getty`, `plugin:skilletor`,
`plugin:superpowers`, `runtime:skilletor`) is `missing`; otherwise 0. Exit 2 with no lines
means the kit's own files are incomplete. Then offer to reinstall the kit
(`claude plugin uninstall agent-construction-kit@<marketplace>`, then
`claude plugin install agent-construction-kit@<marketplace>`, `<marketplace>` as in the line
`marketplace:getty`) and start over in a new Claude Code
session. Exit 1 with no lines and stderr starting with `getty-bun:`: the starter could not
load Bun (often neither curl nor wget, or none of Info-ZIP unzip, bsdtar and python3 to
unpack it, and it could not fetch unzip itself as it does on Debian, Ubuntu, Fedora and the
RHEL family): pass the message on word for word, have one of the tools it names installed
with a yes, run again. When the line ends with the distribution's package command, take
that command from the line, show it to the user and run it only after their yes, or they type it
themselves with `! ` in front. Statuses: `ok`, `missing`, `warn`, `info`.

| Line | Status | Meaning and next step |
|---|---|---|
| `platform` | `ok` | `linux`, `macos` or `windows`, with details |
| `platform` | `warn` | an unknown system; the kit supports Linux, macOS and Windows only |
| `wrapper-dir` | `warn` | the folder for starters is not on PATH yet; `install` reports `path<TAB>missing`, and `path-fix` fixes it |
| `repo` | `info`, `ok` | the current folder and its remotes; nothing to do |
| `session-model` | `info` | Step 0 of the skill |
| `claude`, `git` | `warn` | there, but it did not answer; run `ack-doctor` once more, and if it stays, tell the user |
| `wrapper-dir`, `wrapper:list` | `warn` "could not ask ack-wrappers" | the kit's own files are damaged; offer to reinstall the kit as for exit 2 |
| `marketplace:getty`, `plugin:<name>` | `warn` "could not ask claude" | `claude` did not answer in time; run `ack-doctor` once more, and if it stays, tell the user |
| `plugin:<name>` | `warn` "disabled" | `claude plugin enable <name>`, after a yes |
| `tool:claude-code-proxy` | `info` | not installed; needed only for OpenAI (step 3 of [machine.md](machine.md)) |
| `tool:claude-code-proxy` | `ok` | installed; "(not on PATH)" after its path is fine, the kit finds it there |
| `tool:uvx` | `info` | needed only for MiniMax's extra tools (below) |
| `plugin:superpowers` | `missing`, `warn` | Claude Code: needed to build a team and brainstorm, from any marketplace; the kit loads without it; `missing` is exit 1, offer the install (machine.md, "superpowers"); `warn` "disabled": offer to enable it; `warn` for two active from different marketplaces: offer to keep one |
| `plugin:superpowers:codex`, `plugin:superpowers:hermes` | `warn` | only when that harness is installed, never with `--setup` (`/agent-setup`): superpowers is missing or not enabled; the brainstorming runs much worse; offer the install, exit stays 0; `warn` "could not ask <bin>" means the harness did not answer in time: no install offer, run `ack-doctor` once more; `info` means the harness is not installed |
| `tool:karr` | `info` | not used for machine setup |
| `kit-data` | `info` | nothing installed yet; the first `install` creates it |
| `kit-data` | `warn` | the starters run an older copy of the kit's files than the plugin has (it updated since); take one `wrapper:<name>` line with status `ok` and run `install <name> --permissions <mode>` with the permissions it shows, which refreshes the copy for every starter (no such line: nothing runs the copy; leave it) |
| `upgrade` | `ok` | the daily update is scheduled and its last run went through, or it was set up less than 48 hours ago and has not run yet; nothing to do |
| `upgrade` | `info` | no daily update is scheduled: the user's choice, nothing wrong; Step 2 of SKILL.md offers it (step 6 of [machine.md](machine.md)) |
| `upgrade` | `warn` | never `missing`, never in the exit code. The last run ended with warnings or failed (its date and steps follow; a `claude auth` warning: the login has lapsed or expires soon): as the `last-run` lines in step 6. The last run is older than 48 hours, or it has not run yet though it was set up more than 48 hours ago: the computer was off or asleep at that time, or on Linux the user was logged out without linger; ask for a time it is on and run `ack-machine upgrade --schedule=<HH:MM>` again, or name `loginctl enable-linger <user>` for them to run (never run it yourself) |
| `wrapper:<name>` | `ok` | a starter made by the kit, with its permissions |
| `wrapper:<name>` | `info` | a file of that name the kit did not make (`foreign`) |
| `wrapper:<name>` | `warn` | the starter `SETUP-PROVIDER.md` had written (`setup`); step 2 of [machine.md](machine.md): `install` replaces it, with a backup |

### ack-wrappers

Exit codes: 0 ok; 1 `test` found a problem, or a file could not be written; 2 usage
error or unknown provider; 3 a foreign file is in the way, nothing changed.

`install` prints:

- `wrapper<TAB>installed|updated<TAB><name><TAB><path>`: the starter is in place. On
  Windows a `cmd<TAB>...` line follows for the `.cmd` file next to it.
- `backup<TAB><path><TAB><backup path>`: with `--replace`, or without it for a `setup`
  starter (below), the old file was kept there.
- `note<TAB>untested<TAB><name>`: this definition follows the provider's documentation,
  but nobody has tried it with the kit yet. Tell the user exactly that: "I set it up
  the way the provider describes it; it has not been tried with this kit, so it may
  still need a change. Let us test it." If its test fails, go by
  [other-services.md](other-services.md), "When the test fails".
- `path<TAB>missing<TAB><dir>`: that folder is not on PATH. Ask, then run `path-fix`.
- `path<TAB>pending<TAB><dir>`: `path-fix` added the folder to the shell startup file
  already; new terminal windows find the starters. Do not ask again; say it once at the
  end.
- Exit 3: `foreign<TAB><path>` (and `symlink<TAB>...` for a link); stderr gives its size
  and date. Say that a file of that name exists that this kit did not create; never open
  or paste it, as a hand-written starter often holds a key. Ask whether to replace it (a
  backup is kept as `.bak-<date>`), and repeat with `--replace` only after an explicit yes.
- Exit 2 naming the data directory: `ACK_DATA_DIR` (or `XDG_DATA_HOME`) points at the
  home directory, at or around the kit's config or state directory, or at a folder with
  other files. Nothing was written; relay the message, it names what to change.

`path-fix` adds the folder to the startup file of the login shell: `.zshrc` for zsh,
`.bashrc` for bash (on macOS the first of `.bash_profile`, `.bash_login` and `.profile`
that exists, else a new `.bash_profile`). It prints one line:

- `path<TAB>ok<TAB><dir>`: already on PATH; nothing to do.
- `path<TAB>fixed<TAB><file>`: a line was added there; a new terminal window finds the
  starters.
- `path<TAB>unchanged<TAB><file>`: the line was there already; a new terminal window is
  enough.
- `path<TAB>exists<TAB><file><TAB><line>`: that file has a kit line for another folder
  and was left alone. Show the user the line and ask whether you may change the folder
  in it to the new one; then edit only that line.
- `path<TAB>manual<TAB><line>` for another login shell (stderr names it): nothing was
  changed. Ask, then put that line into the shell's startup file; sh and ksh take it as
  it is, others in their own syntax (fish: run `fish_add_path <dir>` instead). Later
  installs still print `path<TAB>missing`; once it is done, treat that as `pending`.
- `path<TAB>manual<TAB><dir>` (Windows), followed by the line
  `ack-wrappers: in PowerShell run: <command> -- then open a new terminal.` Ask, then run
  only the text between `run: ` and ` -- ` yourself, as
  `powershell -NoProfile -Command "<that text>"`. A new terminal window is needed
  afterwards. Windows has no `pending`: later installs in this session still print
  `path<TAB>missing`; once you ran the line, treat that as `pending`.

`test` asks the model to reply with OK. It prints `test<TAB>ok<TAB><answer>` (exit 0)
when a line of the answer is just that word, or `test<TAB>missing<TAB><reason>` (exit 1);
any long piece of the key in a reason shows as `***`:

| Reason starts with | What to tell the user, and the next step |
|---|---|
| `no wrapper installed at` | the starter is not there yet; run `install` for it yourself |
| `the setup starter at` | the starter from `SETUP-PROVIDER.md` (state `setup`); run `install` for it yourself, then test again |
| `no key yet` | the key is missing; `key-edit` as in step 2 of [machine.md](machine.md) |
| `the account has no credit` | the key works, but the account at the provider has no balance or no active plan; they top it up there, then test again |
| `the provider rejected the key` | the key is wrong, expired or without credit; ask them to check it on the provider's website, then `key-edit` again to replace it |
| `could not reach` | no connection; ask whether the internet works, and for a model server whether it runs and the address is right |
| `claude is not installed` | the `claude` command is not found; step 1 of [machine.md](machine.md), line `claude` |
| `claude-code-proxy is not installed` | OpenAI reference, step 2 |
| `the proxy is not signed in` | OpenAI reference, step 3 |
| `the proxy did not start` | run `ack-proxy status` and relay what is `missing` |
| `unexpected answer:` or other text | relay the text; for a model server, the usual cause is that it does not speak the Anthropic Messages API |

`key-edit` prints the key file's path and opens it in the system's text editor (stdin
is not a terminal here, so `$EDITOR` is skipped; on Linux it needs a desktop, `DISPLAY`
or `WAYLAND_DISPLAY`). On stderr, "no editor could be started", or the user sees no
editor: give the user that path to open in any text editor. Exit 2 with "needs
no key file" means the provider needs no key; run `test`.

`set <provider> KEY=VALUE...` prints `set<TAB><KEY><TAB><VALUE>` per value (a
`BASE_URL` without user, password, `?query` and `#fragment`). With exit 2 and nothing
changed it refuses names that look like a secret (`*API_KEY*`, `*SECRET*`, the
provider's `KEY_VAR`: keys go into the key file), an `AUTH_TOKEN` that is more than one
short word of small letters (like `local`), a key no definition knows (a typo), a
`PROXY_PORT` that is not a port number, and values that would break the definition (a
broken `${KEY}` reference, an `MCP_CONFIG` file that does not exist). The file it writes is readable only by the user; a symlinked one is
written through.

`new-provider` prints `conf<TAB>created<TAB><name><TAB><file>`. Exit 2: the name cannot be
used (the message says why, e.g. it is a shipped provider's name); suggest another.
Exit 3 with `foreign<TAB><file>`: a definition of that name exists already, from an
earlier `new-provider` ("exists already") or written by hand ("was not created by
agent-construction-kit"); ask whether to replace it (`--replace`, the old one is kept as
`.bak`) or to pick another name. Options:
`--context N` sets the context window, `--max-output N` the longest answer,
`--thinking N` the thinking budget (default 0: without it Claude Code expects a thinking
block in every answer), `--small-model MODEL` a cheaper model for the Haiku and
small-model slots, `--description TEXT` the text `list` shows, `--key-var VAR` makes the
service need a key under that variable (then `key-edit` as usual; without it the
definition is a local model that needs none).

`probe-local` asks ports 11434, 1234, 8000 and 8080 on this machine and prints
`local<TAB><url><TAB><model>` per model. No line: no server found. The probe needs no
curl: it asks over HTTP itself.

`ack-wrappers uninstall <name>` removes a starter the kit made (`wrapper<TAB>removed<TAB>...`),
a `setup` one with a backup; for a foreign file it exits 3 and leaves it alone. `ack-wrappers dir` prints
`dir<TAB>ok|missing<TAB><folder>`: where starters go, and whether that is on PATH.

## How a starter works

`claude_with_<name>` is a small script in the starter folder, plus
`claude_with_<name>.cmd` on Windows; its second line marks it as made by the kit, with
provider and permissions. It runs `claude-with` from the kit's data directory
(`ACK_DATA_DIR`, default `~/.local/share/agent-construction-kit`), which loads the
provider definition, finds the key, sets the environment and runs `claude` with the
user's arguments.

Before the kit is there, `SETUP-PROVIDER.md` has the AI write a starter of the same name in
the same folder, which sets the variables itself; its second line is
`# agent-construction-kit setup-provider v1` (`rem` in its `.cmd`). `list` shows it as
`setup`, not `installed`, and `test` does not run it: it is not done yet. `install` replaces
it without asking or `--replace` and keeps a `.bak-<date>` copy (a key may have gone in);
tell the user: "your starter from the setup is replaced by the kit's; you keep typing
`claude_with_<name>`."

The starter folder is the first of: `--dir`; the folder of a `claude_with_*` already on
PATH, unless it belongs to a version manager (a path with `.nvm`, `.volta`, `.asdf`,
`.fnm`, `node_modules` or `versions`, which the next upgrade leaves off PATH); `~/bin`
when `claude` is there; `~/.local/bin`.

Permissions: `ask` adds no flag, `allow` adds `--allow-dangerously-skip-permissions`,
`skip` adds `--dangerously-skip-permissions`. A definition with `BARE=1` starts
`claude --bare` and takes no permission flag.

## Provider definitions

A definition is a file `<name>.conf` of `KEY=VALUE` lines. `#` starts a comment, also
after a value when whitespace precedes it. The value is the rest of the line, trimmed;
quotes are kept as they are. `${KEY}` in a value is replaced by another key's resolved
value; an unknown reference is an error. The file is read, never run.

Layers, the later one wins:

1. the shipped file, `share/providers/<name>.conf` in the plugin;
2. `$ACK_CONFIG_DIR/providers/<name>.conf` (default
   `~/.config/agent-construction-kit/providers/`), with only the keys that differ;
   `ack-wrappers set` writes here, and to drop an override you delete its line;
3. the environment variable `<PREFIX>_<KEY>`, e.g. `ACK_MINIMAX_MODEL` or
   `ACK_OPENAI_PROXY_PORT`. The shipped prefixes start with `ACK_`, so variables of
   other tools (`OLLAMA_BASE_URL`, `OPENAI_MODEL`) never reroute a starter.

| Provider | PREFIX | KEY_VAR |
|---|---|---|
| `deepseek` | `ACK_DEEPSEEK` | `DEEPSEEK_API_KEY` |
| `fireworks` | `ACK_FIREWORKS` | `FIREWORKS_API_KEY` |
| `huggingface` | `ACK_HUGGINGFACE` | `HF_TOKEN` |
| `kimi` | `ACK_MOONSHOT` | `MOONSHOT_API_KEY` |
| `minimax` | `ACK_MINIMAX` | `MINIMAX_API_KEY` |
| `novita` | `ACK_NOVITA` | `NOVITA_API_KEY` |
| `ollama` | `ACK_OLLAMA` | `OLLAMA_CLOUD_API_KEY` |
| `openrouter` | `ACK_OPENROUTER` | `OPENROUTER_API_KEY` |
| `qwen` | `ACK_QWEN` | `DASHSCOPE_API_KEY` |
| `openai` | `ACK_OPENAI` | none (`KEY_REQUIRED=0`, ChatGPT sign-in through the proxy) |
| `synthetic` | `ACK_SYNTHETIC` | `SYNTHETIC_API_KEY` |
| `zai` | `ACK_ZAI` | `ZAI_API_KEY` |

Control keys: `DESCRIPTION`, `PREFIX`, `KEY_VAR`, `KEY_FILE` (default
`$ACK_CONFIG_DIR/<name>.env`; a leading `~/` is the home directory), `KEY_FILE_VAR`
(default `KEY_VAR`), `KEY_REQUIRED` (default `1`), `AUTH_TOKEN` (fixed word sent when no
key is needed, like `local`; never a key), `API_KEY_EMPTY` (`1`: also send an empty
`ANTHROPIC_API_KEY`, which some gateways ask for), `UNTESTED` (`1`: `install` prints the
`note` line above; delete the line from a definition once it works), `PREFLIGHT` (`proxy` or empty),
`PROXY_PORT`, `BARE`, `MCP_CONFIG` (an MCP file name next to the definition).

`claude-with --provider <name> --print-env` prints what a starter would export and run,
without starting it: the key as `***`, an `AUTH_TOKEN` that is not such a word as
`***`, and `ANTHROPIC_BASE_URL` without credentials, query or fragment.

Keys that become environment variables (an unset key exports nothing):

| Key | Exported as |
|---|---|
| `BASE_URL` | `ANTHROPIC_BASE_URL` |
| `MODEL` | `ANTHROPIC_MODEL` |
| `OPUS_MODEL`, `SONNET_MODEL`, `HAIKU_MODEL`, `FABLE_MODEL` | `ANTHROPIC_DEFAULT_<SLOT>_MODEL` |
| `OPUS_MODEL_NAME` ... `FABLE_MODEL_NAME` | `ANTHROPIC_DEFAULT_<SLOT>_MODEL_NAME` |
| `SMALL_MODEL` | `ANTHROPIC_SMALL_FAST_MODEL` |
| `SUBAGENT_MODEL` | `CLAUDE_CODE_SUBAGENT_MODEL` |
| `CO_AUTHORED_BY`, `API_TIMEOUT_MS`, `MAX_THINKING_TOKENS` | the same name |
| `CONTEXT_WINDOW` | `CLAUDE_CODE_AUTO_COMPACT_WINDOW` |
| `MAX_CONTEXT_TOKENS` | `CLAUDE_CODE_MAX_CONTEXT_TOKENS` |
| `AUTOCOMPACT_PCT` | `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` |
| `MAX_OUTPUT_TOKENS` | `CLAUDE_CODE_MAX_OUTPUT_TOKENS` |
| `EFFORT_LEVEL` | `CLAUDE_CODE_EFFORT_LEVEL` |
| `MAX_TOOL_CHAR_BUDGET` | `SLASH_COMMAND_TOOL_CHAR_BUDGET` |
| `TOOL_SEARCH` | `ENABLE_TOOL_SEARCH` |
| `DISABLE_NONESSENTIAL_TRAFFIC` | `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` |
| `DISABLE_EXPERIMENTAL_BETAS` | `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` |
| `UNKNOWN_MODEL_WINDOW` | `CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT` |

## A provider of your own

Any service or server with an Anthropic-compatible API works, through
`ack-wrappers new-provider`: what to find out about the service, known services and
what to change when it misbehaves are in [other-services.md](other-services.md).

For full control, write `$ACK_CONFIG_DIR/providers/acme.conf` yourself (a definition
holds no key, so you may write it); a user file may stand alone:

```
DESCRIPTION=Acme AI
PREFIX=ACME
KEY_VAR=ACME_API_KEY
BASE_URL=https://api.acme.example/anthropic
MODEL=acme-large
OPUS_MODEL=${MODEL}
SONNET_MODEL=${MODEL}
HAIKU_MODEL=acme-small
SMALL_MODEL=${HAIKU_MODEL}
CO_AUTHORED_BY=${MODEL}
CONTEXT_WINDOW=200000
```

Either way, then `install`, `test`, and `key-edit` when the test says `no key yet`.

## Where the key comes from

First match wins:

1. the environment variable named by `KEY_VAR` (e.g. `MINIMAX_API_KEY`) in the shell the
   starter runs from;
2. the key file `KEY_FILE` (default `$ACK_CONFIG_DIR/<name>.env`), line
   `<KEY_FILE_VAR>=<key>`; `export` in front, blanks around the `=` and quotes around
   the key are fine, and the last such line wins. `key-edit` creates the file with mode 600; the starter warns
   when other users can read it;
3. neither: the starter stops with exit 3. With `KEY_REQUIRED=0` no key is needed and
   `AUTH_TOKEN` is sent instead (openai, local models without `--key-var`).

Before it sets the provider's values, the starter unsets every variable of the table
above, `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_CUSTOM_HEADERS` and
`CLAUDE_CODE_USE_BEDROCK`, `_VERTEX`, `_FOUNDRY`: nothing of the session it is started
from (another starter, a Bedrock setup) carries over. It sends the key as
`ANTHROPIC_AUTH_TOKEN`, and sets `ACK_STARTER` to its own name (`claude_with_<name>`): the
start command the skills hand over for a restart. The starter of `SETUP-PROVIDER.md` sets it too.

## Exit codes of claude-with

2 usage or definition error, 3 key missing, 4 no `claude` found, 5 proxy unreachable, or
another program answers on its port; otherwise the exit code of `claude` itself.

## MiniMax and uvx

The `minimax` definition ships with an MCP server config (`minimax.mcp.json`) that adds
MiniMax's web search and image understanding, started through `uvx`. The starter works
without `uvx`; only that MCP server is missing then. If the user wants those tools and
`tool:uvx` is not `ok`, offer to install uv, which brings `uvx`: `brew install uv`, or
`curl -LsSf https://astral.sh/uv/install.sh | sh`; on Windows
`powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`.
A new Claude Code session finds it.
