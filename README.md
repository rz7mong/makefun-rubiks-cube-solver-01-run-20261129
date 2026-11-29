# rubiks-cube-solver-01-run-20261129

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261129.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/rz7mong/makefun-rubiks-cube-solver-01-run-20261129/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261129/rz7mong/makefun-rubiks-cube-solver-01-run-20261129/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129)

A Rubik's Cube solver for [make.fun's rubiks-cube-solver-01-run-20261129](https://make.fun/bounty/rubiks-cube-solver-01-run-20261129): one program answers all 10 instances of a set with short solutions in the half-turn metric.

## How it works

Herbert Kociemba's two-phase algorithm, implemented from scratch in plain JavaScript (Node 22, no dependencies, no network):

- **Phase 1** reaches the subgroup `<U, D, R2, F2, L2, B2>` by iterative deepening on the coordinates (corner twist, edge flip, UD-slice), guided by admissible pruning tables built at run time by breadth-first search.
- **Phase 2** solves inside the subgroup, guided by pruning tables over (corner permutation, edge permutation, slice permutation, corner parity).
- **Both sides**: every cube is solved twice — the cube itself and its inverse — and the shorter solution is kept. The two searches explore different trees, so the best of the two is usually a move shorter than either alone.
- **Fixed node budgets, never the clock**: a first solution (the gate guarantee) is searched with a 4M-node cap, then shortened with an 8M-node cap per side. Two runs therefore write byte-identical answers.

## Results

- Practice set (the kit's 10 instances): **score 686,184 / 1,000,000**, all 10 instances answered, all solutions verified by the kit's checker. House baseline (two-phase, first solution) scores 564,967 on the same set.
- 20 random 16–18-move scrambles drawn like the scored set: 20/20 solved, mean 703.5 points per instance.
- Whole-set wall time about 11 s of CPU on this machine (tables ~1 s, search the rest), inside the 60 s budget with room to spare.

## Run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` reads `/input/<id>/cube.txt` for `i001`–`i010` (or `$MAKEFUN_INPUT_DIR`) and writes `/output/<id>/solution.txt` (or `$MAKEFUN_OUTPUT_DIR`), one move string per cube, e.g. `R U' F2 D`.

## Files

| file | what it is |
| --- | --- |
| `main.ts` | driver: reads the set, solves both sides of every cube, writes the answers |
| `cube.mjs` | cubie model (corner/edge permutation and orientation), facelet parsing, moves |
| `tables.mjs` | Kociemba coordinates, move tables, pruning tables (built at run time) |
| `search.mjs` | the two-phase iterative-deepening search |
| `package.json` | `{"type": "module"}` so Node loads the sources as ES modules |

## License

MIT. See [LICENSE](LICENSE).
