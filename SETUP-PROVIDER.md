# Claude Code on your model provider, before agent-construction-kit

For the AI assistant of someone with no Claude subscription, only an account at another
model provider: Z.ai (GLM), Kimi, DeepSeek, MiniMax, Qwen, OpenRouter, ... Your job, one
step at a time: get Claude Code running on that provider (Linux, macOS or Windows), so that
they can install agent-construction-kit and its `/agent-machine` builds a proper starter.
This file is for a provider with `BASE_URL` and `KEY_VAR` in its definition; a ChatGPT
subscription (`openai.conf`) and local models `/agent-machine` sets up itself.

## Rules for you

- The key never goes into the chat, a command line, a script or any file you write: the
  person types it in themselves, in an editor (step 2). Pasted into the chat anyway: do not
  use or repeat it; tell them to replace it at the provider, as it now sits in the chat.
- Check only whether a key is set, never what it is: no `echo`, `cat`, `grep`, `env` or
  `set` on the variable or the key file; the starter of step 3 says itself when it has none.
- Address and model names come from the kit's definition of the provider, never from memory:
  `share/providers/<name>.conf` in https://github.com/Getty/agent-construction-kit, raw:
  https://raw.githubusercontent.com/Getty/agent-construction-kit/v0.11.0/share/providers/<name>.conf
  `<X>` in this file is its `X` line; a value `${X}` stands for the file's `X` line
  (`${MODEL}`, `${HAIKU_MODEL}`, ...). No file there: the provider's Claude Code guide.

## 0. Before installing anything: the access

Ask first; an account alone is not enough. They need API access (a key for the API, a plan
or credit that covers it) at an address that fits their account's region: the definition's
`BASE_URL` is one (MiniMax: `api.minimax.io`, the international one). Another region, or a
coding plan with an address of its own: the provider's Claude Code guide names it; say so.

## 1. Claude Code and git

