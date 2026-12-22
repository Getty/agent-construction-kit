import re
import unittest

from test_skill import REFS, SKILL, read, squash, doc_section, tables

# c123: the order and the scope of the first talk of /agent-setup. Text tests, no program.
# Only the path "a repository with code" is reordered (read first, then one message that
# says what was read, proposes a team and asks one question, then a plan that opens with the
# understanding); home, admin, a folder without code and an existing team keep the stage
# path of setup-conversation.md. The scope rules (home, subpath, neighbours) hold everywhere.
#
# The choice of place is the test writer's: the repository path gets one file,
# references/repository-talk.md, read at the scan stage after the yes to the read question,
# so setup-conversation.md and SKILL.md stay inside their line limits, and the stage path of the other places stays as it is. The anchors below are the
# words the worker writes; they are short on purpose, and each fails when its rule is undone.
TALK = REFS / "repository-talk.md"
CONVERSATION = REFS / "setup-conversation.md"
ANALYSIS = REFS / "team-analysis.md"
LINK = "[repository-talk.md](repository-talk.md)"


def talk():
    """The squashed text of repository-talk.md; the test fails with a message while it is missing."""
    if not TALK.is_file():
        raise AssertionError("references/repository-talk.md does not exist yet")
    return squash(read(TALK))


def part(path, heading):
    """A `## heading` section of PATH, squashed; empty when the heading is missing."""
    return squash(doc_section(path, heading))


def step3_rows():
    step = re.search(r"^## Step 3:.*?(?=^## )", read(SKILL), re.S | re.M).group(0)
    return {re.search(r"\*\*([A-Za-z ]+)\*\*", r[0]).group(1): r for _, r in tables(step, "Stage")}


def has(test, needle, text, where=""):
    """Fail with the missing anchor only, not with the whole text."""
    if needle not in text:
        test.fail("missing anchor: %r%s" % (needle, " in " + where if where else ""))


def in_order(test, text, anchors):
    """Every anchor is in TEXT, and they stand in this order."""
    for words in anchors:
        test.assertIn(words, text, words)
    found = [text.index(w) for w in anchors]
    test.assertEqual(found, sorted(found), "anchors out of order: %s" % (anchors,))


