# Nonogram Solver — exact DP + propagation + deterministic DFS

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/1556301539-dot/nonogram-solver-20261202/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/1556301539-dot/nonogram-solver-20261202/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01-run-20261202)

A nonogram solver for the make.fun `nonogram-solver-01-run-20261202` bounty. See the bounty: https://make.fun/competitions/nonogram-solver-01-run-20261202

## The solver

Exact line DP with full constraint propagation (GAC) plus deterministic DFS
branching. Budgets are set by puzzle size, never by the clock, so every run
is fully deterministic — the same input always produces the same output.

- **Practice score: 600,000 / 1,000,000** — puzzles i001–i006 solved, i007–i010 unsolved (near-random noise boards where propagation deduces almost nothing).
- **Deterministic:** two runs produce byte-identical outputs.
- **Fast:** about 9 seconds for all 10 practice puzzles, well inside the 60-second limit.
- **Single program:** `main.ts` (Node 22, stdlib only), no dependencies.

## Run it

```sh
node main.ts
```
