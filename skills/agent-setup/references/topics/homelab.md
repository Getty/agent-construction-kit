# Topic card: home network and servers (placeholder)

Only the frame; the deeper files come with the homelab profile and are not written yet.

## When it fits

Signals: `ssh`, `docker`, `kubernetes`, `tailscale`, `ansible`, host files, an `INDEX.md`.
Ask: "What runs around the clock, and what would the family notice at once if it stopped?"
Then the services question of the talk: own, other's or unclear, one service at a time.

## Structure

A folder for the lab (`<lab>-admin`: a team for that topic, no admin over others), one agent
per field with its own tool and its own damage (virtualisation, network, backup,
containers), only for fields the scan or the user proves; one field: one agent; a `network`
field only when the router is reachable and the user allowed it. Start documents: one
overview file (`INDEX.md`: hosts, services, where access lives, open points; "the machine is
the truth"), one file per host with a change log. Examples use decoration names
(`host-a`, `nas-b`) and addresses from `192.0.2.0/24` or `192.168.x.x`, never real ones.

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
