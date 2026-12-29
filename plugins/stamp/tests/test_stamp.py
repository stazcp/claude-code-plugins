"""Tests for stamp.py against a fake `gh` and throwaway git repos.

    python3 -m unittest discover -s plugins/stamp/tests

The guard is run by the exact command in hooks.json, with a tool call on stdin.
"""
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

PLUGIN = Path(__file__).resolve().parent.parent
HOOK = json.loads((PLUGIN / "hooks/hooks.json").read_text())["hooks"]["PreToolUse"][0]
COMMAND = HOOK["hooks"][0]["command"]

FAKE_GH = """#!%s -I
import json, sys
d = %r
args = sys.argv[1:]
if any(a.startswith("body=") for a in args):
    open(d + "/posted", "w").write(next(a for a in args if a.startswith("body="))[5:])
    print(json.dumps({"html_url": "https://example.invalid/c1", **json.load(open(d + "/answers.json")).get("poster", {})}))
    sys.exit(0)
a = json.load(open(d + "/answers.json")).get(args[1].split("?")[0])
if a is None: sys.exit("gh: Not Found (HTTP 404)")
if a == "down": sys.exit("gh: could not connect")
print(json.dumps(a))
"""

HEAD, OLD = "a" * 40, "b" * 40
R = "repos/octocat/widgets"


def config(required=True):
    return {"content": base64.b64encode(json.dumps({"required": required}).encode()).decode()}


def stamp(sha, who="OWNER", login="octocat"):
    return {"author_association": who, "user": {"login": login}, "body": f"ok\n\n<!-- stamp:v1 sha={sha} -->"}


