# Repairs: old parts an earlier kit left

Read only when a step finds one of these; a new team never has them.

## A drive copy without push lines

A drive copy (a `remote` line of kind `disk`) made by an older kit has no push lines:
`git config --get-all remote.<name>.push` prints nothing, and `git push <name>` carries
only the current branch; to an `origin` without upstream it fails. Complete it once with
`ack-repo disk-remote <its drive folder> [--name <name>]`, the folder that holds
`<project>.git` (`--name` for a name other than `origin` or `backup`): it answers
`remote<TAB>updated<TAB><name><TAB><path>`, adds the missing push lines and pushes. An
updated `origin` carries no `refs/karr`, since karr syncs it itself.
