// Kociemba two-phase coordinates, move tables and pruning tables.
// Coordinates (all built from the cubie state, see cube.mjs):
//   twist  2187  corner orientation, base-3 of co[0..6]
//   flip   2048  edge orientation, base-2 of eo[0..10]
//   slice   495  which 4 of the 12 edge positions hold the middle-layer edges (FR FL BL BR)
//   FRtoBR 11880  slice * 24 + the order of those 4 edges
//   URFtoDLF 20160  which 6 of the 8 corner positions hold corners URF..DLF, times their order
//   URtoDF 20160  which 6 of the 8 U/D edge positions hold edges UR..DF, times their order
//                 (only meaningful inside the phase-1 subgroup, where those edges stay in U/D spots)
// Pruning tables (admissible distances, built by breadth-first search):
//   sliceTwist, sliceFlip            phase 1: distance to (twist/flip 0 and slice 0)
//   sliceURFtoDLFParity, sliceURtoDFParity  phase 2: distance to solved inside the subgroup
import { BASIC, Cube } from './cube.mjs';

export const N_TWIST = 2187, N_FLIP = 2048, N_FRtoBR = 11880, N_SLICE = 495;
export const N_URFtoDLF = 20160, N_URtoDF = 20160, N_SLICE2 = 24, N_PARITY = 2;

/** Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2 (move numbers). */
export const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
export { IN_MOVES2 };

/** Parity flip of a move: quarter turns flip corner parity, half turns do not. */
export const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];
export function Cnk(n, k) {
  if (n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i > n - k; i--, j++) { s *= i; s /= j; }
  return s;
}

// Scratch arrays for the coordinate encode/decode (single-threaded use only).
const _pos = new Int8Array(12), _ord = new Int8Array(12), _used = new Uint8Array(12);

// Rank of a sorted k-subset of {0..n-1} in colex order.
function combRank(pos, k) {
  let r = 0;
  for (let i = 0; i < k; i++) r += Cnk(pos[i], i + 1);
  return r;
}
function combUnrank(rank, n, k, out) {
  let x = k - 1;
  for (let j = n - 1; j >= 0 && x >= 0; j--) {
    const c = Cnk(j, x + 1);
    if (rank >= c) { out[x] = j; rank -= c; x--; }
  }
}
function permRank(p, n) {
  let r = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    r += c * FACT[n - 1 - i];
  }
  return r;
}
function permUnrank(rank, n, out) {
  _used.fill(0, 0, n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    let q = (rank / f) | 0;
    rank -= q * f;
    // q-th unused value.
    let v = -1;
    for (let t = 0; t < n; t++) if (!_used[t]) { if (q === 0) { v = t; break; } q--; }
    _used[v] = 1;
    out[i] = v;
  }
}

// A subset coordinate tracks a set of cubies (e.g. corners 0..5): which positions hold
// them (combination rank) and in what order (permutation rank). get/set are inverses.
// fromEnd counts positions from the end of the position list, so that a coordinate whose
// cubies sit at the largest positions when solved (FRtoBR: edges 8..11 at spots 8..11)
// still ranks the solved state 0, as the pruning tables require.
function subsetCoord(isCorner, start, end, fromEnd = false) {
  const nPos = isCorner ? 8 : 12;
  const k = end - start + 1;
  const name = isCorner ? 'cp' : 'ep';
  return {
    get(cube) {
      const perm = cube[name];
      let n = 0;
      if (!fromEnd) {
        for (let j = 0; j < nPos; j++) {
          if (perm[j] >= start && perm[j] <= end) { _pos[n] = j; _ord[n] = perm[j] - start; n++; }
        }
      } else {
        // Positions from the end: _pos ascending in the from-end frame, _ord collected
        // in descending-j order and then reversed so the permutation order is ascending-j.
        for (let j = nPos - 1; j >= 0; j--) {
          if (perm[j] >= start && perm[j] <= end) { _pos[n] = (nPos - 1) - j; _ord[n] = perm[j] - start; n++; }
        }
        for (let a = 0, b = n - 1; a < b; a++, b--) { const t = _ord[a]; _ord[a] = _ord[b]; _ord[b] = t; }
      }
      return combRank(_pos, k) * FACT[k] + permRank(_ord, k);
    },
    set(cube, index) {
      const perm = cube[name];
      const b = index % FACT[k], a = (index / FACT[k]) | 0;
      combUnrank(a, nPos, k, _pos);
      permUnrank(b, k, _ord);
      for (let j = 0; j < nPos; j++) perm[j] = -1;
      for (let t = 0; t < k; t++) {
        // _ord[t] is the cubie at the t-th position in ascending-j order; its from-end
        // rank is _pos[k-1-t] (the combination is stored ascending in the from-end frame).
        const j = fromEnd ? (nPos - 1) - _pos[k - 1 - t] : _pos[t];
        perm[j] = start + _ord[t];
      }
      // Remaining positions take the untracked cubies in place.
      let v = 0;
      for (let j = 0; j < nPos; j++) {
        if (perm[j] !== -1) continue;
        while (v >= start && v <= end) v++;
        perm[j] = v++;
      }
      return cube;
    },
  };
}

