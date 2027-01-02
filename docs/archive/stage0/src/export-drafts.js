'use strict';
// 一次性：把階段 0 的人工答案轉成 data/drafts/ 草稿。需要 stage0/cache/。不會覆蓋已存在的檔案（加 --force 才會）。
const fs = require('fs'), path = require('path'), o = require('./osm'), build = require('./truth-geo');
const ROOT = path.join(__dirname, '../../data'), force = process.argv.includes('--force');
const F = '2026-12-27T15:30:00+08:00', db = o.load(), { out: T } = build(db), anns = Object.fromEntries(require('../data/announcements').map(a => [a.id, a]));
const c5 = p => [+p[1].toFixed(5), +p[0].toFixed(5)];
function thin(l) { const r = [l[0]]; for (const p of l.slice(1, -1)) if (o.dist(p, r[r.length - 1]) > 4) r.push(p); if (l.length > 1) r.push(l[l.length - 1]); return r.map(c5); }
const win = w => w.map(([start, end]) => ({ start, end }));
const lines = ls => ls.length === 1 ? { type: 'LineString', coordinates: thin(ls[0]) } : { type: 'MultiLineString', coordinates: ls.map(thin) };
function seg(id, name, extra = {}) {
  const t = T[id].find(x => x.name === name); if (!t) throw Error(id + ' ' + name);
  return { name: extra.label || name, geometry: lines(t.lines), extent: 'exact', level: 'ground', direction: 'unknown', windows: win(t.w), ...Object.fromEntries(Object.entries(extra).filter(([k]) => k !== 'label')) };
}
const area = (id, name, extra) => { const t = T[id].find(x => x.name === name), r = [...t.poly, t.poly[0]].map(c5); return { name: extra.label, geometry: { type: 'Polygon', coordinates: [r] }, extent: 'approximate', level: 'ground', direction: 'both', windows: win(t.w), severity: extra.severity, bicycleAccess: 'closed' }; };
const union = segs => [...new Map(segs.flatMap(s => s.windows).map(w => [w.start + w.end, w])).values()].sort((a, b) => a.start.localeCompare(b.start));
const src = (id, name, publishedAt, readFrom = ['text']) => ({ name, url: anns[id].source, publishedAt, fetchedAt: F, readFrom });
const closure = c => ({ status: 'confirmed', basis: 'government', severity: 'full', bicycleAccess: 'unknown', windows: c.windows || union(c.segments), ...c, verification: 'unverified' });

const gmt = T.A01.map(t => seg('A01', t.name, { extent: 'approximate', level: /橋/.test(t.name) ? 'bridge' : 'riverside' }));
const inv = ['懷寧街', '凱達格蘭大道（西段）', '百齡橋（東往西）', '凱達格蘭大道（東段）', '公園路', '中山南路', '仁愛路1至2段', '金山南路1段', '濱江街', '中山橋', '北安路', '明水路', '樂群一路']
  .map(n => seg('A02', n, { level: /橋/.test(n) ? 'bridge' : 'ground', ...(/仁愛|金山|濱江|百齡|中山橋/.test(n) ? { severity: 'partial' } : {}) }));
const nye = [seg('A04', '市府路', { label: '市府路（松壽路至松高路）' }), area('A04', '第一階段', { label: '第一階段管制區', severity: 'partial' }), area('A04', '第二階段', { label: '第二階段管制區', severity: 'full' }),
  { ...seg('A04', '第二階段'), name: '仁愛路（逸仙路至光復南路）', bicycleAccess: 'closed' }, area('A04', '第三階段', { label: '第三階段管制區', severity: 'full' })];
const xmas = T.A05.map(t => seg('A05', t.name, { level: /大橋/.test(t.name) ? 'bridge' : 'ground', ...(/新站路至民生路|華翠|三段/.test(t.name) ? { severity: 'partial' } : {}) }));
const ys = { type: 'LineString', coordinates: thin(T.A03[0].lines[0]) };
const daxi = T.A07.filter(t => !t.manual).map(t => seg('A07', t.name, { extent: 'approximate' }));
const yms = T.A10.map(t => seg('A10', t.name, { ...(/冷水坑|台2甲/.test(t.name) ? { extent: 'approximate' } : {}), ...(/往/.test(t.name) ? { direction: 'forward' } : {}) }));

