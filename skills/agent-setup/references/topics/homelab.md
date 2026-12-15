# Topic card: home network and servers

## When it fits

Signals: the topic's tags in `share/activities.yaml` (`ssh`, `docker`, ...), an `INDEX.md`. Ask:
"What runs around the clock, and what would the family notice at once if it stopped?" Once
confirmed, read `share/homelab/index.yaml` (a memory aid, never a list to ask through; a group
file only for confirmed systems). Confirm what the scan recognised, one line per find; deepen
only the groups found or named; one closing question naming the groups, not the systems. Per
system: where its access lives (the place, never the value), and its row's read-only access. The
index's `words` are a hint against the lab folder's files and the SSH host names (after their
yes); a second look only with the row's `probe`, after a yes per host
([reaching-systems.md](../reaching-systems.md)).

## Structure
A folder for the lab, `~/<lab>-admin`, or an existing lab folder (`~/homelab`) only after its
question ("Where folders go" in [team-home.md](../team-home.md)): its main session is the lab's
admin, and below it the agents: one per system the user names, never one agent for the whole lab
(a system only the scan shows is asked about first). One agent per separate, recurring thing;
none without a job of its own; no upper limit. Each has its own tool, its own damage, its own
rules: virtualisation (Proxmox, Hyper-V), containers (Docker, Kubernetes), storage and NAS,
backup, router and firewall, DNS and reverse proxy, monitoring, home automation, ... The cut:
same access, damage and tool as a planned agent: it joins it; one differs: its own agent; a key
of another damage class never joins (firewall and NAS); a service in a container is the
container agent's unless it has its own API, key and a damage others notice. Small ones are the
user's call, and a system without access or permission gets no agent: a line in `INDEX.md`. The
agent is `<lab>-<agent or id>` unless the user's words name it; a system the user does not run
gets none, and the plan says why. Each runs no agents (`Agent` in `disallowedTools`) and starts
read-only (an instruction, not a lock): the plan recommends one access with read rights only per
system, by its row, and records damage, approval and remote access in its plan; see
[depth/homelab-systems.md](depth/homelab-systems.md).
It adds no system or SSH permission patterns to `.claude/settings.json`; user-written
rules stay untouched; a `network` field only when the router is reachable and the user allowed it.
The lab's repositories get their own roles in addition; they never replace an agent of a system. The
lab's folder is the admin on top ([kind-admin.md](../kind-admin.md)) only when the lab and what
serves it are everything the user does here. Start documents: `INDEX.md` (hosts, services, where
access lives, open points; "the machine is the truth"), a file per host with a change log.
Examples: `host-a`, `nas-b`, `192.0.2.0/24`, never real ones.

## Adding or dropping a system later
It touches only its agent file, one lab `INDEX.md` line and one `.ack.md` line under Agents,
Offered, not picked, or Declined; that agent holds its damage, approval and remote-access plan.
It never changes system or SSH permission patterns; user rules, the rest of the team and the
system stay untouched; the steps are in the depth file.

## Rules to carry

Read the real state before any change; deleting, network changes, reboots and anything that
interrupts a running service wait for the user's word; no secrets in files, output or logs (only
where they live); a copy before a change; nothing leaves the machine without a yes.

## Questions to deepen

Which devices must an agent never touch? Was a backup restore tried? Does a part concern others
(heating, mail)? The router or firewall: which device, which access, read only or change too?

## Freshness

Tools and skills follow the talk's freshness rule; a device's manual wins over memory.
