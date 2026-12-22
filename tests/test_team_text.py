"""Pins of the team text: leaf agents, minimal settings guards, the hand-over and the size hint."""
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


def section(text, start, end=None, squashed=True):
    """The part of TEXT after START up to the line that starts END, squashed by default."""
    part = text.partition(start)[2]
    assert part, "no %r" % start
    part = part.partition(end)[0] if end else part
    return squash(part) if squashed else part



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
        rows = {spans(row[0])[0]: row for _, row in tables(read(REFS / "more" / "team-check.md"), "What")}
        for name in ("leaf", "guard"):
            self.assertIn(name, rows)
            self.assertTrue(rows[name][2].startswith("`warn` only"), rows[name][2])
            self.assertNotIn("`missing`", rows[name][2])
        self.assertIn("`Agent` in `disallowedTools`", rows["leaf"][1])
        self.assertIn("`settings_guard`", rows["guard"][1])
        self.assertIn("`public-push`", rows["guard"][1])
        self.assertIn("`none`", rows["guard"][1])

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
    PUSH_ASK = ["Bash(git push *)", "Bash(git * push *)"]
    LEGACY_DENY = ["Read(.env)", "Read(.env.*)", "Read(!.env.example)", "Read(*.pem)",
                   "Read(*.key)", "Read(~/.ssh/**)", "Read(~/.aws/**)", "Read(~/.netrc)",
                   "Read(~/.npmrc)"]
    LEGACY_ASK = ["Bash(rm -*)", "Bash(/bin/rm *)", "Bash(bash -c *)", "Bash(sh -c *)",
                  "Bash(find * -delete*)", "Bash(git push *)", "Bash(git * push *)",
                  "Bash(git reset --hard*)", "Bash(git clean *)", "Bash(sudo *)",
                  "Bash(npm publish*)", "Bash(sh)", "Bash(bash)"]

    def json_blocks(self, text):
        return [json.loads("{" + block + "}") for block in FENCE.findall(text)]

    def test_the_public_push_template_is_exactly_the_two_push_forms(self):
        # Mutation: restore a broad guard or add a permission outside direct git pushes.
        public = section(read(GUARD), "## `public-push`", "\n## ", squashed=False)
        self.assertEqual(self.json_blocks(public), [{"ask": self.PUSH_ASK}])
        for forbidden in ("Bash(rm -*)", "Bash(git reset --hard*)", "Bash(git clean *)",
                          "Bash(sudo *)", "Bash(npm publish*)", "Bash(sh)", "Bash(bash)",
                          "Read(.env)", "Read(~/.ssh/**)"):
            self.assertNotIn(forbidden, public)

    def test_legacy_repair_removes_the_exact_old_ack_entries_and_keeps_foreign_settings(self):
        # Mutation: replace an array wholesale, omit one legacy entry, or edit local settings.
        repair = section(read(GUARD), "## Repair a legacy team", "\n## ", squashed=False)
        self.assertEqual(self.json_blocks(repair), [{"deny": self.LEGACY_DENY},
                                                     {"ask": self.LEGACY_ASK}])
        flat = squash(repair)
        for words in ("Remove only those legacy ACK entries", "Keep every other settings key",
                      "Keep foreign `permissions.allow`, `permissions.ask` and `permissions.deny` entries",
                      "Never change `.claude/settings.local.json`, user settings or managed settings"):
            self.assertIn(words, flat)

    def test_the_rules_and_handover_explain_the_public_and_private_contracts(self):
        # Mutation: derive a guard from shared, or say publish-gate forces a private prompt.
        rules = squash(read(REFS / "team-rules.md"))
        self.assertIn("`settings_guard`", rules)
        self.assertIn("`public-push`", rules)
        self.assertIn("`none`", rules)
        team = squash(read(REFS / "using-the-team.md"))
        self.assertIn("`publish-gate` remains a behavioral rule", team)
        self.assertIn("A private project has no enforced settings prompt", team)
        self.assertIn("the two `public-push` forms", team)

    def test_system_procedure_never_adds_permission_patterns_and_keeps_user_rules(self):
        # Mutation: restore an automatic system or SSH ask pattern, or replace user-written rules.
        guard = section(read(GUARD), "## Systems the agents reach")
        rules = squash(read(REFS / "team-rules.md"))
        homelab = squash(read(TOPICS / "homelab.md"))
        depth = squash(read(TOPICS / "depth" / "homelab-systems.md"))
        self.assertRegex(guard, r"(?i)(?:never|do not).{0,100}(?:add|merge|write).{0,120}"
                                r"(?:system|ssh).{0,120}(?:ask|permission)")
        self.assertNotIn("A system the agents reach may need its own prompt patterns", rules)
        self.assertIn("The kit never adds system or SSH permission patterns", rules)
        self.assertIn("Keep user-authored `permissions.allow`, `permissions.ask` and `permissions.deny` entries", rules)
        self.assertRegex(guard, r"(?i)only.{0,100}(?:existing|present).{0,100}"
                                r"(?:user-authored|user-written).{0,120}(?:ask|permission)")
        self.assertNotIn("`Bash(ssh *)`", guard)
        self.assertNotIn("the lab's `ask` list", depth)
        self.assertNotIn("the lab's `ask` lines", homelab)
        # c122: both procedure files say it, when a system is added and when one is dropped
        for words in ("It adds no system or SSH permission patterns to `.claude/settings.json`; "
                      "user-written rules stay untouched",
                      "It never changes system or SSH permission patterns; user rules, the rest of the "
                      "team and the system stay untouched"):
            self.assertIn(words, homelab)
        for words in ("Never add, merge or remove system or SSH permission patterns in "
                      "`.claude/settings.json`; existing user-written rules stay untouched.",
                      "No system or SSH permission pattern in `.claude/settings.json` is removed; "
                      "user-written permission rules stay untouched."):
            self.assertIn(words, depth)



