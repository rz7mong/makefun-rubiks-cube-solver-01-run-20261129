// Random-scramble verification for the Rubik's Cube solver.
// Draws N scrambles exactly like the scored set (16-18 random face-turn moves, no
// cancelling neighbours) with a SEEDED RNG (mulberry32, seed 20261129), so the same
// scrambles are drawn on every run. Solves each with the same two-phase search the
// entry uses (both the cube and its inverse, 4M-node first solution, 8M-node
// improvement) and scores it with the kit's checker. Run from the repo root:
//   node verify/test_random.mjs [N]
// The kit checker is the only external import (the kit lives next to the repo in the
// work dir); the solver modules under test are the repo's own.
import { Cube, moveName, invertMoves } from '../cube.mjs';
import { buildTables } from '../tables.mjs';
import { solve } from '../search.mjs';
import { points } from '../../rubiks-cube-solver-01-run-20261129-kit/program/scorer/checker/check.mjs';
const T = buildTables();
// Seeded RNG (mulberry32).
let seed = 20261129;
const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const N = parseInt(process.argv[2] || '20', 10);
let total = 0, worstFirst = 0, worstFirstId = '', solved = 0, totalNodes = 0;
const lens = [];
for (let k = 0; k < N; k++) {
  const L = 16 + ((rnd() * 3) | 0);
  const moves = [];
  let last = -1;
  while (moves.length < L) {
    const m = (rnd() * 18) | 0;
    const face = (m / 3) | 0;
    if (last !== -1 && (face === last || face === last - 3)) continue;
    moves.push(m); last = face;
  }
  const cube = new Cube().apply(moves);
  const facelets = cube.toFacelets();
  const par = L - 2;
  let best = null, firstNodes = 0;
  for (const side of [cube, cube.inverse()]) {
    const f = solve(T, side, { maxLength: 22, nodes: 4000000, first: true });
    firstNodes += f.nodes;
    if (f.nodes > worstFirst) { worstFirst = f.nodes; worstFirstId = `cube${k + 1}-${side === cube ? 'C' : 'inv'}`; }
    let cand = f.moves;
    if (cand === null) { const retry = solve(T, side, { maxLength: 26, nodes: 20000000, first: true }); cand = retry.moves; }
    if (cand !== null) {
      const improved = solve(T, side, { maxLength: cand.length - 1, nodes: 8000000, first: false });
      if (improved.moves !== null && improved.moves.length < cand.length) cand = improved.moves;
    }
    if (cand !== null) {
      if (side !== cube) cand = invertMoves(cand);
      if (best === null || cand.length < best.length) best = cand;
    }
  }
  totalNodes += firstNodes;
  const len = best ? best.length : -1;
  lens.push(len);
  const solText = best ? best.map(moveName).join(' ') + '\n' : '\n';
  const chk = points({ 'cube.txt': facelets }, { L, par }, { 'solution.txt': solText });
  if (chk.valid && chk.points > 0) solved++;
  else console.log(`  !! cube${k + 1} L=${L} len=${len} valid=${chk.valid} pts=${chk.points} ${chk.detail}`);
  total += chk.points;
  console.log(`cube${k + 1} L=${L} par=${par} len=${len} pts=${chk.points.toFixed(1)} firstNodes=${firstNodes}`);
}
console.log(`RANDOM n=${N} solved=${solved}/${N} score=${Math.round(total * 100 / N * 10)} (mean pts ${(total / N).toFixed(1)}) lens=[${lens.join(',')}] worstFirstNodes=${worstFirst} (${worstFirstId})`);
