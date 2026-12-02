// Nonogram solver for make.fun nonogram-solver-01-run-20261202.
// Written from scratch: exact DP line solving (forward/backward feasibility),
// constraint propagation to a fixed point, single-cell probing (full probing
// at the root, with per-cell stamps so a cell is only re-probed when its row
// or column changed), and deterministic depth-first search branching on
// whole-line placements. Propagation is seeded with the lines a change can
// affect, so a probe re-solves only a few lines instead of the whole grid.
// All budgets are work counts, never the wall clock, so two runs produce
// byte-identical output.
//
// Input:  /input/<id>/puzzle.txt  ("<width> <height>", then one clue line per
//         row, then one per column; an empty clue is "0").
// Output: /output/<id>/solution.txt, one line per row of '#' / '.'.
//
// Node 22 runs this .ts file directly (plain JavaScript, no type syntax).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;

// ---------------------------------------------------------------------------
// Scratch buffers, sized for the largest lines the competition draws
// (70 cells a side; blocks at most ~35). Reused by every line solve so the
// hot path allocates nothing.
// ---------------------------------------------------------------------------
const MAXN = 128;
const MAXK = 64;
const S = {
  filledPref: new Int32Array(MAXN + 1),
  fillablePref: new Int32Array(MAXN + 1),
  fwd: new Uint8Array((MAXK + 1) * (MAXN + 1)),
  suf: new Uint8Array((MAXK + 1) * (MAXN + 1)),
  memo: new Int32Array((MAXK + 1) * (MAXN + 1)),
  changed: new Int32Array(MAXN),
  buf: new Int8Array(MAXN),
  lineBuf: new Int8Array(MAXN),
};

