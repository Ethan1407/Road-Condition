'use strict';
// Runs the parser on one set and scores it against the hand-made answers. Usage: node src/run.js tune|check|all [--json file]
const fs = require('fs'), o = require('./osm'), anns = require('../data/announcements'), { parse } = require('./parse');
const set = process.argv[2] || 'tune', db = o.load(), { out: truth, warn } = require('./truth-geo')(db), R = require('./resolve')(db);
const TOL = 25;
function grid(lines) { const g = new Map(); for (const l of lines) for (const p of o.sample(l, 8)) { const k = Math.floor(p[0] / 0.0005) + ',' + Math.floor(p[1] / 0.0005); (g.get(k) || g.set(k, []).get(k)).push(p); } return g; }
function covered(lines, g) { let n = 0, h = 0; for (const l of lines) for (const p of o.sample(l, 10)) { n++; const a = Math.floor(p[0] / 0.0005), b = Math.floor(p[1] / 0.0005); f: for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of g.get((a + i) + ',' + (b + j)) || []) if (o.dist(p, q) <= TOL) { h++; break f; } } return n ? h / n : 0; }
const len = L => Math.round(L.reduce((s, l) => s + o.lineLen(l), 0));
const results = [];
for (const a of anns.filter(x => set === 'all' || x.set === set)) {
  const { segs, notes } = parse(a), rz = R.forCity(a.city), got = [];
  for (const s of segs) {
    if (s.type === 'chain') for (const c of rz.chain(s.items)) got.push({ ...c, windows: s.windows, problems: [...c.problems, ...s.problems], estimated: true });
    else { const r = rz.resolve(s); got.push({ name: s.name || `${s.from || ''}${s.to ? '至' + s.to : ''}` || (s.text || '').slice(0, 16), from: s.from, to: s.to, windows: s.windows, ...r, problems: [...r.problems, ...s.problems] }); }
  }
  let superseded; if (a.previousText) { const p = parse({ ...a, text: a.previousText }).segs[0], n = segs[0]; superseded = !!(p && n && p.raw === n.raw && JSON.stringify(p.windows) !== JSON.stringify(n.windows)); }
  // match each answer to the best parsed item, by position order then by overlap
  const used = new Set(), rows = truth[a.id].map(t => {
    const tl = t.lines, tg = tl.length ? grid(tl) : null; let best = null;
    got.forEach((g, i) => {
      if (used.has(i)) return; const key = t.name.replace(/[（(].*$/, '').slice(0, 4);
      let score = (g.name.startsWith(key.slice(0, 3)) || (t.aka && g.name === t.aka) ? 1 : 0), rec = 0, pre = 0;
      if (JSON.stringify(g.windows) === JSON.stringify(t.w)) score += 0.6;
      if (g.lines.length && tg) { rec = covered(tl, grid(g.lines)); pre = covered(g.lines, tg); score += (rec + pre) / 4; }
      if (g.options && tg) for (const op of g.options) { const r = covered(tl, grid(op)), p = covered(op, tg); if (r + p > rec + pre) { rec = r; pre = p; } }
      if (score >= 0.7 && (!best || score > best.score)) best = { i, g, rec, pre, score };
    });
    const time = best ? JSON.stringify(best.g.windows) === JSON.stringify(t.w) : false; if (best) used.add(best.i);
    const st = best?.g.status; let line;
    if (!best) line = 'missed'; else if (st === 'choose') line = t.manual ? 'manual-ok' : best.rec >= 0.9 && best.pre >= 0.9 ? 'choose-ok' : 'manual'; else if (st === 'manual') line = t.manual ? 'manual-ok' : 'manual';
    else if (t.manual || t.poly) line = 'wrong'; else line = best.rec >= 0.9 && best.pre >= 0.9 ? 'ok' : best.rec >= 0.5 || best.pre >= 0.5 ? 'partial' : 'wrong';
    return { name: t.name, truthW: t.w, time, line, rec: best && best.rec, pre: best && best.pre, tLen: len(tl), gLen: best ? len(best.g.lines) : 0, got: best && { name: best.g.name, windows: best.g.windows, status: st, problems: best.g.problems, candidates: best.g.candidates, lines: best.g.lines, options: best.g.options }, truthLines: tl, poly: t.poly, note: t.manual || t.imageOnly };
  });
  results.push({ a, rows, extra: got.filter((_, i) => !used.has(i)), superseded, notes });
}
const n = {}; let T = 0, tm = 0;
for (const r of results) {
  console.log(`\n${r.a.id} [${r.a.set}] ${r.a.title}` + (r.superseded === undefined ? '' : `  改期取代判斷：${r.superseded ? '正確' : '失敗'}`));
  for (const x of r.rows) { T++; tm += x.time; n[x.line] = (n[x.line] || 0) + 1; console.log(`  ${x.time ? '時○' : '時✗'} ${x.line.padEnd(9)} ${x.name}  覆蓋${((x.rec || 0) * 100) | 0}% 準確${((x.pre || 0) * 100) | 0}% 答${x.tLen}m 得${x.gLen}m  ${x.got ? x.got.name + '｜' + x.got.problems.join('；') + (x.got.candidates?.length ? '｜候選：' + x.got.candidates.slice(0, 4).join('、') : '') : ''}` + (x.time || !x.got ? '' : ` 得到時段 ${JSON.stringify(x.got.windows)}`)); }
  for (const e of r.extra) console.log(`  多出：${e.name} [${e.status}] ${len(e.lines)}m ${e.problems.join('；')}`);
}
console.log(`\n${set}: ${T} 段；時段正確 ${tm}；線段`, n);
const j = process.argv.indexOf('--json'); if (j > 0) fs.writeFileSync(process.argv[j + 1], JSON.stringify(results));
