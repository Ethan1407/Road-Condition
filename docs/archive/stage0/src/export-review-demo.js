// 把階段 0 程式自動對出的結果（含對錯）轉成 /review 練習用草稿。不是人工答案，也不會進 data/。
const fs = require('fs'), path = require('path'), results = JSON.parse(fs.readFileSync(path.join(__dirname, '../cache/results.json'), 'utf8'));
const OUT = path.join(__dirname, '../../tests/fixtures/review-drafts'), CITY = { 臺北: 'taipei', 新北: 'new_taipei', 桃園: 'taoyuan' };
const CAT = { A03: 'riverside', A04: 'event', A06: 'roadwork', A08: 'roadwork', A09: 'mountain' }, NAME = { organizer: '主辦單位簡章', 'news-of-police': '新聞轉載警察局資訊', 'news-of-agency': '新聞轉載機關資訊' };
const EVENT = { A01: '2027-good-morning-taipei', A02: '2026-invoice-run', A05: '2026-new-taipei-christmas-relay', A07: '2026-daxi-marathon', A10: '2026-yangmingshan-marathon' };
const geo = lines => { const l = lines.map(x => x.map(p => [+p[1].toFixed(5), +p[0].toFixed(5)])).filter(x => x.length > 1); return !l.length ? null : l.length === 1 ? { type: 'LineString', coordinates: l[0] } : { type: 'MultiLineString', coordinates: l }; };
const wins = w => w.map(([start, end]) => ({ start, end })), key = w => JSON.stringify(w);
fs.mkdirSync(OUT, { recursive: true });
for (const { a, rows, extra } of results) {
  const got = [...rows.map(r => r.got), ...extra].filter(Boolean), id = `${a.date}-practice-${a.id.toLowerCase()}`;
  const all = [...new Map(got.flatMap(g => g.windows).map(w => [key(w), w])).values()].sort((x, y) => x[0].localeCompare(y[0])), estimated = got.some(g => g.estimated) || a.sourceType === 'organizer';
  const segments = got.map(g => ({
    name: g.name.trim().slice(0, 60), geometry: geo(g.lines), ...(g.options ? { candidates: g.options.map((o, i) => ({ label: `候選 ${i + 1}`, geometry: geo(o) })).filter(c => c.geometry) } : {}),
    ...(g.problems.length ? { problem: g.problems.join('；').slice(0, 300) } : {}), extent: g.status === 'whole' ? 'approximate' : 'exact',
    level: /高架/.test(g.name) ? 'elevated' : /橋/.test(g.name) ? 'bridge' : /河濱|自行車道|溜冰場/.test(g.name) ? 'riverside' : 'ground', direction: 'unknown',
    ...(g.windows.length && key(g.windows) !== key(all) ? { windows: wins(g.windows) } : {}),
  }));
  const missing = got.filter(g => !g.windows.length).map(g => `「${g.name}」的時間沒有抽到，目前會套用整筆的時間`);
  const v = { excerpt: a.text.slice(0, 1000), issues: missing, closure: { id, ...(EVENT[a.id] ? { eventId: EVENT[a.id] } : {}), title: a.title, category: CAT[a.id] || 'race', status: estimated ? 'estimated' : 'confirmed', basis: a.sourceType === 'organizer' ? 'organizer' : estimated ? 'route' : 'government', severity: 'unknown', bicycleAccess: 'unknown', windows: wins(all), segments, city: a.city.split('／').map(c => CITY[c]), sources: [{ name: NAME[a.sourceType], url: a.source, fetchedAt: '2026-12-27T15:30:00+08:00', readFrom: ['text'] }] } };
  fs.writeFileSync(path.join(OUT, `${id}.json`), JSON.stringify(v) + '\n');
}
console.log(results.length, '筆');
