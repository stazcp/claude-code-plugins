# codemap

Internal docs for a codebase that people and coding agents can trust: how it
works, a folder map, architecture diagrams, the data model and how to extend
it. Every claim names the file that proves it, and a script fails when a named
path or symbol is gone, so you find out when the docs go stale.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install codemap@staz
```

## Use it

| | |
|---|---|
| `/codemap` | Survey the repo and write the docs under `docs/internal/` |
| `/codemap <folder>` | Write or refresh the page for one part |
| `/codemap update [page]` | Re-check only the pages whose code changed |
| `/codemap check` | Run the checker and report. Edits nothing |
| `/codemap check --install` | Copy the checker into the repo so CI can run it |

`--docs DIR` puts the docs in another folder of the repo.

## Example prompts

- `/codemap`
- `Are our internal docs still accurate?`
- `/codemap update architecture.md`

## What it runs and touches

- It reads your source files, and starts subagents to read larger repos. It is
  told not to open `.env` files or anything your agent-ignore files list, and
  to write the names of secrets, never their values.
- It writes Markdown pages in the docs folder, and a short marked block that
  points agents to them in `AGENTS.md` and `CLAUDE.md` (it creates `AGENTS.md`
  if you have neither). It asks before it adds that block to a file you wrote,
  and before it replaces any docs it didn't write.
- `check --install` copies the checker into the docs folder as `check.py`, and
  offers a GitHub Actions workflow, which it adds only on your yes.
- A Python script in the plugin (`skills/codemap/scripts/codemap.py`) surveys
  the repo and checks the docs. It runs `git` to read history. To warn you
  when a secret got into a page, it compares the pages with the values in the
  env files at the root of the repo, on your machine. It never prints those
  values. Env files in subfolders and short values are not compared.
- It doesn't commit, and nothing leaves your machine except what Claude reads
  as part of the conversation.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

Python 3.9 or later and `git`. No packages to install. Use it on repositories
you trust.

## If something goes wrong

- **It wrote nothing and asked a question.** The repo already has internal
  docs. Choose whether to keep and check them, write beside them or replace
  them.
- **`check` fails on a path or symbol.** The code moved. Run
  `/codemap update`.
- **"Cannot tell" in a shallow clone.** Fetch the full history. In CI, set
  `fetch-depth: 0`.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
