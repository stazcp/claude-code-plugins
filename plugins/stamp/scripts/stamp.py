#!/usr/bin/env python3
"""Stamps: a record on a pull request that one exact commit was reviewed.

    stamp.py write <owner>/<repo> <pr> <sha> [--by <what checked it>]
    stamp.py check <owner>/<repo> <pr>
    stamp.py guard          the PreToolUse hook; reads the tool call on stdin

A stamp is a PR comment holding `<!-- stamp:v1 sha=<commit> -->`, by someone
with write access. It lives on GitHub, so every machine, cloud session and
account sees the same one, and a new commit has none until it is stamped.

A repo asks for stamps with a `.claude/stamp.json` on its default branch that
says {"required": true}. In any other repo the guard does nothing.

The guard reads the command Claude is about to run. It is there to stop a
merge that skipped the review by habit or mistake. It is not a security
boundary: a script that merges, or a merge made on github.com, goes past it.
"""
import base64
import json
import os
import re
import subprocess
import sys
from urllib.parse import quote

CONFIG = ".claude/stamp.json"
MARK = re.compile(r"<!--\s*stamp:v1 sha=([0-9a-f]{40})\s*-->")
OVERRIDE = "STAMP_OVERRIDE"


class Unreadable(Exception):
    pass


def run(args, cwd=None):
    try:
        return subprocess.run(args, cwd=cwd, capture_output=True, text=True, timeout=20)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Unreadable(f"{args[0]} did not answer: {e}")


def api(path, *fields):
    """The JSON answer, or None on a 404."""
    p = run(["gh", "api", path, *fields])
    if p.returncode != 0:
        if "HTTP 404" in p.stderr:
            return None
        raise Unreadable(f"GitHub did not answer for {path}: {p.stderr.strip()[:200]}")
    try:
        return json.loads(p.stdout)
    except ValueError:
        raise Unreadable(f"no JSON for {path}")


def git(cwd, *args):
    try:
        p = run(["git", "-C", cwd, *args])
    except Unreadable:
        return ""
    return p.stdout.strip() if p.returncode == 0 else ""


# ---------- the repo ----------

def slug(url):
    m = re.search(r"([\w.-]+/[\w.-]+?)(?:\.git)?/?$", (url or "").strip())
    return m.group(1) if m else ""


def required_by(text):
    try:
        data = json.loads(text)
    except ValueError:
        return False
    return isinstance(data, dict) and data.get("required") is True


class Repo:
    """The repo a command acts on: a remote of the checkout, or a name."""

    def __init__(self, cwd="", name="", remote=""):
        self.cwd = cwd if cwd and git(cwd, "rev-parse", "--git-dir") else ""
        self.remote = self.name = ""
        remotes = git(self.cwd, "remote").split() if self.cwd else []
        urls = {r: slug(git(self.cwd, "remote", "get-url", r)) for r in remotes}
        if name:
            self.name = name
            self.remote = next((r for r, u in urls.items() if u.lower() == name.lower()), "")
        elif remote and remote not in remotes:
            self.name = slug(remote)    # a push to a URL
        elif remotes:
            # gh: the remote it was told is the base, or its own order. git: the one named.
            based = [r for r in remotes if git(self.cwd, "config", f"remote.{r}.gh-resolved")]
            self.remote = remote or (based or [r for r in ("upstream", "github", "origin") if r in remotes] or remotes)[0]
            self.name = urls[self.remote]
        self._default = self._wants = None

    def default_branch(self):
        if self._default is None:
            self._default = self._find_default()
        return self._default

    def _find_default(self):
        if self.remote:
            ref = git(self.cwd, "symbolic-ref", "--short", f"refs/remotes/{self.remote}/HEAD")
            if ref.startswith(self.remote + "/"):
                return ref[len(self.remote) + 1:]
        try:
            name = self.name and (api(f"repos/{self.name}") or {}).get("default_branch")
            if name:
                return name
        except Unreadable:
            pass
        for guess in ("main", "master"):
            if self.remote and git(self.cwd, "rev-parse", "--verify", "-q", f"refs/remotes/{self.remote}/{guess}"):
                return guess
        return "main"

    def wants_stamps(self):
        if self._wants is None:
            self._wants = self._find_wants()
        return self._wants

    def _find_wants(self):
        # The last fetched default branch answers without the network. When it
        # has no config, GitHub may have a newer one.
        if self.remote and required_by(git(self.cwd, "show", f"{self.remote}/{self.default_branch()}:{CONFIG}")):
            return True
        if not self.name:
            return False
        try:
            found = api(f"repos/{self.name}/contents/{CONFIG}")
            return bool(found) and required_by(base64.b64decode(found.get("content", "")).decode())
        except (Unreadable, ValueError, AttributeError):
            return False    # not known to ask for stamps, so never in the way


