'use strict';
// Loads cached OSM extracts and provides small geometry / routing helpers (no dependencies).
const fs = require('fs'), path = require('path');
const C = f => path.join(__dirname, '../cache', f);
const REGIONS = ['core', 'yms', 'linkou', 'daxi', 'fuxing', 'coast', 'coast2'];

const M_LAT = 110950, mLon = lat => 111320 * Math.cos(lat * Math.PI / 180);
const dist = (a, b) => Math.hypot((a[0] - b[0]) * M_LAT, (a[1] - b[1]) * mLon(a[0])); // points are [lat, lon]
const lineLen = l => { let s = 0; for (let i = 1; i < l.length; i++) s += dist(l[i - 1], l[i]); return s; };
function sample(line, step = 10) {
  if (line.length < 2) return line.slice();
  const out = [line[0]];
  for (let i = 1; i < line.length; i++) {
    const n = Math.max(1, Math.ceil(dist(line[i - 1], line[i]) / step));
    for (let k = 1; k <= n; k++) out.push([0, 1].map(j => line[i - 1][j] + (line[i][j] - line[i - 1][j]) * k / n));
  }
  return out;
}
function inRing(p, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    if ((ring[i][0] > p[0]) !== (ring[j][0] > p[0]) &&
      p[1] < (ring[j][1] - ring[i][1]) * (p[0] - ring[i][0]) / (ring[j][0] - ring[i][0]) + ring[i][1]) c = !c;
  return c;
}

function load() {
  const nodes = new Map(), ways = new Map(), milestones = new Map(), points = [];
  for (const r of REGIONS) {
    if (!fs.existsSync(C(r + '.json'))) continue;
    for (const e of JSON.parse(fs.readFileSync(C(r + '.json'), 'utf8')).elements) {
      if (e.type === 'node' && e.lat) {
        nodes.set(e.id, [e.lat, e.lon]);
        if (e.tags?.highway === 'milestone') milestones.set(e.id, { p: [e.lat, e.lon], tags: e.tags });
      }
      if (e.type === 'way' && e.nodes && e.tags?.highway) ways.set(e.id, { id: e.id, nodes: e.nodes, tags: e.tags });
      if (e.tags?.name && !e.tags.highway) { const c = e.center || e; if (c.lat) points.push({ name: e.tags.name, p: [c.lat, c.lon], tags: e.tags }); }
    }
  }
  const parks = [];
  for (const e of JSON.parse(fs.readFileSync(C('parks.json'), 'utf8')).elements) {
    const rings = e.type === 'way' ? [e.geometry] : (e.members || []).filter(m => m.role !== 'inner' && m.geometry).map(m => m.geometry);
    parks.push({ name: e.tags.name, rings: joinRings(rings.map(g => g.map(q => [q.lat, q.lon]))) });
  }
  for (const w of ways.values()) w.line = w.nodes.map(n => nodes.get(n)).filter(Boolean);
  return { nodes, ways: [...ways.values()], milestones: [...milestones.values()], points, parks };
}
function joinRings(parts) { // stitch multipolygon member ways into closed rings
  const same = (a, b) => a[0] === b[0] && a[1] === b[1], out = []; parts = parts.map(p => p.slice());
  while (parts.length) {
    let r = parts.shift(), go = true;
    while (go && !same(r[0], r[r.length - 1])) {
      go = false;
      for (let i = 0; i < parts.length; i++) {
        const q = parts[i], end = r[r.length - 1];
        if (same(q[0], end)) r = r.concat(q.slice(1)); else if (same(q[q.length - 1], end)) r = r.concat(q.slice().reverse().slice(1)); else continue;
        parts.splice(i, 1); go = true; break;
      }
    }
    out.push(r);
  }
  return out;
}

// Undirected graph over a set of ways. bridgeGap joins near-touching ends of same-road pieces.
function graph(db, ways, bridgeGap = 0) {
  const adj = new Map(), add = (a, b, d) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, d]); };
  for (const w of ways) for (let i = 1; i < w.nodes.length; i++) {
    const [a, b] = [w.nodes[i - 1], w.nodes[i]], A = db.nodes.get(a), B = db.nodes.get(b);
    if (!A || !B) continue; const d = dist(A, B); add(a, b, d); add(b, a, d);
  }
  if (bridgeGap) {
    const ids = [...adj.keys()], comp = new Map(); let c = 0;
    for (const s of ids) if (!comp.has(s)) { const st = [s]; comp.set(s, ++c); while (st.length) for (const [n] of adj.get(st.pop())) if (!comp.has(n)) { comp.set(n, c); st.push(n); } }
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (comp.get(ids[i]) !== comp.get(ids[j])) {
      const d = dist(db.nodes.get(ids[i]), db.nodes.get(ids[j])); if (d <= bridgeGap) { add(ids[i], ids[j], d * 3); add(ids[j], ids[i], d * 3); }
    }
  }
  return adj;
}
function nearest(db, adj, p) { let best = null, bd = Infinity; for (const id of adj.keys()) { const d = dist(p, db.nodes.get(id)); if (d < bd) { bd = d; best = id; } } return { id: best, d: bd }; }
function route(db, adj, from, to) {
  const D = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]], done = new Set();
  while (heap.length) {
    let m = 0; for (let i = 1; i < heap.length; i++) if (heap[i][0] < heap[m][0]) m = i;
    const [d, u] = heap[m]; heap[m] = heap[heap.length - 1]; heap.pop();
    if (done.has(u)) continue; done.add(u); if (u === to) break;
    for (const [v, w] of adj.get(u) || []) if (d + w < (D.get(v) ?? Infinity)) { D.set(v, d + w); prev.set(v, u); heap.push([d + w, v]); }
  }
  if (!D.has(to)) return null;
  const ids = [to]; while (ids[0] !== from) ids.unshift(prev.get(ids[0]));
  return ids.map(i => db.nodes.get(i));
}
module.exports = { load, graph, nearest, route, dist, lineLen, sample, inRing };
