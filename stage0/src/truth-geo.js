'use strict';
// Turns the hand-written answers into lines. Shares only the routing helper with the parser, never its text rules.
const o = require('./osm'), truth = require('../data/truth');
module.exports = function build(db) {
  const out = {}, warn = [];
  for (const [id, segs] of Object.entries(truth)) out[id] = segs.map(s => {
    const lines = []; let ways = [];
    if (s.names) ways = db.ways.filter(w => s.names.some(n => new RegExp(`^(${n})$`).test(w.tags.name || '')));
    if (s.refs) ways = db.ways.filter(w => s.refs.some(r => (w.tags.ref || '').split(';').includes(r)));
    if (s.motorable) ways = db.ways.filter(w => /^(primary|secondary|tertiary|unclassified|residential|service)$/.test(w.tags.highway));
    if (s.whole) lines.push(...ways.map(w => w.line));
    else if (s.pts) {
      const near = ways.filter(w => w.line.some(p => s.pts.some(q => o.dist(p, q) < 12000)));
      const g = o.graph(db, near, s.motorable ? 0 : 60);
      for (let i = 1; i < s.pts.length; i++) {
        const a = o.nearest(db, g, s.pts[i - 1]), b = o.nearest(db, g, s.pts[i]);
        if (Math.max(a.d, b.d) > 80) warn.push(`${id} ${s.name}: snap ${Math.round(a.d)}/${Math.round(b.d)} m`);
        const r = o.route(db, g, a.id, b.id); if (r) lines.push(r); else warn.push(`${id} ${s.name}: no route`);
      }
    }
    if (s.ids) for (const i of s.ids) { const w = db.ways.find(x => x.id === i); if (w) lines.push(w.line); else warn.push(`${id} way ${i} missing`); }
    return { ...s, lines };
  });
  return { out, warn };
};
if (require.main === module) {
  const db = o.load(), { out, warn } = module.exports(db);
  for (const [id, segs] of Object.entries(out)) for (const s of segs) console.log(id, s.name, s.manual ? 'MANUAL' : s.lines.map(l => Math.round(o.lineLen(l))).slice(0, 6).join('+') + ' m' + (s.poly ? ' +poly' : ''));
  console.log(warn.join('\n') || 'no warnings');
}