class RepositoryWithCodeTest(unittest.TestCase):
    def test_the_scan_stage_loads_the_repository_talk_after_the_read_yes(self):
        # (mutation: drop the file, its link from the Scan row, or its place in the Scan section)
        row = step3_rows()["Scan"]
        has(self, "a repository with code", row[1])
        has(self, "read at once", row[1])
        has(self, "(references/repository-talk.md)", row[2])
        scan = part(CONVERSATION, "Scan")
        has(self, LINK, scan)
        has(self, "a repository with code", scan)
        # the file is read at a stage, never ahead: it links no build file before its plan section
        talk()
        self.assertEqual(re.findall(r"\]\((team-[a-z-]+\.md)\)", read(TALK).partition("\n## The plan")[0]), [])

    def test_the_repository_is_read_at_once_and_the_list_has_one_home(self):
        # c123 A1. Verdict 1: the read yes came in stage 1 and was used in stage 5. Now the list
        # is read right after the yes, a closed folder stays closed, and no `survey signals` runs
        # (it adds nothing in a repository and prints the machine's hardware).
        text = talk()
        in_order(self, text, ["read at once", "a closed folder stays closed"])
        for item in (r"`README\*`", r"`CONTRIBUTING\*`", r"`CLAUDE\.md`", r"`AGENTS\.md`",
                     r"(?i)manifests?", r"\bCI\b", r"(?i)build and test definitions", r"(?i)design notes"):
            self.assertRegex(text, item)
        has(self, "no `ack-survey signals` in a repository with code", text)
        # one home for the list: team-analysis.md points to the file instead of holding its own copy
        reading = part(ANALYSIS, "Reading the repository")
        has(self, LINK, reading)
        self.assertNotIn("`README*`", reading)
        # what stays there: the folder without code and the closed folder (pinned in test_conversation.py)
        has(self, "A folder without code: only after the yes that names the kind of files", reading)
        has(self, "a folder the user closed, never", reading)

    def test_one_message_follows_the_reading_with_facts_a_team_and_one_goal_question(self):
        # c123 A2. Fable 1/2: the facts as seen, concluded or unknown; a provisional team whose
        # worker and reviewer core is no question; exactly one open question out of the reading,
        # never the blank one.
        text = talk()
        in_order(self, text, [
            "read at once",
            "no tool call between this reading and the next message",
            "one message",
            "seen, concluded or unknown",
            "a provisional team",
            "the worker and reviewer core is no question",
            "exactly one open question about the goal, derived from what you read",
        ])
        has(self, 'never the blank "What would you most like help with here?"', text)

    def test_the_understanding_opens_the_plan_and_no_topic_question_comes(self):
        # c123 A3. "This is what I understood" moves into the plan head, corrected by the answer
        # to the plan, no yes of its own; the topic is not confirmed when the code is clear.
        text = talk()
        has(self, 'the plan opens with "This is what I understood"', text)
        has(self, "no separate yes to the understanding", text)
        has(self, "no question to confirm the topic when the repository shows code", text)
        plan = part(ANALYSIS, "The plan")
        has(self, 'the plan opens with "This is what I understood"', plan)
        self.assertLess(plan.index('the plan opens with "This is what I understood"'), plan.index("Shall I build it?"))
        # the other places keep their stages (the Understanding yes, the topics), now with the carve-out
        rows = step3_rows()
        has(self, "a repository with code", rows["Understanding"][1])
        has(self, "mirror back at once, no tool call before it", rows["Understanding"][1])
        has(self, "a repository that shows code", rows["Topics and skills"][1])
        for heading in ("Understand", "Topics"):
            body = part(CONVERSATION, heading)
            has(self, "a repository with code", body, heading)
            has(self, LINK, body, heading)

    def test_the_agent_dialog_comes_only_for_a_real_optional_agent(self):
        # c123 A3. Without an optional role with a trade-off the plan's yes covers the agents.
        pick = squash(read(REFS / "agents-to-pick.md"))
        has(self, "only when an optional agent with a real trade-off exists", pick)
        has(self, "a repository with code", pick)
        has(self, "the worker and reviewer core is no question", talk())

    def test_the_plan_dialog_holds_three_questions_at_most_and_no_local_only_message(self):
        # c123 A4. The copy's risk sits in its option text; "only on this computer, really?" is no message.
        text = talk()
        has(self, 'at most three questions: who commits, the second copy and "Shall I build it?"', text)
        has(self, "the option text of the copy question names the risk", text)
        local = part(REFS / "team-second-copy.md", "Only on this computer")
        has(self, "an option of the copy question, never a message of its own", local)
        has(self, "if the disk fails", local)
        self.assertNotIn("Keep it that way?", local)
        self.assertNotIn("confirm it once", local)

    def test_a_question_the_full_plan_dialog_has_no_room_for_goes_before_it(self):
        # c125 item 7, pinned by c133 (mutation: drop the rule, put the overflow after the dialog, or
        # deny the exception in the head of the section)
        text = part(TALK, "The plan")
        has(self, "none of its questions is a message of its own, except one the full dialog below has "
                  "no room for", text)
        has(self, "It joins that dialog, which takes four in all ([talking.md](talking.md)); what does "
                  'not fit goes first, in a dialog of its own, so that "Shall I build it?" stays the last '
                  "question", text)

    def test_sources_and_bundles_are_plan_lines_and_machine_options_wait(self):
        # c123 A5. The kit's own source and bundles are said with their effect; a foreign source
        # keeps its own yes (skill-search.md, pinned in test_conversation.py); Remote Control etc. at the hand-over.
        text = talk()
        for words in ("the kit's own sources and bundles are plan lines with their effect, never questions",
                      "a source of anyone else keeps its own yes",
                      "Remote Control and other machine or phone options wait for the hand-over"):
            has(self, words, text)