# ---------- stamps ----------

def can_write(repo, comment, seen):
    if comment.get("author_association") == "OWNER":
        return True
    login = (comment.get("user") or {}).get("login") or ""
    if not re.fullmatch(r"[\w.-]+(\[bot\])?", login):
        return False
    if login not in seen:
        try:
            role = (api(f"repos/{repo}/collaborators/{quote(login)}/permission") or {}).get("permission")
        except Unreadable:
            role = None
        seen[login] = role in ("admin", "write")
    return seen[login]


def stamped(repo, pr):
    """The commits of this PR that someone with write access stamped."""
    shas, seen = set(), {}
    for page in range(1, 31):
        comments = api(f"repos/{repo}/issues/{pr}/comments?per_page=100&page={page}")
        if not isinstance(comments, list):
            raise Unreadable(f"could not read the comments of #{pr}")
        for c in comments:
            found = MARK.findall(c.get("body") or "")
            if found and can_write(repo, c, seen):
                shas.update(found)
        if len(comments) < 100:
            break
    return shas


def head_of(repo, pr):
    sha = ((api(f"repos/{repo}/pulls/{pr}") or {}).get("head") or {}).get("sha")
    if not sha:
        raise Unreadable(f"could not read #{pr}")
    return sha


def state(repo, pr, sha=None):
    sha = sha or head_of(repo, pr)
    shas = stamped(repo, pr)
    if sha in shas:
        return "stamped", sha
    return ("stale" if shas else "missing"), sha


def write(repo, pr, sha, by):
    head = head_of(repo, pr)
    if sha != head:
        print(f"not stamped: #{pr} is at {head[:12]} now, not {sha[:12]}", file=sys.stderr)
        return 1
    body = (f"Reviewed and verified: `{sha[:12]}`{f' by {by}' if by else ''}. "
            f"A new commit needs a new stamp.\n\n<!-- stamp:v1 sha={sha} -->")
    done = api(f"repos/{repo}/issues/{pr}/comments", "-f", f"body={body}")
    if not done:
        raise Unreadable(f"could not comment on #{pr}")
    if not can_write(repo, done, {}):
        print(f"commented on #{pr}, but the stamp does not count: this account has no write access to {repo}, "
              "or that could not be read", file=sys.stderr)
        return 1
    print(f"stamped: #{pr} at {sha[:12]} {done.get('html_url', '')}".rstrip())
    return 0


# ---------- the guard ----------
#
# It does not try to understand shell. Wherever the text of a command merges a
# PR, the PR number and the commit must be spelled out next to it, and that
# commit must be stamped; anything it cannot read that way is refused, with the
# form that works. Naming the commit also means GitHub refuses the merge if the
# PR has moved since.

HOW = ("Run /autopilot on it (it reviews, verifies, stamps and merges), or have the commit reviewed and "
       "verified and then stamp it with /stamp.")
FORM = "gh pr merge <number> -R <owner>/<repo> --squash --match-head-commit <full sha>"
SHA = r"[0-9a-f]{40}"


def check_merge(repo, pr, sha):
    """Why this merge is refused, or None."""
    if not repo.wants_stamps():
        return None
    where = f"{repo.name} merges only stamped commits"
    if not pr or not sha:
        return (f"{where}, and this merge does not spell out which one. Write it as `{FORM}` "
                "(the number and sha themselves, not variables).")
    try:
        answer, sha = state(repo.name, pr, None if sha == "head" else sha)
    except Unreadable as e:
        return f"{where}, and the stamp could not be read: {e}. Try again."
    if answer == "stamped":
        return None
    why = "its stamp is for another commit" if answer == "stale" else "it has no stamp"
    return f"{where}. #{pr} at {sha[:12]}: {why}. {HOW}"