// ---------------------------------------------------------------------------
// Exact line solver.
// states: Int8Array(n) of UNKNOWN/FILLED/EMPTY. clue: number[] of block lengths.
// Writes every cell forced by the clue into `states` (in place).
// Returns -1 = contradiction, 0 = no change, 1 = changed (and fills
// S.changed with the changed positions, count in S.changedCount).
// A cell is forced when it has the same value in every placement of the clue
// consistent with the current states; placement feasibility comes from
// forward/backward dynamic programming in O(n * k).
// ---------------------------------------------------------------------------
function lineSolve(states, clue) {
  const n = states.length;
  const k = clue.length;
  const W = n + 1;
  const { filledPref, fillablePref, fwd, suf } = S;
  for (let i = 0; i < n; i++) {
    const s = states[i];
    filledPref[i + 1] = filledPref[i] + (s === FILLED ? 1 : 0);
    fillablePref[i + 1] = fillablePref[i] + (s !== EMPTY ? 1 : 0);
  }
  const canFillRange = (a, b) => fillablePref[b] - fillablePref[a] === b - a;

  // fwd[j*W+i]: first j blocks fit in first i cells.
  for (let i = 0; i <= n; i++) fwd[i] = filledPref[i] === 0 ? 1 : 0;
  for (let j = 1; j <= k; j++) fwd[j * W] = 0; // no block fits in zero cells
  for (let j = 1; j <= k; j++) {
    const b = clue[j - 1];
    const row = j * W;
    const prev = (j - 1) * W;
    for (let i = 1; i <= n; i++) {
      let ok = 0;
      if (states[i - 1] !== FILLED && fwd[row + i - 1]) ok = 1;
      if (!ok && i >= b && canFillRange(i - b, i) && (i - b === 0 || states[i - b - 1] !== FILLED) && fwd[prev + (i - b === 0 ? 0 : i - b - 1)]) ok = 1;
      fwd[row + i] = ok;
    }
  }
  // suf[j*W+i]: blocks j..k-1 fit in cells [i, n).
  for (let i = 0; i <= n; i++) suf[k * W + i] = filledPref[n] - filledPref[i] === 0 ? 1 : 0;
  for (let j = 0; j < k; j++) suf[j * W + n] = 0; // blocks remain, no cells left
  for (let j = k - 1; j >= 0; j--) {
    const b = clue[j];
    const row = j * W;
    const next = (j + 1) * W;
    for (let i = n - 1; i >= 0; i--) {
      let ok = 0;
      if (states[i] !== FILLED && suf[row + i + 1]) ok = 1;
      if (!ok && i + b <= n && canFillRange(i, i + b) && (i + b === n || states[i + b] !== FILLED) && suf[next + (i + b === n ? n : i + b + 1)]) ok = 1;
      suf[row + i] = ok;
    }
  }
  if (!fwd[k * W + n]) return -1;

  let changed = 0;
  for (let p = 0; p < n; p++) {
    if (states[p] !== UNKNOWN) continue;
    // Can cell p be empty? Some j blocks before it, the rest after it.
    let canEmpty = false;
    for (let j = 0; j <= k; j++) {
      if (fwd[j * W + p] && suf[j * W + p + 1]) { canEmpty = true; break; }
    }
    // Can cell p be filled? Some block j covers p, with a gap cell on each
    // side (the prefix must end before the gap cell, the suffix after it).
    let canFill = false;
    for (let j = 0; j < k && !canFill; j++) {
      const b = clue[j];
      const sMin = Math.max(0, p - b + 1);
      const sMax = Math.min(p, n - b);
      for (let s = sMin; s <= sMax; s++) {
        if (!canFillRange(s, s + b)) continue;
        if (s > 0 && states[s - 1] === FILLED) continue;
        if (s + b < n && states[s + b] === FILLED) continue;
        if (!fwd[j * W + (s === 0 ? 0 : s - 1)]) continue;
        if (!suf[(j + 1) * W + (s + b === n ? n : s + b + 1)]) continue;
        canFill = true;
        break;
      }
    }
    if (!canFill && !canEmpty) return -1;
    if (canFill && !canEmpty) { states[p] = FILLED; S.changed[changed++] = p; }
    else if (!canFill && canEmpty) { states[p] = EMPTY; S.changed[changed++] = p; }
  }
  S.changedCount = changed;
  return changed ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Puzzle state and propagation.
// ---------------------------------------------------------------------------
class Puzzle {
  constructor(width, height, rowClues, colClues) {
    this.w = width;
    this.h = height;
    this.rowClues = rowClues;
    this.colClues = colClues;
    this.grid = new Int8Array(width * height); // UNKNOWN
    this.unknown = width * height;
    // Line versions, bumped when a line changes: probing stamps record the
    // versions a cell was last probed at, so it is only re-probed when its
    // row or column changed since.
    this.rowVer = new Int32Array(height);
    this.colVer = new Int32Array(width);
    this.cellRowVer = new Int32Array(width * height).fill(-1);
    this.cellColVer = new Int32Array(width * height).fill(-1);
  }
  clone() {
    const p = new Puzzle(this.w, this.h, this.rowClues, this.colClues);
    p.grid.set(this.grid);
    p.unknown = this.unknown;
    p.rowVer.set(this.rowVer);
    p.colVer.set(this.colVer);
    p.cellRowVer.set(this.cellRowVer);
    p.cellColVer.set(this.cellColVer);
    return p;
  }
  get(x, y) { return this.grid[y * this.w + x]; }
  set(x, y, v) {
    const i = y * this.w + x;
    if (this.grid[i] === UNKNOWN && v !== UNKNOWN) this.unknown--;
    this.grid[i] = v;
  }
  unknownCount() {
    let c = 0;
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i] === UNKNOWN) c++;
    return c;
  }
}

// Solve one line (row y or column x) in place.
// Returns -1 contradiction, 0 no change, 1 changed (changed positions in
// S.changed, count in S.changedCount).
function solveLine(p, isRow, idx) {
  const n = isRow ? p.w : p.h;
  const clue = isRow ? p.rowClues[idx] : p.colClues[idx];
  const buf = S.buf;
  for (let i = 0; i < n; i++) buf[i] = isRow ? p.grid[idx * p.w + i] : p.grid[i * p.w + idx];
  const sub = buf.subarray(0, n);
  const r = lineSolve(sub, clue);
  if (r === -1) return -1;
  if (r === 0) return 0;
  const changed = S.changed;
  const count = S.changedCount;
  for (let t = 0; t < count; t++) {
    const i = changed[t];
    if (isRow) p.grid[idx * p.w + i] = sub[i];
    else p.grid[i * p.w + idx] = sub[i];
  }
  return 1;
}

