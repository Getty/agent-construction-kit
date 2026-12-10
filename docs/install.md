# Install in detail

What the kit needs before the install, what comes with it, the platforms, and how to remove
everything again. Back to the [README](../README.md).

## Before you start

- git, installed before the install lines of [Install](../README.md#install): Claude Code
  needs it to add the marketplace, so nothing of the kit runs before it and the kit cannot
  install it for you.
  Linux: Debian and Ubuntu `sudo apt install git`, Fedora `sudo dnf install git`. macOS:
  `git --version` in a terminal offers the Command Line Tools when git is missing. Windows:
  [Git for Windows](https://git-scm.com/downloads/win), installed first: the kit's commands
  run in its bash.
- [Claude Code](https://code.claude.com/docs/en/setup), installed and signed in. In a
  terminal on Linux and macOS: `curl -fsSL https://claude.ai/install.sh | bash`; on
  Windows in PowerShell: `irm https://claude.ai/install.ps1 | iex`. Then start `claude`
  and sign in (no Claude plan: [Without a Claude plan](#without-a-claude-plan), with
  **[SETUP-PROVIDER.md](../SETUP-PROVIDER.md)**).
- The internet at the first start: the kit's first command fetches its runtime (Bun) into
  `~/.getty`, once. On Linux that download needs `curl` or `wget`, and one of Info-ZIP
  `unzip`, `bsdtar` or `python3` to unpack it. A minimal system can lack all three: on
  Debian and Ubuntu, and on Fedora and the RHEL family when not run as root, the first
  command then fetches Info-ZIP `unzip` from the distribution's own signed package for that
  one install, without root. Where it cannot, it stops with a `getty-bun:` line naming the
  tools and, on a distribution it knows, the package command; install one and run it again.
  macOS and Windows bring what it needs.

On a fresh Debian or Ubuntu, `sudo apt install git curl unzip` covers git, the Claude Code
installer and the first start.

What the plugin the kit brings along still needs, and what is proven so far:
[Status](status.md#status).

## Without a Claude plan

For someone with an account at another model provider and no Claude subscription. The
providers that ship are in [Providers](machine.md#providers); each of them except `openai`
needs an account there and an API key.

1. Install git and Claude Code as in [Before you start](#before-you-start); skip the
   sign-in.
2. Give the AI you already use (a chat is enough) the link
   `https://raw.githubusercontent.com/Getty/agent-construction-kit/v0.11.1/SETUP-PROVIDER.md`
   with "Set me up by this file", or follow the file yourself.
3. You end up with a starter `claude_with_<name>` in `~/.local/bin` (Windows:
   `%USERPROFILE%\.local\bin`) and a key file `~/.config/agent-construction-kit/<name>.env`
   (Windows: `%USERPROFILE%\.config\agent-construction-kit\<name>.env`). You paste the key
   into that file yourself, in an editor; it never goes into a chat.
4. Start `claude_with_<name>` in a new terminal and type the three lines of
   [Install](../README.md#install) there.
5. `/agent-machine` later replaces that starter with its own, of the same name. Always
   start Claude Code with `claude_with_<name>`, never with plain `claude`, which runs
   without the provider.

A ChatGPT subscription (`openai`) or a local model is set up by `/agent-machine` after the
kit is installed. With a Claude plan, install the kit and run it; without one, set up a
provider by SETUP-PROVIDER.md first.

## What comes with the install

With the kit, Claude Code installs skilletor, which installs skills and rules into a
project and keeps them current. The kit also needs superpowers to plan, brainstorm and
check a team; it comes from another marketplace, so `/agent-setup` and `/agent-machine`
check for it and, after your yes, set it up (a superpowers you already have counts; why,
and Codex and Hermes: [Dependencies, Codex and Hermes](#dependencies-codex-and-hermes)).

## Dependencies, Codex and Hermes

The kit declares one dependency, skilletor, and Claude Code installs it with the kit.
superpowers is none: it is a plugin of another marketplace, `claude-plugins-official`, which
is not built in (the built-in one is `anthropic-plugin-directory`), and Claude Code installs
no dependency from a marketplace you have not added. So the kit loads without it and checks for it,
as for its runtime: `ack-doctor` says `missing`, and Claude offers to set it up. After your
yes it adds that marketplace if it is missing
(`claude plugin marketplace add https://github.com/anthropics/claude-plugins-official.git`),
runs `claude plugin install superpowers@claude-plugins-official` and asks you to type
`/reload-plugins`. A superpowers you already have counts, from whichever marketplace; the
kit never proposes a second. Without it the machine setup still works, but `/agent-setup`
builds no team and does not brainstorm. By hand, in Claude Code:
`/plugin marketplace add https://github.com/anthropics/claude-plugins-official.git` if that
marketplace is missing, `/plugin install superpowers@claude-plugins-official`, then
`/reload-plugins`. A project's team names superpowers in its `.claude/settings.json`
(`enabledPlugins`, with its marketplace), so Claude Code offers it when you trust that folder.

On Codex and Hermes nothing enforces it, and `ack-doctor` only warns (exit 0) that the
brainstorming runs much worse; install superpowers there yourself
(`codex plugin add superpowers@openai-curated-remote`,
`hermes plugins install obra/superpowers --enable`; both forms come from those tools'
documentation and source, not run on a host).

## Platforms

Linux, macOS and Windows (with Git for Windows); [Status](status.md#status) says what is
proven on each. The starters work from any shell; on Windows each one comes with a `.cmd`
file. That file hands its arguments to cmd.exe, which acts on `&`, `|`, `^` and `%` in them,
so from PowerShell or cmd put such an argument in quotes (`"a & b"`), or start the starter
from Git Bash, which passes arguments unchanged. Quotes do not protect `%NAME%`; for a
text with `%` use Git Bash.

## Remove everything

The commands sit in the plugin's `bin/` folder; Claude can run them for you.

1. `ack-wrappers list` shows your starters; `ack-wrappers uninstall <name>` removes one
   (on Windows with its `.cmd` file). A file the kit did not create stays.
2. On Linux, if you set up the proxy's background service: `ack-proxy service remove`.
3. Delete the kit's folders: `~/.local/share/agent-construction-kit` (the starters'
   copy of the kit), `~/.local/state/agent-construction-kit` (the proxy log, and in
   `system/` the notes a setup kept with your yes) and
   `~/.config/agent-construction-kit` (your key files and your own providers; keep a
   copy of what you still need). `ACK_DATA_DIR`, `ACK_STATE_DIR` and `ACK_CONFIG_DIR`,
   or the `XDG_*_HOME` variables, move them elsewhere.
4. Delete the line ending in `# agent-construction-kit` from your shell startup file
   (`~/.bashrc`, `~/.zshrc`, `~/.bash_profile`, `~/.bash_login` or `~/.profile`), or the
   line you added yourself if the setup asked you to. On Windows, remove the
   starters' folder from your user `Path` in the environment variable settings.
5. On Windows, if `/agent-machine` put an entry into your Start menu:
   `ack-machine shortcut --remove` removes every entry the kit made, whatever its name
   (`ack-machine shortcut --show` lists them). An entry the kit did not make stays.
6. If `/agent-machine` set up the daily update: `ack-machine upgrade --remove` takes the
   schedule and its copy of the kit away (`ack-machine upgrade --status` tells whether
   there is one). It runs from that copy, not from the plugin, so it would go on after
   the next step. Its log under `~/.getty` stays; delete it if you like.
7. In Claude Code: `/plugin uninstall agent-construction-kit@getty`.
   skilletor is a plugin of its own; if no team of yours uses it any more:
   `/plugin uninstall skilletor@getty`.

claude-code-proxy, if you installed it, is a program of its own: remove it the way you
installed it (with Homebrew: `brew uninstall claude-code-proxy`).
