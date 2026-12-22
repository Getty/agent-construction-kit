# The team's minimal settings guard

Read when writing or repairing a team's committed `.claude/settings.json` ("`.claude/settings.json`"
in [../team-rules.md](../team-rules.md)). Its rules header selects `settings_guard`; merge only
what that value calls for and preserve user-authored settings. The guard applies only to the
committed project file, never to local, user or managed settings.

## `public-push`

```json
"ask": [
  "Bash(git push *)", "Bash(git * push *)"
]
```

Merge only those two push patterns into `permissions.ask`, one missing entry at a time. They cover
a direct push and `git -C <folder> push`; keep user-authored additions to every permission array
and every other settings key. Do not add a secret, deletion, shell, package-publishing or other
permission pattern as part of this guard.

## `none`

For a new or repaired private, internal or local project, add no `permissions.ask` or
`permissions.deny` array. A preset can choose this scalar value for a public repository too.
`publish-gate` still controls when a user may push, publish or post; it does not create a settings
prompt.

## Repair a legacy team

The former ACK guard put exactly these entries into the committed file:

```json
"deny": [
  "Read(.env)", "Read(.env.*)", "Read(!.env.example)",
  "Read(*.pem)", "Read(*.key)", "Read(~/.ssh/**)", "Read(~/.aws/**)", "Read(~/.netrc)",
  "Read(~/.npmrc)"
]
```

```json
"ask": [
  "Bash(rm -*)", "Bash(/bin/rm *)", "Bash(bash -c *)", "Bash(sh -c *)",
  "Bash(find * -delete*)", "Bash(git push *)", "Bash(git * push *)",
  "Bash(git reset --hard*)", "Bash(git clean *)", "Bash(sudo *)",
  "Bash(npm publish*)", "Bash(sh)", "Bash(bash)"
]
```

Remove only those legacy ACK entries, individually: with `none`, remove every listed entry; with
`public-push`, remove every listed entry except the two forms above, which stay or are added.
Never replace a permission array wholesale. If that leaves an `ask` or `deny` array empty, remove
the empty array so `none` has no permission list. Keep foreign `permissions.allow`,
`permissions.ask` and `permissions.deny` entries. Keep every other settings key. Never change
`.claude/settings.local.json`, user settings or managed settings.

## Git commands in a shared working tree

The house rule `git-shared-tree` keeps `git stash`, `git reset` and the other commands it names
from the agents; only the committer lands work ("House rules" in
[../team-rules.md](../team-rules.md)). That is an instruction, not a lock, and the kit writes no
lock for it:

- Not as a command pattern in an agent's `disallowedTools`. A probe with Claude Code 2.1.354
  (`claude -p`, a scratch repository, ground truth on disk): the agent of a file with
  `disallowedTools: Bash(git stash:*), Bash(git reset:*)` ran none of its three commands
  (`touch marker.txt`, `git stash`, `git status --short`) and reported that it had no Bash tool,
  in the default mode with Bash allowed and under `bypassPermissions`; `Bash(git stash *)` and
  `Bash(git reset *)` gave the same under `bypassPermissions`. The control without that line
  stashed the uncommitted edit in both modes (under `bypassPermissions` it was given `git stash`
  and `git status --short` only). A pattern there costs the agent its whole shell, so
  `disallowedTools` names whole tools only.
- Not in `permissions.deny` of `.claude/settings.json`: it would bind the committer too, who
  lands work with some of those commands, and the kit adds no permission list but the
  `public-push` one.

## Systems the agents reach

Where agents reach other systems (a homelab, a server's admin), the plan records, per system,
what can cause damage and the read-only access it starts with. It names destructive operations
such as ZFS or VM destruction, Terraform destruction or apply, and Kubernetes deletion; it says
when a system has no command line. A Windows operation is described in the PowerShell form the
system uses. The plan also records whether a whole tool or only destructive operations need the
user's word, and the remote access path, including SSH.

Do not add, merge or write system or SSH `ask` or permission patterns into
`.claude/settings.json`. Only existing user-authored `ask` or permission rules remain untouched.