def refuse(repo, what):
    if not repo.wants_stamps():
        return None
    return f"{repo.name} merges only stamped commits, and {what} skips that check. Use a pull request. {HOW}"


AUTO = "auto-merge, which lands whatever the head is later,"

# Text that is handed to a command, not run.
HEREDOC = re.compile(r"<<-?[ \t]*(['\"]?)([^\s'\"<>;|&()]+)\1([^\n]*)\n((?:.*?\n)??)[ \t]*\2[ \t]*(?=\n|$)", re.S)
SHELL = re.compile(r"(?:^|[\s;&|(/])(?:ba|z|da)?sh\b[^\n;|&]*$")
COMMENT = re.compile(r"""('[^']*'|"(?:\\.|[^"\\])*"|\\.)|(?<![^\s;&|(])#[^\n]*""", re.S)    # group 1 is no comment
TEXT = r"(?:\\.|\$(?!\()|[^\"\\$`])*"     # inside "...": a $( or ` may run something
QUOTED = rf"""(?:'[^']*'(?:\\''[^']*')*|"{TEXT}")"""
FIELDS = "(?:body|title|message|commit_title|commit_message)="
MESSAGE = re.compile(r"((?:^|\s)(?:-[a-z]*m|--message|--body|--title|--subject|--notes|--grep|--search|-[SG]|"
                     rf"(?:-f|-F|--field|--raw-field)\s+{FIELDS})[ =]?\s*|\b(?:echo|printf)\s+(?:-\w+\s+)*)" + QUOTED)
GH_MESSAGE = re.compile(r"(\bgh\s[^;&|\n]*?\s(?:-b|-t|-S)[ =]?\s*)" + QUOTED)     # for git, -b names a branch
FIELD = re.compile(rf"(\s(?:-f|-F|--field|--raw-field)\s+)(?:'{FIELDS}[^']*'|\"{FIELDS}{TEXT}\")")
# The rest of a simple command, with ; & | inside quotes left alone.
REST = r"""(?:'[^']*'|"(?:\\.|[^"\\])*"|[^;&|\n'"])*"""
SEARCH = re.compile(r"(?<![\w./-])(?:[ef]?grep|rg|ag|sed|awk)\s(?:'[^']*'|\"(?:\\.|[^\"\\])*\"|[^;&|\n'\")])*")
REDIRECT = re.compile(r"\d*(?:>>?|<)(?:&\d|[ \t]*[^\s;|&()]+)")
ASSIGN = re.compile(r"(?:^|[\s;&|(])(\w+)=(\"[^\"$`]*\"|'[^']*'|[^\s;&|()'\"$`]+)(?=[\s;&|)]|$)")


def heredoc(m):
    line = m.string[m.string.rfind("\n", 0, m.start()) + 1:m.start()]
    return m.group(3) + ("\n" + m.group(4) if SHELL.search(line) or re.search(r"\|\s*(?:\S*/)?(?:ba|z|da)?sh\b", m.group(3)) else "")


def plain(text):
    text = HEREDOC.sub(heredoc, text).replace("\\\n", " ")
    text = COMMENT.sub(lambda m: m.group(1) or "", text)
    text = re.sub(r"\$\(\s*cat\s*\)", "", text)     # "$(cat <<EOF ... )", emptied
    text = re.sub(rf"(\b(?:echo|printf)\s+(?:-\w+\s+)*)(?:{QUOTED}[ \t]*)+", r"\1", text)
    text = FIELD.sub(r"\1", MESSAGE.sub(r"\1 ", text))
    while GH_MESSAGE.search(text):
        text = GH_MESSAGE.sub(r"\1 ", text)
    text = REDIRECT.sub(" ", SEARCH.sub(" ", text))
    known = {}
    for name, value in ASSIGN.findall(text):
        known.setdefault(name, set()).add(value.strip("'\""))
    return re.sub(r"\$(?:(\w+)|\{(\w+)\})", lambda m: next(iter(v)) if len(
        v := known.get(m.group(1) or m.group(2), ())) == 1 else m.group(), text)


def words_of(piece):
    return re.sub(r"['\"`{}()]", " ", piece).split()


def from_env(before):
    found = re.findall(r"\bGH_REPO=(\S+)", before)
    return words_of(found[-1])[0] if found and words_of(found[-1]) else ""


