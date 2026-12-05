# The setup conversation: talk first, then build

Status: partially implemented. The procedure in force is
`skills/agent-setup/references/setup-conversation.md`; where this draft differs (the place
and files of the system knowledge, the number of stages, a `<topic>-admin`), the skill text
holds. Written 2026-12-05 as a draft for discussion with the maintainer; section 8 lists
what was open then.

## 1. What the maintainer wants (his words, in sense)

`/agent-setup` and `/agent-machine` start with talking. The AI first analyses the situation
and collects factors, then asks the user for their thoughts. In the user's home folder the
machine setup applies; in a folder, the repository. It reads what is there: files, the shell
history in the home folder, and the hosts in the SSH client's config file, the latter only after an
explicit question whether it may use them to see what the user does on other hosts. After
that comes brainstorming (`superpowers:brainstorming`, on Hermes explicitly by
`skill_view("superpowers:brainstorming")`) with the model of a hub folder (one coordinating agent over groups of agents): the user's tasks
(developer or not) are spread over clever groups of agents, for example a
`<customer>-developer` as its own Claude Code agent with subagents for the customer's work
and for each of its projects.
The goal is one large plan that the user approves and the team carries out.

## 2. Phases

| # | Phase | What happens | Ends with |
|---|---|---|---|
| 0 | Gate | Step 0 as today: the model of this session must be Opus or Fable class; `ack-doctor` has no `missing` required line (superpowers included on Claude Code). | go / stop |
| 1 | Recognize | Where was the command typed: home folder, admin folder, a folder with a repository, an empty folder, a desktop or drive. `ack-repo inspect` and `ack-survey` already say this (`home`, `git`, `shape=hub`). Home: machine mode first (`/agent-machine` content), then the home start. Folder: the repository. | one sentence to the user: what I think this is |
| 2 | Collect, with consent per source | Read what the sources of section 3 give, one consent per source. Output: a list of factors (what the user does, where, with what, how often), each with its source. No file contents beyond what the consent names. | the factor list, shown to the user in plain words |
| 3 | Ask | The AI asks for the user's thoughts, one question per message, each with a recommendation ("What do you do on this computer?" stays the opening). Anything the sources could not tell. The user may correct or strike any factor. | confirmed factors |
| 4 | Brainstorm | `superpowers:brainstorming` with the confirmed factors as its starting material. Claude Code and Codex: through the skill tool (`superpowers:brainstorming`; on Codex the form `$superpowers:brainstorming` is derived, not observed). Hermes: `skill_view("superpowers:brainstorming")`, fallback `read_file` on its `SKILL.md`, because the bootstrap is lost after a compaction in the first turn. The kit does not copy the skill text. | a design: groups, owners, boundaries |
| 5 | Plan | One plan the user approves with one yes: the groups, per group its agents and subagents, the owners (`OWNERS`), the boards, what is installed, what is not built (proposal cards). Same rule as today: nothing is written before the yes. | "Shall I build it?" |
| 6 | Carry out | The team builds itself from the plan: the build order of `team-analysis.md`, per folder, then `ack-team check`. The main agent stays the one who talks to the user; workers and reviewers do the work (superpowers per task: worker, then review, then commit). | checked teams, hand-over |

Brainstorming and the plan stay with the main agent because they need the user (rule
"With superpowers"). Phases 2 to 5 do not write anything; phase 6 does.

## 3. Sources and consent

| Source | What is read | Consent | Notes |
|---|---|---|---|
| Folder names in `~/`, repository dates | names, existence, last commit date | one yes, as today (`ack-survey`) | decided on 2026-11-19; unchanged |
| Files of the folder (README, manifests, CI, ADRs, `git log`) | contents | none beyond the yes to analyse this folder; `ack-repo inspect` reads only | as `team-analysis.md` today |
| Shell history in `~/` | command names and first words, grouped by count and tool; no arguments, no lines with key-like words | explicit yes for this source, saying what is taken | new; history can hold keys and passwords typed inline, so redaction is part of the design, not an option |
| SSH client config (`~/.ssh/config`) | only `Host` names and `HostName` values; never `IdentityFile` paths' contents, never key files | explicit yes, with the stated purpose: "to see what you do on other hosts" | new; reading the config does not connect anywhere |
| What the user does on those hosts | nothing is read there | a separate yes per host, if ever | out of the first version: no connection leaves this machine unasked (open question 3) |
| Accounts known to `gh`, `glab`, `.gitconfig` | account names and hosts (`ack-repo inspect` `account` lines) | as today | unchanged |

Rules that stay: no key is read, written or printed; file contents of credential-prone files
are never read; every source is named before it is read; "no" to a source is a normal
answer and the factor list simply lacks it.

## 4. How it fits the home-start design (2026-11-19) and where it does not

`docs/superpowers/specs/2026-11-19-home-start-and-admin-design.md` (card c5) is built
(`team-home.md`, `kind-admin.md`, `ack-survey`). What carries over and what conflicts:

Carries over:

- Home start and folder start are two equal entries of `/agent-setup`; home mode needs the
  admin folder, which holds no card for itself in the home folder.
- One plan, one yes; areas without real work become proposal cards, not teams; the user may
  strike any line; nothing is written into the home folder itself.
- The admin hands work to an area team by a card (base), card plus message to a running
  session, or a headless session with a yes. The new groups in section 5 are areas in this
  sense.

Conflicts (decisions for the maintainer):

1. **Non-goal "Reading other machines".** The old design says the survey stays on this
   computer. The wish reads `~/.ssh/config` hosts. If only the config is read (names), the
   conflict is small; if anything is run on a host, it is a reversal. Proposal: read names
   only, and say so in the design.
