# brain

Save notes to your Obsidian vaults, and recall them, from inside a Claude Code
session. It handles more than one vault, for example one per job and a
personal one, and won't write one vault's notes into another. Any folder of
Markdown notes works too, such as a Logseq graph or a plain folder.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install brain@staz
```

## Use it

Run `/brain --setup` once. It finds your vaults and writes a short spec for
each with you.

| | |
|---|---|
| `/brain <text>` | Save a note. "Save that" works, because it reads the conversation |
| `/brain ? <query>` | Answer from your notes, citing each note it used |
| `/brain session` | Write up this conversation: decisions, findings, open questions, links |
| `/brain @<vault> …` | Use a vault other than the default |
| `/brain --setup` | Find your vaults and write a spec for each |

## Example prompts

- `/brain we chose Postgres over DynamoDB for billing, because we need joins across invoices`
- `/brain ? what did we decide about cache eviction, and when`
- `/brain @personal session`

## What it runs and touches

- It reads and writes Markdown files in the vault you chose. It never deletes
  a note, and never writes to `.obsidian/`.
- Its settings are one spec per vault in `~/.config/brain/` (or `$BRAIN_HOME`):
  the vault's path, what belongs in it, how notes are named and filed.
  `--setup` looks for `.obsidian` folders under your home folder.
- If a spec says the vault uses git, it commits after each save. With the
  template's command that takes in every pending change in the vault, not only
  the new note. If the spec also names a remote and the branch tracks it, it
  pushes there and nowhere else, and only after
  [gitleaks](https://github.com/gitleaks/gitleaks) finds no secrets. Without
  gitleaks it commits and doesn't push.
- When a note says its live status is on a GitHub board, recall may read that
  board with `gh`. It never writes to GitHub.
- It is told never to write tokens, keys or passwords into a note.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

A folder of Markdown notes. `git`, `gitleaks` and `gh` are optional, for the
parts above that use them.

## If something goes wrong

- **"No spec found".** Run `/brain --setup`. For a vault that isn't Obsidian,
  give it the folder's path.
- **It stops because the vault's path doesn't exist.** The vault isn't on this
  machine yet, or cloud sync hasn't finished. It won't create the folder, so
  that notes don't end up in the wrong place.
- **It commits but never pushes.** Name the remote in the vault's spec, and
  set the upstream once. That first push is yours, and brain doesn't check it,
  so scan the vault first with `gitleaks git <vault>` and
  `gitleaks dir <vault>`. If both are clean, run
  `git push -u <remote> <branch>` in the vault.
- **A push was blocked.** The report says why: a possible secret, or gitleaks
  is missing. The commit is kept locally.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
