# The team's two guard lists

Read when writing a team's `.claude/settings.json` ("`.claude/settings.json`" in
[../team-rules.md](../team-rules.md)). Both lists go into its `permissions`, merged with what is
there: the user's own `allow`, `ask` and `deny` entries stay as they are. The plan names both.
Source: https://code.claude.com/docs/en/permissions and
https://code.claude.com/docs/en/permission-modes.

## `deny`: secrets are not read

```json
"deny": [
  "Read(.env)", "Read(.env.*)", "Read(!.env.example)",
  "Read(*.pem)", "Read(*.key)",
  "Read(~/.ssh/**)", "Read(~/.aws/**)", "Read(~/.netrc)", "Read(~/.npmrc)"
]
```

A `deny` rule never asks: it blocks in every permission mode, `bypassPermissions` included, the
Read tool and a plain `cat .env` in the shell alike. `Read(!.env.example)` keeps the example file
readable. A project that must read `.pem` or `.key` files (certificates in its tests) drops that
line, and the plan says so. A pattern catches only the forms it matches: a script that opens the
file itself, or a search over the whole folder, is not stopped. It is a brake, not a lock.

## `ask`: destroying and publishing wait for the user

```json
"ask": [
  "Bash(rm -*)", "Bash(/bin/rm *)", "Bash(bash -c *)", "Bash(sh -c *)", "Bash(find * -delete*)",
  "Bash(git push *)", "Bash(git * push *)", "Bash(git reset --hard*)", "Bash(git clean *)",
  "Bash(sudo *)", "Bash(npm publish*)", "Bash(sh)", "Bash(bash)"
]
```

Each asks in every permission mode, `bypassPermissions` included; where nobody can answer (a
headless run without a prompt tool, `dontAsk`) it is refused, so such a run cannot use them. That
makes "Nothing is pushed, released or posted without your word" hold for these commands. Some
lines are there for forms that would slip past the others: `/bin/rm`, `bash -c`, `sh -c`,
`git -C <folder> push`, and `Bash(sh)`, `Bash(bash)` for a command piped into a shell. A project
that publishes another way (`cargo publish`, a release upload) adds its command the same way.
`Bash(rm -*)` also asks at `rm -f <file>`: that is the price of catching the recursive delete. A
form no line names runs as before: `rm <file>` without a dash, `/usr/bin/rm` or another full
path. The list touches no other tool: Write and Edit, or an MCP tool that publishes, run as
before. And a hook or sandbox setting of the user's that allows calls can still let one through.

## Systems the agents reach

Where agents reach other systems (a homelab, a server's admin), the `ask` list gains, per
system, up to five patterns for what destroys it, named in the plan
(`Bash(zfs destroy *)`, `Bash(qm destroy *)`), none where the system has no command line, and
the plan says so; and `Bash(ssh *)`: the door, so a command sent to another machine asks
first. A Windows cmdlet is guarded in the PowerShell tool's own form (`PowerShell(Remove-VM *)`),
since a Bash rule never matches it; the homelab catalog's `ask` gives both forms. Where the
tools are used: `Bash(terraform destroy*)`,
`Bash(terraform apply*)`, `Bash(kubectl delete *)`; `sudo` is in the list above. Whether a whole
tool asks (`Bash(docker *)`, so even `docker ps` waits) or only what destroys is the user's
choice of friction: the plan asks.
