// Checks every level against the physics that ships in index.html.
// Run: node tools/check-levels.js   (levels are checked in parallel, one process each)
// For each level it drops at the hint spot (must win with a margin), and looks at every third cell of the pond
// (the winning share must stay inside sane bounds, so no level is either impossible or won from anywhere).
// All those cells come from one backward run per lily, the same one the game draws its echo with; the forward run at
// the hint spot must agree with it, so the check also proves that the zones shown to the player are true.
// With a movable stone the level must be lost while the stone stays where it starts; with two drops no single drop may win.
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const core = html.split('//CORE>')[1].split('//<CORE')[0];
const levelsSrc = 'const LEVELS=' + html.split('const LEVELS=')[1].split('}];')[0] + '}];';
const enSrc = 'const EN=[' + html.split('const EN=[')[1].split('\n];')[0] + '\n];';
const A = new Function(core + '\n' + levelsSrc + '\n' + enSrc +
  '\nreturn{buildLevel,simReset,simDrop,simTick,canDrop,judge,woke,echoNew,echoTick,echoRead,get MX(){return MX},get U(){return U},set ARR(v){ARR=v},N,STEPS,LEVELS,EN};')();
const { N, STEPS } = A, GRID = 3, OFF = 2, EARLY = 14;
const run = drops => { A.simReset(); for (const [x, y] of drops) A.simDrop(x, y); for (let s = 0; s < STEPS; s++) A.simTick(); return A.woke() ? 0 : Math.min(...A.MX); }; // a woken frog loses the level
const echo = ([x, y], out) => { const e = A.echoNew(x, y); for (let k = 0; k < STEPS; k++) { A.echoTick(e); if (out || k > EARLY) A.echoRead(e, GRID, out && ((i, v) => out(i, v, k)), OFF); } return e.m; };
const spots = () => { const o = []; for (let y = OFF; y < N - 1; y += GRID) for (let x = OFF; x < N - 1; x += GRID) if (A.canDrop(x, y)) o.push(y * N + x); return o; };
const pct = v => (v * 100).toFixed(1) + '%';
// the share of spots that win, the first drop of a two-drop level already lying at its hint spot
const winShare = L => {
  const S = spots(), first = L.drops === 2 ? L.best : null, before = L.lilies.concat(L.quiet || []).map(() => new Float32Array(STEPS));
  if (L.tune) {
    const arr = L.lilies.map(() => new Map());
    L.lilies.forEach((p, k) => echo(p, (i, v, n) => { if (Math.abs(v) >= L.T && !arr[k].has(i)) arr[k].set(i, n + 1); }));
    return S.filter(i => { A.ARR = L.lilies.map((_, k) => arr[k].get(i) || 0); return A.judge().ok; }).length / S.length;
  }
  if (first) { A.simReset(); A.simDrop(...first); for (let n = 0; n < STEPS; n++) { A.simTick(); L.lilies.concat(L.quiet || []).forEach(([x, y], k) => { before[k][n] = A.U[y * N + x]; }); } }
  const M = L.lilies.concat(L.quiet || []).map((p, k) => { if (!first) return echo(p); const m = new Float32Array(N * N); echo(p, (i, v, n) => { if (n > EARLY) m[i] = Math.max(m[i], Math.abs(v + before[k][n])); }); return m; });
  const n = L.lilies.length;
  return S.filter(i => M.slice(0, n).every(m => m[i] >= L.T) && M.slice(n).every(m => m[i] < L.Tq)).length / S.length;
};
const checkLevel = (L, i) => {
  const problems = [], drops = L.drops === 2 ? [L.best, L.best2] : [L.best], solved = L.stone ? [...L.stoneBest, L.stone[2]] : null;
  if (!A.EN[i]) problems.push('no English text');
  A.buildLevel(L, solved);
  if (!drops.every(d => A.canDrop(...d))) problems.push('hint spot is not a legal drop');
  const height = run(drops); let label;
  if (L.tune) { const j = A.judge(); label = 'plays in exact rhythm'; if (!j.ok || j.err > 7) problems.push('hint spot does not play the melody in exact rhythm'); }
  else { label = (height / L.T).toFixed(2) + 'x'; if (height / L.T < 1.1) problems.push('hint spot wins by less than 10%'); }
  if (Math.hypot(L.best[0] - L.hint[0], L.best[1] - L.hint[1]) > L.hint[2]) problems.push('hint spot lies outside the hint circle');
  if (!L.tune && L.drops !== 2) { // does the echo tell the truth?
    const p = L.lilies[0], cx = OFF + Math.round((L.best[0] - OFF) / GRID) * GRID, cy = OFF + Math.round((L.best[1] - OFF) / GRID) * GRID, m = echo(p)[cy * N + cx];
    A.simReset(); A.simDrop(cx, cy); for (let s = 0; s < STEPS; s++) A.simTick();
    if (Math.abs(m / A.MX[0] - 1) > 0.01) problems.push(`the echo says ${m.toFixed(4)}, the drop gives ${A.MX[0].toFixed(4)}`);
  }
  const share = winShare(L), lo = L.drops === 2 ? 0.004 : L.stone ? 0.01 : 0.02, hi = i === 0 ? 0.8 : 0.45;
  if (share < lo || share > hi) problems.push('winning share out of bounds');
  let extra = '';
  if (L.stone) { A.buildLevel(L); const s = winShare(L); extra = ', without moving the stone ' + pct(s); if (s > 0) problems.push('can be won without moving the stone'); }
  if (L.drops === 2) { const s = winShare({ ...L, drops: 1 }); extra = ', one drop ' + pct(s); if (s > 0) problems.push('can be won with one drop'); }
  return { failed: problems.length > 0, line: `${problems.length ? 'FAIL' : 'ok  '} ${i + 1}. ${L.name}: hint ${label}, wins ${pct(share)}${extra}${problems.length ? ' -- ' + problems.join('; ') : ''}` };
};
if (process.argv[2] !== undefined) {
  const i = +process.argv[2];
  process.stdout.write(JSON.stringify(checkLevel(A.LEVELS[i], i)));
} else {
  const { execFile } = require('child_process'), os = require('os');
  const n = A.LEVELS.length, results = new Array(n);
  let next = 0, running = 0, done = 0;
  // CHECK_JOBS limits how many levels run at once, for a machine that is busy with other work.
  const jobs = Math.max(1, +process.env.CHECK_JOBS || os.cpus().length - 1);
  const finish = () => {
    let failed = 0;
    results.forEach(r => { console.log(r.line); if (r.failed) failed++; });
    if (failed) { console.error(failed + ' level(s) failed'); process.exit(1); }
    console.log('all ' + n + ' levels pass');
  };
  const pump = () => {
    while (running < jobs && next < n) {
      const i = next++; running++;
      execFile(process.execPath, [__filename, String(i)], { maxBuffer: 1e7 }, (err, out) => {
        results[i] = err ? { failed: true, line: `FAIL ${i + 1}. could not run: ${err.message}` } : JSON.parse(out);
        running--; done++;
        if (done === n) finish(); else pump();
      });
    }
  };
  pump();
}
