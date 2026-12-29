"""Tests for setup.py.  python3 -m unittest discover -s plugins/stamp/tests"""
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts/setup.py"


class Setup(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        subprocess.run(["git", "init", "-q"], cwd=self.root, check=True)

    def run_setup(self):
        return subprocess.run([sys.executable, "-I", str(SCRIPT)], cwd=self.root, capture_output=True, text=True)

    def files(self):
        return {str(p.relative_to(self.root)): p.read_text() for p in self.root.rglob("*")
                if p.is_file() and ".git" not in p.relative_to(self.root).parts}

    def test_empty_repo_then_again(self):
        self.assertEqual(self.run_setup().returncode, 0)
        files = self.files()
        self.assertEqual(set(files), {"CLAUDE.md", ".claude/stamp.json", ".claude/settings.json"})
        self.assertIs(json.loads(files[".claude/stamp.json"])["required"], True)
        self.assertIn("/autopilot", files["CLAUDE.md"])
        self.assertIn("already set up", self.run_setup().stdout)
        self.assertEqual(self.files(), files)

    def test_keeps_what_is_there(self):
        (self.root / "CLAUDE.md").write_text("# Mine\n\nRules.\n\n## Shipping changes\n\nTag it.\n")
        (self.root / ".claude").mkdir()
        (self.root / ".claude/settings.json").write_text(json.dumps(
            {"model": "opus", "enabledPlugins": {"stamp@staz": False, "x@y": True}}))
        self.assertEqual(self.run_setup().returncode, 0)
        self.assertTrue((self.root / "CLAUDE.md").read_text().startswith("# Mine\n\nRules.\n\n## Shipping changes\n\nTag it.\n\n## "))
        settings = json.loads((self.root / ".claude/settings.json").read_text())
        self.assertEqual(settings["model"], "opus")
        self.assertEqual(settings["enabledPlugins"], {"stamp@staz": False, "x@y": True, "autopilot@staz": True})

    def test_keeps_line_endings_and_indent(self):
        (self.root / "CLAUDE.md").write_bytes(b"# Mine\r\n\r\nRules.\r\n")
        (self.root / ".claude").mkdir()
        (self.root / ".claude/settings.json").write_bytes(b'{\r\n    "model": "opus"\r\n}\r\n')
        self.assertEqual(self.run_setup().returncode, 0)
        text = (self.root / "CLAUDE.md").read_bytes()
        self.assertEqual(text.count(b"\n"), text.count(b"\r\n"))
        self.assertIn(b'\r\n    "model"', (self.root / ".claude/settings.json").read_bytes())

    def test_a_claude_md_it_cannot_read_changes_nothing(self):
        (self.root / "CLAUDE.md").write_bytes(b"\xff\xfe")
        self.assertEqual(self.run_setup().returncode, 1)
        self.assertFalse((self.root / ".claude").exists())

    def test_a_broken_settings_file_changes_nothing(self):
        (self.root / ".claude").mkdir()
        (self.root / ".claude/settings.json").write_text("{ // comment\n}")
        before = self.files()
        self.assertEqual(self.run_setup().returncode, 1)
        self.assertEqual(self.files(), before)

    def test_says_when_git_ignores_the_switch(self):
        (self.root / ".gitignore").write_text(".claude/\n")
        p = self.run_setup()
        self.assertEqual(p.returncode, 1)
        self.assertIn(".claude/stamp.json", p.stderr)

    def test_not_a_repo(self):
        (self.root / ".git").rename(self.root / "x")
        self.assertEqual(self.run_setup().returncode, 2)


if __name__ == "__main__":
    unittest.main()
