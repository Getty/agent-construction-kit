"""Pins of the team text from cards c77, c78 and c79: leaf agents without `Agent`, the two guard
lists, the hand-over, the size hint. Each test says which phrase to mutate to see it fail."""
import json
import re
import unittest

from test_skill import REFS, SKILL, FENCE, read, squash, tables, spans
from helpers import ROOT

MORE = REFS / "more"
GUARD = MORE / "team-guard.md"
TOPICS = REFS / "topics"


def template(path, role):
    """The fenced agent template whose `name:` is `<prefix>-ROLE`: its text."""
    for block in FENCE.findall(read(path)):
        if re.search(r"(?m)^name: <prefix>-%s$" % re.escape(role), block):
            return block
    raise AssertionError("%s: no template for %s" % (path.name, role))


def disallowed(block):
    m = re.search(r"(?m)^disallowedTools: (.*)$", block)
    return m.group(1).strip() if m else None


def section(text, start, end=None):
    """The squashed part of TEXT after START up to the line that starts END."""
    part = text.partition(start)[2]
    assert part, "no %r" % start
    return squash(part.partition(end)[0] if end else part)


def guard_lists():
    """The `deny` and `ask` arrays of team-guard.md, parsed as JSON."""
    out = {}
    for block in FENCE.findall(read(GUARD)):
        data = json.loads("{" + block + "}")
        out.update(data)
    return out


class LeafAgentsTest(unittest.TestCase):
    ROLES = (
        # (file, role, exact disallowedTools)
        ("team-agents.md", "scout", "Edit, Write, NotebookEdit, Agent"),
        ("team-agents.md", "reviewer", "Edit, Write, NotebookEdit, Agent"),
        ("team-agents.md", "test-writer", "Agent"),
        ("team-agents.md", "release-manager", "Agent"),
        ("team-patterns.md", "researcher", "Edit, NotebookEdit, Agent"),
        ("team-patterns.md", "doc-writer", "Agent"),
        ("team-patterns.md", "adr-auditor", "Agent"),
        ("kind-admin.md", "scout", "Edit, Write, NotebookEdit, Agent"),
    )

    def test_every_leaf_template_denies_agent(self):
        # P1 (mutation: drop `, Agent` from one template, or add a role without it)
        for name, role, expected in self.ROLES:
            self.assertEqual(disallowed(template(REFS / name, role)), expected, "%s %s" % (name, role))

    def test_the_worker_template_keeps_agent(self):
        # P1 (mutation: add `Agent` to the worker's disallowedTools)
        worker = template(REFS / "team-agents.md", "worker")
        self.assertNotRegex(disallowed(worker) or "", r"\bAgent\b")

    def test_the_contract_names_disallowedtools_as_the_only_enforcement(self):
        # P1 (mutation: say a body line stops it, or drop the coordinator exception)
        agents = squash(read(REFS / "team-agents.md"))
        self.assertRegex(agents, r"names `Agent` in `disallowedTools`.{0,80}so it starts no agents; "
                                 r"the worker keeps it, the coordinator is the named exception")
        self.assertIn("`disallowedTools` is the only enforcement", agents)
        self.assertRegex(agents, r"a body line like \"You start no agents\" is an instruction; a denied tool is not there")
        self.assertIn("You start no agents.", template(REFS / "team-agents.md", "reviewer"))

    def test_the_verification_table_has_leaf_and_guard_rows_that_only_warn(self):
        # P1 (mutation: make a row `missing`, or drop one)
        rows = {spans(row[0])[0]: row for _, row in tables(read(REFS / "team-rules.md"), "What")}
        for name in ("leaf", "guard"):
            self.assertIn(name, rows)
            self.assertTrue(rows[name][2].startswith("`warn` only"), rows[name][2])
            self.assertNotIn("`missing`", rows[name][2])
        self.assertIn("`Agent` in `disallowedTools`", rows["leaf"][1])
        self.assertIn("a `deny` rule for reading `.env` and `~/.ssh`", rows["guard"][1])
        self.assertIn("no `bypassPermissions`", rows["guard"][1])

    def test_teammates_do_not_preload_skills(self):
        # P6 (mutation: drop the sentence or the pointer to the project rules)
        agents = squash(read(REFS / "team-agents.md"))
        self.assertRegex(agents, r"agent-team teammates.{0,60}do not preload `skills:`; facts every agent "
                                 r"needs go in the project rules")


