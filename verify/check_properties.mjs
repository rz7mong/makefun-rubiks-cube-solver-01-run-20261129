// Property checker for the Rubik's Cube solver entry.
// Verifies the ledger properties by running the REAL solver code (main.ts, cube.mjs,
// tables.mjs, search.mjs) and the kit checker — not by re-implementing the logic.
// Run from the repo root:  node verify/check_properties.mjs
// Exit 0 when every property holds; exit 1 with a FAIL line naming the property.
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Cube, parseMoves } from '../cube.mjs';
import { buildTables } from '../tables.mjs';
import { solve } from '../search.mjs';
import { points } from '../../rubiks-cube-solver-01-run-20261129-kit/program/scorer/checker/check.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = dirname(HERE);
const KIT = join(REPO, '..', 'rubiks-cube-solver-01-run-20261129-kit');
const MANIFEST = JSON.parse(readFileSync(join(KIT, 'practice/reference/manifest.json'), 'utf8'));
const KEYS = Object.fromEntries(MANIFEST.instances.map((i) => [i.id, i.key]));
const BASELINE = 564967;
const EXPECTED_SCORE = 686184;
const FIRST_NODES = 4000000;
const MAX_LENGTH = 22;

const results = [];
function check(id, ok, detail) {
  results.push({ id, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`);
}

// --- Run main.ts twice on the practice set (determinism + wall time) ---
function runSolver(outDir) {
  const t0 = process.hrtime.bigint();
  const r = spawnSync('node', ['main.ts'], {
    cwd: REPO,
    env: { ...process.env, MAKEFUN_INPUT_DIR: join(REPO, 'practice/input'), MAKEFUN_OUTPUT_DIR: outDir },
    encoding: 'utf8',
  });
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  if (r.status !== 0) throw new Error(`main.ts exit ${r.status}: ${r.stderr}`);
  return ms;
}
const out1 = join(REPO, 'verify/out-check1');
const out2 = join(REPO, 'verify/out-check2');
const ms1 = runSolver(out1);
const ms2 = runSolver(out2);

// P4 determinism: two runs byte-identical.
let detOk = true, detDetail = '';
for (const id of Object.keys(KEYS)) {
  const a = readFileSync(join(out1, id, 'solution.txt'), 'utf8');
  const b = readFileSync(join(out2, id, 'solution.txt'), 'utf8');
  if (a !== b) { detOk = false; detDetail = `${id} differs between runs`; break; }
}
check('deterministic', detOk, detDetail || `two runs byte-identical over all 10 solutions (run1 ${ms1.toFixed(0)} ms, run2 ${ms2.toFixed(0)} ms)`);

// P5 wall-time: local < 60 s and grader-scaled (x2.1) < 60 s.
const scaled = ms1 * 2.1 / 1000;
check('wall-time', ms1 < 60000 && scaled < 60, `local ${(ms1 / 1000).toFixed(1)} s, grader-scaled (x2.1) ${scaled.toFixed(1)} s, both under 60 s`);

// --- Per-solution checks (validity, non-empty, length, score) ---
let allValid = true, allNonEmpty = true, allShort = true, total = 0;
const lens = [];
for (const id of Object.keys(KEYS)) {
  const facelets = readFileSync(join(REPO, 'practice/input', id, 'cube.txt'), 'utf8').trim();
  const solText = readFileSync(join(out1, id, 'solution.txt'), 'utf8');
  // P2 no-empty-solution.
  if (solText.trim() === '') { allNonEmpty = false; console.log(`  empty solution: ${id}`); }
  const moves = parseMoves(solText);
  if (moves === null) { allValid = false; allShort = false; console.log(`  unparsable solution: ${id}`); continue; }
  lens.push(moves.length);
  // P10 solution-length.
  if (moves.length > MAX_LENGTH) { allShort = false; console.log(`  too long: ${id} len ${moves.length}`); }
  // P1 every-solution-valid: independent check — apply the moves, the cube must be solved.
  const cube = Cube.fromFacelets(facelets);
  if (cube === null) { allValid = false; console.log(`  unparsable scramble: ${id}`); continue; }
  cube.apply(moves);
  if (!cube.isSolved()) { allValid = false; console.log(`  not solved after applying: ${id}`); }
  // Kit checker points (also confirms validity from the scorer's side).
  const chk = points({ 'cube.txt': facelets }, KEYS[id], { 'solution.txt': solText });
  if (!chk.valid) { allValid = false; console.log(`  kit checker invalid: ${id}`); }
  total += chk.points;
}
check('every-solution-valid', allValid, 'all 10 solutions solve their cubes (Cube.isSolved + kit checker valid=true)');
check('no-empty-solution', allNonEmpty, 'all 10 solution.txt files are non-empty');
check('solution-length', allShort, `all lengths <= ${MAX_LENGTH} (lens=[${lens.join(',')}])`);

// P9 score-above-baseline: score = 1000 x mean points.
const score = Math.round((total / 10) * 1000);
check('score-above-baseline', score > BASELINE && Math.abs(score - EXPECTED_SCORE) <= 10, `grade-local score ${score} (expected ${EXPECTED_SCORE}), baseline ${BASELINE}, gate cleared`);

// P6 retry-never-triggers: first-solution node cost for every practice cube (both sides) under 4M.
const T = buildTables();
let worstFirst = 0, worstId = '';
for (const id of Object.keys(KEYS)) {
  const facelets = readFileSync(join(REPO, 'practice/input', id, 'cube.txt'), 'utf8').trim();
  const cube = Cube.fromFacelets(facelets);
  for (const side of [cube, cube.inverse()]) {
    const f = solve(T, side, { maxLength: MAX_LENGTH, nodes: FIRST_NODES, first: true });
    if (f.nodes > worstFirst) { worstFirst = f.nodes; worstId = `${id}-${side === cube ? 'C' : 'inv'}`; }
    if (f.moves === null) { worstFirst = Infinity; worstId = `${id} RETRY WOULD TRIGGER`; }
  }
}
check('retry-never-triggers', worstFirst < FIRST_NODES, `worst first-solution ${worstFirst} nodes (${worstId}), cap ${FIRST_NODES}`);

// P7 main-stdlib-only: no network, no clock, no unseeded randomness in the solver.
// (MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR are the documented input/output env vars.)
const solverFiles = ['main.ts', 'cube.mjs', 'tables.mjs', 'search.mjs'];
let stdlibOk = true, stdlibDetail = '';
for (const f of solverFiles) {
  const src = readFileSync(join(REPO, f), 'utf8');
  for (const pat of ['fetch(', 'Date.now', 'Date(', 'new Date', 'Math.random', 'performance.now', 'process.pid', 'process.hrtime', 'crypto', 'require(', 'XMLHttpRequest']) {
    if (src.includes(pat)) { stdlibOk = false; stdlibDetail = `${f} contains ${pat}`; }
  }
  // Imports must be node: stdlib or local relative files only.
  for (const m of src.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
    const mod = m[1];
    if (!mod.startsWith('node:') && !mod.startsWith('./') && !mod.startsWith('../')) {
      stdlibOk = false; stdlibDetail = `${f} imports non-stdlib ${mod}`;
    }
  }
}
check('main-stdlib-only', stdlibOk, stdlibDetail || `solver imports only node:fs/node:path + local .mjs; no fetch, no Date.now, no Math.random`);

// P8 repo-size: <= 1 MiB.
function dirSize(p) {
  let s = 0;
  for (const e of readdirSync(p, { withFileTypes: true })) {
    const fp = join(p, e.name);
    if (e.name === '.git' || e.name === 'node_modules') continue;
    s += e.isDirectory() ? dirSize(fp) : statSync(fp).size;
  }
  return s;
}
const size = dirSize(REPO);
check('repo-size', size <= 1048576, `repo ${size} bytes (<= 1 MiB)`);

// --- Summary ---
const failed = results.filter((r) => !r.ok);
if (failed.length > 0) {
  console.log(`\n${failed.length} FAILED: ${failed.map((r) => r.id).join(', ')}`);
  process.exit(1);
}
console.log(`\nAll ${results.length} properties hold.`);
