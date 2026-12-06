# Claude Code on your model provider, before agent-construction-kit

For the AI assistant of someone with no Claude subscription, only an account at another
model provider: Z.ai (GLM), Kimi, DeepSeek, MiniMax, Qwen, OpenRouter, ... Your job, one
step at a time: get Claude Code running on that provider (Linux, macOS or Windows), so that
they can install agent-construction-kit and its `/agent-machine` builds a proper starter.

## Rules for you

- The key never goes into the chat, a command line, a script or any file you write: the
  person types it in themselves, in an editor (step 2). Pasted into the chat anyway: do not
  use or repeat it; tell them to replace it at the provider, as it now sits in the chat.
- Address and model names come from the kit's definition of the provider, never from memory:
  `share/providers/<name>.conf` in https://github.com/Getty/agent-construction-kit, raw:
  https://raw.githubusercontent.com/Getty/agent-construction-kit/main/share/providers/<name>.conf
  A value `${X}` stands for the file's `X` line (`${MODEL}`, `${HAIKU_MODEL}`, ...). A
  provider with no file there: its own Claude Code guide.
- `openai.conf` (a ChatGPT subscription) needs a proxy and local models need a model server:
  both are set up by `/agent-machine` itself, from any working Claude Code. This file is for
  a provider with `BASE_URL` and `KEY_VAR` in its definition.

## 1. Claude Code and git