class SizeTest(unittest.TestCase):
    def test_no_upper_limit_stands_only_in_the_homelab_topic(self):
        # P2 (mutation: write "no upper limit" into any reference or SKILL.md; the homelab exception stays)
        holders = [p.name for p in [SKILL] + sorted(REFS.rglob("*.md"))
                   if "no upper limit" in squash(read(p))]
        self.assertEqual(holders, ["homelab.md"])
        self.assertIn("none without a job of its own; no upper limit", squash(read(TOPICS / "homelab.md")))

    def test_five_is_a_hint_with_a_reason_beyond_it(self):
        # P2 (mutation: drop "never a limit" or "the reason for each beyond the fifth")
        agents = squash(read(REFS / "team-agents.md"))
        self.assertRegex(agents, r"more than about five names the reason for each beyond the fifth \(a hint, never a limit\)")
        self.assertIn("three good agents beat fourteen thin ones", agents)

    def test_core_skill_holds_no_directory_tour_and_no_code_summary(self):
        # P3 (mutation: say "layout" again, or drop the ban)
        core = section(read(REFS / "team-agents.md"), "## The project skill `<prefix>-core`", "\n## ")
        self.assertIn("Only what an agent cannot get from reading the code", core)
        self.assertIn("No directory tour, no summary of what the code does; each line one fact with its source", core)
        self.assertNotRegex(core, r"\blayout\b")


class HandOverTest(unittest.TestCase):
    def test_the_file_board_step_two_names_what_a_hand_over_holds(self):
        # P4 (mutation: drop "what was not checked" or "no secrets or personal data" from step 2)
        board = read(REFS / "team-board.md")
        steps = section(board, "## The file board", "## Card lines for the agent files")
        self.assertRegex(steps, r"The hand-over names the result and the command that proves it; the paths the "
                                r"agent may change \(from `OWNERS`\) and what it must not touch; where to look "
                                r"and the skills to load; the report's shape \(what changed, each command with "
                                r"its output, what was not checked\)")
        self.assertIn("points to the card, plan, ADR or commit by path instead of copying it, and carries "
                      "no secrets or personal data", steps)

    def test_both_board_sections_of_the_project_rules_carry_the_short_form(self):
        # P4, P5 (mutation: drop it from the karr section only)
        board = read(REFS / "team-board.md")
        file_rules = section(board, "## The board section of the project rules", "\n## karr")
        karr_rules = section(board, "### Its skills and its rule", "\n## Issue trackers")
        for label, text in (("file board", file_rules), ("karr", karr_rules)):
            self.assertRegex(text, r"A hand-over names the result and its check command, the paths the agent may "
                                   r"change and what not to touch, where to look and the skills to load, and the "
                                   r"report \(what changed, each command with its output, what was not checked\); "
                                   r"it points to files by path and carries no secrets or personal data", label)
            self.assertRegex(text, r"A card goes back from review at most twice; the third time, ask the user", label)

    def test_a_card_goes_back_from_review_at_most_twice(self):
        # P5 (mutation: "twice" to "three times", or drop the question to the user)
        steps = section(read(REFS / "team-board.md"), "## The file board", "## Card lines for the agent files")
        self.assertIn("A card goes back from `Review` to `In progress` at most twice; the third time the "
                      "main agent asks the user", steps)

    def test_the_reviewer_checks_the_cards_check_never_style(self):
        # P5 (mutation: drop "never style or taste")
        body = squash(template(REFS / "team-agents.md", "reviewer"))
        self.assertIn("Review against the card's check only: correctness against what the card asks, "
                      "never style or taste; a card without a check: say so, never invent one", body)

    def test_the_reviewer_checks_security_where_a_card_names_it(self):
        # G6 (mutation: drop "secrets in code or logs"; also the card line in the file board step 1)
        body = squash(template(REFS / "team-agents.md", "reviewer"))
        self.assertRegex(body, r"A card that names authentication, payments or user input: check the diff for "
                               r"input validation, secrets in code or logs, and permission checks")
        steps = section(read(REFS / "team-board.md"), "## The file board", "## Card lines for the agent files")
        self.assertIn("a card that touches them says so; the reviewer checks the diff for it", steps)