class SharedTreeTest(unittest.TestCase):
    """c116: the shared-tree rule is the house rule `git-shared-tree`, an instruction; a command pattern in
    `disallowedTools` takes the whole Bash tool, so no template and no settings file has one."""

    def test_the_shared_tree_rule_is_a_house_rule_and_not_in_the_template(self):
        # mutation: restore the template section, say "three rules", drop the bullet or one clause of it
        text = read(REFS / "team-rules.md")
        block = re.search(r"(?ms)^```markdown\n(<!-- ack:.*?)^```", text).group(1)
        heads = re.findall(r"(?m)^## (.*)$", block)
        self.assertNotIn("Shared working tree", heads)
        self.assertEqual(heads[heads.index("Check and commits") + 1], "Board", heads)
        house = section(text, "\n## House rules\n", "\n## ", squashed=False)
        self.assertIn("installs four rules", squash(house))
        bullets = [squash(b) for b in re.findall(r"(?ms)^- `git-shared-tree`:.*?(?=^- |^$)", house)]
        self.assertEqual(len(bullets), 1, house)
        for words in ("nobody stashes, resets, restores, cleans, switches the branch or moves HEAD",
                      "only the committer lands work (rebase, merge, cherry-pick, `pull --ff-only`)",
                      "after the main agent stopped every other writer", "stage by name"):
            self.assertIn(words, bullets[0])

    def test_no_agent_template_has_a_command_pattern_in_disallowed_tools(self):
        # mutation: add `Bash(git stash:*)` to a template's line, or write the value as a YAML list
        for name in ("team-agents.md", "team-patterns.md", "kind-admin.md"):
            values = [v for b in FENCE.findall(read(REFS / name))
                      for v in re.findall(r"(?m)^disallowedTools:(.*)$", b)]
            self.assertTrue(values, name)
            for value in values:
                self.assertTrue(value.strip(), "%s: the value is not on its line" % name)
                self.assertNotIn("(", value, name)

    def test_the_references_say_disallowed_tools_takes_no_command_pattern(self):
        # mutation: restore "takes only editing tools and `Agent`", or drop the sentence or link
        rules = squash(read(REFS / "team-rules.md"))
        self.assertIn("`disallowedTools` in an agent takes whole tools, never a command pattern", rules)
        self.assertNotIn("takes only editing tools", rules)
        self.assertIn("It takes no command pattern: [more/team-guard.md](more/team-guard.md)",
                      squash(read(REFS / "team-agents.md")))

    def test_team_guard_records_why_there_is_no_lock(self):
        # mutation: drop the section, the house rule's name, the version, the lost Bash tool or the permissions.deny reason
        part = section(read(GUARD), "## Git commands in a shared working tree", "\n## ")
        self.assertIn("The house rule `git-shared-tree` keeps", part)
        self.assertIn("an instruction, not a lock", part)
        self.assertIn("2.1.354", part)
        self.assertIn("reported that it had no Bash tool", part)
        self.assertRegex(part, r"Not in `permissions\.deny` of `\.claude/settings\.json`: "
                               r"it would bind the committer too")

    def test_an_existing_team_without_a_house_rule_gets_them(self):
        # mutation: drop the house-rules clause from "An existing team", or say "three"
        part = section(read(REFS / "team-analysis.md"), "## An existing team", "\n## ")
        self.assertIn('a `.claude/rules/` without one of the four house rules gets them by the install line of '
                      '"House rules" there', part)

    def test_the_fill_rule_writes_no_shared_tree_section(self):
        # mutation: restore the fill bullet, with the template left without the section
        fill = section(read(REFS / "team-rules.md"), "Fill it like this:", "\n## ", squashed=False)
        bullets = re.findall(r"(?ms)^- .*?(?=^- |\Z)", fill)
        self.assertTrue(bullets)
        self.assertEqual([squash(b) for b in bullets if "Shared working tree" in squash(b)], [])

    def test_the_hand_over_counts_the_shared_tree_rule_as_an_instruction(self):
        # mutation: drop the git commands from the "Say once which limits are instructions" list
        text = squash(read(REFS / "using-the-team.md"))
        self.assertRegex(text, r"are instructions \([^)]*the git commands of the house rule `git-shared-tree`\) "
                               r"and which are enforced")


if __name__ == "__main__":
    unittest.main()