const twistCoord = {
  get(cube) { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + cube.co[i]; return v; },
  set(cube, twist) {
    let parity = 0;
    for (let i = 6; i >= 0; i--) { const o = twist % 3; twist = (twist / 3) | 0; cube.co[i] = o; parity += o; }
    cube.co[7] = (3 - (parity % 3)) % 3;
    return cube;
  },
};
const flipCoord = {
  get(cube) { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + cube.eo[i]; return v; },
  set(cube, flip) {
    let parity = 0;
    for (let i = 10; i >= 0; i--) { const o = flip % 2; flip = (flip / 2) | 0; cube.eo[i] = o; parity += o; }
    cube.eo[11] = (2 - (parity % 2)) % 2;
    return cube;
  },
};

export const COORD = {
  twist: twistCoord,
  flip: flipCoord,
  FRtoBR: subsetCoord(false, 8, 11, true),
  URFtoDLF: subsetCoord(true, 0, 5),
  URtoDF: subsetCoord(false, 0, 5),
  // The two halves of URtoDF, valid for every cube (not only inside the subgroup):
  // URtoUL tracks edges 0..2, UBtoDF tracks edges 3..5; each is 336 values inside the
  // subgroup, 1320 in general. The merge table combines them into URtoDF.
  URtoUL: subsetCoord(false, 0, 2),
  UBtoDF: subsetCoord(false, 3, 5),
};

export const N_URtoUL = 1320, N_UBtoDF = 1320, N_MERGE = 336;

export function cornerParity(cube) {
  let s = 0;
  for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (cube.cp[j] > cube.cp[i]) s++;
  return s % 2;
}

function moveTable(coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) {
        cube.multiply(BASIC[j]);
        table[i * 18 + j * 3 + k] = COORD[coord].get(cube);
      }
      cube.multiply(BASIC[j]);
    }
  }
  return table;
}