2. **Anti-goal "File contents read during the survey".** Shell history is file content.
   The old survey reads names, never contents (`team-home.md` has the test-guarded sentence
   "I read names, whether files exist and the date of each repository's last commit, never
   what is inside a file."). History needs its own sentence and its own yes; that sentence
   must not be generalised to the folder survey.
3. **Order.** Today: consent for the survey, survey, then "What do you do on this
   computer?". New: collect and analyse, talk, then ask. That is a reordering, not a
   contradiction, but `team-home.md` question order and its tests change.
4. **Size of the result.** Today: the admin plus every confirmed area with real work. New:
   a group model with agents and subagents per group. The "area team" of the old design is
   one team per folder; a group may span several folders (a `<customer>-developer` covers
   its customer and its project). `OWNERS` then needs a rule for a group that owns paths in several
   repositories (today `OWNERS` is per repository).
5. **"Not in this version: a survey of the machine"** (`agent-machine` SKILL.md) contradicts
   machine mode first in the home folder; it goes when the machine survey is built.
6. **Budget.** `SKILL.md` at most 120 lines (`agent-setup` has 120, the limit), every team reference
   below 200 lines (`team-analysis.md` and others sit at 199). The phases need a new
   reference (`setup-conversation.md`) and the existing ones give lines back.
7. **Brainstorming's own flow.** `superpowers:brainstorming` ends in a written spec and
   then `superpowers:writing-plans`. Whether the kit's plan (phase 5) is that plan or a
   plan of the kit built from the spec is open (question 5).

## 5. Grouping: where to split, where not

Evidence, from measurements of one maintainer's own Claude Code history (a single user's
work, not a sample of users):

- About half of the agents that teams had defined never ran. An agent that is planned and
  not needed is the common failure, not a missing agent.
- Most output tokens sit in subagents, and a large share of the subagent runs used the
  catch-all `general-purpose`. A named team in place of `general-purpose` is the suggestion.
- Rework after review is a property of the work, not of the form: "the worker should run the
  reviewer's checks first" is not supported by that history.
- Many repositories have no session at all, some of them with a team.
- There is no measurement yet on "where to split, where not". Everything below is derived
  from the kit's present rules, not measured.

Rules, as a draft:

1. **Core is worker and reviewer** (decision 2026-12-04). Everything else is an addition
   with a stated reason: test-writer only when tests are a separate assignment, scout only
   for a bounded investigation, release-manager only when selected as committer.
2. **Split only at a boundary that helps**: a different context (what must be known), a
   different resource or authority (who may touch what, which host), or real parallelism.
   The existing rule "an agent only where a boundary helps" stays.
3. **Group by the user's responsibility, not by tool.** A group is something the user would
   name when asked "what are you responsible for": a customer, a product, a host fleet.
   The group agent holds the context of that responsibility and works with subagents for its
   parts (customer, project); it does not hold the parts' details itself.
4. **A subagent per part that has its own context or its own authority** (own repository,
   own host, own release path). Parts that always change together stay with one agent.
5. **No split by phase** (a planner, a coder, a tester as three agents for one deliverable):
   every hand-off costs context and the evidence says planned agents are mostly not used.
6. **Long work in a group runs as its own session** in that group's folder
   (`claude --bg`), the admin waits for the report; short work is a subagent call.
7. **No catch-all.** Neither a `general-purpose` stand-in nor a group named after a role.
8. **Non-developers**: the same rules with "deliverable" in place of "code" (the existing
   `team-without-code.md` words): a group is a field of work, its check is the user's own
   acceptance list.

A rule counts as a rule only once `controlling` can measure it; until then each is marked
"derived" in the skill text and is checked by `/agent-tune` after real work.

## 6. What this changes in the repository, when built

- New reference `skills/agent-setup/references/setup-conversation.md` (phases, sources,
  consent sentences); `SKILL.md` of both commands points at it; `team-home.md` gives lines
  back.
- A new read-only source in `ack-survey` or a sibling (history summary, ssh host names),
  with redaction; that is `bin/` and `src/` work, not skill work.
- `ack-doctor`: superpowers `missing` is an error on Claude Code and gates phase 0; on Codex and
  Hermes it is a warning only (both done).
- Tests: wording tests in `tests/test_skill.py` for the consent sentences; a test that
  nothing in the history summary can contain a key-like line.

## 7. Platforms

Shell history differs: bash and zsh files in `~`, PowerShell's `ConsoleHost_history.txt` on
Windows. The design must name all three platforms or the feature is Linux-only, which the
kit's own rule forbids.

## 8. Open questions for the maintainer

1. Shell history: which fields may be read (first word only, or word plus subcommand)? Is
   "no lines with key-like words" enough, or is the history never read in full?
2. `~/.ssh/config`: host names only, or also `User` and `Port`? Any `Match` or `Include`
   lines followed?
3. May the AI ever look at what the user does on another host (a connection, read-only)? The
   old design says no; the wish says "see what the user does on other hosts", which could
   also mean the history on this machine (`ssh <host>` lines). Which one?
4. Is a group (`<customer>-developer`) one folder, like a hub, or may it span several
   repositories? If it spans, how is ownership written (`OWNERS` per repository today)?
5. Is the plan of phase 5 the plan of `superpowers:writing-plans`, or the kit's own
   short plan built from the brainstorming spec?
6. Codex and Hermes: the doctor now also reads their plugin lists, and only warns when
   superpowers is missing there. Does `/agent-setup` itself run there at all, or does this
   design describe Claude Code and only name the skill call for the others?
7. Does the machine mode always come first in the home folder, or only when `ack-doctor`
   finds something to fix?
8. How large may the first plan be before the user is asked to take part of it out (the old
   design shows every area on its own line; with groups and subagents the list is longer)?
9. Should the grouping rules wait for a `controlling` finding on splitting before they go
   into a skill?