class ScopeTest(unittest.TestCase):
    def test_a_subpath_asks_only_whole_repository_or_subpath(self):
        # c123 B. `git<TAB>inside<TAB><top>`: the scope is the repository; the root is said, the
        # real decision is asked, the home folder is never mentioned as a scope.
        if not TALK.is_file():
            self.fail("references/repository-talk.md does not exist yet")
        sub = part(TALK, "A folder inside a repository")
        for words in ("`git<TAB>inside<TAB><top>`",
                      "say the repository root you found",
                      "ask only whether the team is for the whole repository or for this subpath",
                      "never ask about the rest of the home folder",
                      "never offer a home survey"):
            has(self, words, sub)
        self.assertNotIn("May I look at the folder names in your home folder", sub)

    def test_the_home_folder_asks_one_scope_question_whose_answer_holds(self):
        # c123 C. The one consent of Scan item 2 (its words are pinned in test_conversation.py)
        # also holds for the survey that follows: no second question of the same kind there.
        scan = part(CONVERSATION, "Scan")
        has(self, "its answer holds for the whole survey", scan)
        has(self, "no second question of the same kind", scan)
        questions = part(REFS / "team-home.md", "The questions, in order")
        self.assertNotRegex(questions, r"(?i)never open|leave out|stay closed|stays closed")

    def test_neighbours_are_a_hint_and_their_contents_wait_for_a_specific_yes(self):
        # c123 D. `sibling` lines come from names and metadata; only a plausible family earns one
        # concrete question naming exactly those neighbours; their contents only after that yes;
        # never a general look at the home folder from inside a project.
        if not TALK.is_file():
            self.fail("references/repository-talk.md does not exist yet")
        near = part(TALK, "Neighbour repositories")
        in_order(self, near, [
            "`sibling` lines are a hint from names and metadata; their contents stay unread",
            "Only when the prefix or a signal makes a family plausible, ask one question that names exactly those neighbours",
            "May I look at `<a>` and `<b>`",
            "their contents only after that yes",
        ])
        has(self, "never a general question about the home folder from inside a project", near)
        # team-analysis.md's family question is that question, and reads nothing before its yes
        q3 = re.search(r" 3\. \*\*A family\*\*(.*?) 4\. \*\*The name", squash(read(ANALYSIS))).group(1)
        has(self, "read nothing of them before the yes of that question", q3)
        has(self, LINK, q3)

    def test_no_sibling_line_means_no_family_question(self):
        # c123 E. (mutation: drop the sentence, or let the question stand without a line)
        if not TALK.is_file():
            self.fail("references/repository-talk.md does not exist yet")
        near = part(TALK, "Neighbour repositories")
        has(self, "No `sibling` line: no family question", near)
        q3 = re.search(r" 3\. \*\*A family\*\*(.*?) 4\. \*\*The name", squash(read(ANALYSIS))).group(1)
        has(self, "only with `sibling` lines", q3)

    def test_inspect_before_the_yes_is_metadata_only(self):
        # c123 A6, Getty's addition: `ack-repo inspect` places the folder and authorises no reading.
        scan = part(CONVERSATION, "Scan")
        has(self, "`ack-repo inspect` before the yes is metadata only and authorises no reading of contents", scan)


class AskingPrinciplesTest(unittest.TestCase):
    def test_talking_md_holds_the_three_principles_in_the_kits_own_words(self):
        # c123 A6: external patterns, not copied: no choice the user cannot make, status not
        # mechanics, ask only where the answer changes the result. One home: talking.md,
        # which every command's talk names.
        talking = part(REFS / "talking.md", "What is worth asking")
        for words in ("Never offer a choice the user cannot sensibly make: do the obvious default and say it as a plan line",
                      "Say the status, never the internal mechanics",
                      "Ask only where the answer materially changes the result"):
            has(self, words, talking)


