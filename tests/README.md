# JiTA tests

These run on every push and pull request (see `.github/workflows/`). A pull request into `main` has to pass
the `checks` job before it can be merged, and `main` only changes through pull requests.

On a pull request the work runs on four machines side by side: one for the static checks and the test files, and
three that each make a third of the breakages. The `checks` job only waits for them and passes when all of them did.

Run them locally from the repo root with Node 24:

```
node tests/ci-static.js --base origin/main   # syntax, LF endings, no em dashes, lint, @version went up, changelog history
node tests/run-checks.js                     # every *-check.js harness, side by side
node tests/run-breakages.js                  # every mutate-*.js suite, side by side (pull requests only in CI)
```

## Lint

`ci-static.js` runs ESLint over `JiTA.user.js` with `tests/eslint.config.js`. It holds only rules that find bugs: a
name defined nowhere, a variable never used, one declared twice, an object key or `case` written twice, code that can
never run, a `typeof` compared with a misspelt type. No style rules.

- ESLint comes through `npx` at the exact version `ci-static.js` names, so nothing has to be installed. The first run
  downloads it.
- Without `npx` or the network the check says `SKIP`. CI sets `JITA_LINT_REQUIRED=1`, so there it fails instead.
- A browser or Tampermonkey name the script starts using goes into the globals list in `tests/eslint.config.js`.
  Anything not in that list counts as a misspelling.
- `mutate-lint.js` writes each kind of mistake into a copy of the script and requires the check to go red.

## The changelog

The changelog is `CHANGELOG.md` at the top of the repo (since v3.52.2). Tampermonkey fetches it together with the
script (`@resource changelog`), and the script reads it with `JiTA.changelog.parse`. Every release needs its own
entry at the top. An entry lists what it added under New features and what it fixed under Fixed issues (either may be
left out); only an entry with New features brings up the What's new pill:

```md
## 3.40.0 (2026-10-10)

### New features

- What a user can now do, in one sentence.

### Fixed issues

- What no longer goes wrong.
```

