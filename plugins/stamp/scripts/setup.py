#!/usr/bin/env python3
"""Turn stamps on for the repo in the current folder.

    python3 -I setup.py [<repo root>]

Writes .claude/stamp.json, adds a section to CLAUDE.md and adds the plugins to
.claude/settings.json. Keeps everything already there, and changes nothing the
second time. Commits nothing.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

MARKETPLACE = "staz"
SOURCE = {"source": {"source": "github", "repo": "stazcp/claude-code-plugins"}}
PLUGINS = ("autopilot", "stamp")
RULE = "<!-- stamp:rule -->"
SECTION = f"""## Shipping changes
{RULE}

Every code change goes out through `/autopilot`: independent review until nothing is left, verify, pull request, then merge. Never merge a pull request it has not stamped, and never push straight to the default branch. For one that is already open, run `/autopilot <number>`. If `/autopilot` is not installed in this session, read and follow `plugins/autopilot/skills/autopilot/SKILL.md` in https://github.com/{SOURCE["source"]["repo"]} instead.
"""


def load(path):
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("not a JSON object")
    return data


def indent(path):
    found = path.exists() and re.search(r'\n([ \t]+)"', path.read_text(encoding="utf-8"))
    return found.group(1) if found else 2


def part(data, key):
    value = data.setdefault(key, {})
    if not isinstance(value, dict):
        raise ValueError(f"{key} is not an object")
    return value


def main(argv):
    root = Path(argv[0] if argv else ".").resolve()
    if len(argv) > 1 or not (root / ".git").exists():
        print("run this from the root of a git repo", file=sys.stderr)
        return 2

    # Read and work out everything first, so a broken file changes nothing.
    config, settings, rules = root / ".claude/stamp.json", root / ".claude/settings.json", root / "CLAUDE.md"
    writes = {}
    for path, edit in ((config, "config"), (settings, "settings")):
        try:
            data = load(path)
            before = json.dumps(data)
            if edit == "config":
                data["required"] = True
            else:
                part(data, "extraKnownMarketplaces").setdefault(MARKETPLACE, SOURCE)
                for name in PLUGINS:
                    part(data, "enabledPlugins").setdefault(f"{name}@{MARKETPLACE}", True)
        except (ValueError, OSError) as e:
            print(f"left everything as it was: {path.relative_to(root)}: {e}", file=sys.stderr)
            return 1
        if json.dumps(data) != before:
            text = json.dumps(data, indent=indent(path), ensure_ascii=False) + "\n"
            crlf = path.exists() and b"\r\n" in path.read_bytes()
            writes[path] = text.replace("\n", "\r\n") if crlf else text
    try:
        text = rules.read_bytes().decode("utf-8") if rules.exists() else ""
    except (ValueError, OSError) as e:
        print(f"left everything as it was: CLAUDE.md: {e}", file=sys.stderr)
        return 1
    if RULE not in text:
        end = "\r\n" if "\r\n" in text else "\n"
        writes[rules] = (text.rstrip("\r\n") + end * 2 if text.strip() else "") + SECTION.replace("\n", end)

    for path, content in writes.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content.encode("utf-8"))
        print(f"wrote {path.relative_to(root)}")
    if not writes:
        print("already set up")
    names = [str(p.relative_to(root)) for p in (config, settings, rules)]
    ignored = subprocess.run(["git", "check-ignore", *names], cwd=root, capture_output=True, text=True).stdout.split()
    if ignored:
        print(f"warning: git ignores {', '.join(ignored)}, and the rule works only once they are committed. "
              f"Change .gitignore, or: git add -f {' '.join(ignored)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
