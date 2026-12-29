"""Tests for auto_merge_default.py against a fake `gh`.

    python3 -m unittest discover -s plugins/autopilot/tests
"""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "skills/autopilot/scripts/auto_merge_default.py"

# Answers from a JSON map of path to {"body": ...} or {"error": "..."}.
FAKE_GH = """#!%s -I
import json, sys
answers = json.load(open(%r))
args = sys.argv[2:]
if args[0] == "--hostname":
    if args[1] != "ghe.example.invalid": sys.exit("wrong host")
    args = args[2:]
a = answers.get(args[0].split("?")[0])
if a is None or "error" in a:
    sys.exit("gh: " + (a["error"] if a else "Not Found (HTTP 404)"))
print(json.dumps(a["body"]))
"""

UPGRADE = "Upgrade to GitHub Pro or make this repository public to enable this feature. (HTTP 403)"
R = "repos/octocat/widgets"
RULES = f"{R}/rules/branches/main"
PROTECTION = f"{R}/branches/main/protection"


def pull_request_rule(**parameters):
    return {"body": [{"type": "deletion"}, {"type": "pull_request", "parameters": parameters}]}


class AutoMergeDefault(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)
        self.answers = {
            "user": {"body": {"login": "octocat"}},
            R: {"body": {"owner": {"login": "Octocat", "type": "User"}}},
            f"{R}/branches/main": {"body": {"protected": False}},
            RULES: {"body": []},
        }

    def run_script(self, *args, path=None):
        data = self.dir / "answers.json"
        data.write_text(json.dumps(self.answers))
        gh = self.dir / "gh"
        gh.write_text(FAKE_GH % (sys.executable, str(data)))
        gh.chmod(0o755)
        env = {**os.environ, "PATH": path or f"{self.dir}{os.pathsep}{os.environ['PATH']}"}
        return subprocess.run(
            [sys.executable, "-I", str(SCRIPT), *(args or ("octocat/widgets", "main"))],
            capture_output=True, text=True, env=env)

    def check(self, answer, why, *args):
        p = self.run_script(*args)
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertTrue(p.stdout.startswith(answer + ": "), p.stdout)
        self.assertIn(why, p.stdout)

    def protect(self, protection):
        self.answers[f"{R}/branches/main"] = {"body": {"protected": True}}
        self.answers[PROTECTION] = protection

    def test_own_repo_without_rules(self):
        self.check("on", "your own repo")

    def test_private_repo_on_a_plan_without_rules(self):
        self.answers[RULES] = {"error": UPGRADE}
        self.check("on", "your own repo")

    def test_plan_error_on_a_protected_branch_is_unknown(self):
        self.protect({"error": UPGRADE})
        self.answers[RULES] = {"error": UPGRADE}
        self.check("off", "counts as required")

    def test_organization_repo(self):
        self.answers[R] = {"body": {"owner": {"login": "acme", "type": "Organization"}}}
        self.check("off", "not in your own account")

    def test_another_users_repo(self):
        self.answers[R] = {"body": {"owner": {"login": "ana", "type": "User"}}}
        self.check("off", "not in your own account")

    def test_ruleset_that_requires_a_review(self):
        for parameters in ({"required_approving_review_count": 1},
                           {"required_approving_review_count": 0, "require_code_owner_review": True},
                           {"required_approving_review_count": 0, "require_last_push_approval": True}):
            with self.subTest(parameters):
                self.answers[RULES] = pull_request_rule(**parameters)
                self.check("off", "a ruleset requires a review")

    def test_ruleset_that_only_requires_a_pr(self):
        self.answers[RULES] = pull_request_rule(required_approving_review_count=0)
        self.check("on", "your own repo")

    def test_classic_protection(self):
        self.protect({"body": {"required_pull_request_reviews": {"required_approving_review_count": 1}}})
        self.check("off", "branch protection requires a review")
        self.protect({"body": {"required_pull_request_reviews": {
            "required_approving_review_count": 0, "require_code_owner_reviews": True}}})
        self.check("off", "branch protection requires a review")
        self.protect({"body": {"required_pull_request_reviews": {"required_approving_review_count": 0}}})
        self.check("on", "your own repo")
        self.protect({"body": {"required_status_checks": {"contexts": ["test"]}}})
        self.check("on", "your own repo")

    def test_protection_hidden_from_a_non_admin(self):
        self.protect({"error": "Not Found (HTTP 404)"})
        self.check("off", "counts as required")

    def test_protected_by_a_ruleset_alone(self):
        self.protect({"error": "Branch not protected (HTTP 404)"})
        self.check("on", "your own repo")

    def test_anything_unreadable_is_off(self):
        for path in ("user", R, f"{R}/branches/main", RULES):
            with self.subTest(path):
                saved = self.answers.pop(path)
                self.check("off", "counts as required")
                self.answers[path] = saved

    def test_no_gh(self):
        empty = self.dir / "empty"
        empty.mkdir()
        p = self.run_script(path=str(empty))
        self.assertEqual(p.returncode, 0, p.stderr)
        self.assertTrue(p.stdout.startswith("off: "), p.stdout)

    def test_pr_author(self):
        self.answers[f"{R}/pulls/7"] = {"body": {"user": {"login": "octocat"}, "base": {"ref": "main"}}}
        self.answers[f"{R}/pulls/8"] = {"body": {"user": {"login": "ana"}, "base": {"ref": "main"}}}
        self.check("on", "your own repo", "octocat/widgets", "main", "--pr", "7")
        self.check("off", "#8 was not written by you", "octocat/widgets", "main", "--pr", "8")

    def test_the_prs_own_base_wins(self):
        self.answers[f"{R}/pulls/7"] = {"body": {"user": {"login": "octocat"}, "base": {"ref": "release"}}}
        self.answers[f"{R}/branches/release"] = {"body": {"protected": False}}
        self.answers[f"{R}/rules/branches/release"] = pull_request_rule(required_approving_review_count=1)
        self.check("off", "requires a review on release", "octocat/widgets", "main", "--pr", "7")
        self.check("required", "on release", "octocat/widgets", "main", "--pr", "7", "--review-only")

    def test_branch_name_with_a_slash(self):
        self.answers[f"{R}/branches/release%2F1"] = {"body": {"protected": False}}
        self.answers[f"{R}/rules/branches/release%2F1"] = {"body": []}
        self.check("on", "release/1", "octocat/widgets", "release/1")

    def test_review_only_ignores_the_owner(self):
        args = ("octocat/widgets", "main", "--review-only")
        self.answers[R] = {"body": {"owner": {"login": "acme", "type": "Organization"}}}
        self.check("not required", "nothing requires a review", *args)
        self.answers[RULES] = pull_request_rule(required_approving_review_count=1)
        self.check("required", "a ruleset requires a review", *args)
        self.protect({"error": "Not Found (HTTP 404)"})
        self.answers[RULES] = {"body": []}
        self.check("unknown", "branch protection", *args)

    def test_host(self):
        self.check("on", "your own repo", "octocat/widgets", "main", "--host", "ghe.example.invalid")
        self.check("off", "counts as required", "octocat/widgets", "main", "--host", "other.invalid")

    def test_usage(self):
        self.assertEqual(self.run_script("octocat").returncode, 2)
        self.assertEqual(self.run_script("octocat/widgets", "main", "--pr", "x").returncode, 2)


if __name__ == "__main__":
    unittest.main()
