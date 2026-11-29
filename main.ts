// Rubik's cube solver for rubiks-cube-solver-01-run-20261129: Kociemba's two-phase
// algorithm (see cube.mjs, tables.mjs, search.mjs), run on every instance of the set.
// For each cube it solves both the cube and its inverse and keeps the shorter solution:
// the two searches explore different trees, so the best of the two is usually a move
// shorter than either alone. The node budget is fixed counts, never the clock, so two
// runs write the same bytes. Local run on the practice set:
//   mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName, invertMoves } from './cube.mjs';
import { buildTables } from './tables.mjs';
import { solve } from './search.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Nodes for the first (gate-guaranteeing) solution of one side; the practice set's
// worst first solution costs about 1.2M, so 4M leaves a wide margin.
const FIRST_NODES = 4000000;
// Nodes spent trying to shorten a first solution, per side.
// 15M is the plateau: 15M, 20M and 25M all give identical solutions (the search
// has found everything Kociemba can find); 20M/25M only burn wall time.
const IMPROVE_NODES = 15000000;
// A first solution is searched to at most 22 moves, as the house baseline does.
const MAX_LENGTH = 22;

const T = buildTables();

for (const id of readdirSync(I).sort()) {
  mkdirSync(join(O, id), { recursive: true });
  let facelets;
  try {
    facelets = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  } catch {
    // One unreadable instance must not abort the other nine: answer it empty.
    writeFileSync(join(O, id, 'solution.txt'), '\n');
    continue;
  }
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) {
    writeFileSync(join(O, id, 'solution.txt'), '\n');
    continue;
  }
  let best = null;
  for (const side of [cube, cube.inverse()]) {
    const first = solve(T, side, { maxLength: MAX_LENGTH, nodes: FIRST_NODES, first: true });
    let cand = first.moves;
    if (cand === null) {
      // Essentially unreachable for 16-18 move scrambles; a longer cap and a longer
      // ceiling still guarantee an answer rather than leaving the instance blank.
      const retry = solve(T, side, { maxLength: 26, nodes: 20000000, first: true });
      cand = retry.moves;
    }
    if (cand !== null) {
      const improved = solve(T, side, { maxLength: cand.length - 1, nodes: IMPROVE_NODES, first: false });
      if (improved.moves !== null && improved.moves.length < cand.length) cand = improved.moves;
    }
    if (cand !== null) {
      if (side !== cube) cand = invertMoves(cand);
      if (best === null || cand.length < best.length) best = cand;
    }
  }
  writeFileSync(join(O, id, 'solution.txt'), (best ?? []).map(moveName).join(' ') + '\n');
}
