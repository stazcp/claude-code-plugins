#!/usr/bin/env python3
"""Should autopilot merge here when the user has not said either way?

    python3 -I auto_merge_default.py <owner>/<repo> <base branch> [--pr <n>]
    python3 -I auto_merge_default.py <owner>/<repo> <base branch> [--pr <n>] --review-only

Prints one line, "on: <why>" or "off: <why>", and exits 0. It is on only when
every one of these can be read and holds:

  - the repo belongs to the signed-in user's own account, not an organization
  - the PR, when one is given, was written by that user
  - GitHub requires no review on the base branch, by ruleset or by classic
    branch protection

Anything it cannot read counts as "a review is required". It reads GitHub
through `gh api` REST calls only, so it also works where GraphQL is refused,
and it changes nothing.

With --pr, the base branch is read from the PR and the one given is ignored.

--review-only answers the last question alone, whoever owns the repo:
"required: <why>", "not required: <why>" or "unknown: <what it could not
read>", which is normal without admin rights.
Add --host <host> for a repo that is not on github.com.
"""
import json
import subprocess
import sys
from urllib.parse import quote


HOST = []


class Unreadable(Exception):
    pass


def api(path):
    """(data, None) or (None, GitHub's error message)."""
    try:
        p = subprocess.run(["gh", "api", *HOST, path], capture_output=True, text=True)
    except OSError as e:
        raise Unreadable(f"gh did not run: {e}")
    if p.returncode != 0:
        return None, (p.stderr + " " + p.stdout).strip()
    try:
        return json.loads(p.stdout), None
    except ValueError:
        raise Unreadable(f"no JSON from {path}")


def need(path, what):
    data, error = api(path)
    if error is not None or not isinstance(data, dict):
        raise Unreadable(f"could not read {what}")
    return data


def rule_wants_review(rule):
    if rule.get("type") != "pull_request":
        return False
    p = rule.get("parameters")
    if not isinstance(p, dict):
        return True
    return bool(
        p.get("required_approving_review_count")
        or p.get("require_code_owner_review")
        or p.get("require_last_push_approval")
        or p.get("required_reviewers")
    )


def protection_wants_review(protection):
    p = protection.get("required_pull_request_reviews")
    if not p:
        return False
    return bool(
        p.get("required_approving_review_count", 1)
        or p.get("require_code_owner_reviews")
        or p.get("require_last_push_approval")
    )


def review_required(repo, base):
    """The reason a review is required on the base branch, or None."""
    ref = quote(base, safe="")
    branch = need(f"repos/{repo}/branches/{ref}", f"branch {base}")
    protected = branch.get("protected")
    if not isinstance(protected, bool):
        raise Unreadable(f"could not read whether {base} is protected")

    # A private repo on a plan without branch rules answers 403 "Upgrade to
    # ...". With the branch unprotected too, there is no rule to require one.
    for page in range(1, 11):
        rules, error = api(f"repos/{repo}/rules/branches/{ref}?per_page=100&page={page}")
        if error is not None:
            if "Upgrade to GitHub" in error and not protected:
                return None
            raise Unreadable(f"could not read the rules on {base}")
        if not isinstance(rules, list):
            raise Unreadable(f"could not read the rules on {base}")
        if any(rule_wants_review(r) for r in rules):
            return f"a ruleset requires a review on {base}"
        if len(rules) < 100:
            break
    else:
        raise Unreadable(f"too many rules on {base} to read")

    if protected:
        protection, error = api(f"repos/{repo}/branches/{ref}/protection")
        if error is not None:
            # Protected by a ruleset alone, which was read above. Any other
            # 404 is GitHub hiding the settings from a non-admin.
            if "Branch not protected" in error:
                return None
            raise Unreadable(f"could not read the branch protection on {base}")
        if not isinstance(protection, dict):
            raise Unreadable(f"could not read the branch protection on {base}")
        if protection_wants_review(protection):
            return f"branch protection requires a review on {base}"
    return None


def pull(repo, pr):
    return need(f"repos/{repo}/pulls/{pr}", f"PR #{pr}")


def pr_base(repo, pr):
    ref = (pull(repo, pr).get("base") or {}).get("ref")
    if not ref:
        raise Unreadable(f"could not read the base branch of #{pr}")
    return ref


def decide(repo, base, pr=None):
    me = need("user", "who is signed in").get("login")
    if not me:
        raise Unreadable("could not read who is signed in")
    owner = need(f"repos/{repo}", repo).get("owner") or {}
    login = str(owner.get("login", ""))
    if owner.get("type") != "User" or login.lower() != me.lower():
        return "off", f"{repo} is not in your own account"
    if pr is not None:
        author = pull(repo, pr).get("user") or {}
        if str(author.get("login", "")).lower() != me.lower():
            return "off", f"#{pr} was not written by you"
        base = pr_base(repo, pr)
    reason = review_required(repo, base)
    if reason:
        return "off", reason
    return "on", f"your own repo, and nothing requires a review on {base}"


def main(argv):
    args, pr = list(argv), None
    review_only = "--review-only" in args
    if review_only:
        args.remove("--review-only")
    if "--host" in args[:-1]:
        i = args.index("--host")
        HOST[:] = ["--hostname", args[i + 1]]
        del args[i:i + 2]
    if "--pr" in args:
        i = args.index("--pr")
        pr = args[i + 1] if i + 1 < len(args) else ""
        del args[i:i + 2]
        if not pr.isdigit():
            print("--pr needs a number", file=sys.stderr)
            return 2
    if len(args) != 2 or args[0].count("/") != 1 or not args[1]:
        print(__doc__, file=sys.stderr)
        return 2
    if review_only:
        try:
            base = pr_base(args[0], pr) if pr else args[1]
            reason = review_required(args[0], base)
            print(f"required: {reason}" if reason else f"not required: nothing requires a review on {base}")
        except Unreadable as e:
            print(f"unknown: {e}")
        return 0
    try:
        answer, why = decide(args[0], args[1], pr)
    except Unreadable as e:
        answer, why = "off", f"{e}, so a review counts as required"
    print(f"{answer}: {why}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
