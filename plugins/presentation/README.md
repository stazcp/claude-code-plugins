# presentation

Turn a dense doc, page, issue or topic into a short animated explainer that
someone understands in about three minutes: 8 to 12 scenes, one diagram each,
stepped through with Next. It is built only from the source you name. Where
the source grades its claims, chips show what is Confirmed, Likely or Not
known.

## Install

```
/plugin marketplace add stazcp/claude-code-plugins
/plugin install presentation@staz
```

## Use it

| | |
|---|---|
| `/presentation <source>` | A file, a URL, an issue, or a topic plus the document to use |
| `--audience private\|internal\|external` | Who it is for. Default: what the source says, else private |
| `--out <path>` | Where to write the file |

The result is one self-contained HTML file, with dark mode, keyboard
navigation and reduced-motion support.

## Example prompts

- `/presentation docs/incident-review.md`
- `/presentation docs/rfc-billing.md --audience internal --out ~/Desktop/billing.html`
- `Turn this design doc into a walkthrough my team can follow in 3 minutes`

## What it runs and touches

- It reads the source you name, and follows a link in it only if you say so.
- It writes one HTML file, next to the source unless you set another place.
  The page loads nothing from the network. Working files, such as its fact
  sheet and test images, go in a temp folder, and it lists them for you.
- It checks the result with a Python script in the plugin
  (`skills/presentation/check.py`), which looks for common token formats, email
  addresses, local paths and private-message markers, and renders each scene
  in your local headless Chrome.
- It reads an optional `~/.config/skillz/presentation.md` (or under
  `$SKILLZ_CONTEXT`) for your default folder and audience.
- It never publishes, uploads or shares the file.

The plugin has no server of its own, collects nothing and sends nothing to
its author.

## Needs

Python 3. Chrome or Chromium is optional: without it the visual check is
skipped, and the report says so.

## If something goes wrong

- **It stopped before writing anything.** The source is marked for a narrower
  audience than you asked for, or you asked for `internal` or `external` and
  it holds secrets or personal data. It says which kind, and offers to make a
  cleaned copy first.
- **The report lists secrets or personal data.** A `private` page is still
  written when the source holds them. The script can't spot names, phone
  numbers or customer details, so read the page yourself before you pass it
  on, even when the list is empty.
- **The render was skipped.** It found no Chrome, or the sandbox blocked it.
  It gives you the one command to run.
- **A detail is missing.** The report's "Left out" list says what was dropped
  to keep it short.

Questions and bugs: [open an issue](https://github.com/stazcp/claude-code-plugins/issues). MIT licensed.