class AdminAndPresetTest(unittest.TestCase):
    def test_a_headless_run_is_its_own_session_and_its_report_is_no_check(self):
        # P7 (mutation: drop "not the admin's", "on its own quota" or "not the check")
        admin = squash(read(REFS / "kind-admin.md"))
        way = admin.partition("**A headless run**")[2].partition(" ## ")[0]
        self.assertTrue(way)
        self.assertIn("naming the folder, the permission mode and that the run costs", way)
        self.assertIn("in the mode named in the yes (not the admin's), on its own quota", way)
        self.assertIn("the admin reads the result from the area's board and commit: the run's report is "
                      "its own account, not the check", way)
        self.assertIn("then check the area's board and commit", admin)

    def test_the_cost_line_stands_only_in_the_preset_format(self):
        # P8 (mutation: copy the sentence into using-the-team.md, or drop its condition)
        sentence = "use several times the tokens of one session"
        holders = [p.name for p in [SKILL] + sorted(REFS.rglob("*.md")) if sentence in squash(read(p))]
        self.assertEqual(holders, ["preset-format.md"])
        fmt = squash(read(MORE / "preset-format.md"))
        self.assertRegex(fmt, r"A preset that turns on agent teams or large workflows \(through a bundle, a "
                              r"setting or a skill it installs\): the plan names it, with \"Agent teams and "
                              r"large workflows use several times the tokens of one session\.\"")
        self.assertNotIn("several times the tokens", squash(read(REFS / "using-the-team.md")))


