# A lab's systems, one by one

Loaded once the user confirmed a lab's systems, and whenever one is added or dropped later. A
system's full row is in its group file beside `share/homelab/index.yaml`.

## Read-only access

By the row's `readonly`:

- `documented`: recommend that role (`name`), set up as its `how` says.
- `unverified`: name it, say that it is unchecked, and check it on the system before relying
  on it.
- `none`: the plan says there is none, names the row's `how` (a socket proxy, a dry run,
  read-only commands by rule, a role the user makes) and what the agent does only on the user's
  word.

A tool's `readonly_switch` (a third party's read-only mode) is a guard rail, never the boundary:
the boundary is the rights of the access the agent holds. Never offer a read-only access the row
does not have. `ack-team check` reads the catalog's ids and `agent` names: an agent named after
one is a leaf.

## Damage and approval planning

The row's `ask` patterns (a Windows cmdlet in the PowerShell form the row gives) guide the
system agent's damage and approval plan; SSH is remote access. Never add, merge or remove
system or SSH permission patterns in `.claude/settings.json`; existing user-written rules stay
untouched. An API-only row has no command-line damage pattern; the plan says so.

## The probe

A probe that reaches the system over the network, such as curl or a client with its own config
kept here (a kubeconfig, a talosconfig, an mc alias), runs from this machine; curl that needs a
credential reads `-K "$<SYSTEM>_CURL_CONFIG"`, a config file the user names by location, never by
value. Otherwise (a command that runs on the host itself) it goes over the one SSH form of
[reaching-systems.md](../../reaching-systems.md). A Windows host: over SSH when the user names it
(an OpenSSH server there), by the same rules; no PowerShell remoting. Otherwise the user runs the
row's `probe` and pastes the output.

## Adding a system later

The user names it, or picks it from "Offered, not picked" in `.ack.md`. By the cut it may join
an existing agent instead (one line there). Otherwise one plan section, and after the yes it
touches only:

1. one agent file `<lab>-<agent or id>` (and its Codex twin), carrying its damage, approval and
   remote-access plan;
2. one line in the lab's `INDEX.md`, and a host file with a change log if it has its own host;
3. one line under Agents in `.ack.md` ([ack-file.md](../../ack-file.md)), moved from "Offered,
   not picked" if it stood there;
4. the admin's agent list, if there is an admin.

Nothing else of the team changes. `ack-team check` after.

## Dropping one

Delete its agent file (and its Codex twin). Its `INDEX.md` line stays, with "retired <date>" and
the reason; its host file stays as history. Its `.ack.md` line moves to Declined, with reason and
date. No system or SSH permission pattern in `.claude/settings.json` is removed; user-written
permission rules stay untouched. Nothing on the system itself is deleted. A scan find the user
declined is not offered again. Replacing one system by another is dropping and adding in one plan.
