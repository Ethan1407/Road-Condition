'use strict';
// Place mentions -> map lines. When something cannot be found it returns status "manual"; it never draws a straight line.
const fs = require('fs'), path = require('path'), o = require('./osm');
const CN = '零一二三四五六七八九十';
const nn = s => s.replace(/臺/g, '台').replace(/(\d+)段/g, (_, d) => (+d <= 10 ? CN[+d] : d) + '段').replace(/\s/g, '');
const ALIAS = { '景福門圓環': '東門圓環' }; // 地標對照表的雛形
const TILES = { 臺北: ['core', 'yms'], 新北: ['core', 'yms', 'linkou'], 桃園: ['daxi', 'fuxing', 'coast'] };
const BOX = { core: [25, 121.44, 25.11, 121.63], daxi: [24.84, 121.2, 24.96, 121.32], fuxing: [24.62, 121.36, 24.72, 121.46], yms: [25.11, 121.52, 25.25, 121.66], linkou: [25.05, 121.34, 25.1, 121.42], coast: [25.03, 121.1, 25.15, 121.34] };

module.exports = function resolver(db) {
  const gates = fs.readFileSync(path.join(__dirname, '../cache/gates.csv'), 'utf8').replace(/^\ufeff/, '').split(/\r?\n/).slice(1).map(l => {
    const m = l.match(/"([^",]+),([^"]*)",.*?,([\d.]+),([\d.]+)\s*$/); return m && { code: m[1], name: m[2], p: [+m[4], +m[3]] };
  }).filter(Boolean);

  function forCity(city) {
    const boxes = city.split('／').flatMap(c => TILES[c]).map(t => BOX[t]);
    const ok = p => boxes.some(b => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3]);
    const ways = db.ways.filter(w => w.line.length > 1 && w.tags.highway !== 'construction' && ok(w.line[0]));
    const byName = new Map(), byRef = new Map(), push = (m, k, w) => (m.get(k) || m.set(k, []).get(k)).push(w);
    for (const w of ways) { if (w.tags.name) push(byName, nn(w.tags.name), w); for (const r of (w.tags.ref || '').split(';')) if (r) push(byRef, r, w); }
    const points = db.points.filter(p => ok(p.p));

    function road(name) {
      let n = nn(name); const issues = [];
      const ref = n.match(/^台(\d+[甲乙丙丁]?)線/); if (ref && byRef.has(ref[1])) return { ways: byRef.get(ref[1]), issues };
      if (ALIAS[n]) return { ways: byName.get(ALIAS[n]) || [], issues };
      // 「仁愛路」也包含「仁愛路一段」等；同名但在別區的路留給起訖點去排除
      const parts = [...byName.keys()].filter(k => k === n || (k.startsWith(n) && /^[一二三四五六七八九十]+段$/.test(k.slice(n.length))));
      return { ways: parts.flatMap(k => byName.get(k)), issues };
    }
    const similar = name => { const n = nn(name); return [...byName.keys()].filter(k => k.length === n.length && n.length >= 4 && [...k].filter((c, i) => c !== n[i]).length === 1 && k.slice(-1) === n.slice(-1)); };

    // Where does `place` meet these ways? Returns candidate points on the road.
    function anchor(place, ways) {
      const verts = ways.flatMap(w => w.line); let targets = [];
      const g = place.match(/(\d+(?:-\d+)?)號(?:水門|疏散門)/);
      if (g) targets = gates.filter(x => x.code.replace(/^\D+/, '') === g[1]).map(x => ({ p: x.p, r: 450 }));
      else {
        const r = road(place.replace(/(?:路)?口$/, m => m === '路口' ? '路' : ''));
        if (r.ways.length) targets = r.ways.flatMap(w => w.line).map(p => ({ p, r: 45 }));
        else targets = points.filter(x => nn(x.name) === nn(place)).map(x => ({ p: x.p, r: 200 }));
      }
      const hits = [];
      const cell = p => Math.floor(p[0] / 0.005) + ',' + Math.floor(p[1] / 0.005), grid = new Map();
      for (const v of verts) push(grid, cell(v), v);
      for (const t of targets) {
        let best = null, bd = t.r; const [a, b] = cell(t.p).split(',').map(Number);
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const v of grid.get((a + i) + ',' + (b + j)) || []) { const d = o.dist(v, t.p); if (d < bd) { bd = d; best = v; } }
        if (best && !hits.some(h => o.dist(h, best) < 60)) hits.push(best);
      }
      return hits;
    }
    function clip(ways, from, to) {
      const A = anchor(from, ways), B = anchor(to, ways);
      if (!A.length || !B.length) return { problem: `找不到${[!A.length && `「${from}」`, !B.length && `「${to}」`].filter(Boolean).join('、')}` };
      const g = o.graph(db, ways, 60); let best = null; const alts = [];
      for (const a of A.slice(0, 6)) for (const b of B.slice(0, 6)) {
        const r = o.route(db, g, o.nearest(db, g, a).id, o.nearest(db, g, b).id); if (!r) continue;
        const L = o.lineLen(r); if (L <= 25) continue; const c = { L, r, a, b }; alts.push(c); if (!best || L < best.L) best = c;
      }
      const far = [];
      if (best) for (const c of alts) if ([best, ...far].every(k => Math.max(o.dist(c.a, k.a), o.dist(c.b, k.b)) > 300)) far.push(c);
      if (far.length) return { choose: [best, ...far].map(c => c.r) };
      return best ? { line: best.r } : { problem: '起訖點之間接不起來' };
    }
    const all = ways => ways.map(w => w.line);
    // 同名但相距 1 公里以上的道路分成不同組，不能一起畫
    function groups(ways) {
      const gs = []; for (const w of ways) { const near = gs.filter(g => g.some(x => x.line.some(p => o.dist(p, w.line[0]) < 1000 || o.dist(p, w.line[w.line.length - 1]) < 1000))); const m = [w, ...near.flat()]; for (const g of near) gs.splice(gs.indexOf(g), 1); gs.push(m); }
      return gs;
    }
    const choose = (options, why) => ({ status: 'choose', lines: [], options, problems: [why] });

    function resolve(m) {
      const manual = (why, candidates) => ({ status: 'manual', lines: [], problems: [why], candidates });
      if (m.type === 'area') return manual('區域型管制，需要手動畫範圍');
      if (m.type === 'ramp') return manual('匝道口，需要手動標示');
      if (m.type === 'between') return manual(`沒有路名，只知道「${m.from}」到「${m.to}」`);
      if (m.type === 'km') {
        const { ways } = road(m.name); if (!ways.length) return manual(`找不到 ${m.name}`);
        const verts = ways.flatMap(w => w.line);
        const kmOf = t => { const s = t.distance || t.pk || ''; const q = s.match(/^0*(\d+)K\+(\d+)/i); return q ? +q[1] + +q[2] / 1000 : parseFloat(s); };
        const ms = db.milestones.filter(x => verts.some(v => o.dist(v, x.p) < 60)).map(x => ({ km: kmOf(x.tags), p: x.p })).filter(x => !isNaN(x.km));
        const at = k => ms.filter(x => Math.abs(x.km - k) < 0.011)[0];
        const a = at(m.b === undefined ? m.a - 0.1 : m.a), b = at(m.b === undefined ? m.a + 0.1 : m.b);
        if (!a || !b) return manual(`缺里程樁（${[!a && m.a, !b && (m.b ?? m.a)].filter(x => x !== false).join('、')}K）`);
        const g = o.graph(db, ways, 60), r = o.route(db, g, o.nearest(db, g, a.p).id, o.nearest(db, g, b.p).id);
        if (!r) return manual('里程樁之間的道路在 OSM 中不連續');
        return { status: 'auto', lines: [r], problems: m.b === undefined ? ['單一里程點，畫出前後各 100 公尺'] : [] };
      }
      if (m.type === 'riverside') {
        const cyc = ways.filter(w => w.tags.highway === 'cycleway');
        const exact = road(m.name).ways; if (exact.length) return { status: 'auto', lines: all(exact), problems: ['沒有起訖點，畫出整段'] };
        const br = m.name.match(/^(.+橋)自行車道$/);
        if (br) {
          const deck = db.ways.filter(w => nn(w.tags.name || '').startsWith(nn(br[1])) && w.tags.bridge).flatMap(w => o.sample(w.line, 15));
          const hit = cyc.filter(w => w.tags.bridge && deck.some(p => o.dist(p, w.line[Math.floor(w.line.length / 2)]) < 25));
          return hit.length ? { status: 'whole', lines: all(hit), problems: ['依橋的位置找車道'] } : manual(`找不到 ${m.name}`);
        }
        const key = m.name.replace(/公園/, '').match(/^(.+?)河濱/), park = key && db.parks.find(p => p.name.replace(/公園$/, '') === key[1] + '河濱');
        if (!park) return manual(`找不到「${m.name}」對應的河濱公園`);
        const inside = p => park.rings.some(r => o.inRing(p, r));
        if (/防汛道路$/.test(m.name)) return manual('防汛道路在 OSM 沒有名稱', ['公園範圍內的 service 道路']);
        const pool = cyc.filter(w => /自行車道$/.test(w.tags.name || '')); const lines = [];
        for (const w of pool) { let cur = []; for (const p of o.sample(w.line, 10)) { if (inside(p)) cur.push(p); else { if (cur.length > 3) lines.push(cur); cur = []; } } if (cur.length > 3) lines.push(cur); }
        if (!lines.length) return manual(`「${park.name}」範圍內沒有已命名的車道`);
        return { status: 'whole', lines, problems: ['沒有起訖點，畫出公園範圍內整段，實際範圍可能較短', ...(/道路/.test(m.name) ? ['「園區道路」部分沒有畫'] : [])] };
      }
      // plain road
      let names = [m.name];
      if (m.span) { const idx = s => /^\d+$/.test(s) ? +s : CN.indexOf(s); names = []; for (let i = idx(m.span[1]); i <= idx(m.span[2]); i++) names.push(m.span[0] + CN[i] + '段'); }
      const ways0 = names.flatMap(n => road(n).ways);
      if (!ways0.length) { const s = similar(m.name); return manual(`找不到「${m.name}」`, s); }
      if (m.from) {
        const c = clip(ways0, m.from, m.to);
        if (c.choose) return choose(c.choose.map(l => [l]), '路口有多個交點，要選一個');
        return c.line ? { status: 'auto', lines: [c.line], problems: [] } : manual(c.problem, [m.name]);
      }
      const gs = groups(ways0); if (gs.length > 1) return choose(gs.map(all), '有多條同名道路，要選一條');
      return { status: 'whole', lines: all(ways0), problems: ['沒有起訖點，畫出整段，實際範圍可能較短'] };
    }
    function chain(items) {
      const typo = new Map(); items = items.map(n => { if (road(n).ways.length) return n; const s = similar(n); if (s.length !== 1) return n; typo.set(s[0], n); return s[0]; });
      return items.map((n, i) => {
        const fix = typo.has(n) ? [`原文「${typo.get(n)}」可能是「${n}」的錯字，需要確認`] : [];
        const w = road(n).ways; if (!w.length) return { name: n, ...((s => ({ status: 'manual', lines: [], problems: [`找不到「${n}」`], candidates: s }))(similar(n))) };
        const hit = j => items[j] && anchor(items[j], w).length ? items[j] : null, a = hit(i - 1), b = hit(i + 1);
        if (a && b) { const c = clip(w, a, b); if (c.choose) return { name: n, ...choose(c.choose.map(l => [l]), '路口有多個交點，要選一個') }; if (c.line) return { name: n, status: fix.length ? 'whole' : 'auto', lines: [c.line], problems: fix }; }
        return { name: n, status: 'whole', lines: all(w), problems: ['接不上前一條或後一條路，畫出整段', ...fix] };
      });
    }
    return { resolve, chain };
  }
  return { forCity };
};