def expand(path):
    return os.path.expandvars(os.path.expanduser(path.strip("'\"")))


def folder(before, cwd, missing=None):
    """The folder a piece of the command runs in, as far as it is spelled out."""
    last = cwd
    before = re.sub(r"\([^()]*\)", " ", before)     # a subshell's cd ends with it
    for m in re.finditer(r"(?:^|[\s;&|(])(?:cd|pushd)\s+(?:--\s+)?(\"[^\"]*\"|'[^']*'|[^\s;&|)]+)|\bpopd\b", before):
        if m.group(1) in ("-", None):
            cwd, last = last, cwd
            continue
        path = os.path.join(cwd, expand(m.group(1)))
        if os.path.isdir(path):
            cwd, last = path, cwd
        elif missing is not None:
            missing.append(path)
    return cwd


def pieces(text, pattern):
    """(the text before it, the match, the rest of that simple command)."""
    for m in re.finditer(pattern, text):
        yield text[:m.start()], m, re.match(REST, text[m.end():]).group()


def guard_shell(text, cwd):
    if not re.search(r"\b(gh|git)\b", text):
        return []
    raw, text = text, plain(text)
    return [r for r in (*merges(text, cwd), *api_calls(text, cwd, raw), *pushes(text, cwd)) if r]


def merges(text, cwd):
    repo_flag = r"(?:-R|--repo)[ =]?\s*(\S+)\s+"
    for before, m, rest in pieces(text, rf"(?<![\w.-])gh\s+(?:{repo_flag})?pr\s+(?:{repo_flag})?merge\b"):
        words = words_of(rest)
        if "--help" in words or "-h" in words or "--disable-auto" in words:
            continue
        flat = " ".join(words)
        named = re.search(r"(?:^|\s)(?:-R|--repo)[ =]?\s*(\S+)", flat)
        name = (named and named.group(1)) or m.group(1) or m.group(2) or from_env(before)
        url = re.search(r"([\w.-]+/[\w.-]+)/pull/(\d+)", flat)
        sha = re.search(rf"--match-head-commit[ =]({SHA})\b", flat)
        flat = re.sub(r"(?:^|\s)(?:-R|--repo|--match-head-commit)[ =]?\s*\S+", " ", flat)
        number = url.group(2) if url else next((w for w in flat.split() if w.isdigit()), "")
        name = url.group(1) if url else slug(name) if "$" not in name else ""
        repo = Repo(folder(before, cwd), name)
        yield refuse(repo, AUTO) if "--auto" in words else check_merge(repo, number, sha and sha.group(1))


def api_calls(text, cwd, raw):
    for before, m, rest in pieces(text, r"(?<![\w.-])gh\s+api\b"):
        if "graphql" in rest:
            if re.search(r"mergePullRequest|enablePullRequestAutoMerge|createCommitOnBranch", raw):
                yield refuse(Repo(folder(before, cwd)), "a merge or commit through GraphQL")
            continue
        flat = " ".join(words_of(rest))
        method = re.search(r"(?:^|\s)(?:-X|--method)[ =]?\s*([A-Za-z]+)", flat)
        sends = re.search(r"(?:^|\s)(?:-f|-F|--field|--raw-field|--input)\b", flat)
        if (method.group(1).upper() if method else "POST" if sends else "GET") == "GET":
            continue
        path = re.search(r"(?:^|[\s/])repos/([\w.-]+/[\w.-]+)/", flat)
        repo = Repo(folder(before, cwd), path.group(1) if path else from_env(before))
        merge = re.search(r"/pulls/([^/\s]+)/(?:ccr/)?(merge|auto_merge)(?=[\s?]|$)", flat)
        if merge:
            pr, kind = merge.groups()
            sha = re.search(rf"\bsha=({SHA})\b", flat)
            yield (refuse(repo, AUTO) if kind == "auto_merge" else
                   check_merge(repo, pr if pr.isdigit() else "", sha and sha.group(1)))
            continue
        writes = re.search(r"/(contents/|merges(?=[\s?]|$)|git/refs/heads/(\S+))", flat)
        if writes and repo.wants_stamps():
            branch = re.search(r"\b(?:branch|base)=(\S+)", flat)
            target = writes.group(2) or (branch.group(1) if branch else repo.default_branch())
            if target == repo.default_branch():
                yield refuse(repo, f"a write straight to {target}")


