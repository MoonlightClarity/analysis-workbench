# Analysis Workbench

Work through a hard question with your Agent, in the open. The question, the possible answers, the evidence, the
sources it came from and the methods used to test it are on one page in your browser that you and the Agent edit
at the same time.

It is the Analysis tab of [BLACKICE](https://github.com/MoonlightClarity/BLACKICE) as a plugin for Claude Code,
Antigravity and Codex. It does not need BLACKICE.

It was made to get models out of their default way of thinking about complex topics. The question is made
unfamiliar and visible: instead of answering straight away, the model splits it into rival explanations,
says what would overturn each one, and looks at its own reasoning as a picture. The vocabulary, such as
"key judgment" and ICD-203, comes from intelligence analysis. That is only the method; use it for bugs,
plans, research or decisions.

- **Five views of one analysis.** A report, a map, an outline, a matrix of evidence against hypotheses, and a
  single picture. The Agent can look at that picture too, unless you switch it off.
- **What bears on what.** Link items as supporting, contradicting, qualifying, causing and more, with a weight, and
  mark the evidence that separates the explanations. The matrix counts how much stands against each hypothesis.
  That count is not a probability.
- **Sources with pages.** Add PDFs or text, quote them by page, and rate how reliable they are. A quote is refused
  unless the page really contains it.
- **581 methods.** Key assumptions check, premortem, competing hypotheses, devil's advocacy and others from
  [Catalyst](https://github.com/MoonlightClarity/Catalyst), each a list of steps to answer. Change them, write your
  own, and keep them for next time.
- **Gaps to look at.** Choose how deep the analysis should go, from quick triage to adversarial, and see what is
  still missing. These are fixed rules, not a model's opinion.
- **A way back.** Undo recent changes, save checkpoints, and return to them. A checkpoint is saved before the Agent
  first changes an analysis it did not create.
- **Take it with you.** Export as Markdown or JSON, and import JSON.

## Install

You need [Node.js](https://nodejs.org) 22 or later, with `node` on your PATH. There is nothing else to install.

**Claude Code**

```text
claude plugin marketplace add MoonlightClarity/analysis-workbench
claude plugin install analysis-workbench@moonlightclarity
```

**Antigravity**

```text
agy plugin install https://github.com/MoonlightClarity/analysis-workbench
```

**Codex**

```text
codex plugin marketplace add MoonlightClarity/analysis-workbench
codex plugin add analysis-workbench@moonlightclarity
```

## Use

Start a new conversation and ask, for example:

- Use Analysis Workbench to help me work out why sign-ups dropped last week.
- Compare the possible causes of this bug against the evidence in Analysis Workbench.
- Run a premortem on this plan in Analysis Workbench.

Your app may ask you to allow the `analysis` tool the first time. The Agent then gives you a link to the page. You can change anything there while it works, or build an analysis by hand.

The page works while the app you use the plugin from is open. If several apps or sessions use it, they share one
page and one set of analyses.

If the link does not open, start a new conversation and ask for it again. If the plugin does not start, run
`node --version` to check that Node.js is 22 or later.

## What it runs, reads and keeps

- **Runs:** your app starts one Node.js process, `server/stdio.mjs`, and stops it when it closes. That process serves
  the page on `127.0.0.1`, port 47613, or 38613, 29613 or 20613 if that is taken. It starts no other programs.
  PDF text is read, and the picture for the Agent is drawn, in a worker thread with a time limit.
- **Network:** nothing is sent anywhere, and there is no telemetry. The link to BLACKICE opens when you press it.
- **Who can open the page:** only someone with the link. It contains a random key that is kept in the data folder.
  Other computers cannot reach the page, and other websites and programs without the key are refused.
- **Reads:** its own files. When the Agent adds a source by path, also that one file: only `.pdf`, `.txt`, `.md`,
  `.csv`, `.tsv` or `.log`, up to 10 MB, from any folder. The page itself reads only files you choose.
- **What your Agent sees:** what it reads through the one tool, `analysis`, including source text, the picture and
  the link, goes to the model you use, like any other tool result.
- **Keeps:** your analyses, the text of their sources, checkpoints, folders and methods, in `.analysis-workbench` in
  your home folder, until you delete them. Removing the plugin does not remove them. Set
  `ANALYSIS_WORKBENCH_DATA` to use another folder.
- **Deletes:** only you can delete an analysis, on the page. The Agent cannot.

The same in short: [Privacy](./PRIVACY.md).

## Tested

- Windows 11 with Node.js 22: the automated tests.
- Claude Code 2.1.354 (Claude Haiku) and Antigravity CLI 1.6.3: the Agent worked through a made-up question from start
  to finish, with quotes, a method and a conclusion, and gave the link to the page.
- Codex 0.167.0-alpha: the plugin installs, and its skill and tool load and answer. A whole conversation has not been
  tested.
- **Not tested yet:** macOS, Linux, and the Antigravity and Claude desktop apps.

## Development

No build step and nothing to install. Run the tests with `npm test`.

Files that come from BLACKICE say so on their first line, with what was changed. `server/vendor/pdfium` is
[@hyzyla/pdfium](https://github.com/hyzyla/pdfium) 3.0.0. Its `pdfium.wasm` is stored compressed with gzip; unpacked,
it matches the hash in `provenance.json`.

Questions and problems: [open an issue](https://github.com/MoonlightClarity/analysis-workbench/issues).

## Credits and license

[Apache-2.0](./LICENSE). Made from [BLACKICE](https://github.com/MoonlightClarity/BLACKICE) and
[Catalyst](https://github.com/MoonlightClarity/Catalyst). Includes
[PDFium](https://pdfium.googlesource.com/pdfium/) and the Oxanium typeface. See [NOTICE](./NOTICE).