class Stamp(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = Path(tmp.name)
        gh = self.dir / "gh"
        gh.write_text(FAKE_GH % (sys.executable, str(self.dir)))
        gh.chmod(0o755)
        self.env = {**os.environ, "PATH": f"{self.dir}{os.pathsep}{os.environ['PATH']}",
                    "CLAUDE_PLUGIN_ROOT": str(PLUGIN), "GIT_CONFIG_GLOBAL": os.devnull}
        self.env.pop("GH_REPO", None)
        self.answers = {
            R: {"default_branch": "main"},
            f"{R}/contents/.claude/stamp.json": config(),
            f"{R}/pulls/7": {"head": {"sha": HEAD}},
            f"{R}/issues/7/comments": [stamp(HEAD)],
            "repos/acme/other": {"default_branch": "main"},
        }
        self.repo = self.dir / "work"
        self.repo.mkdir()
        self.git("init", "-q", "-b", "main")
        self.git("remote", "add", "origin", "https://github.com/octocat/widgets.git")
        self.git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "x")
        self.git("checkout", "-q", "-b", "feat/x")

    def git(self, *args):
        subprocess.run(["git", "-C", str(self.repo), *args], check=True, env=self.env, capture_output=True)

    def guard(self, tool, given):
        self.assertRegex(tool, HOOK["matcher"])
        (self.dir / "answers.json").write_text(json.dumps(self.answers))
        call = {"tool_name": tool, "tool_input": given, "cwd": str(self.repo)}
        p = subprocess.run(["sh", "-c", COMMAND], input=json.dumps(call), text=True, capture_output=True, env=self.env)
        self.assertEqual((p.returncode, p.stderr), (0, ""))
        if not p.stdout:
            return "pass", ""
        out = json.loads(p.stdout)["hookSpecificOutput"]
        return out["permissionDecision"], out["permissionDecisionReason"]

    def bash(self, command):
        return self.guard("Bash", {"command": command})

    PIN = f"--match-head-commit {HEAD}"
    MERGES = (
        f"gh pr merge 7 --squash {PIN}",
        f"gh pr merge --squash {PIN} 7",
        f"gh pr merge 7 -R octocat/widgets --squash --match-head-commit={HEAD}",
        f"gh -R octocat/widgets pr merge 7 {PIN}",
        f"gh pr merge https://github.com/octocat/widgets/pull/7 --squash {PIN}",
        f"cd . 2>/dev/null && gh pr merge 7 --squash {PIN} 2>&1 | tail -3",
        f'cd "$(git rev-parse --show-toplevel)" && gh pr merge 7 {PIN}',
        f"# it's stamped, so merge\ngh pr merge 7 --squash {PIN}",
        f'PATH="$PWD/bin:$PATH" gh pr merge 7 --squash {PIN}',
        f"timeout -k 5 60 gh pr merge 7 {PIN}",
        f"bash -lc 'gh pr merge 7 --squash {PIN}'",
        f"out=$(gh pr merge 7 --squash {PIN})",
        f'out="$(gh pr merge 7 --squash {PIN})"; echo "$out"',
        f"if ! gh pr merge 7 {PIN}; then echo no; fi",
        f"gh pr merge 7 --squash \\\n  {PIN}",
        f"gh api -X PUT {R}/pulls/7/merge -f merge_method=squash -f sha={HEAD}",
        f'gh api -X PUT {R}/pulls/7/merge -f commit_title="Fix a & b" -f sha={HEAD}',
        f"gh api -X PUT {R}/pulls/7/merge -f 'commit_title=Fix a; b' -f sha={HEAD}",
        f"gh pr merge 7 --squash {PIN}  # not --auto",
        f"SHA={HEAD}; gh pr merge 7 --squash --match-head-commit $SHA",
        f"gh pr merge 7 --squash --body \"$(cat <<'EOF'\nIt's; done\nEOF\n)\" {PIN}",
        f"gh api --method=PUT /{R}/pulls/7/merge -f sha={HEAD}",
        f"gh api {R}/pulls/7/merge -XPUT -f sha={HEAD}",
        f'R={R}; gh api -X PUT "$R/pulls/7/merge" -f sha={HEAD}',
    )

    def test_stamped_merge_passes(self):
        for c in self.MERGES:
            with self.subTest(c):
                self.assertEqual(self.bash(c)[0], "pass")

    def test_unstamped_merge_is_blocked(self):
        self.answers[f"{R}/issues/7/comments"] = []
        for c in self.MERGES:
            with self.subTest(c):
                decision, reason = self.bash(c)
                self.assertEqual(decision, "deny")
                self.assertIn("no stamp", reason)
                self.assertIn("/autopilot", reason)

    def test_stale_stamp_is_blocked(self):
        self.answers[f"{R}/issues/7/comments"] = [stamp(OLD)]
        decision, reason = self.bash(self.MERGES[0])
        self.assertEqual(decision, "deny")
        self.assertIn("another commit", reason)

    def test_a_strangers_stamp_does_not_count(self):
        # An organization member can be read-only, so the role decides.
        self.answers[f"{R}/issues/7/comments"] = [stamp(HEAD, "MEMBER", "ana"), stamp(HEAD, "NONE", "eve")]
        self.answers[f"{R}/collaborators/ana/permission"] = {"permission": "read"}
        self.assertEqual(self.bash(self.MERGES[0])[0], "deny")
        self.answers[f"{R}/collaborators/ana/permission"] = {"permission": "write"}
        self.assertEqual(self.bash(self.MERGES[0])[0], "pass")

    def test_repo_that_did_not_ask(self):
        self.answers[f"{R}/issues/7/comments"] = []
        for answer in (None, config(False), {"content": "!!"}, "down"):
            with self.subTest(answer):
                self.answers[f"{R}/contents/.claude/stamp.json"] = answer
                self.assertEqual(self.bash("gh pr merge 7")[0], "pass")
                self.assertEqual(self.bash("git push origin main")[0], "pass")

    def test_another_repo_than_the_checkout(self):
        self.assertEqual(self.bash("gh pr merge 3 -R acme/other")[0], "pass")
        self.assertEqual(self.bash("gh api -X PUT repos/acme/other/pulls/3/merge")[0], "pass")

    def test_unreadable_stamp_is_blocked(self):
        self.answers[f"{R}/issues/7/comments"] = "down"
        decision, reason = self.bash(self.MERGES[0])
        self.assertEqual(decision, "deny")
        self.assertIn("could not be read", reason)

    def test_merges_that_cannot_be_checked(self):
        for c in ("gh pr merge --squash", "gh pr merge $PR", f"gh pr merge 7 --auto --squash {self.PIN}",
                  "gh pr merge 7 --squash", "gh pr merge 7 --match-head-commit $SHA", f"gh pr merge $PR {self.PIN}",
                  "git commit -am x && git push && gh pr merge 7 --squash", f"gh api -X PUT {R}/pulls/7/merge",
                  "echo 7 | xargs -I{} gh pr merge {} --squash", "echo 7 | xargs -n1 gh pr merge",
                  f"gh api -X PUT {R}/pulls/$N/merge -f sha={HEAD}",
                  f"{self.MERGES[0]}; gh pr merge 8 --squash",
                  f"gh api -X PUT {R}/contents/a.txt -f branch=main -f content=eA==",
                  f"gh api -X PUT {R}/contents/a.txt -f content=eA==", f"gh api {R}/merges -f base=main -f head=feat/x",
                  f"gh api -X PATCH {R}/git/refs/heads/main -f sha={HEAD}", f"gh api -X PUT {R}/pulls/7/ccr/auto_merge",
                  "gh api graphql -f query=\"$(cat <<'EOF'\nmutation { enablePullRequestAutoMerge(x) }\nEOF\n)\"",
                  "gh api graphql -f query='mutation { mergePullRequest(input: {}) { clientMutationId } }'"):
            with self.subTest(c):
                self.assertEqual(self.bash(c)[0], "deny")

    def test_push_to_the_default_branch(self):
        for c in ("git push origin main", "git push origin HEAD:main", "git push -f origin feat/x:refs/heads/main",
                  "git -C . push origin main", "git push --all origin",
                  "git checkout main && git merge feat/x && git push", 'cd "$PWD" && git push origin main',
                  "git push origin main 2>&1 | tail -3", "git -c a.b=c push origin main",
                  'git -C "." push origin main', "git -c user.name='A B' push origin main",
                  "(cd /tmp && ls); git push origin main", "BASE=main; git push origin HEAD:$BASE",
                  "cd /tmp && cd - && git push origin main", "pushd /tmp && popd && git push origin main",
                  "for b in main feat/x; do git push origin $b; done",
                  "bash <<'EOF'\ngit push origin main\nEOF",
                  'git commit -m "Fix it\n\n#42" && git push origin main',
                  'git commit -m "Fix $X\n\n#42" && git push origin main'):
            with self.subTest(c):
                self.assertEqual(self.bash(c)[0], "deny")
        self.assertEqual(self.bash("git checkout main && git pull && git checkout - && git merge main && git push")[0], "pass")
        self.git("checkout", "-q", "main")
        (self.repo / "a.txt").write_text("a")
        for c in ("git push", "git push origin 2>&1 | tail -3", "git push origin > /tmp/x",
                  "git checkout feat/x && git merge main && git checkout - && git push",
                  "git push origin --delete main", "git checkout a.txt && git push",
                  "git clone https://github.com/octocat/widgets zz9 && cd zz9 && git push",
                  "cat <<'EOF' | bash\ngit push origin main\nEOF",
                  "git checkout -- a.txt && git push", "git worktree add ../w2 -b feat/z && git push",
                  "git checkout . && git push",
                  "git push -u origin $(git branch --show-current)", 'git push origin "$BRANCH"'):
            with self.subTest(c):
                self.assertEqual(self.bash(c)[0], "deny")
        for c in ("git checkout -b feat/y && git commit -m x && git push -u origin HEAD",
                  "git checkout -b feat/y origin/main && git commit -am x && git push -u origin HEAD",
                  "git switch feat/x && git push", "gh pr checkout 7 && git push",
                  'git checkout -b "feat/y" && git push -u origin HEAD', "git checkout -qb feat/y && git push",
                  "git branch -m feat/y && git push -u origin HEAD",
                  "git push -u origin feat/x  # not main",
                  "git branch -r --merged | xargs git push --delete origin",
                  'for b in feat/a feat/b; do git push origin --delete "$b"; done',
                  "git fetch origin && git checkout feat/remote && git push",
                  "git checkout -t origin/feat/remote && git push",
                  "git switch --create=feat/n && git push -u origin HEAD",
                  "git clone https://github.com/acme/other /tmp/zz9 && cd /tmp/zz9 && git push origin main",
                  "gh repo clone acme/other zz9 && cd zz9 && git push",
                  'T=$(mktemp -d); cd "$T" && git init -q -b main && git push -u origin main',
                  'TAG=v$(cat VERSION); git tag "$TAG" && git push origin "$TAG"',
                  "git push origin $(git describe --tags --abbrev=0)",
                  'T=$(git describe --tags); git push origin "$T"', 'git push origin "HEAD:$BRANCH"',
                  'for b in feat/a feat/b; do git push origin "$b"; done',
                  "git worktree add ../w2 -b feat/z && cd ../w2 && git push -u origin HEAD",
                  "git worktree add -q -b feat/z ../w2 && git -C ../w2 push -u origin HEAD"):
            with self.subTest(c):
                self.assertEqual(self.bash(c)[0], "pass")
        self.assertEqual(self.bash("git push origin HEAD")[0], "deny")

    def test_ordinary_commands_pass(self):
        self.answers[f"{R}/issues/7/comments"] = []
        for c in ("git push -u origin feat/x", "git push", "git push origin main --dry-run", "git push origin feat/main",
                  "gh pr view 7", f"gh api {R}/pulls/7/merge", "gh pr merge --help",
                  "git commit -m 'then gh pr merge 7'", "echo 'gh pr merge 7'",
                  "cat > body.md <<'EOF'\ngh pr merge 7\ngit push origin main\nEOF",
                  "cat > b.md <<'PR-BODY'\ngh pr merge 7\nPR-BODY\ngit status", "git stash push main",
                  "git log --grep push main", "# gh pr merge 7\ngit status",
                  'echo -e "next: gh pr merge 7"', 'printf "%s\\n" "git push origin main" > notes.md', 'echo "PR $PR is ready, run: gh pr merge $PR --squash"',
                  "gh pr comment 7 --body 'don'\\''t run gh pr merge 7 yet'", "git log -S'gh pr merge 7' --oneline",
                  f'gh api {R}/issues/7/comments -f "body=don\'t run gh pr merge 7"', "gh pr list --search 'gh pr merge'",
                  'grep -rn "gh pr merge" docs/', "rg -n 'git push origin main' | head", 'git log --grep "gh pr merge 7"',
                  f'gh api -X PUT {R}/contents/x -f message="Fix a; b" -f branch=feat/x', 'git commit -m "gh pr merge 7"',
                  f"gh api -X PUT {R}/contents/a.txt -f branch=feat/x -f content=eA==",
                  f"gh api {R}/issues/7/comments -f body='gh pr merge 7'", "git push origin v1.0 --tags"):
            with self.subTest(c):
                self.assertEqual(self.bash(c)[0], "pass")

    def test_override_asks_the_person(self):
        self.answers[f"{R}/issues/7/comments"] = []
        decision, reason = self.bash('STAMP_OVERRIDE="site is down" gh pr merge 7 --squash')
        self.assertEqual(decision, "ask")
        self.assertIn("site is down", reason)
        self.assertEqual(self.bash('STAMP_OVERRIDE="site is down" git push origin main')[0], "ask")
        self.assertEqual(self.bash('STAMP_OVERRIDE="" gh pr merge 7')[0], "deny")
        reason = self.bash("STAMP_OVERRIDE='down' gh pr merge 7; git push origin main")[1]
        self.assertIn("push straight to main", reason)
        self.assertIn("spell out", reason)

    def test_github_tools(self):
        here = {"owner": "octocat", "repo": "widgets"}
        merge = "mcp__github__merge_pull_request"
        self.assertEqual(self.guard(merge, {**here, "pullNumber": 7})[0], "pass")
        self.answers[f"{R}/issues/7/comments"] = []
        self.assertEqual(self.guard(merge, {**here, "pullNumber": 7})[0], "deny")
        self.assertEqual(self.guard(merge, {**here, "pull_number": 7})[0], "deny")
        self.assertEqual(self.guard("mcp__github__enable_pr_auto_merge", {**here, "pullNumber": 7})[0], "deny")
        self.assertEqual(self.guard("mcp__github__push_files", {**here, "branch": "main"})[0], "deny")
        self.assertEqual(self.guard("mcp__github__push_files", {**here, "branch": "feat/x"})[0], "pass")
        self.assertEqual(self.guard(merge, {"owner": "acme", "repo": "other", "pullNumber": 3})[0], "pass")
        self.assertEqual(self.guard("mcp__files__delete_file", {"path": "/tmp/a"})[0], "pass")

    def test_a_folder_under_home(self):
        self.env["HOME"] = str(self.repo)
        self.git("checkout", "-q", "main")
        (self.repo / "sub").mkdir()
        for c in ('cd "$HOME/sub" && git push', "git -C $HOME/sub push", "cd / && cd $HOME && git push origin main"):
            with self.subTest(c):
                self.assertEqual(self.bash(f"cd / && {c}")[0], "deny")

    def test_a_fork_is_checked_against_the_repo_it_merges_into(self):
        self.git("remote", "set-url", "origin", "https://github.com/me/widgets.git")
        self.git("remote", "add", "upstream", "git@github.com:octocat/widgets.git")
        self.answers["repos/me/widgets"] = {"default_branch": "main"}
        self.assertEqual(self.bash("git push origin main")[0], "pass")
        self.assertEqual(self.bash("git push upstream main")[0], "deny")
        self.assertEqual(self.bash("gh pr merge 7")[0], "deny")     # gh's own order: upstream first
        self.git("config", "remote.upstream.gh-resolved", "base")
        self.git("checkout", "-q", "main")
        self.assertEqual(self.bash("git push")[0], "pass")
        self.git("config", "branch.main.remote", "upstream")
        self.assertEqual(self.bash("git push")[0], "deny")
        self.assertEqual(self.bash("gh pr merge 7")[0], "deny")
        self.assertEqual(self.bash(self.MERGES[0])[0], "pass")

    def test_config_on_the_fetched_default_branch_needs_no_network(self):
        self.answers = {}
        (self.repo / ".claude").mkdir()
        (self.repo / ".claude/stamp.json").write_text('{"required": true}')
        self.git("add", ".")
        self.git("-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-qm", "y")
        self.assertEqual(self.bash("git push origin main")[0], "pass")  # only on a feature branch so far
        self.git("update-ref", "refs/remotes/origin/main", "HEAD")
        self.assertEqual(self.bash("git push origin main")[0], "deny")
        self.assertEqual(self.guard("mcp__github__merge_pull_request",
                                    {"owner": "octocat", "repo": "widgets", "pullNumber": 7})[0], "deny")

    def test_not_a_tool_call(self):
        p = subprocess.run(["sh", "-c", COMMAND], input="nope", text=True, capture_output=True, env=self.env)
        self.assertEqual((p.returncode, p.stdout), (0, ""))

    def cli(self, *args):
        (self.dir / "answers.json").write_text(json.dumps(self.answers))
        return subprocess.run([sys.executable, "-I", str(PLUGIN / "scripts/stamp.py"), *args],
                              capture_output=True, text=True, env=self.env)

    def test_write_and_check(self):
        self.answers["poster"] = {"author_association": "OWNER"}
        p = self.cli("write", "octocat/widgets", "7", HEAD, "--by", "autopilot")
        self.assertEqual(p.returncode, 0, p.stderr)
        posted = (self.dir / "posted").read_text()
        self.assertTrue(re.search(rf"<!-- stamp:v1 sha={HEAD} -->$", posted))
        self.assertIn("by autopilot", posted)
        self.assertEqual(self.cli("write", "octocat/widgets", "7", OLD).returncode, 1)
        self.assertEqual(self.cli("check", "octocat/widgets", "7").returncode, 0)
        self.answers[f"{R}/issues/7/comments"] = [stamp(OLD)]
        p = self.cli("check", "octocat/widgets", "7")
        self.assertEqual((p.returncode, p.stdout.split(":")[0]), (1, "stale"))
        self.assertEqual(self.cli("write", "octocat/widgets", "7", "abc").returncode, 2)
        self.answers["poster"] = {"author_association": "NONE", "user": {"login": "eve"}}
        p = self.cli("write", "octocat/widgets", "7", HEAD)
        self.assertEqual(p.returncode, 1)
        self.assertIn("does not count", p.stderr)


if __name__ == "__main__":
    unittest.main()