def branch_then(before, cwd, moved):
    """The branch checked out once the text before has run. moved: into a folder that is not there yet."""
    current, last = git(cwd, "branch", "--show-current"), ""
    for m in re.finditer(rf"\bgit\s(?:[^;&|\n]*?\s)?(?:checkout|switch|branch\s+-[mM]|worktree\s+add)\s({REST})|\bgh\s+pr\s+checkout\b", before):
        words = words_of(m.group(1) or "")
        new = re.search(r"(?:^|\s)(?:-\w*[bBcC]|--create|--force-create|--orphan)[ =]\s*(\S+)", " ".join(words))
        names = [w for w in words if not w.startswith("-") or w == "-"]
        was = current
        if re.search(r"\sworktree\s+add\s", m.group()):
            if moved and names:
                paths = [n for n in names if not new or n != new.group(1)]
                current = new.group(1) if new else os.path.basename(paths[-1].rstrip("/")) if len(paths) == 1 else paths[1]
        elif re.search(r"\sbranch\s+-[mM]\s", m.group()):
            current = names[-1] if len(names) == 1 or names[:1] == [current] else current
        elif m.group(1) is None:
            current = ""    # a PR's branch
        elif new:
            current = new.group(1)
        elif names == ["-"]:
            current = last or git(cwd, "rev-parse", "--abbrev-ref", "@{-1}")
        elif len(names) == 1 and {"-t", "--track"} & set(words):
            current = names[0].split("/", 1)[-1]
        elif len(names) == 1 and "--" not in words and (
                git(cwd, "rev-parse", "--verify", "-q", f"refs/heads/{names[0]}")
                or not os.path.exists(os.path.join(cwd, names[0]))):    # else `git checkout <file>`
            current = names[0]
        last = was if was != current else last
    return current


def push_remote(cwd, branch):
    """Where a push that names no remote goes."""
    for key in (f"branch.{branch}.pushRemote", "remote.pushDefault", f"branch.{branch}.remote"):
        found = git(cwd, "config", key)
        if found:
            return found
    remotes = git(cwd, "remote").split()
    return "origin" if "origin" in remotes or not remotes else remotes[0]


def filled_in(before):
    """What a target the shell fills in stands for: a tag, or nearly always the current branch."""
    def target(m):
        name = re.match(r"\$\{?(\w+)", m.group())
        if m.string[:m.start()].endswith(":"):
            return "unknown"    # HEAD:$BRANCH, which names another branch
        listed = name and re.search(rf"\bfor\s+{name.group(1)}\s+in\s+([^;\n$`]+)", before)
        if listed:
            return " ".join(words_of(listed.group(1)))
        tag = (re.search(rf"\bgit\s+tag\b[^;&|\n]*\$\{{?{name.group(1)}\b"
                         rf"|\b{name.group(1)}=[\"']?\$\(\s*git\s+(?:describe|tag)\b", before) if name else
               re.search(r"\bgit\s+(?:describe|tag)\b", m.group()))
        return "refs/tags/x" if tag else "HEAD"
    return target