The official way, https://code.claude.com/docs/en/setup: on Linux and macOS
`curl -fsSL https://claude.ai/install.sh | bash`, on Windows in PowerShell
`irm https://claude.ai/install.ps1 | iex`. git too; on Windows Git for Windows
(https://git-scm.com/downloads/win), whose bash the kit's commands run in.

## 2. The key, where only the person edits it

The kit's own starter reads it later from `~/.config/agent-construction-kit/<name>.env`
(Windows `%USERPROFILE%\.config\agent-construction-kit\<name>.env`), readable by the person
only: one line `<KEY_VAR>=<their key>`, no space around the `=`, plain UTF-8 (not "UTF-8
with BOM"). You make it without the key; they add it:

- Linux, macOS: `mkdir -p ~/.config/agent-construction-kit`, then
  `printf '%s=\n' <KEY_VAR> > ~/.config/agent-construction-kit/<name>.env` and
  `chmod 600` on it. They open it in an editor, paste the key after the `=`, save.
- Windows, in cmd: `mkdir "%USERPROFILE%\.config\agent-construction-kit"`, then
  `echo <KEY_VAR>=> "%USERPROFILE%\.config\agent-construction-kit\<name>.env"`; they open it
  with `notepad` and the path, paste the key after the `=`, save.

MiniMax (`minimax.conf`): the file `~/.config/agent-construction-kit/minimax.env` holds
`MINIMAX_API_KEY=` and the key after it; the starter `claude_with_minimax` goes to
`https://api.minimax.io/anthropic` with `MiniMax-M3.1-Flash` in every model line.

## 3. A starter for the provider

The starter `claude_with_<name>` (`<name>` as in the definition's file name, e.g. `zai`) gets
the name and the folder that `/agent-machine` takes later, so the person learns one command:
`~/.local/bin` on Linux and macOS (`~/bin` only when `command -v claude` shows `claude`
there), `%USERPROFILE%\.local\bin` on Windows; never the folder of a `claude` that npm or a
version manager (nvm, volta, asdf) put elsewhere. It reads the key from the variable or the
file of step 2 and hands it on as `ANTHROPIC_AUTH_TOKEN`; the starter holds no key.

Fill in the template's `<...>`; leave out each line whose definition line is missing, and
`export ANTHROPIC_API_KEY=''` without `API_KEY_EMPTY=1`. Cannot write files yourself (a chat
in a browser)? "Without file access" (and what each line becomes) in
[setup-provider-more.md](https://github.com/Getty/agent-construction-kit/blob/v0.11.0/docs/setup-provider-more.md).
Linux, macOS: the file `~/.local/bin/claude_with_<name>`, then `chmod +x` on it:

```bash
#!/usr/bin/env bash
# agent-construction-kit setup-provider v1 provider=<name>
# The key: the variable <KEY_VAR>, else its line in the kit's key file; checked, never shown.
ack_env="${ACK_CONFIG_DIR:-${XDG_CONFIG_HOME:-$HOME/.config}/agent-construction-kit}/<name>.env"
if [ -z "${<KEY_VAR>:-}" ] && [ -f "$ack_env" ]; then
  <KEY_VAR>=$(sed -n 's/^[[:space:]]*\(export[[:space:]]\{1,\}\)\{0,1\}<KEY_VAR>[[:space:]]*=[[:space:]]*//p' "$ack_env" |
    tail -n 1 | sed -e 's/^"\([^"]*\)".*/\1/' -e "s/^'\([^']*\)'.*/\1/" -e 's/[[:space:]].*//')
fi
if [ -z "${<KEY_VAR>:-}" ]; then
  echo "claude_with_<name>: no key: <KEY_VAR> is not set and $ack_env has no line <KEY_VAR>=..." >&2
  echo "claude_with_<name>: put the key into that file as in step 2 of SETUP-PROVIDER.md, then start claude_with_<name> again." >&2
  exit 1
fi
unset ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_CUSTOM_HEADERS
unset CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_FOUNDRY
unset ANTHROPIC_BASE_URL ANTHROPIC_MODEL ANTHROPIC_SMALL_FAST_MODEL
unset ANTHROPIC_DEFAULT_OPUS_MODEL ANTHROPIC_DEFAULT_SONNET_MODEL
unset ANTHROPIC_DEFAULT_HAIKU_MODEL ANTHROPIC_DEFAULT_FABLE_MODEL
unset ANTHROPIC_DEFAULT_OPUS_MODEL_NAME ANTHROPIC_DEFAULT_SONNET_MODEL_NAME
unset ANTHROPIC_DEFAULT_HAIKU_MODEL_NAME ANTHROPIC_DEFAULT_FABLE_MODEL_NAME
unset CLAUDE_CODE_SUBAGENT_MODEL CO_AUTHORED_BY API_TIMEOUT_MS
unset CLAUDE_CODE_AUTO_COMPACT_WINDOW CLAUDE_CODE_MAX_CONTEXT_TOKENS
unset CLAUDE_AUTOCOMPACT_PCT_OVERRIDE CLAUDE_CODE_MAX_OUTPUT_TOKENS MAX_THINKING_TOKENS
unset CLAUDE_CODE_EFFORT_LEVEL SLASH_COMMAND_TOOL_CHAR_BUDGET ENABLE_TOOL_SEARCH
unset CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS
unset CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT
export ACK_STARTER='claude_with_<name>'
export ANTHROPIC_API_KEY=''
export ANTHROPIC_BASE_URL='<BASE_URL>'
export ANTHROPIC_AUTH_TOKEN="$<KEY_VAR>"
export ANTHROPIC_MODEL='<MODEL>'
export ANTHROPIC_DEFAULT_OPUS_MODEL='<OPUS_MODEL>'
export ANTHROPIC_DEFAULT_SONNET_MODEL='<SONNET_MODEL>'
export ANTHROPIC_DEFAULT_HAIKU_MODEL='<HAIKU_MODEL>'
export ANTHROPIC_DEFAULT_FABLE_MODEL='<FABLE_MODEL>'
export ANTHROPIC_SMALL_FAST_MODEL='<SMALL_MODEL>'
export CLAUDE_CODE_SUBAGENT_MODEL='<SUBAGENT_MODEL>'
export MAX_THINKING_TOKENS='<MAX_THINKING_TOKENS>'
export API_TIMEOUT_MS='<API_TIMEOUT_MS>'
export CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS='<DISABLE_EXPERIMENTAL_BETAS>'
export ENABLE_TOOL_SEARCH='<TOOL_SEARCH>'
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC='<DISABLE_NONESSENTIAL_TRAFFIC>'
export CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT='<UNKNOWN_MODEL_WINDOW>'
exec claude "$@"
```

Windows: the file `%USERPROFILE%\.local\bin\claude_with_<name>.cmd`, for cmd and PowerShell
alike (its `set "ANTHROPIC_API_KEY="` stands for `API_KEY_EMPTY=1` too):

```bat
@echo off
rem agent-construction-kit setup-provider v1 provider=<name>
setlocal
rem The key: the variable <KEY_VAR>, else its line in the kit's key file; checked, never shown.
set "ack_env=%USERPROFILE%\.config\agent-construction-kit\<name>.env"
if defined HOME set "ack_env=%HOME%\.config\agent-construction-kit\<name>.env"
if defined XDG_CONFIG_HOME set "ack_env=%XDG_CONFIG_HOME%\agent-construction-kit\<name>.env"
if defined ACK_CONFIG_DIR set "ack_env=%ACK_CONFIG_DIR%\<name>.env"
if defined <KEY_VAR> goto ack_key
if not exist "%ack_env%" goto ack_nokey
for /f "usebackq eol=# tokens=1,* delims==" %%a in ("%ack_env%") do (
  if /i "%%a"=="<KEY_VAR>" set "<KEY_VAR>=%%~b"
  if /i "%%a"=="export <KEY_VAR>" set "<KEY_VAR>=%%~b"
)
if defined <KEY_VAR> for /f "tokens=1" %%k in ("%<KEY_VAR>%") do set "<KEY_VAR>=%%k"
if defined <KEY_VAR> goto ack_key
:ack_nokey
echo claude_with_<name>: no key: <KEY_VAR> is not set and %ack_env% has no line <KEY_VAR>=... 1>&2
echo claude_with_<name>: put the key into that file as in step 2 of SETUP-PROVIDER.md, then start claude_with_<name> again. 1>&2
exit /b 1
:ack_key
for %%v in (ANTHROPIC_AUTH_TOKEN ANTHROPIC_CUSTOM_HEADERS) do set "%%v="
for %%v in (CLAUDE_CODE_USE_BEDROCK CLAUDE_CODE_USE_VERTEX CLAUDE_CODE_USE_FOUNDRY) do set "%%v="
for %%v in (ANTHROPIC_BASE_URL ANTHROPIC_MODEL ANTHROPIC_SMALL_FAST_MODEL) do set "%%v="
for %%v in (ANTHROPIC_DEFAULT_OPUS_MODEL ANTHROPIC_DEFAULT_SONNET_MODEL) do set "%%v="
for %%v in (ANTHROPIC_DEFAULT_HAIKU_MODEL ANTHROPIC_DEFAULT_FABLE_MODEL) do set "%%v="
for %%v in (ANTHROPIC_DEFAULT_OPUS_MODEL_NAME ANTHROPIC_DEFAULT_SONNET_MODEL_NAME) do set "%%v="
for %%v in (ANTHROPIC_DEFAULT_HAIKU_MODEL_NAME ANTHROPIC_DEFAULT_FABLE_MODEL_NAME) do set "%%v="
for %%v in (CLAUDE_CODE_SUBAGENT_MODEL CO_AUTHORED_BY API_TIMEOUT_MS) do set "%%v="
for %%v in (CLAUDE_CODE_AUTO_COMPACT_WINDOW CLAUDE_CODE_MAX_CONTEXT_TOKENS) do set "%%v="
for %%v in (CLAUDE_AUTOCOMPACT_PCT_OVERRIDE CLAUDE_CODE_MAX_OUTPUT_TOKENS MAX_THINKING_TOKENS) do set "%%v="
for %%v in (CLAUDE_CODE_EFFORT_LEVEL SLASH_COMMAND_TOOL_CHAR_BUDGET ENABLE_TOOL_SEARCH) do set "%%v="
for %%v in (CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS) do set "%%v="
for %%v in (CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT) do set "%%v="
set "ACK_STARTER=claude_with_<name>"
set "ANTHROPIC_API_KEY="
set "ANTHROPIC_BASE_URL=<BASE_URL>"
set "ANTHROPIC_AUTH_TOKEN=%<KEY_VAR>%"
set "ANTHROPIC_MODEL=<MODEL>"
set "ANTHROPIC_DEFAULT_OPUS_MODEL=<OPUS_MODEL>"
set "ANTHROPIC_DEFAULT_SONNET_MODEL=<SONNET_MODEL>"
set "ANTHROPIC_DEFAULT_HAIKU_MODEL=<HAIKU_MODEL>"
set "ANTHROPIC_DEFAULT_FABLE_MODEL=<FABLE_MODEL>"
set "ANTHROPIC_SMALL_FAST_MODEL=<SMALL_MODEL>"
set "CLAUDE_CODE_SUBAGENT_MODEL=<SUBAGENT_MODEL>"
set "MAX_THINKING_TOKENS=<MAX_THINKING_TOKENS>"
set "API_TIMEOUT_MS=<API_TIMEOUT_MS>"
set "CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS=<DISABLE_EXPERIMENTAL_BETAS>"
set "ENABLE_TOOL_SEARCH=<TOOL_SEARCH>"
set "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=<DISABLE_NONESSENTIAL_TRAFFIC>"
set "CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT=<UNKNOWN_MODEL_WINDOW>"
claude %*
```

Then the person types `claude_with_<name>` in a new terminal; it works when Claude Code
answers a question and runs a first command. Errors: a key (401) is a typo in the key file,
credit (402) the plan, region (403) step 0, a model the definition, a beta or `tool_search`
the three lines above; more in "The first start" of the help file.

## 4. The kit, in the user scope

In that session:

```
/plugin marketplace add https://github.com/Getty/marketplace.git
/plugin install agent-construction-kit@getty
/reload-plugins
```

Install it in the user scope (the kit works across folders): if Claude Code asks, pick that; in a terminal
`claude plugin install agent-construction-kit@getty --scope user`. If `/agent-machine` does not appear:
`/plugin marketplace add anthropics/claude-plugins-official` if missing, `/plugin install superpowers@claude-plugins-official`, `/reload-plugins`.

## 5. `/agent-machine`

They type `/agent-machine` in that session. It checks the machine and replaces the starter
from step 3 with its own, of the same name, which finds the key in the file from step 2.
Asked whether to go on with a model that is not Opus or Fable: yes. They go on typing
`claude_with_<name>`, and `/agent-setup` builds their teams. Tell them: always start with
`claude_with_<name>`, never with plain `claude`, which runs without the provider.
