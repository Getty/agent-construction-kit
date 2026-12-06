# More on SETUP-PROVIDER.md

For the AI assistant that follows [SETUP-PROVIDER.md](../SETUP-PROVIDER.md): read a section
only when its step sends you here. The rules of that file hold here too: the key never goes
into the chat, a command line or a file you write, and you check only whether it is set.

## Contents

- Which variable each line becomes
- Without file access
- The first start

## Which variable each line becomes

The definition's lines (`share/providers/<name>.conf`) become Claude Code's variables:

| Definition | Variable |
|---|---|
| `BASE_URL` | `ANTHROPIC_BASE_URL` |
| `KEY_VAR` (its value, the key) | `ANTHROPIC_AUTH_TOKEN` |
| `MODEL` | `ANTHROPIC_MODEL` |
| `OPUS_MODEL`, `SONNET_MODEL`, `HAIKU_MODEL`, `FABLE_MODEL` | `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL`, `ANTHROPIC_DEFAULT_HAIKU_MODEL`, `ANTHROPIC_DEFAULT_FABLE_MODEL` |
| `SMALL_MODEL` | `ANTHROPIC_SMALL_FAST_MODEL` |
| `SUBAGENT_MODEL` | `CLAUDE_CODE_SUBAGENT_MODEL` |
| `MAX_THINKING_TOKENS` | `MAX_THINKING_TOKENS` |
| `API_TIMEOUT_MS` | `API_TIMEOUT_MS` |
| `DISABLE_EXPERIMENTAL_BETAS` | `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS` |
| `TOOL_SEARCH` | `ENABLE_TOOL_SEARCH` |
| `DISABLE_NONESSENTIAL_TRAFFIC` | `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` |
| `UNKNOWN_MODEL_WINDOW` | `CLAUDE_CODE_DISABLE_UNKNOWN_MODEL_WINDOW_ENFORCEMENT` |
| `API_KEY_EMPTY=1` | `ANTHROPIC_API_KEY` set to empty |

Betas and tool search are off because some providers answer the extra fields they add with
an error that names a beta, a tool type or `tool_search`. The kit's starter sets the other
lines later, and Claude Code runs without them: `CONTEXT_WINDOW`, `MAX_CONTEXT_TOKENS`,
`AUTOCOMPACT_PCT`, `MAX_OUTPUT_TOKENS`, `EFFORT_LEVEL` and `MAX_TOOL_CHAR_BUDGET` tune long
sessions, `CO_AUTHORED_BY` and the `*_MODEL_NAME` labels serve the kit, and `MCP_CONFIG`
needs a server that `/agent-machine` sets up.

Before it sets anything, the starter clears every variable the kit's starter clears, so
nothing of the terminal it runs in (another starter, a Bedrock setup) carries over;
`ACK_STARTER` tells the session which command started it. cmd cannot hold an empty
variable: the Windows template's line `set "ANTHROPIC_API_KEY="` clears it, which stands
for `API_KEY_EMPTY=1` too.

## Without file access

Cannot write files yourself (a chat in a browser or an app)? Fill in the template and show
the person the finished text, which holds no key; they make the file:

- Linux, macOS: `mkdir -p ~/.local/bin`, then `nano ~/.local/bin/claude_with_<name>` (or
  another editor), paste the text, save, and `chmod +x ~/.local/bin/claude_with_<name>`.
- Windows: the folder exists once the installer put `claude.exe` there; else in cmd
  `mkdir "%USERPROFILE%\.local\bin"`. In Notepad they paste the text, then File, Save as:
  the folder `%USERPROFILE%\.local\bin` (typed into the address bar), "Save as type" set to
  "All files (*.*)", the name `claude_with_<name>.cmd`. With "Text documents" Notepad
  saves `claude_with_<name>.cmd.txt`, which does not start.

The key file of step 2 they make the same way, with its one line `<KEY_VAR>=` and the key
typed after it: on Windows in Notepad with "All files (*.*)", the name `<name>.env` and the
encoding "UTF-8" (not "UTF-8 with BOM").

## The first start

Each case by what the person sees. Never ask for the key to find the cause, and never print
the file: ask the person to open it and look.

- `claude_with_<name>` is not found: the folder is not on PATH yet;
  https://code.claude.com/docs/en/troubleshoot-install#command-not-found-claude-after-installation
  shows how to add it, and until then the full path works.
- The starter's own line `no key: ...`: the key file is missing, or its line is not exactly
  `<KEY_VAR>=` with the key right after it (a typo in the name, a space around the `=`, a
  file saved as "UTF-8 with BOM" or as `<name>.env.txt`). Step 2 again.
- 401, "invalid API key", "authentication": a typo in the key, a key that was replaced, or a
  key of another region's site, which this address does not know (step 0). A new key from
  the provider goes into the file, never into the chat.
- 402, "insufficient balance", "quota": the plan or credit does not cover the API; a coding
  plan may need an address of its own (step 0).
- 403, "region", "not available": the account's region does not fit the address; the
  provider's Claude Code guide names the right one (step 0).
- "model not found" or an unknown model: a name not from the definition; take the
  definition's lines again, `${X}` filled in.
- An error that names a beta, a tool type or `tool_search`: check the template's lines
  `CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS`, `ENABLE_TOOL_SEARCH` and
  `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` against the definition.
- Claude Code asks to sign in with a Claude account: it did not get the starter's address
  and key; it was started as plain `claude`, or the starter stopped before (read its lines).