// Propagate to a fixed point, starting from `seeds` (array of [isRow, idx])
// or from every line when seeds is null.
// Returns -1 = contradiction, 0 = stuck, 1 = solved.
function propagate(p, seeds) {
  const rowQ = new Uint8Array(p.h);
  const colQ = new Uint8Array(p.w);
  const rowStack = new Int32Array(p.h);
  const colStack = new Int32Array(p.w);
  let rTop = 0, cTop = 0;
  const enqueueRow = (y) => { if (!rowQ[y]) { rowQ[y] = 1; rowStack[rTop++] = y; } };
  const enqueueCol = (x) => { if (!colQ[x]) { colQ[x] = 1; colStack[cTop++] = x; } };
  if (seeds) {
    for (const [isRow, idx] of seeds) {
      if (isRow) enqueueRow(idx);
      else enqueueCol(idx);
    }
  } else {
    for (let y = 0; y < p.h; y++) enqueueRow(y);
    for (let x = 0; x < p.w; x++) enqueueCol(x);
  }
  while (rTop || cTop) {
    while (rTop) {
      const y = rowStack[--rTop];
      rowQ[y] = 0;
      const r = solveLine(p, true, y);
      if (r === -1) return -1;
      if (r === 1) {
        p.rowVer[y]++;
        p.unknown -= S.changedCount;
        const count = S.changedCount;
        for (let t = 0; t < count; t++) enqueueCol(S.changed[t]);
      }
    }
    while (cTop) {
      const x = colStack[--cTop];
      colQ[x] = 0;
      const r = solveLine(p, false, x);
      if (r === -1) return -1;
      if (r === 1) {
        p.colVer[x]++;
        p.unknown -= S.changedCount;
        const count = S.changedCount;
        for (let t = 0; t < count; t++) enqueueRow(S.changed[t]);
      }
    }
  }
  return p.unknown === 0 ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Line placement counting / enumeration (for branching).
// ---------------------------------------------------------------------------
function countPlacements(states, clue, cap) {
  const n = states.length;
  const k = clue.length;
  const W = n + 1;
  const memo = S.memo;
  memo.fill(-1, 0, (k + 1) * W);
  const filledPref = S.filledPref;
  for (let i = 0; i < n; i++) filledPref[i + 1] = filledPref[i] + (states[i] === FILLED ? 1 : 0);
  const noFilled = (a, b) => filledPref[b] - filledPref[a] === 0;
  const count = (j, pos) => {
    if (j === k) return pos >= n || noFilled(pos, n) ? 1 : 0;
    const key = j * W + pos;
    const hit = memo[key];
    if (hit !== -1) return hit;
    const b = clue[j];
    let total = 0;
    for (let s = pos; s + b <= n; s++) {
      if (!noFilled(pos, s)) break;
      if (s > 0 && states[s - 1] === FILLED) continue;
      let ok = true;
      for (let i = s; i < s + b; i++) if (states[i] === EMPTY) { ok = false; break; }
      if (!ok) continue;
      if (s + b < n && states[s + b] === FILLED) continue;
      total += count(j + 1, s + b + 1);
      if (total > cap) { total = cap + 1; break; }
    }
    memo[key] = total;
    return total;
  };
  return count(0, 0);
}

// Enumerate the consistent placements of one line (as full line states),
// up to `cap` placements, aborting after `stepBudget` recursion steps.
function linePlacements(states, clue, cap, stepBudget) {
  const n = states.length;
  const k = clue.length;
  const minLen = new Int32Array(k + 1);
  for (let j = k - 1; j >= 0; j--) minLen[j] = minLen[j + 1] + clue[j] + 1;
  const placements = [];
  const cur = new Int8Array(n).fill(-1); // block id covering cell, -1 = gap
  const filledPref = S.filledPref;
  for (let i = 0; i < n; i++) filledPref[i + 1] = filledPref[i] + (states[i] === FILLED ? 1 : 0);
  const noFilled = (a, b) => filledPref[b] - filledPref[a] === 0;
  let steps = 0;
  let aborted = false;
  const place = (j, pos) => {
    if (aborted || placements.length >= cap) return;
    if (++steps > stepBudget) { aborted = true; return; }
    if (j === k) {
      if (pos < n && !noFilled(pos, n)) return;
      const line = new Int8Array(n);
      for (let i = 0; i < n; i++) line[i] = cur[i] >= 0 ? FILLED : EMPTY;
      placements.push(line);
      return;
    }
    const b = clue[j];
    const last = n - (minLen[j] - 1);
    for (let s = pos; s + b <= n && s <= last; s++) {
      if (!noFilled(pos, s)) break;
      if (s > 0 && states[s - 1] === FILLED) continue;
      let ok = true;
      for (let i = s; i < s + b; i++) if (states[i] === EMPTY) { ok = false; break; }
      if (!ok) continue;
      if (s + b < n && states[s + b] === FILLED) continue;
      for (let i = s; i < s + b; i++) cur[i] = j;
      place(j + 1, s + b + 1);
      for (let i = s; i < s + b; i++) cur[i] = -1;
      if (aborted || placements.length >= cap) return;
    }
  };
  place(0, 0);
  return { placements, complete: !aborted };
}

// ---------------------------------------------------------------------------
// Search: probing + DFS. All budgets are work counts, never wall-clock time.
// ---------------------------------------------------------------------------
let nodes = 0; // DFS nodes visited (per puzzle)
let probes = 0; // probe attempts (per puzzle)

function solvePuzzle(p, budget) {
  return dfs(p, budget, 0, null);
}

// Try both values of one unknown cell with propagation; if exactly one value
// contradicts, force the other. Returns -1 contradiction, 0 ok, 1 solved.
function probeCell(p, x, y) {
  for (const v of [FILLED, EMPTY]) {
    const trial = p.clone();
    trial.set(x, y, v);
    const r = propagate(trial, [[true, y], [false, x]]);
    if (r === -1) {
      p.set(x, y, v === FILLED ? EMPTY : FILLED);
      return propagate(p, [[true, y], [false, x]]);
    }
    if (r === 1) {
      p.grid.set(trial.grid);
      p.unknown = trial.unknown;
      p.rowVer.set(trial.rowVer);
      p.colVer.set(trial.colVer);
      return 1;
    }
  }
  return 0;
}

// The lines with the fewest unknown cells (> 0), up to 5 of them, each as
// { isRow, idx, count }. The first entry is the most constrained line.
function constrainedLines(p, limit) {
  const cands = [];
  const consider = (isRow, idx, count) => {
    if (count === 0) return;
    let at = cands.length;
    while (at > 0 && cands[at - 1].count > count) at--;
    if (at < limit) {
      cands.length = Math.min(cands.length + 1, limit);
      for (let t = cands.length - 1; t > at; t--) cands[t] = cands[t - 1];
      cands[at] = { isRow, idx, count };
    }
  };
  const g = p.grid;
  const w = p.w, h = p.h;
  for (let y = 0; y < h; y++) {
    let c = 0;
    const base = y * w;
    for (let x = 0; x < w; x++) if (g[base + x] === UNKNOWN) c++;
    consider(true, y, c);
  }
  for (let x = 0; x < w; x++) {
    let c = 0;
    for (let y = 0; y < h; y++) if (g[y * w + x] === UNKNOWN) c++;
    consider(false, x, c);
  }
  return cands;
}

function lineStates(p, isRow, idx) {
  const n = isRow ? p.w : p.h;
  const states = S.lineBuf.subarray(0, n);
  const g = p.grid;
  if (isRow) {
    const base = idx * p.w;
    for (let i = 0; i < n; i++) states[i] = g[base + i];
  } else {
    for (let i = 0; i < n; i++) states[i] = g[i * p.w + idx];
  }
  return states;
}

function dfs(p, budget, depth, seeds) {
  nodes++;
  if (nodes > budget.nodes) return null;
  let r = propagate(p, seeds);
  if (r === -1) return null;
  if (r === 1) return p;
  // Probing: force cells whose one value contradicts under propagation.
  // At the root, probe every unknown cell (row-major order) until a full
  // scan forces nothing; a cell is only re-probed when its row or column
  // changed since its last probe. Deeper, probe only the most constrained
  // line's cells.
  if (depth === 0) {
    for (let round = 0; round < 8; round++) {
      if (probes > budget.probes) break;
      let forced = false;
      for (let y = 0; y < p.h && probes <= budget.probes; y++) {
        for (let x = 0; x < p.w && probes <= budget.probes; x++) {
          const i = y * p.w + x;
          if (p.grid[i] !== UNKNOWN) continue;
          if (p.cellRowVer[i] === p.rowVer[y] && p.cellColVer[i] === p.colVer[x]) continue;
          p.cellRowVer[i] = p.rowVer[y];
          p.cellColVer[i] = p.colVer[x];
          probes++;
          const pr = probeCell(p, x, y);
          if (pr === -1) return null;
          if (pr === 1) return p;
          if (p.grid[i] !== UNKNOWN) forced = true;
        }
      }
      if (!forced) break;
      r = propagate(p, null);
      if (r === -1) return null;
      if (r === 1) return p;
    }
  } else if (depth <= 2) {
    for (let round = 0; round < 2; round++) {
      if (probes > budget.probes) break;
      const cands = constrainedLines(p, 1);
      if (!cands.length) return p;
      const best = cands[0];
      const cells = [];
      if (best.isRow) {
        const base = best.idx * p.w;
        for (let x = 0; x < p.w; x++) if (p.grid[base + x] === UNKNOWN) cells.push([x, best.idx]);
      } else {
        for (let y = 0; y < p.h; y++) if (p.grid[y * p.w + best.idx] === UNKNOWN) cells.push([best.idx, y]);
      }
      let forced = false;
      for (const [x, y] of cells) {
        if (p.get(x, y) !== UNKNOWN) continue;
        probes++;
        if (probes > budget.probes) break;
        const pr = probeCell(p, x, y);
        if (pr === -1) return null;
        if (pr === 1) return p;
        if (p.get(x, y) !== UNKNOWN) { forced = true; break; }
      }
      if (!forced) break;
      r = propagate(p, null);
      if (r === -1) return null;
      if (r === 1) return p;
    }
  }
  // Branch: among the most constrained lines, pick the one with the fewest
  // consistent placements; branch on its placements when there are few.
  const cands = constrainedLines(p, 5);
  if (!cands.length) return p;
  let branch = null; // { isRow, idx, placements }
  for (const c of cands) {
    const clue = c.isRow ? p.rowClues[c.idx] : p.colClues[c.idx];
    const states = lineStates(p, c.isRow, c.idx);
    const cnt = countPlacements(states, clue, 8);
    if (cnt >= 2 && cnt <= 8) {
      const { placements, complete } = linePlacements(states, clue, 8, 100000);
      if (complete && placements.length >= 2 && placements.length <= 8) {
        branch = { isRow: c.isRow, idx: c.idx, placements };
        break;
      }
    }
  }
  if (branch) {
    if (depth > 4000) return null;
    const n = branch.isRow ? p.w : p.h;
    // Seeds for the child: the lines perpendicular to the set line.
    const seeds = [];
    if (branch.isRow) for (let x = 0; x < p.w; x++) seeds.push([false, x]);
    else for (let y = 0; y < p.h; y++) seeds.push([true, y]);
    for (const pl of branch.placements) {
      const trial = p.clone();
      for (let i = 0; i < n; i++) {
        if (branch.isRow) trial.set(i, branch.idx, pl[i]);
        else trial.set(branch.idx, i, pl[i]);
      }
      const sol = dfs(trial, budget, depth + 1, seeds);
      if (sol) return sol;
      if (nodes > budget.nodes) return null;
    }
    return null;
  }
  // Fallback: single-cell branch on the first unknown cell of the most
  // constrained line.
  const best = cands[0];
  let bx = -1, by = -1;
  if (best.isRow) {
    const base = best.idx * p.w;
    for (let x = 0; x < p.w; x++) if (p.grid[base + x] === UNKNOWN) { bx = x; by = best.idx; break; }
  } else {
    for (let y = 0; y < p.h; y++) if (p.grid[y * p.w + best.idx] === UNKNOWN) { bx = best.idx; by = y; break; }
  }
  if (bx < 0) return p;
  if (depth > 4000) return null;
  for (const v of [FILLED, EMPTY]) {
    const trial = p.clone();
    trial.set(bx, by, v);
    const sol = dfs(trial, budget, depth + 1, [[true, by], [false, bx]]);
    if (sol) return sol;
    if (nodes > budget.nodes) return null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// I/O: parse puzzle.txt, write solution.txt.
// ---------------------------------------------------------------------------
function parsePuzzle(text) {
  const lines = text.split('\n');
  const [w, h] = lines[0].trim().split(/\s+/).map(Number);
  const parseClue = (s) => {
    const t = (s ?? '').trim();
    if (t === '' || t === '0') return [];
    return t.split(/\s+/).map(Number);
  };
  const rowClues = [];
  for (let y = 0; y < h; y++) rowClues.push(parseClue(lines[1 + y]));
  const colClues = [];
  for (let x = 0; x < w; x++) colClues.push(parseClue(lines[1 + h + x]));
  return { w, h, rowClues, colClues };
}

function gridText(p) {
  const out = [];
  for (let y = 0; y < p.h; y++) {
    let line = '';
    for (let x = 0; x < p.w; x++) line += p.get(x, y) === FILLED ? '#' : '.';
    out.push(line);
  }
  return out.join('\n') + '\n';
}

function main() {
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(I).sort();
  for (const id of ids) {
    const { w, h, rowClues, colClues } = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
    const p = new Puzzle(w, h, rowClues, colClues);
    const cells = w * h;
    nodes = 0;
    probes = 0;
    // Work budgets scale with puzzle size only (deterministic, no clock).
    const budget = {
      nodes: 1000,
      probes: 15000,
    };
    const solved = solvePuzzle(p, budget);
    const grid = solved ?? p; // unsolved: best partial grid, unknowns as '.'
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), gridText(grid));
  }
}

main();