export function buildTables() {
  const T = {};
  T.twist = moveTable('twist', N_TWIST);
  T.flip = moveTable('flip', N_FLIP);
  T.FRtoBR = moveTable('FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable('URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable('URtoDF', N_URtoDF);
  T.slice = new Int16Array(N_SLICE * 18);
  for (let s = 0; s < N_SLICE; s++)
    for (let m = 0; m < 18; m++) T.slice[s * 18 + m] = (T.FRtoBR[s * 24 * 18 + m] / 24) | 0;

  const twist = T.twist, flip = T.flip, frtobr = T.FRtoBR, urftodlf = T.URFtoDLF, urtodf = T.URtoDF, slice = T.slice;
  T.URtoUL = moveTable('URtoUL', N_URtoUL);
  T.UBtoDF = moveTable('UBtoDF', N_UBtoDF);
  // Merge table: inside the subgroup, URtoUL (0..335) and UBtoDF (0..335) combine into
  // URtoDF (0..20159). Built by decoding both halves, placing edges 0..2 and 3..5 at
  // their decoded positions (filling the rest with edges 6..11), and reading URtoDF.
  // Overlapping halves name no cube: -1 (the search only ever looks up real pairs).
  T.merge = new Int32Array(N_MERGE * N_MERGE);
  {
    const cube = new Cube();
    const posX = new Int8Array(3), ordX = new Int8Array(3), posY = new Int8Array(3), ordY = new Int8Array(3);
    for (let x = 0; x < N_MERGE; x++) {
      combUnrank((x / 6) | 0, 12, 3, posX);
      permUnrank(x % 6, 3, ordX);
      for (let y = 0; y < N_MERGE; y++) {
        combUnrank((y / 6) | 0, 12, 3, posY);
        permUnrank(y % 6, 3, ordY);
        let overlap = false;
        for (let i = 0; i < 3 && !overlap; i++)
          for (let j = 0; j < 3; j++) if (posX[i] === posY[j]) overlap = true;
        if (overlap) { T.merge[x * N_MERGE + y] = -1; continue; }
        const ep = cube.ep;
        for (let j = 0; j < 12; j++) ep[j] = -1;
        for (let t = 0; t < 3; t++) { ep[posX[t]] = ordX[t]; ep[posY[t]] = 3 + ordY[t]; }
        let v = 6;
        for (let j = 0; j < 12; j++) if (ep[j] === -1) ep[j] = v++;
        cube.eo.fill(0); cube.co.fill(0);
        cube.cp.set([0, 1, 2, 3, 4, 5, 6, 7]);
        T.merge[x * N_MERGE + y] = COORD.URtoDF.get(cube);
      }
    }
  }
  const pm0 = PARITY_MOVE[0], pm1 = PARITY_MOVE[1];

  // Phase 1: index = coord * 495 + slice. Inlined transition, frontier BFS.
  function bfsPhase1(coordMove, out) {
    out.fill(255); out[0] = 0;
    const queue = new Int32Array(out.length);
    let head = 0, tail = 0; queue[tail++] = 0;
    while (head < tail) {
      const i = queue[head++];
      const d = out[i] + 1;
      const sl = i % N_SLICE, cd = (i / N_SLICE) | 0;
      const cBase = cd * 18, sBase = sl * 18;
      for (let m = 0; m < 18; m++) {
        const j = coordMove[cBase + m] * N_SLICE + slice[sBase + m];
        if (out[j] === 255) { out[j] = d; queue[tail++] = j; }
      }
    }
    return out;
  }
  T.sliceTwist = bfsPhase1(twist, new Uint8Array(N_SLICE * N_TWIST));
  T.sliceFlip = bfsPhase1(flip, new Uint8Array(N_SLICE * N_FLIP));

  // Phase 2: index = (coord * 24 + frtobrPerm) * 2 + parity. Inlined transition.
  function bfsPhase2(coordMove, out) {
    out.fill(255); out[0] = 0;
    const queue = new Int32Array(out.length);
    let head = 0, tail = 0; queue[tail++] = 0;
    while (head < tail) {
      const i = queue[head++];
      const d = out[i] + 1;
      const parity = i & 1, tmp = i >> 1, sl = tmp % N_SLICE2, cd = (tmp / N_SLICE2) | 0;
      const cBase = cd * 18, sBase = sl * 18;
      const pm = parity === 0 ? pm0 : pm1;
      for (let q = 0; q < MOVES2.length; q++) {
        const m = MOVES2[q];
        const j = (coordMove[cBase + m] * N_SLICE2 + frtobr[sBase + m]) * 2 + pm[m];
        if (out[j] === 255) { out[j] = d; queue[tail++] = j; }
      }
    }
    return out;
  }
  T.sliceURFtoDLFParity = bfsPhase2(urftodlf, new Uint8Array(N_SLICE2 * N_URFtoDLF * N_PARITY));
  T.sliceURtoDFParity = bfsPhase2(urtodf, new Uint8Array(N_SLICE2 * N_URtoDF * N_PARITY));

  return T;
}