const closures = [
  closure({ id: '2027-01-23-good-morning-taipei', eventId: '2027-good-morning-taipei', title: '早安臺北城市路跑', category: 'race', status: 'estimated', basis: 'organizer', severity: 'unknown', segments: gmt, city: ['taipei'], sources: [src('A01', 'KKTIX 活動簡章', undefined, ['text', 'image'])], notes: '主辦單位說明路線可能依當天場地狀況調整。' }),
  closure({ id: '2026-11-08-invoice-run', eventId: '2026-invoice-run', title: '統一發票盃路跑', category: 'race', segments: inv, city: ['taipei'], sources: [src('A02', '自由時報（轉載臺北市警察局資訊）', '2026-11-07')], notes: '另有新生高架道路與大直橋匝道口管制，因為自行車不能走或無法標示位置，沒有畫在地圖上。' }),
  closure({ id: '2026-11-24-yuanshan-bikeway', title: '圓山觀景台至溜冰場自行車道施工（原訂日期）', category: 'riverside', status: 'cancelled', bicycleAccess: 'closed', windows: [{ start: '2026-11-24T21:00:00+08:00', end: '2026-11-26T18:00:00+08:00' }], segments: [{ name: '圓山觀景台至下游溜冰場旁自行車道', geometry: ys, extent: 'approximate', level: 'riverside', direction: 'both' }], city: ['taipei'], sources: [{ name: '報新聞（轉載臺北市水利處資訊）', url: anns.A03.previousSource, publishedAt: '2026-11-21', fetchedAt: F, readFrom: ['text', 'image'] }], rainPolicy: '遇雨順延' }),
  closure({ id: '2026-11-30-yuanshan-bikeway', title: '圓山觀景台至溜冰場自行車道施工', category: 'riverside', bicycleAccess: 'closed', windows: win(T.A03[0].w), segments: [{ name: '圓山觀景台至大直橋旁自行車道', geometry: ys, extent: 'exact', level: 'riverside', direction: 'both' }], city: ['taipei'], sources: [src('A03', '民生電子報（轉載臺北市水利處資訊）', '2026-11-26', ['text', 'image'])], rainPolicy: '遇雨順延', supersedes: ['2026-11-24-yuanshan-bikeway'], notes: '文字公告只寫到溜冰場旁，附圖的封閉範圍延伸到大直橋旁。這裡依附圖標示。' }),
  closure({ id: '2026-12-31-taipei-new-year', title: '臺北跨年晚會', category: 'event', segments: nye, city: ['taipei'], sources: [src('A04', '自由時報（轉載臺北市警察局資訊）', '2026-12-25', ['text', 'image'])], notes: '公告附圖寫明管制區域內全面禁止騎乘自行車。警方會依人潮調整範圍。新仁愛路也封閉，但沒有畫在地圖上。' }),
  closure({ id: '2026-12-06-new-taipei-relay', eventId: '2026-new-taipei-christmas-relay', title: '新北市耶誕馬拉松接力賽', category: 'race', segments: xmas, city: ['new_taipei'], sources: [src('A05', '自由時報（轉載新北市觀光旅遊局資訊）', '2026-11-26', ['text', 'image'])], notes: '縣民大道與華翠大橋為往臺北方向管制。' }),
  closure({ id: '2026-12-05-linkou-renai-road', title: '林口仁愛路一段銑鋪工程', category: 'roadwork', segments: [seg('A06', '林口仁愛路一段', { label: '仁愛路一段（興林路至粉寮路）', direction: 'both' })], city: ['new_taipei'], sources: [src('A06', '說新聞（轉載新北市養工處資訊）', '2026-12-02')], rainPolicy: '遇雨或天候不良順延', notes: '同一則公告另有成蘆橋五股端與洲后路夜間封閉，因為無法確定位置，沒有畫在地圖上。' }),
  closure({ id: '2026-11-22-daxi-marathon', eventId: '2026-daxi-marathon', title: '大溪落羽松馬拉松', category: 'race', status: 'estimated', basis: 'route', severity: 'unknown', segments: daxi, city: ['taoyuan'], sources: [src('A07', '自由時報（轉載大溪分局資訊）', '2026-11-19')], notes: '警方只公布 42K 路線，沒有寫哪些路段封閉。龍岡森林公園到石門大圳、三坑老街步道沒有畫在地圖上。' }),
  closure({ id: '2026-11-09-route-7-daman', title: '台7線 49.8K 大曼路段', category: 'mountain', windows: [], daily: { from: '2026-11-09', until: null, closed: [['00:00', '08:00'], ['08:30', '12:00'], ['12:30', '17:30'], ['18:00', '24:00']].map(([start, end]) => ({ start, end })) }, segments: [{ name: '台7線 49.8K 前後', geometry: lines(T.A09[0].lines), extent: 'approximate', level: 'ground', direction: 'both' }], city: ['taoyuan'], sources: [src('A09', '中央社（轉載公路局資訊）', '2026-11-04')], notes: '每天只開放 08:00–08:30、12:00–12:30、17:30–18:00，單向輪流通行。下雨或邊坡不穩時會緊急封閉。' }),
  closure({ id: '2026-11-01-yangmingshan-marathon', eventId: '2026-yangmingshan-marathon', title: '臺灣國家公園馬拉松－陽明山', category: 'race', segments: yms, city: ['taipei', 'new_taipei'], sources: [src('A10', '臺灣郵報（轉載臺北市警察局資訊）')] }),
];
const ev = (id, name, startDate, venue, more) => ({ id, name, sport: 'running', startDate, venue, distances: [], registration: {}, status: 'scheduled', closureStatus: 'announced', ...more });
const es = c => closures.find(x => x.id === c).sources.map(({ name, url, fetchedAt }) => ({ name, url, fetchedAt }));
const events = [
  ev('2027-good-morning-taipei', '早安臺北城市路跑', '2027-01-23', { name: '大佳河濱公園 8 號水門', city: '臺北市' }, { startTime: '06:30', distances: ['21K', '10K', '4K'], organizer: '展逸國際企業、展通虹策略整合行銷', registration: { url: anns.A01.source, opensAt: '2026-09-04T12:00:00+08:00', closesAt: '2026-10-31T23:59:00+08:00' }, officialUrl: anns.A01.source, closureStatus: 'estimated', sources: es('2027-01-23-good-morning-taipei') }),
  ev('2026-invoice-run', '統一發票盃路跑', '2026-11-08', { name: '凱達格蘭大道', city: '臺北市' }, { distances: ['21K', '10K', '3K'], organizer: '財政部、財政部臺北國稅局', sources: es('2026-11-08-invoice-run') }),
  ev('2026-new-taipei-christmas-relay', '新北市耶誕馬拉松接力賽', '2026-12-06', { name: '新北市民廣場', city: '新北市' }, { startTime: '05:30', distances: ['約 24.7 公里接力'], organizer: '新北市政府觀光旅遊局', sources: es('2026-12-06-new-taipei-relay') }),
  ev('2026-daxi-marathon', '大溪落羽松馬拉松', '2026-11-22', { name: '龍岡森林公園', city: '桃園市' }, { startTime: '06:00', distances: ['42K', '21K'], organizer: '桃園市雙連長跑協會', closureStatus: 'estimated', sources: es('2026-11-22-daxi-marathon') }),
  ev('2026-yangmingshan-marathon', '臺灣國家公園馬拉松－陽明山', '2026-11-01', { name: '中山樓一帶', city: '臺北市' }, { organizer: '內政部國家公園署、中華民國路跑協會', sources: es('2026-11-01-yangmingshan-marathon') }),
];
for (const [kind, list] of [['closures', closures], ['events', events]]) for (const v of list) {
  const rel = path.join(kind, v.id.slice(0, 4), v.id + '.json'), f = path.join(ROOT, 'drafts', rel);
  if (fs.existsSync(path.join(ROOT, rel)) || (fs.existsSync(f) && !force)) { console.log('略過', rel); continue; }
  fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1,$2]') + '\n');
}
console.log('封路', closures.length, '活動', events.length);