class ReviewFixesTest(unittest.TestCase):
    """c123 review fixes: each test names the sentence whose removal makes it fail."""

    def test_in_a_repository_with_code_no_question_is_a_message_of_its_own(self):
        # (mutation: drop the carve-out in the head of "The questions, in order", in Step 3 row 5,
        # or the opening of "The plan" in repository-talk.md)
        head = part(ANALYSIS, "The questions, in order")
        has(self, "In a repository with code none is a message of its own", head)
        has(self, "6 is a plan line", head)
        has(self, "2 to 5 and who commits join the plan's dialog", head)
        has(self, LINK, head)
        has(self, "a repository with code: no question a message of its own", step3_rows()["The plan"][1])
        has(self, "In this path none of its questions is a message of its own", part(TALK, "The plan"))

    def test_brainstorming_in_a_repository_with_code_follows_the_repository_talk(self):
        # (mutation: drop the parenthesis after "runs in full")
        body = part(CONVERSATION, "Skills, then brainstorming")
        has(self, "it runs in full (a repository with code: as " + LINK + " says)", body)

    def test_the_read_at_once_git_query_is_pathspec_bound_and_covered_by_the_scan_yes(self):
        # (mutation: drop the pathspec rule, a key exclusion, or the sentence on the git queries)
        read_once = part(TALK, "Read at once")
        has(self, "`git ls-files --` with the names below as pathspecs", read_once)
        has(self, "`':!<folder>'` for each closed folder", read_once)
        for exclude in ("`':!*.env*'`", "`':!*.pem'`", "`':!*.key'`"):
            has(self, exclude, read_once)
        has(self, "The scan's yes covers this command; it is not asked again", read_once)

    def test_the_dirty_file_list_names_nothing_below_a_closed_folder(self):
        # c125 item 12, pinned by c133 (mutation: drop the pathspec or "per closed folder")
        has(self, "keep the list `git status --short -uall` prints (each time with `-- . ':!<folder>'` "
                  "per closed folder, so no name below one is listed)",
            part(ANALYSIS, "Reading the repository"))

    def test_the_scan_yes_covers_the_read_only_git_queries_of_this_repository_only(self):
        # (mutation: drop the sentence in repository-talk.md or the pointer in the Scan section)
        read_once = part(TALK, "Read at once")
        in_order(self, read_once, [
            "It also covers the read-only git queries this path needs, in this repository only",
            "`ack-repo evidence` asks them, with `--skip <folder>` for each closed folder",
            "its `identity` lines say whether `user.name` and `user.email` are set",
            "its `authors` line the number of authors (`0` without a commit), never a value or a name",
            'item 5 of "Understand" in setup-conversation.md still holds for other systems and every other command',
        ])
        # c125: no query run by hand, which would print the values and the names
        self.assertNotRegex(read_once, r"\bgit (?:config|shortlog)\b")
        has(self, "replaces items 1 and 3, and this yes covers its git queries (no item 5 question)",
            part(CONVERSATION, "Scan"))

    def test_the_name_in_the_history_is_asked_only_when_missing_and_without_a_command(self):
        # `git config user.name` would print the value; the `identity` line already says enough
        # (mutation: drop "only when ...", or name the command in the question)
        item = squash(read(ANALYSIS).partition("**The name in the history**")[2]
                      .partition("**How work is checked**")[0])
        # `unknown` and no `identity` line at all (no evidence ran) ask too
        has(self, "only when an `identity` line says `missing` or `unknown`, or there is none "
                  "(no `ack-repo evidence` ran): \"Your saved versions carry a", item)
        self.assertNotIn("git config", item)

    def test_a_no_to_reading_a_repository_goes_on_with_questions_only(self):
        # c125 item 9 (mutation: drop the route from the contents row, or the paragraph)
        row = squash(re.search(r"^\| contents: .*$", read(CONVERSATION), re.M).group(0))
        has(self, "its no: read nothing there, and go on by \"Understand\" with questions only, from "
                  "`ack-repo inspect` and the answers", row, "the contents row")
        has(self, "After a no to the scan's question nothing is read and no `ack-repo evidence` runs",
            part(TALK, "Read at once"))

    def test_the_neighbour_look_is_one_message_between_the_goal_answer_and_the_plan(self):
        # (mutation: drop the placement sentence, or the family question's "after that look")
        near = part(TALK, "Neighbour repositories")
        in_order(self, near, [
            "It is a message of its own, after the answer to the goal and before the plan",
            "the only place of this question",
            "they are read before it is written, never after its dialog",
        ])
        q3 = re.search(r" 3\. \*\*A family\*\*(.*?) 4\. \*\*The name", squash(read(ANALYSIS))).group(1)
        has(self, "after the neighbour look of " + LINK, q3)
        has(self, "question 3 of team-analysis.md decides the family, in the plan's dialog", near)


