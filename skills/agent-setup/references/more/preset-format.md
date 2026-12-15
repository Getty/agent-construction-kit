# How a preset's answer sheet is read

Read only when this session lists a preset ("Presets" in
[../team-answer-sheet.md](../team-answer-sheet.md), with an example). The keys and their
values: "The keys" there.

- One line `- <key>: <value>` per key, lists comma-separated; a key left out is asked or
  set as without a preset. A user's answer beats a preset line: when the user says
  otherwise, also in reply to the plan, the user's word stands. A bundle that carries the
  karr rule (`rule:board-karr` among its `members` in `skilletor available <source> --json`)
  on the file board is replaced by `house`, plus the members `house` lacks, other than the
  rule `board-karr`, by name (`skilletor install <name>@<source> --project`); one plan line.
  A source without `=<address>` must already be in `skilletor source list`; otherwise ask
  the user for its address.
- Trust: `skilletor add` trusts the source it adds, so every source, a preset's included,
  is shown, accepted and pinned first ("Trust and freshness" in
  [../skill-search.md](../skill-search.md)).
  A source that only the project's committed `.claude/skilletor.json` declares (a cloned
  project) is not trusted on this machine: `skilletor sync` prints `trust: source "<name>"
  … — run: skilletor trust <name>` and installs nothing from it. Trusting runs that source's
  code, like a plugin: after the yes `skilletor trust <name>`, then `skilletor sync`.
- A line `- <key> when <condition>: <value>` applies only when the condition is met:
  - `family`: `shape` is `family` (settle `shape` first; its own lines take no
    `family` or `hub`);
  - `hub`: met for a team with an `AREAS` row: every area hub mode builds or adds, and in
    a folder start a folder whose `.claude/rules/.local.admin.md` names an admin whose
    `AREAS` lists it;
  - a `signal` kind (`perl`, `node`, `python`, `go`, `rust`, `make`, `ci`): met when
    `ack-repo inspect` printed a `signal` line of that kind;
  - a test in words in double quotes: you check it in the repository.

  Any other condition: ignore the line, with one line to the user: "The preset asks for
  `<condition>`, which this version of the kit cannot check; I left that line out."
- A key's value comes from its plain line, replaced by each met `when` line in order (the
  last wins); then each line, plain or met, whose value starts with `+` adds its items to
  that value (to the kit's, if no line set one). `+` works only for the list keys
  `sources`, `bundles` and `provider`; on another key the line is left out, with the note.
  `settings_guard` is a scalar: a preset's `settings_guard=none` replaces the kit-alone
  value; it never adds a permission list.
- `roles` is a table whose first header is `roles`, then `skills` and `when`; a row
  applies when its `when` cell is empty or met, under the rules above. It adjusts a pattern
  already selected from the project's deliverables; it does not create a standard role. A
  row replaces that selected pattern's base skills; a row whose skills start with `+` adds
  to them. Several rows for one selected pattern: the replacing rows together replace,
  then the `+` rows add. Each selected agent keeps `<prefix>-core` (coordinator:
  `<family>-coordination`) and, with karr, the card skill [../team-board.md](../team-board.md)
  gives it, whatever the rows say.
- Several presets: each settles its own values by the rules above; where they agree,
  nothing is asked. Two that set one key to different plain values (`board`, `committer`,
  …) are a conflict: the plan names both with their presets and the user picks: "<preset
  a> sets `<key>` to `<value a>`, <preset b> to `<value b>`; which one do you want?" The
  list keys `sources`, `bundles` and `provider` combine instead, each preset's items added
  as a `+` line adds them; the `roles` rows of all presets count as rows of one table.
  `provider` `none` from one preset and provider names from another do not combine: a
  conflict, asked like a plain value. A source alias that two presets point at different
  addresses is a conflict too, and so is a preset's alias the kit already knows at another
  address (its own `getty`, or one `skilletor source list` shows): asked the same way, the
  addresses as values, the kit or `skilletor source list` in place of a preset; never
  switched silently.
- The skills of the rows that apply are installed before any agent file is written (build
  item 4 in [../team-analysis.md](../team-analysis.md)): each one `.claude/skills/` lacks, by
  `skilletor install <skill>@<source> --project`. A row may write `<skill>@<source>`; in
  `skills:` it stands without `@<source>`. A bare name: try the sources of the
  preset's `sources` line in its order, then `getty`; exit 1 with `unknown item` means
  that source lacks it (nothing changed), try the next. No source has it: stop, write no
  agent file, and tell the user: "The preset names the skill `<skill>`, which none of its
  sources has, so I stopped before writing the agents." A `<plugin>:<skill>` is not
  installed this way: it stays when `claude plugin list` shows its plugin enabled; else
  it is left out of the row, with one line to the user saying so.
- A preset that turns on agent teams or large workflows (through a bundle, a setting or a
  skill it installs): the plan names it, with "Agent teams and large workflows use several
  times the tokens of one session."
- An unknown key is ignored, with one line to the user: "The preset names `<key>`, which
  this version of the kit does not know; I left it out." A value this version cannot
  build (an issue tracker as board): the kit's value, and one line saying so.
- A preset written with the four older names (`bauform` for `shape`, `fremdeingaben` for
  `outside_input`, `quellen` for `sources`, `rollen` for `roles`, also as the first header
  of the table) is read the same; so is a rules header with `bauform=` or `fremdeingaben=`.
