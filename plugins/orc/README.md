# orc

orc is short for orchestrator. Your main session keeps the work: answering,
drafting, deciding, and git and PR actions. Anything that has to read, search,
run or debug goes to a separate agent on the cheapest model that does it well,
and only its conclusions come back. Your context lasts longer, and a small job
doesn't pay for a big model.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install orc@staz
```

## Use it

| | |
|---|---|
| `/orc` | Turn handoffs on for this session |
| `/orc <task>` | Turn them on and route that task right away |
| `orc off` | Back to a plain session |
| `claude --agent orc:orchestrator` | Handoffs on from the first turn, for the whole session |

It routes without asking, and asks first only when the choice is costly or
could go either way.

| Agent | Model, effort | For |
|---|---|---|
| `orc:tier-cheap` (experimental) | Haiku, low | Lookups, and exact commands digested to a result. Never edits. |
| `orc:tier-fast` | Sonnet, low | Mechanical, well-specified changes and summaries |
| `orc:tier-strong` | Opus, medium | Several files, debugging with a repro, tests |
| `orc:tier-max` | your session's model, high | Unclear goal, no repro, or high stakes |
| `orc:tier-strong-wide`, `orc:tier-max-wide` | as above | The same, and may hand parts of the piece to lower tiers |
| `orc:tier-all-out` | your session's model, max | Only when you ask for it |

## Example prompts

- `/orc find every place we read the session cookie, and tell me which ones skip the expiry check`
- `/orc the checkout test fails about one run in five. Find out why and fix it`
- `Prototype this: three different layouts for the settings page, so I can pick one`

## What it runs and touches

- It starts Claude Code subagents, and Workflows where your Claude Code has
  them, on the models in the table. They count towards your usage like any
  other agent.
- The top tiers can run on a stronger model than your session's: Opus when
  your session is on a smaller one, or Fable, if your account has it, for
  high-stakes or stuck work, which it asks you about first.
- `orc:tier-fast`, `orc:tier-strong` and `orc:tier-max` get the tools your
  session has, including any MCP servers and browser tools you connected. The
  other tiers get only file, search and shell tools (one also skills), and
  the ones that hand work on can start agents. All of them run under your
  permission settings. orc adds no hooks and no MCP servers of its own.
- At the end of a large piece of work it can write a short state note to
  `~/.orc/handoff/`, for a fresh session to pick up. That session deletes the
  note once it has read it, and orc asks before it deletes any old one.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

Claude Code, and access to the models in the table. Start your session on
Opus or a stronger model for the best routing.

## If something goes wrong

- **It does everything itself.** Say `orc on`. In a long session, start with
  `claude --agent orc:orchestrator` instead: the rules then sit in the system
  prompt and hold better.
- **An agent came back with `STUCK:`.** That is by design: it reports what it
  tried, and orc hands the piece to a stronger tier.
- **Too many handoffs for small work.** `orc off` ends it for the session.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
