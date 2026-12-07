![Agent Construction Kit](assets/github.png)

# agent-construction-kit

AI helpers for what you do on your computer, set up in a conversation. You say what you do;
the kit proposes a few helpers, each with one job, and builds them only after your yes.
Your documents, your servers or your software: each folder gets the helpers that fit it.

## Before you start

You need a computer with Linux, macOS or Windows; git, installed before the kit; Claude
Code with a Claude plan that includes it, or an account at another model provider.

- git: Debian and Ubuntu `sudo apt install git`, Fedora `sudo dnf install git`; macOS:
  `git --version` in a terminal offers the Command Line Tools when git is missing;
  Windows: [Git for Windows](https://git-scm.com/downloads/win).
- [Claude Code](https://code.claude.com/docs/en/setup). Linux and macOS:
  `curl -fsSL https://claude.ai/install.sh | bash`; Windows, in PowerShell:
  `irm https://claude.ai/install.ps1 | iex`. Then start `claude` and sign in.

No Claude plan? Take [Without a Claude plan](docs/install.md#without-a-claude-plan) first,
with **[SETUP-PROVIDER.md](SETUP-PROVIDER.md)**. The first start needs the internet (on a
minimal Linux also an unpacker): [details](docs/install.md#before-you-start).

## Install

In Claude Code, type:

```
/plugin marketplace add https://github.com/Getty/marketplace.git
/plugin install agent-construction-kit@getty
/reload-plugins
```

If Claude Code asks where to install it, choose the user scope; in a terminal that is
`claude plugin install agent-construction-kit@getty --scope user` (the default). The kit
works from your home folder across all your folders; installed for one project it would
be missing everywhere else. `/reload-plugins` makes a new plugin available at once;
restarting Claude Code does the same.

## First run

1. Open a terminal (on Windows: Windows Terminal or PowerShell; Start menu, type
   "Terminal") and start `claude` (or your `claude_with_<name>`) in your home folder.
2. Then type `/agent-setup`: in your home folder it sets up a team for each area you work
   in; in a project folder it builds that one team.
3. Answer its questions, one at a time; read its short plan and say yes.
4. After `/exit` and a new start of Claude Code your helpers are there. On Windows, after
   the setup the kit offers an entry in your Start menu for each team, so one click opens it.

Run the setup on a strong model: Opus or Fable (`/model` switches). `/agent-machine`,
before or after, sets up starters for other model services and offers a daily update.

## More

- [Building a team](docs/teams.md) with `/agent-setup`, and [two examples](docs/examples.md)
- [Setting up the machine](docs/machine.md) with `/agent-machine`; [providers](docs/machine.md#providers)
- [Tune a team after real work](docs/teams.md#tune-a-team-after-real-work) with `/agent-tune`
- [Give feedback](docs/feedback.md#give-feedback) with `/agent-feedback`
- [Reusing skills](docs/skills.md#reusing-skills) across projects
- [The `ack-*` commands](docs/commands.md#the-commands) the four above run for you
- [Status and roadmap](docs/status.md): what is proven, what comes next
- [Install in detail](docs/install.md): what comes with it, dependencies, platforms, removal

## What it costs

The kit is free. Claude Code runs on your Claude plan or your provider's credit, and a
team uses more of it than a chat: each helper reads what its job needs on its own, and the
checking helper runs on the strongest model. The setup itself is a long conversation, best
on Opus or Fable. Its plan says so before anything is built.

## What never happens

Nothing is written before your yes to the plan, and nothing is pushed, published or sent
without your word. No key or password is asked for, read or shown. The setup moves and
deletes none of your files, and a folder you close stays closed. You never have to type
the kit's own commands.

## Update

Fixes come as 0.11.x through the `getty` marketplace. Claude Code keeps auto-update off
for marketplaces that are not Anthropic's; to turn it on, type `/plugin`, open the
Marketplaces tab, select `getty` and enable auto-update. `/agent-machine` offers more: a
daily update of Claude Code, the plugins and the skills, started by your computer's own
scheduler, which you can remove again. Or update by hand, in a terminal:

```
claude plugin marketplace update getty
claude plugin update agent-construction-kit@getty
claude plugin update skilletor@getty
```

Then start Claude Code again, or type `/reload-plugins` in a running session. Coming from
0.11.0, which installed superpowers from the marketplace `anthropic-plugin-directory`: that
install counts, there is nothing to do. If a later `claude plugin prune` removes it (nothing
depends on it any more), `ack-doctor` says `missing` and `/agent-machine` or `/agent-setup`
offers the install again.

## Uninstall

Removing the kit takes a few steps, among them its starters, folders and shell line, the
proxy service (Linux), the Start-menu entries (Windows), the plugin, and skilletor if no
team uses it any more:
[Remove everything](docs/install.md#remove-everything).

## License

Artistic-2.0, see [LICENSE](LICENSE).
