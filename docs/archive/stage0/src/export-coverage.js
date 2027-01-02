// 把 OSM 三市界線（cache/coverage.json）簡化成網站用的涵蓋範圍。每條邊界各自簡化，相鄰縣市的共用邊才會一致。
const fs = require("fs"), path = require("path");
const src = JSON.parse(fs.readFileSync(path.join(__dirname, "../cache/coverage.json"), "utf8"));
const KX = 111320 * Math.cos((25 * Math.PI) / 180), KY = 110770, TOL = 40;
const off = (p, a, b) => { const x = (p[0] - a[0]) * KX, y = (p[1] - a[1]) * KY, dx = (b[0] - a[0]) * KX, dy = (b[1] - a[1]) * KY, l = dx * dx + dy * dy, f = l ? Math.max(0, Math.min(1, (x * dx + y * dy) / l)) : 0; return Math.hypot(x - f * dx, y - f * dy); };
function simplify(p) { if (p.length < 3) return p; let k = 0, m = 0; for (let i = 1; i < p.length - 1; i++) { const d = off(p[i], p[0], p.at(-1)); if (d > m) { m = d; k = i; } } return m > TOL ? [...simplify(p.slice(0, k + 1)).slice(0, -1), ...simplify(p.slice(k))] : [p[0], p.at(-1)]; }
function rings(members) {
  const ways = members.map((m) => simplify(m.geometry.map((g) => [+g.lon.toFixed(5), +g.lat.toFixed(5)]))), out = [], eq = (a, b) => a[0] === b[0] && a[1] === b[1];
  while (ways.length) { let r = ways.pop(); while (!eq(r[0], r.at(-1))) { const i = ways.findIndex((w) => eq(w[0], r.at(-1)) || eq(w.at(-1), r.at(-1))); if (i < 0) throw new Error("邊界沒有閉合"); const w = ways.splice(i, 1)[0]; r = [...r, ...(eq(w[0], r.at(-1)) ? w : w.reverse()).slice(1)]; } if (r.length > 3) out.push(r); }
  return out;
}
const has = (ring, [x, y]) => ring.reduce((c, a, i) => { const b = ring[(i + 1) % ring.length]; return (a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0] ? !c : c; }, false);
const coordinates = src.elements.flatMap((e) => {
  const w = (role) => rings(e.members.filter((m) => m.type === "way" && (m.role || "outer") === role)), outer = w("outer"), inner = w("inner");
  return outer.map((o) => [o, ...inner.filter((i) => has(o, i[0]))]);
});
const out = path.join(__dirname, "../../src/lib/coverage.json");
fs.writeFileSync(out, JSON.stringify({ type: "MultiPolygon", coordinates }) + "\n");
console.log(coordinates.length, "個多邊形", coordinates.flat(2).length, "點", fs.statSync(out).size, "bytes");
