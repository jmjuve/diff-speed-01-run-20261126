// Faster drop-in for makefun-diff 1.0.0: returns make.fun's own patch of
// input { old, new } exactly as makefun-diff 1.0.0 does, but without its
// per-step path-object allocations.
//
// Same rule, step for step (see the reference header): lines cut after every
// "\n" only; common prefix kept, then common suffix of what is left; between
// them Myers's greedy search, deletion winning every tie, no move past either
// text's end, no edge-diagonal pruning, every equal run followed as far as it
// goes; the first path to reach both ends is the script. Patch rendered with
// 3 lines of context, runs at most 6 kept lines apart sharing a hunk, "%"
// after a line that ends its text with no newline.
//
// Speed comes from: lines interned once to integer ids (compares are int
// compares, never string compares); the Myers V arrays as Int32Arrays with no
// allocation in the hot loop; V snapshots kept per d for an exact backtrack;
// the patch rendered in one pass into an array joined once.

const FORMAT = 'makefun-diff/1';
const CONTEXT = 3;

/** Split a text into lines (each with its "\n", except a last line without one), interning each line to an id. */
function tokenize(text, map, lines, ids) {
  let start = 0;
  for (;;) {
    const i = text.indexOf('\n', start);
    if (i === -1) {
      if (start < text.length) {
        const line = text.slice(start);
        lines.push(line);
        let id = map.get(line);
        if (id === undefined) { id = map.size; map.set(line, id); }
        ids.push(id);
      }
      return;
    }
    const line = text.slice(start, i + 1);
    lines.push(line);
    let id = map.get(line);
    if (id === undefined) { id = map.size; map.set(line, id); }
    ids.push(id);
    start = i + 1;
  }
}

/**
 * The edit script of a[0..n) into b[0..m) (integer line ids), as runs
 * [{ kind: 0 keep, 1 delete, 2 insert, count }] in order, by the reference's
 * Myers rule: deletion wins ties, no move past either end, full snake.
 */