- One item per line, at most 240 characters.
- A backslash goes before any of `` \ ` * _ [ ] < > # ~ | & `` in an item (and before a `-` or `+` that starts one),
  so GitHub shows the item as JiTA does.
- Every `@resource` line in `JiTA.user.js` (`CHANGELOG.md`, `settings-window.json`) ends in `?v=` and the same
  version, so Tampermonkey fetches each file again. The data tables (`eve-places.json`, `eve-types.json`,
  `eve-messages.json`) are the exception: their `?v=` is the table's own date (its `v`), which the release tool leaves
  alone, so a release that does not change a table does not make every user download it again. `names-check.js` and
  `messages-check.js` hold the two equal.

`release.js` does all of that in one go: it raises `@version`, sets every `?v=` and puts the entry at the top, dated
today, each item escaped. Write the items as JiTA shows them, without backslashes:

```
node tests/release.js patch --fix "What no longer goes wrong."
node tests/release.js minor --feature "What a user can now do." --fix "What no longer goes wrong."
node tests/release.js 3.60.0 --feature "..." --date 2026-12-01 --dry
```

`patch` raises the last digit, `minor` the middle one, `major` the first; a release with a feature raises the middle
one at least. It refuses an item with an en or em dash, one over 240 characters or on two lines, and a changelog that
does not start at the script's version, and then writes neither file. `--dry` only shows what it would write.
`releasetool-check.js` runs it on copies of both files, and `mutate-releasetool.js` breaks its rules one at a time.

Every release is tagged: when a push to `main` raises `@version`, `.github/workflows/tag.yml` puts the tag
`v<version>` on that commit. So `git diff v3.52.0 v3.52.2` shows what changed between two releases.

`changelog-check.js` fails unless the newest entry is the `@version` being released, the `@resource` line asks for
that version, every line of the file is one the parser reads, and every item is escaped. Set `JITA_CHANGELOG` to
check another copy of the file. `ci-static.js` guards the rest of the history: every version main has carried keeps
its entry, and no entry that is already out is dropped or re-dated (fixing its wording is fine). `mutate-releases.js`
breaks that history five ways and requires `ci-static.js` to notice each one.

## Test files (`*-check.js`)

Each one slices a piece of the real code out of `JiTA.user.js`, evals it against small stubs (no browser, no
Jira, no dependencies beyond Node), and prints a `PASS` or `FAIL` line per behaviour. Set `JITA_SRC` to run
one against another copy of the script:

```
JITA_SRC=some/other/JiTA.user.js node tests/trend-check.js
```

To cut a piece out, use `source.js`, which finds it by name rather than by text copied from the script, so an edit
inside the piece (a parameter added, a line reworded) leaves the harness alone:

```js
const S = require('./source');
const src = S.load();                                             // the script, as JITA_SRC names it, with LF line ends
Object.assign(JiTA.ui, eval(S.members(src, 'JiTA.ui', ['render', '_attachReportButton'])));
eval(S.top(src, 'JiTA.profile'));                                 // a whole top-level object
const body = S.fn(src, 'jitaWorkerBody');                         // a function, or one inside it: S.fn(src, 'lgFp', body)
```

It goes by the script's layout: 4 spaces a level, and a closing bracket on a line of its own at the indent its
opening line had. `source-check.js` checks that every object member and function in the script cuts out that way, so
a change the rule would cut wrong fails there first. Older harnesses still cut by text; move one over when you touch it
(`attach`, `panelattach`, `profile` and `excfind` have).

The script logs through `JiTA.log`, `JiTA.warn` and `JiTA.error` (so Copy diagnostics keeps the lines). A harness that
builds its own `JiTA` and runs code that logs gives it those three with `logstub.js`; they pass on to `console`, so a
harness that swaps `console.log` to catch a line still catches it:

```js
global.JiTA = { db: {}, sync: {} };
require('./logstub')(JiTA);
```

## Breakage suites (`mutate-*.js`)

Each one breaks a specific guard in a copy of the script on purpose and requires the harness that owns it to
go red. They catch tests that pass without actually testing anything.

- `every mutation caught` is the only passing result.
- `SURVIVED` / `GREEN` means a harness stayed green through a breakage: the test needs tightening.
- `ANCHOR` means the code a suite breaks has changed or moved. Update the suite in the same change.

`run-breakages.js` runs the suites side by side, one per worker. `JITA_BREAK_WORKERS` sets the number of workers;
the default is one per CPU, at most 8. Each worker runs in a temporary copy of `tests/` because the suites write
their broken copies under fixed names (`mutt.js` and the like). A suite that runs `ci-static.js` or git needs the
real checkout, so those suites run one after another in `tests/` itself, alongside the workers. Such a suite
passes `--only` to `ci-static.js` to run just the check it breaks (for example `--only es5`).

The longest suites are split into shards (`SHARDS` in `run-breakages.js`), each a job of its own: shard k of n runs
with `JITA_BREAK_SHARD=k/n` and makes only the breakages whose index % n is k. A suite passes only if all its shards
do. To run one suite, or one shard of it, by hand, do it from `tests/`: anywhere else every breakage crashes, and a
crashed harness counts as caught.

```
cd tests && JITA_BREAK_SHARD=1/4 node mutate-members.js
```

A breakage only needs its harness to go red, and the first failing check settles that. So in a run of
`run-breakages.js` every harness stops at its first failing check: `failfast.js`, which the runner puts in
`NODE_OPTIONS`, prints that check and a `RED` line and exits. A harness that passes runs to its end, so a breakage it
misses still shows. The suites' `(N failing)` counts then read 1; `JITA_BREAK_FULL=1` runs every harness to its end
for the full counts. A suite run by hand, as above, runs its harnesses to their end too.

CI splits the run over three machines with `JITA_BREAK_PART=k/n`: each makes part k of n of the jobs. Every part deals
the jobs the same way, the costliest first, each to the part with the least so far, so together they make each job
once (`breakparts-check.js` checks that). A suite's file size stands in for its time; `mutate-layout.js`, which starts
a browser for every breakage, weighs 25 times its size. `JITA_BREAK_LIST=1` lists a run's jobs without making them.

To wait for pending promises, a harness should hop through `setImmediate` a few times, not use
`setTimeout(r, 0)`. On Windows a timeout lasts a whole 15 ms timer tick, and a suite pays that for every wait of
every breakage.

A harness whose code has to wait for real timers (a debounce, a poll, a fallback after 8 s) runs on `clock.js`:
`require('./clock').install()` first thing. Its timers and `Date.now` then run on a clock of their own, which moves
only when nothing else is left to run, so every timer still runs in the order it is due, at its own time, in no real
time. The checklist harness waited about 0.8 s per run before, the members harness about 0.3 s.

## Layout checks (`layout-check.js`)

The harnesses draw into fake DOMs, so a column that shifts from row to row passes them all. `layout-check.js` loads
the real script into a headless Chrome, Chromium or Edge, opens the Lead duties Members and Quality control tabs, the
sidebar cards, Settings, the settings.yaml window (its tabs, filter, search, Show raw and Copy clicked) and Player
actions in the igbr.zip viewer (its hover cards, and rows opened at their lines) with fixture data, and measures them.
Two views are the issue page itself, as Jira draws it since December 2026 and as it was (`issuepage-fixture.js`: made-up
pages with the elements JiTA looks for, nested as on the real ones): where the buttons, the dates and the cards go, what
Declutter finds, how Assign to GM and Close find their way. When Jira changes the page again, save the real page (strip
scripts and styles; never commit it, it holds reports and names), bring the fixture in line with it, and fix the script
until both views pass. Two more play Jira's part of the Activity section on that page (`zendeskPage` in the check: the
Apps dropdown, the view shown, Jira's answer for a report's comments) and let the script do the rest by itself: "Zendesk
first" (a bug report put on Zendesk Support once its switch is on, the reader left where they were), "Zendesk comments"
(the comments drawn beside it, and what a comment's HTML may not bring along), "Zendesk room" (how wide each of the two
is, and when they go one above the other), "Zendesk write" (Write a comment or Reply, and back once it is saved) and
"Zendesk given up" (back as well, a moment later, where the comment box is shut with nothing saved).
"Detail view" mounts the list beside the made-up issue, Jira's search and starred filters answered from memory: the key
of a closed issue struck through, the list's edge dragged with real pointer events (wider, held at its limits, the issue
moved over, a double click back to automatic), the bar's one filter button with its list of filters under it, and the
GM tag: the ranking worker's answer played from memory, the tag right after the key of the open reports it names and
not of the closed one, the picture still at the right end of every card.
`gmtag-check.js` runs the rest of the tag without a browser: the weights against the scores they must give for five
made-up vectors, what a report's wording says it asks for, the ranking worker's answer, and an answer that comes late.
"Detail view, read again" makes that list long enough to scroll and changes Jira's answers under it: read again, the card
first on screen stays where it is while cards leave and come above it, cards that show the same stay the elements they
were, the issue being read stays (dimmed) though the query no longer holds it, the open issue shown closed on the page
has its card struck through, and so has an issue closed by an action, before and after a search that still calls it
open.
"Cards, hover card" docks the Triage Assistant at the right of the page and sends its cards the events a pointer would:
the hover card comes a moment after the pointer came to rest (none while it only crosses), stands left of the whole
panel from either column and lets the pointer through to what lies under it; a click on a card pins it (it then takes
the pointer, its bar stays in sight over a long description, its buttons press the card's own), and Esc, a press
elsewhere, the same card or another one let go. `tiprows-check.js` runs the same rules on a made-up page with a clock
of its own, for every list that shows this card.
They wait a set time for each step and then measure, so a breakage that keeps a step from happening costs no timeout.
`browser.js` drives the browser over the DevTools
protocol with Node's own WebSocket (Node 22 or later, no npm package); jQuery comes from the script's `@require`,
checked against its sha256 and kept in the temp folder.

- `JITA_BROWSER` names the browser to use. Otherwise it looks for Chrome, Chromium and Edge where each platform keeps them.
- With no browser it prints `SKIP` and passes, unless `JITA_LAYOUT_REQUIRED=1`. CI sets it, so CI never skips.
- `JITA_LAYOUT_ONLY` runs only the views named (their titles in `VIEWS`, split by `|`); a name that is no view fails the
  run. `JITA_LAYOUT_TIMES=1` says how long each view took.
- `mutate-layout.js` breaks what those layouts rest on, one thing at a time, and requires the check to go red. Each
  breakage names the view it breaks, and only that view runs for it; the control runs the views of the breakages made.
  `run-breakages.js` splits it in 4 shards, each taking whole views (costed in `COST`), so a new view wants its time in
  `COST` and as few seconds of waiting as it can do with: every breakage of it pays them again.

## Adding a test

1. Add `tests/<area>-check.js`. Read the script from
   `process.env.JITA_SRC || require('path').join(__dirname, '..', 'JiTA.user.js')`, print `  PASS  ` or
   `  FAIL  ` per assertion, and exit non-zero on any failure. The runner picks it up by name. If the code under
   test waits on timers, install `clock.js` rather than waiting for real.
2. Optionally add `tests/mutate-<area>.js` that breaks what the new test guards and prints
   `every mutation caught` when every breakage turned it red.
