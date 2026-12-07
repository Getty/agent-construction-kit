# Topic card: home network and servers

## When it fits

Signals: `ssh`, `docker`, `kubernetes`, `tailscale`, `ansible`, host files, an `INDEX.md`.
Ask: "What runs around the clock, and what would the family notice at once if it stopped?"
Then, one at a time: which systems make up the lab (virtualisation, storage, router,
backup, containers, ...), and the services question of the talk: own, other's or unclear.

## Structure

A folder for the lab, `~/<lab>-admin`, or an existing lab folder (`~/homelab`) only after its
question ("Where folders go" in [team-home.md](../team-home.md)): its main session is the
lab's admin, and below it few agents: one per system the user names, never one agent for the
whole lab (a system only the scan shows is asked about first). One agent per separate,
recurring thing; none without a job of its own; no upper limit. Each system is a boundary of
its own (twelve systems, twelve agents), with its own tool, its own damage, its own rules:

| System | Agent | Its damage |
|---|---|---|
| virtualisation (Proxmox, ...) | `<lab>-proxmox` | guests stopped, disks lost |
| storage, NAS | `<lab>-nas` | data gone, shares open |
| network: router, firewall, Wi-Fi | `<lab>-network` | the house offline |
| backup | `<lab>-backup` | a backup that does not restore |
| containers (Docker, Kubernetes) | `<lab>-containers` | services down |
| DNS, reverse proxy, certificates | `<lab>-dns` | names and pages unreachable |
| monitoring | `<lab>-monitoring` | failures nobody sees |
| home automation | `<lab>-home` | heating, lights, locks |

The agent names follow the user's words (`<lab>-truenas`); a system the user does not run gets
none, and the plan says why ("no `<lab>-proxmox`: you run no virtualisation"). Each starts
read-only: it reads the real state; a change waits for the user's word. That is an instruction,
not a lock: the plan recommends one access with read rights only per system (a read-only user
or API token) where the system has one, and names the lab's `ask` lines: per system what
destroys it, `ssh` as the door ([more/team-guard.md](../more/team-guard.md)); a `network` field
only when the router is reachable and the user allowed it. The lab's repositories get their own
roles in addition; they never replace an agent of a system. The lab's folder is the admin on
top ([kind-admin.md](../kind-admin.md), a clear admin) only when the lab and what serves it are
everything the user does here; otherwise it is one area among others. Start documents: one
overview file (`INDEX.md`: hosts, services, where access lives, open points; "the machine is
the truth"), one file per host with a change log. Examples use decoration names (`host-a`,
`nas-b`) and addresses from `192.0.2.0/24` or `192.168.x.x`, never real ones.

## Rules to carry

Read the real state before any change; deleting, network changes, reboots and anything that
interrupts a running service wait for the user's word; no secrets in files, output or logs
(only where they live); a copy before a change; nothing leaves the machine without a yes.

## Questions to deepen

Which devices may an agent read, which change, which never touch? Where do the accesses
live (the place, never the value)? Are there backups, and was a restore tried? Does a part
concern other people (heating, a TV, someone else's mail)? A read-only access for the agent?
The router or firewall: which device, which access, read only or change too?

## Freshness

Tools and skills for a device fall under the freshness rule of the talk; a device's manual
wins over memory.