SECOND_COPY = REFS / "team-second-copy.md"


class AccountsAfterTheYesTest(unittest.TestCase):
    """c124 plan C: `ack-repo inspect` prints no `account` line any more; `ack-repo accounts`
    does, run only after the yes of "What you read" and only where its answer is needed."""

    def reading(self):
        text = part(ANALYSIS, "Reading the repository")
        self.assertTrue(text, "team-analysis.md has no section 'Reading the repository'")
        return text

    def test_the_reading_section_has_no_account_line_bullet_any_more(self):
        # (mutation: put the `account<TAB>...` bullet back into the list of inspect's lines)
        text = self.reading()
        self.assertNotIn("`account<TAB>", text)

    def test_the_reading_section_names_ack_repo_accounts_after_the_yes_and_where_needed(self):
        # (mutation: drop the sentence, or let it run before the yes)
        text = self.reading()
        has(self, "`ack-repo accounts`", text, "Reading the repository")
        i = text.index("`ack-repo accounts`")
        near = text[max(0, i - 400): i + 400]
        has(self, "What you read", near)
        has(self, "second copy", near)

    def test_the_reading_section_names_sibling_more(self):
        # (mutation: forget the cap line in the list of inspect's lines)
        has(self, "`sibling-more", self.reading(), "Reading the repository")

    def test_the_shared_or_own_evidence_gets_its_account_from_ack_repo_accounts(self):
        text = self.reading()
        i = text.index("**Shared or own.**")
        tail = text[i:]
        has(self, "remote visibility", tail)
        has(self, "`ack-repo accounts`", tail, "the Shared or own paragraph")

    def test_the_second_copy_runs_ack_repo_accounts_before_it_reads_an_account_line(self):
        # (mutation: the text reads `account` lines of inspect again, or never runs the command)
        text = squash(read(SECOND_COPY))
        has(self, "`ack-repo accounts`", text, "team-second-copy.md")
        self.assertLess(text.index("`ack-repo accounts`"), text.index("An `account` line with source"),
                        "run `ack-repo accounts` before the first `account` bullet")
        self.assertNotIn("`ack-repo inspect` printed an `account`", text)


class NoSurveyInARepositoryTest(unittest.TestCase):
    def test_repository_talk_keeps_no_survey_signals_in_a_repository_with_code(self):
        # c124 plan A6, pinned: the hardware line is not part of a project's reading
        # (mutation: delete the sentence, or let the reading run `ack-survey signals`)
        text = talk()
        has(self, "There is no `ack-survey signals` in a repository with code", text)
        has(self, "the machine's hardware", text)


if __name__ == "__main__":
    unittest.main()
