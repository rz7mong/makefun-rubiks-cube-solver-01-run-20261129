// Kociemba's two-phase search: phase 1 reaches the subgroup <U, D, R2, F2, L2, B2> by
// iterative deepening on (flip, twist, slice); phase 2 solves inside the subgroup.
// The search counts nodes, never the clock, so two runs with the same budget answer
// identically. solve() keeps searching after its first solution for shorter ones until
// the node budget is spent (with `first` it stops at the first one, as the house
// baseline does). A solution is a list of move numbers (face*3 + power).
import { COORD, cornerParity, MOVES2, IN_MOVES2, PARITY_MOVE, N_SLICE, N_SLICE2, N_MERGE } from './tables.mjs';

// After a move of face f (0..5), the faces the next move may use: never the same face
// twice running, and opposite faces only in the order U D, R L, F B. Index 6 = no move yet.
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (let face = 0; face < 6; face++)
    if (last === 6 || (face !== last && face !== last - 3))
      for (let p = 0; p < 3; p++) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) =>
  Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

/**
 * The shortest solution of `cube` found within `maxLength` moves and `nodes` search
 * nodes: {moves, nodes}. moves is null when none fits maxLength. With `first`, the
 * first solution found (the house baseline's behaviour). Deterministic.
 */
export function solve(T, cube, { maxLength = 22, nodes = Infinity, first = false } = {}) {
  const mFlip = T.flip, mTwist = T.twist, mFRtoBR = T.FRtoBR, mURFtoDLF = T.URFtoDLF;
  const mURtoDF = T.URtoDF, mURtoUL = T.URtoUL, mUBtoDF = T.UBtoDF, merge = T.merge, mSlice = T.slice;
  const pSliceFlip = T.sliceFlip, pSliceTwist = T.sliceTwist;
  const pURF = T.sliceURFtoDLFParity, pUR = T.sliceURtoDFParity;

  const flip0 = COORD.flip.get(cube);
  const twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube);
  const slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube);
  const urtoul0 = COORD.URtoUL.get(cube);
  const ubtodf0 = COORD.UBtoDF.get(cube);

  const path = new Int8Array(64);
  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;

  // Phase-2 distance from (urtodf, urftodlf, frtobrPerm, parity): the tighter of the two tables.
  const dist2 = (urtodf, urftodlf, frtobr, parity) => {
    const a = pUR[(urtodf * N_SLICE2 + frtobr) * 2 + parity];
    const b = pURF[(urftodlf * N_SLICE2 + frtobr) * 2 + parity];
    return a > b ? a : b;
  };

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > nodes) { stop = true; return false; }
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1,
        mURtoDF[urtodf * 18 + m], mURFtoDLF[urftodlf * 18 + m], mFRtoBR[frtobr * 18 + m],
        PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  // A phase-1 solution of length d1 is in `path`; try phase 2 inside the moves left.
  function startPhase2(d1) {
    let urftodlf = urftodlf0, frtobr = frtobr0, parity = parity0;
    let urtoul = urtoul0, ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = mURFtoDLF[urftodlf * 18 + m];
      frtobr = mFRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m];
      urtoul = mURtoUL[urtoul * 18 + m];
      ubtodf = mUBtoDF[ubtodf * 18 + m];
    }
    const urtodf = merge[urtoul * N_MERGE + ubtodf];
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        if (first) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > nodes) { stop = true; return; }
    const a = pSliceFlip[N_SLICE * flip + slice];
    const b = pSliceTwist[N_SLICE * twist + slice];
    const d = a > b ? a : b;
    if (togo === 0) {
      // In the subgroup, and the last move is not a phase-2 move (else the same
      // solution would be found again with the move counted in phase 2).
      if (d === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (d > togo) return;
    const next = NEXT1[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      phase1(depth + 1, togo - 1,
        mFlip[flip * 18 + m], mTwist[twist * 18 + m], mSlice[slice * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return { moves: best, nodes: Math.min(spent, nodes) };
}