function editRuns(a, b, n, m) {
  // v3 + pointer-stepped indices: the middle diagonals (both candidates
  // always in range) run without per-iteration index arithmetic.
  const vs = [];
  let x = 0;
  while (x < n && x < m && a[x] === b[x]) x++;
  const v0 = new Int32Array(1);
  v0[0] = x + 1;
  vs.push(v0);
  let D = 0;
  let kF = 0;
  if (x === n && x === m) {
    return x === 0 ? [] : [{ kind: 0, count: x }];
  }
  outer: for (let d = 1; d <= n + m; d++) {
    const vd = new Int32Array(2 * d + 1);
    const prev = vs[d - 1];
    // k = -d: deletion impossible (no diagonal k-1), insertion from prev[0].
    {
      const k = -d;
      const insS = prev[0];
      if (insS !== 0 && insS - 1 - (k + 1) < m) {
        let xx = insS - 1;
        let y = xx - k;
        while (xx < n && y < m && a[xx] === b[y]) { xx++; y++; }
        vd[0] = xx + 1;
        if (xx === n && y === m) { D = d; kF = k; vs.push(vd); break outer; }
      }
    }
    // Middle diagonals: both candidates in range; step the indices by 2,
    // two diagonals per iteration.
    let di = 0;
    let ii = 2;
    let vi = 2;
    let k = -d + 2;
    const kend = d - 2;
    for (; k <= kend; k += 4, di += 4, ii += 4, vi += 4) {
      let delS = prev[di];
      let insS = prev[ii];
      let canDel = delS !== 0 && delS - 1 < n;
      let canIns = insS !== 0 && insS - 1 - (k + 1) < m;
      if (canDel || canIns) {
        const delX = delS - 1;
        const insX = insS - 1;
        let xx;
        if (canDel && (!canIns || delX + 1 >= insX)) xx = delX + 1;
        else xx = insX;
        let y = xx - k;
        while (xx < n && y < m && a[xx] === b[y]) { xx++; y++; }
        vd[vi] = xx + 1;
        if (xx === n && y === m) { D = d; kF = k; vs.push(vd); break outer; }
      }
      if (k + 2 > kend) break;
      delS = prev[di + 2];
      insS = prev[ii + 2];
      canDel = delS !== 0 && delS - 1 < n;
      canIns = insS !== 0 && insS - 1 - (k + 3) < m;
      if (canDel || canIns) {
        const delX = delS - 1;
        const insX = insS - 1;
        let xx;
        if (canDel && (!canIns || delX + 1 >= insX)) xx = delX + 1;
        else xx = insX;
        let y = xx - (k + 2);
        while (xx < n && y < m && a[xx] === b[y]) { xx++; y++; }
        vd[vi + 2] = xx + 1;
        if (xx === n && y === m) { D = d; kF = k + 2; vs.push(vd); break outer; }
      }
    }
    // k = d: insertion impossible (no diagonal k+1), deletion from prev[2d-2].
    {
      const k = d;
      const delS = prev[2 * d - 2];
      if (delS !== 0 && delS - 1 < n) {
        let xx = delS;
        let y = xx - k;
        while (xx < n && y < m && a[xx] === b[y]) { xx++; y++; }
        vd[2 * d] = xx + 1;
        if (xx === n && y === m) { D = d; kF = k; vs.push(vd); break outer; }
      }
    }
    vs.push(vd);
  }
  const rev = [];
  let k = kF;
  x = vs[D][kF + D] - 1;
  for (let d = D; d >= 1; d--) {
    const prev = vs[d - 1];
    const delS = k >= 2 - d ? prev[k + d - 2] : 0;
    const insS = k <= d - 2 ? prev[k + d] : 0;
    const canDel = delS !== 0 && delS - 1 < n;
    const canIns = insS !== 0 && insS - 1 - (k + 1) < m;
    const delX = delS - 1;
    const insX = insS - 1;
    let del;
    let px;
    if (canDel && (!canIns || delX + 1 >= insX)) { del = true; px = delX + 1; }
    else { del = false; px = insX; }
    const keeps = x - px;
    if (keeps > 0) rev.push({ kind: 0, count: keeps });
    rev.push({ kind: del ? 1 : 2, count: 1 });
    x = del ? delX : insX;
    k = del ? k - 1 : k + 1;
  }
  if (x > 0) rev.push({ kind: 0, count: x });
  rev.reverse();
  const runs = [];
  for (const r of rev) {
    const last = runs[runs.length - 1];
    if (last !== undefined && last.kind === r.kind) last.count += r.count;
    else runs.push({ kind: r.kind, count: r.count });
  }
  return runs;
}

/** A line as the patch writes it: op, the line, a newline, and "%" on a line of its own when it had none. */
function written(op, line) {
  return line.charCodeAt(line.length - 1) === 10 ? op + line : op + line + '\n%\n';
}

/** makefun-diff 1.0.0's answer for one case's input. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError('makefun-diff: the input is { old, new }, two strings');
  }
  const map = new Map();
  const aLines = [];
  const bLines = [];
  const aIds = [];
  const bIds = [];
  tokenize(input.old, map, aLines, aIds);
  tokenize(input.new, map, bLines, bIds);
  const a = Int32Array.from(aIds);
  const b = Int32Array.from(bIds);
  const n = a.length;
  const m = b.length;

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

  const runs = [];
  if (prefix > 0) runs.push({ kind: 0, count: prefix });
  runs.push(...editRuns(a.subarray(prefix, n - suffix), b.subarray(prefix, m - suffix), n - prefix - suffix, m - prefix - suffix));
  if (suffix > 0) runs.push({ kind: 0, count: suffix });
  // Merge the boundary keeps (prefix/suffix against a middle keep run).
  const merged = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last !== undefined && last.kind === r.kind) last.count += r.count;
    else merged.push({ kind: r.kind, count: r.count });
  }

  // The change runs: each a stretch of deletions and insertions between two kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of merged) {
    if (r.kind === 0) { o += r.count; p += r.count; continue; }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === 1) { c.dels += r.count; o += r.count; deleted += r.count; }
    else { c.ins += r.count; p += r.count; inserted += r.count; }
  }

  // The hunks: change runs at most 2 * CONTEXT kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 2 * CONTEXT) h.push(c);
    else hunks.push([c]);
  }

  const out = [`${FORMAT} old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - CONTEXT);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(CONTEXT, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written('=', aLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written('-', aLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written('+', bLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written('=', aLines[at]));
  }
  return out.join('');
}