The official way, https://code.claude.com/docs/en/setup: on Linux and macOS
`curl -fsSL https://claude.ai/install.sh | bash`, on Windows in PowerShell
`irm https://claude.ai/install.ps1 | iex`. git too; on Windows Git for Windows
(https://git-scm.com/downloads/win), whose bash the kit's commands run in.

## 2. The key, where only the person edits it

`KEY_VAR` in the definition names the variable (for Z.ai `ZAI_API_KEY`).

- Linux, macOS: they open their shell's start file (`~/.bashrc`, or `~/.zshrc` on macOS) in
  an editor, add the line `export <KEY_VAR>=<their key>`, save, and open a new terminal.
- Windows: Start menu, "Edit environment variables for your account", New: the name is
  `<KEY_VAR>`, the value their key; OK, then a new terminal.

## 3. A starter for the provider

You write the starter `claude_with_<name>` (`<name>` as in the definition's file name, e.g.
`zai`), with the name and in the folder that `/agent-machine` uses later, so the person
learns one command: the folder the Claude Code installer put `claude` into, `~/.local/bin`
on Linux and macOS, `%USERPROFILE%\.local\bin` on Windows (`command -v claude`, on Windows
`where.exe claude`, shows it). The starter names only the variable from step 2, never the
key. The definition's lines become Claude Code's variables:

| Definition | Variable |
|---|---|
| `BASE_URL` | `ANTHROPIC_BASE_URL` |
| `KEY_VAR` (its value, the key) | `ANTHROPIC_AUTH_TOKEN` |
| `MODEL` | `ANTHROPIC_MODEL` |
| `OPUS_MODEL`, `SONNET_MODEL`, `HAIKU_MODEL` | `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_DEFAULT_HAIKU_MODEL` |
| `SMALL_MODEL` | `ANTHROPIC_SMALL_FAST_MODEL` |
| `API_TIMEOUT_MS` | `API_TIMEOUT_MS` |
| `DISABLE_EXPERIMENTAL_BETAS` | `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` |
| `TOOL_SEARCH` | `ENABLE_TOOL_SEARCH` |
| `DISABLE_NONESSENTIAL_TRAFFIC` | `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` |
| `UNKNOWN_MODEL_WINDOW` | `CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT` |
| `API_KEY_EMPTY=1` | `ANTHROPIC_API_KEY` set to empty |

Betas and tool search are off because some providers answer the extra fields they add with
an error that names a beta, a tool type or `tool_search`. The other lines (context window,
effort, ...) the kit's starter sets later. Fill in the template's `<...>` from the
definition, leave out each line whose definition line is missing, and the line
`export ANTHROPIC_API_KEY=''` without `API_KEY_EMPTY=1`. Linux, macOS: the file
`~/.local/bin/claude_with_<name>`, then `chmod +x` on it:

```bash
#!/usr/bin/env bash
# agent-construction-kit setup-provider v1 provider=<name>
if [ -z "${<KEY_VAR>:-}" ]; then
  echo "claude_with_<name>: <KEY_VAR> is not set in this terminal." >&2
  echo "claude_with_<name>: add it as in step 2 of SETUP-PROVIDER.md, then open a new terminal." >&2
  exit 1
fi
unset ANTHROPIC_API_KEY
export ANTHROPIC_API_KEY=''
export ANTHROPIC_BASE_URL='<BASE_URL>'
export ANTHROPIC_AUTH_TOKEN="$<KEY_VAR>"
export ANTHROPIC_MODEL='<MODEL>'
export ANTHROPIC_DEFAULT_OPUS_MODEL='<OPUS_MODEL>'
export ANTHROPIC_DEFAULT_SONNET_MODEL='<SONNET_MODEL>'
export ANTHROPIC_DEFAULT_HAIKU_MODEL='<HAIKU_MODEL>'
export ANTHROPIC_SMALL_FAST_MODEL='<SMALL_MODEL>'
export API_TIMEOUT_MS='<API_TIMEOUT_MS>'
export CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS='<DISABLE_EXPERIMENTAL_BETAS>'
export ENABLE_TOOL_SEARCH='<TOOL_SEARCH>'
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='<DISABLE_NONESSENTIAL_TRAFFIC>'
export CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT='<UNKNOWN_MODEL_WINDOW>'
exec claude "$@"
```

Windows: the file `%USERPROFILE%\.local\bin\claude_with_<name>.cmd`, for cmd and PowerShell
alike. cmd cannot hold an empty variable: its line `set "ANTHROPIC_API_KEY="` clears the
variable, which stands for `API_KEY_EMPTY=1` too.

```bat
@echo off
rem agent-construction-kit setup-provider v1 provider=<name>
setlocal
if not defined <KEY_VAR> (
  echo claude_with_<name>: <KEY_VAR> is not set in this terminal. 1>&2
  echo claude_with_<name>: add it as in step 2 of SETUP-PROVIDER.md, then open a new terminal. 1>&2
  exit /b 1
)
set "ANTHROPIC_API_KEY="
set "ANTHROPIC_BASE_URL=<BASE_URL>"
set "ANTHROPIC_AUTH_TOKEN=%<KEY_VAR>%"
set "ANTHROPIC_MODEL=<MODEL>"
set "ANTHROPIC_DEFAULT_OPUS_MODEL=<OPUS_MODEL>"
set "ANTHROPIC_DEFAULT_SONNET_MODEL=<SONNET_MODEL>"
set "ANTHROPIC_DEFAULT_HAIKU_MODEL=<HAIKU_MODEL>"
set "ANTHROPIC_SMALL_FAST_MODEL=<SMALL_MODEL>"
set "API_TIMEOUT_MS=<API_TIMEOUT_MS>"
set "CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS=<DISABLE_EXPERIMENTAL_BETAS>"
set "ENABLE_TOOL_SEARCH=<TOOL_SEARCH>"
set "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=<DISABLE_NONESSENTIAL_TRAFFIC>"
set "CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT=<UNKNOWN_MODEL_WINDOW>"
claude %*
```

Then the person types `claude_with_<name>` in a new terminal. Not found: the folder is not
on PATH yet; https://code.claude.com/docs/en/troubleshoot-install#command-not-found-claude-after-installation
shows how to add it, and until then the full path works. It works when Claude Code answers
a first question and runs a first command (ask it to show the current folder). An error
that names a beta, a tool type or `tool_search`: check the three lines above.

## 4. The kit, in the user scope

In that session:

```
/plugin marketplace add https://github.com/Getty/getty-next.git
/plugin install agent-construction-kit@getty-next
/reload-plugins
```

Install it in the user scope (the kit works across folders): if Claude Code asks, pick that;
in a terminal `claude plugin install agent-construction-kit@getty-next --scope user`.

## 5. `/agent-machine`

They type `/agent-machine` in that session. It checks the machine and replaces the starter
from step 3 with its own, of the same name, which finds the key in the variable from step 2.
Asked whether to go on with a model that is not Opus or Fable: yes. They go on typing
`claude_with_<name>`, and `/agent-setup` builds their teams.
