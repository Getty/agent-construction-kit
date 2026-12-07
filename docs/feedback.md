# Feedback

What `/agent-feedback` writes, and how to pass it on. Back to the [README](../README.md).

## Give feedback

Something went wrong, or took too long? Type `/agent-feedback`. It lists the sessions in
which a command of the kit ran, newest first, and proposes the newest; only your yes or
your pick counts, without an answer it picks nothing.
Then one more question: hide host names and IP addresses too? After that it writes one file
in your home folder, `ack-feedback-<date>-<id>.md`, on Linux and macOS readable only by you;
on Windows it has the permissions of your home folder, none of its own. The file holds the
conversation of those sessions with shortened command output, the lines of `ack-doctor` and
the versions of the kit, Claude Code and your system. Keys, tokens, passwords, passwords in
addresses, e-mail addresses, your home path and your user name are always hidden; each
hidden piece reads `<hidden:token>` or similar, and the end of the file counts them. Hiding
works on patterns, so look inside before you pass the file on. The command sends nothing:
you decide whether it goes anywhere. It holds your conversation, so send it only privately,
by mail to the maintainer (the address in `.claude-plugin/plugin.json`), never as a public
issue.
