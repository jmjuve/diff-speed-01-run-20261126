# Diff two texts faster — 27 November 2026

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/jmjuve/diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/jmjuve/diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for make.fun's own `makefun-diff` 1.0.0: `solve.js` returns
exactly the same patch for every `{ old, new }` pair, about **3.2× faster**
on the practice set (CPU time of `run()`: ~0.60 s vs the house baseline's
~1.94 s for the 4 practice cases).

## How it stays identical

The reference's rule, step for step: lines cut after every `\n` only; common
prefix kept, then common suffix of what is left; between them Myers's greedy
search with the deletion winning every tie, no move past either text's end,
no edge-diagonal pruning, every equal run followed as far as it goes; the
first path to reach both ends is the script. The patch is rendered with
3 lines of context, runs at most 6 kept lines apart sharing a hunk, and `%`
after a line that ends its text with no newline.

## How it gets faster

- Lines are interned once to integer ids, so every comparison in the search
  is an integer comparison, never a string comparison.
- The Myers V arrays are `Int32Array`s (x+1 encoded, 0 = no path, so no
  fill pass), with no object allocation in the hot loop — the reference
  builds a linked path object per diagonal per edit.
- V snapshots are kept per edit distance for an exact backtrack that
  reproduces the reference's script, and the patch is rendered in one pass.

Verified byte-identical to `makefun-diff` 1.0.0 on the whole practice set,
on 16 fresh generator-drawn full-size cases, and on 6,431 fuzz/edge cases
(empty texts, identical texts, bare final lines, `\r` inside lines,
single-line texts, repeated lines, reversed texts).

## Run it

```sh
node main.ts
```

`main.ts` (the house driver, verbatim) reads every case from
`/input/cases.json` and writes the answers to `/output/answers.json`.