class GuardTest(unittest.TestCase):
    DENY = {"Read(.env)", "Read(.env.*)", "Read(!.env.example)", "Read(*.pem)", "Read(*.key)",
            "Read(~/.ssh/**)", "Read(~/.aws/**)"}
    ASK = {"Bash(rm -*)", "Bash(/bin/rm *)", "Bash(bash -c *)", "Bash(sh -c *)", "Bash(find * -delete*)",
           "Bash(git push *)", "Bash(git * push *)", "Bash(git reset --hard*)", "Bash(git clean *)",
           "Bash(sudo *)", "Bash(npm publish*)", "Bash(sh)", "Bash(bash)"}

    def test_both_json_blocks_parse(self):
        # (mutation: delete a comma in one block)
        lists = guard_lists()
        self.assertEqual(sorted(lists), ["ask", "deny"])
        self.assertTrue(all(isinstance(v, list) for v in lists.values()))

    def test_the_deny_list_covers_the_secret_files(self):
        # G1 (mutation: drop `Read(~/.aws/**)` or `Read(*.key)`)
        self.assertTrue(self.DENY <= set(guard_lists()["deny"]), self.DENY - set(guard_lists()["deny"]))
        self.assertTrue(all(e.startswith("Read(") for e in guard_lists()["deny"]))

    def test_the_ask_list_is_the_thirteen_entries(self):
        # G2 (mutation: drop `Bash(sh -c *)` or `Bash(/bin/rm *)`, or add a fourteenth)
        ask = guard_lists()["ask"]
        self.assertEqual(len(ask), 13)
        self.assertEqual(set(ask), self.ASK)
        self.assertNotIn("Bash(ssh *)", ask)       # the door belongs to a team that reaches systems

    def test_deny_blocks_and_ask_waits_in_every_mode_and_nothing_is_a_lock(self):
        # G5 (mutation: drop "bypassPermissions included", the refusal sentence, or "not a lock")
        guard = squash(read(GUARD))
        self.assertIn("A `deny` rule never asks: it blocks in every permission mode, `bypassPermissions` included", guard)
        self.assertIn("Each asks in every permission mode, `bypassPermissions` included; where nobody can "
                      "answer (a headless run without a prompt tool, `dontAsk`) it is refused, so such a run cannot use them", guard)
        self.assertNotIn("cannot push or delete", guard)
        self.assertIn("A pattern catches only the forms it matches", guard)
        self.assertIn("It is a brake, not a lock", guard)
        self.assertNotRegex(guard, r"(?i)\bguarantee|\bcannot be (bypassed|circumvented)|\bunbreakable")
        self.assertIn("`Bash(rm -*)` also asks at `rm -f <file>`", guard)

    def test_the_rules_say_it_and_no_longer_forbid_permission_lists(self):
        # G1, G2, G5 (mutation: bring back "No `permissions` lists", or drop "No hook by default")
        rules = squash(read(REFS / "team-rules.md"))
        self.assertNotIn("No `permissions` lists", rules)
        self.assertRegex(rules, r"Every team gets two short `permissions` lists, merged in and named in the plan: "
                                r"`deny` for reading secrets \(it blocks in every mode\) and `ask` for destroying "
                                r"and publishing commands \(each asks in every mode, `bypassPermissions` included, "
                                r"and is refused where nobody can answer: a headless run without a prompt tool, "
                                r"`dontAsk`\)")
        self.assertIn("Keep the user's own `allow`, `ask` and `deny` entries", rules)
        self.assertIn("No hook by default: a PreToolUse hook that reads the whole command catches forms no "
                      "pattern names (not a script that deletes or pushes from inside)", rules)
        self.assertNotIn("catches every form", rules)
        self.assertIn("`disallowedTools` in an agent takes only editing tools and `Agent`", rules)

    def test_the_forms_that_slip_past_are_named_and_the_list_touches_no_other_tool(self):
        # c86 N1 (mutation: drop `sh -c` from the slip list, or one of the two closing sentences)
        guard = squash(read(GUARD))
        self.assertIn("`/bin/rm`, `bash -c`, `sh -c`, `git -C <folder> push`", guard)
        self.assertIn("A form no line names runs as before: `rm <file>` without a dash, `/usr/bin/rm` or "
                      "another full path.", guard)
        self.assertIn("The list touches no other tool: Write and Edit, or an MCP tool that publishes, "
                      "run as before.", guard)

    def test_this_repos_own_settings_carry_the_guard_lists_of_the_text(self):
        # c86 (mutation: add or drop an entry in .claude/settings.json or in team-guard.md, not in both)
        own = json.loads(read(ROOT / ".claude" / "settings.json"))["permissions"]
        lists = guard_lists()
        self.assertEqual(sorted(own["deny"]), sorted(lists["deny"]))
        self.assertEqual(sorted(own["ask"]), sorted(lists["ask"]))

    def test_the_hand_over_names_the_settings_lists_as_enforced(self):
        # c87 N2 (mutation: say "blocks" without "or asks about", drop "the forms it names", or cut the lists)
        team = squash(read(REFS / "using-the-team.md"))
        self.assertIn("the commands `.claude/settings.json` blocks or asks about, in the forms it names", team)
        self.assertIn("the `deny` and `ask` lists in `.claude/settings.json` for the forms they name", team)

    def test_the_homelab_names_no_few_agents_and_its_system_agents_start_no_agents(self):
        # c87 N3, c88 (mutation: write "few agents" back, or drop the `Agent` sentence)
        lab = squash(read(TOPICS / "homelab.md"))
        self.assertNotIn("few agents", lab)
        self.assertIn("and below it the agents: one per system the user names", lab)
        self.assertIn("Each runs no agents (`Agent` in `disallowedTools`) and starts read-only", lab)
        self.assertIn("starts read-only (an instruction, not a lock): the plan recommends", lab)  # c90
        self.assertIn("every homelab system agent (`<lab>-proxmox` and the rest", squash(read(REFS / "team-agents.md")))

    def test_the_leaf_row_names_the_suffixes_of_the_code_and_the_guard_row_the_ask_list(self):
        # c88 (mutation: change the suffix array in src/cmd/team.ts or the row in team-rules.md, or drop `ask`)
        code = read(ROOT / "src" / "cmd" / "team.ts")
        array = re.search(r"checkLeaf\(\): void \{\s*const leaf = \[(.*?)\];", code, re.S).group(1)
        suffixes = re.findall(r'"([a-z-]+)"', array)
        self.assertIn("proxmox", suffixes)
        rows = {spans(row[0])[0]: row for _, row in tables(read(REFS / "team-rules.md"), "What")}
        named = spans(rows["leaf"][1])
        self.assertEqual(sorted(s[1:] for s in named if s.startswith("-")), sorted(suffixes))
        self.assertIn("one of them has an `ask` list that is not empty", rows["guard"][1])

    def test_a_system_team_names_up_to_five_destroying_patterns_none_without_a_command_line_and_ssh_as_the_door(self):
        # G3 (mutation: drop "up to five", the "none where ... no command line" clause or the `ssh` door, in the guard or the homelab topic)
        guard = section(read(GUARD), "## Systems the agents reach")
        self.assertIn("per system, up to five patterns for what destroys it, named in the plan", guard)
        self.assertIn("none where the system has no command line, and the plan says so", guard)
        self.assertIn("`Bash(ssh *)`: the door, so a command sent to another machine asks first", guard)
        lab = squash(read(TOPICS / "homelab.md"))
        self.assertIn("names the lab's `ask` lines: per system what destroys it, `ssh` as the door "
                      "([more/team-guard.md](../more/team-guard.md))", lab)
        self.assertNotIn("Bash(ssh:*)", lab)


if __name__ == "__main__":
    unittest.main()
