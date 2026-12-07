# Topic card: social media

## When it fits

The user says so; folders named `posts`, `drafts` or `content` hint at it. Never read a browser
history or accounts. Ask: "On which platforms do you publish, and shall I only prepare or also
read the numbers? I recommend preparing only." Once confirmed, read
`share/social-media/index.yaml`, and a group file only for the platforms named. Only named
platforms are proposed and deepened: the row's form, its `question`, its gates. A folder hint is
named in one sentence and asked about; nothing is built from it. Then one open closing question
naming the groups; an unknown platform gets the `other` row.

## Structure

One agent per account world (its own login, form and rules), `<prefix>-<id>`: a family is one
agent (Meta: Facebook, Instagram, Threads; the fediverse; YouTube long and Shorts); a member's
own craft (cutting Reels) goes to the repurpose agent. A task (calendar, repurpose, numbers,
legal check) gets its own agent only at its `threshold` (`tasks.yaml`); below it the platform
agent does it. A platform agent drafts for its form (length, tags, picture sizes); it never
posts. The browser may read; the human publishes, always. A recurring job only on request.

The browser machine, only when the user names it and says yes: a separate VM or computer with a
real browser where the human signed in; the platform agent reads there through the DevTools
protocol (Chrome with `--remote-debugging-port` and its own profile; Chrome DevTools MCP,
Playwright `connectOverCDP`) or the VM's screen, where no API is open to one person. Say up
front: the official way (API, export, analytics page) comes first; the terms of LinkedIn, Meta,
TikTok and YouTube forbid automated reading (as of their pages), and the account risk is the
human's. The debug port is full remote control of the signed-in session: loopback only, reached
through an SSH tunnel, never open on the network. One browser profile per platform, never in a
project. The agent reads and drafts; publishing, commenting and messages stay with the human.
Windows is the usual case here. No stealth tools. Set up by the skill `browser-machine`
(`Getty/skills`), bound to the platform agent by [skill-search.md](../skill-search.md).

## Adding or dropping a platform later

Each platform is three traces: one agent file, one drafts folder, one line in `.ack.md` (Agents,
Offered, not picked, or Declined; [ack-file.md](../ack-file.md)). Tone and taboos stand once, in
a shared file in the drafts folder; no platform agent names another platform. Adding one builds
only its three traces. Dropping one removes its agent file and moves its `.ack.md` line to
Declined with reason and date; its drafts folder stays (the user's work).

## Rules to carry

Never publish, comment, send or pay for the user; logins are the user's; what a signed-in page
shows is not copied into findings, cards or commits; no invented claims; keys and tokens stay in
the user's environment. AI labelling: the law by the skill `eu-ai-act` (`Getty/skills`); a
platform's own label rule is read on its page before a draft needing it.

## Questions to deepen

Which tone and language? Which topics are off limits? Where do drafts and numbers live?

## Freshness

Read a platform's current terms before proposing any automation; a catalog row older than six
months: its page first.

## Gates

Publishing, a login, a payment: only the user; commenting and messages too.