def pushes(text, cwd):
    # Not `git stash push`, `git subtree push` or a branch called push.
    value = r"(?:\"[^\"]*\"|'[^']*'|[^\s\"'])+"
    option = rf"(?:-[Cc]\s+{value}|--?[\w-]+(?:=\S+)?)"
    for before, m, rest in pieces(text, rf"(?<![\w.-])git((?:\s+{option})*)\s+push(?=[\s;&|)'\"`]|$)"):
        words = words_of(re.sub(r"\$\([^)]*\)|`[^`]*`|\$\{?\w+\}?", filled_in(before), rest))
        if "--dry-run" in words or "-n" in words:
            continue
        missing = []
        here = folder(before, cwd, missing)
        for path in re.findall(rf"-C\s+({value})", m.group(1)):
            path = os.path.join(here, expand(path))
            if os.path.isdir(path):
                here = path
            else:
                missing.append(path)
        given = re.search(r"(?:^|\s)--repo[ =](\S+)", " ".join(words))
        flat = re.sub(r"(?:^|\s)(?:-o|--push-option|--receive-pack|--exec|--repo)[ =]\S+", " ", " ".join(words))
        args = [w for w in flat.split() if not w.startswith("-")]
        current = branch_then(before, here, bool(missing))
        repo = Repo(here, remote=args[0] if args else given.group(1) if given else push_remote(here, current))
        if missing and re.search(r"\bgit\s+(?:-\S+\s+)*init\b", before):
            continue
        cloned = missing and re.search(r"\b(?:git|gh\s+repo)\s+clone\s+(?:-\S+\s+)*[\"']?([^\s;&|\"']+)", before)
        if cloned:
            url = cloned.group(1)
            repo = Repo(name=url if re.fullmatch(r"[\w.-]+/[\w.-]+", url) else slug(url))
            current = branch_then(before, os.sep, False) or repo.default_branch()
        if not repo.name or not repo.wants_stamps():
            continue
        default = repo.default_branch()
        targets = [a.lstrip("+").split(":")[-1] for a in args[1:]]
        if "--delete" in words or "-d" in words:
            current = ""    # only a branch it names
        elif not targets and "--tags" not in words:
            targets = [current]
        targets = [current if t in ("HEAD", "@") else re.sub("^refs/heads/", "", t) for t in targets]
        if default in targets or "--all" in words or "--mirror" in words:
            yield refuse(repo, f"a push straight to {default}")


def guard_mcp(tool, given, cwd):
    name = f"{given.get('owner') or ''}/{given.get('repo') or ''}"
    repo = Repo(cwd, name if re.fullmatch(r"[\w.-]+/[\w.-]+", name) else "")
    if tool == "merge_pull_request":
        pr = str(given.get("pullNumber") or given.get("pull_number") or given.get("number") or "")
        return [check_merge(repo, pr if pr.isdigit() else "", "head")]
    if "auto_merge" in tool:
        return [refuse(repo, AUTO)]
    if name.startswith("/") or name.endswith("/"):
        return []    # another service's tool of the same name
    if repo.wants_stamps() and (given.get("branch") or repo.default_branch()) == repo.default_branch():
        return [refuse(repo, "a commit straight to the default branch")]
    return []


def guard():
    try:
        call = json.load(sys.stdin)
        given = call.get("tool_input") or {}
        tool = call.get("tool_name") or ""
        cwd = call.get("cwd") or os.getcwd()
    except (ValueError, AttributeError):
        return 0
    os.environ["PWD"] = cwd    # the shell's, for `cd "$PWD"`
    if tool.startswith("mcp__"):
        reasons, reason = guard_mcp(tool.rsplit("__", 1)[-1], given, cwd), None
        skip = f"make this merge with `{FORM}` instead, with"
    else:
        command = str(given.get("command") or "")
        reasons = guard_shell(command, cwd)
        reason = re.search(rf"\b{OVERRIDE}=(?:\"([^\"$`]+)\"|'([^']+)'|([^\s'\"$`;&|]+))", command)
        skip = "put"
    reasons = [r for r in reasons if r]
    if not reasons:
        return 0
    if reason:
        decision = "ask"
        why = (f"Skip the stamp rule? Reason given: {next(g for g in reason.groups() if g)}. "
               f"This command would otherwise be blocked for: {' | '.join(reasons)}")
    else:
        decision = "deny"
        why = (" ".join(reasons) + f" Only if the user asked in their own words to skip this, {skip} "
               f"{OVERRIDE}=\"<their reason>\" in front of the command; they are then asked to confirm it.")
    print(json.dumps({"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": decision, "permissionDecisionReason": why}}))
    return 0


def main(argv):
    if argv == ["guard"]:
        return guard()
    by = ""
    if "--by" in argv[:-1]:
        i = argv.index("--by")
        by = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    ok = len(argv) >= 3 and re.fullmatch(r"[\w.-]+/[\w.-]+", argv[1]) and argv[2].isdigit()
    try:
        if ok and argv[0] == "check" and len(argv) == 3:
            answer, head = state(argv[1], argv[2])
            print(f"{answer}: #{argv[2]} at {head[:12]}")
            return 0 if answer == "stamped" else 1
        if ok and argv[0] == "write" and len(argv) == 4 and re.fullmatch(r"[0-9a-f]{40}", argv[3]):
            return write(argv[1], argv[2], argv[3], by)
    except Unreadable as e:
        print(f"error: {e}", file=sys.stderr)
        return 3
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
