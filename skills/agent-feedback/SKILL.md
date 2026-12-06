---
name: agent-feedback
description: "Write the kit's sessions into one local file to send as feedback; secrets hidden, nothing sent."
disable-model-invocation: true
---

# Feedback from the kit's sessions

`/agent-feedback` writes one Markdown file in the home folder that the user can pass on to
the kit's maintainer. It reads only and sends nothing: the user decides what leaves the machine.
Run the command with `bash` in front, which also works on Windows:
`bash "<skill base dir>/../../bin/ack-feedback" ...`. It prints tab-separated lines. Ask as
[talking.md](../agent-setup/references/talking.md) says, alike in all four commands: one
decision per message, the question dialog, the user's language.

1. **Say what goes in.** The sessions in which `/agent-setup`, `/agent-machine` or
   `/agent-tune` ran (the conversation, the commands and a shortened part of their output,
   the subagents of that session), the lines of `ack-doctor`, and the versions of the kit,
   Claude Code and the system. Nothing leaves this machine; the file stays in the home folder.
   Say now, before any pick: secrets are hidden by patterns, which miss what they do not
   know; that is no guarantee, so the user reads the file before passing it on.
2. **Pick the sessions.** Run `ack-feedback list`. Each `session` line carries the id, the
   date, the folder, the kit commands and the first words of the user. Show them as a short
   numbered list, newest first, and ask which ones, proposing the newest; only a yes or a pick
   counts, silence picks nothing. A
   `none` line (exit 1): no session of the kit is in this history; say so and stop. On a long
   history `list` reads every transcript and can take a while; say so before you run it.
3. **One question:** "Shall host names and IP addresses be hidden too? (yes)". Keys, tokens,
   passwords, passwords in URLs, e-mail addresses, the home path and the user name are always
   hidden.
4. **Write.** Run `ack-feedback write` with the chosen ids (a unique start of each is
   enough), and `--no-hosts` only after a no. The `file` line names the path and its size in
   bytes, each `hidden` line a kind and a count, a `cut` line how many entries the size limit
   (about 2 MB; `--max-kb N`, at least 16, the header always whole) left out. Tell the user
   the path, the size and what was hidden, kind by kind, and ask them to look inside before
   they pass the file on: hiding works on patterns and can miss something. A password typed
   in plain words stays, and so do customer and project names and real names of people (an
   author line of `git log`, for example). Tool and subagent names stay, as they show what
   ran; a long mix of letters and digits is hidden as `token` even when it is only an id.

Exit 2 is a wrong call or an id that fits no session or more than one; the message on stderr
says which. Do not open, summarize or send the file yourself, and do not run the command again
without being asked: each run writes a new file next to the last.
