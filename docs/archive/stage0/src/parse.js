'use strict';
// Announcement text -> mentions of places plus windows. Knows nothing about map data.
const T = require('./time');
const NUM = '[0-9一二三四五六七八九十]+';
const ROAD = `(?:大道|高架道路|道路|公路|路|街|橋|(?<=台\\d{1,2}[甲乙丙丁]?)線)(?:${NUM}(?:至${NUM})?段)?(?:\\d+巷)?(?:\\d+弄)?`;
const strip = s => s.replace(/(?:全線|雙向)*(?:車道)?(?:封閉|管制)$/, '').replace(/^.*(?:管制|封閉|辦理|進行|包括[:：]?|擴大至)/, '').replace(/^(?:並|及|與|和|於|在|將|往|左轉|右轉|直行|橋下的|[一-龥]{2}區(?=[一-龥]{2,}))+/, '').trim();

function mentions(text) {
  const out = []; let rest = text;
  if (text.includes('→')) {
    const c = text.replace(/^.*?[：:。](?=[^：:。]*→)/, '').split('→').map(x => strip(x.replace(/[（(][^）)]*[）)]/g, '').replace(/[。；].*$/, '')));
    return [{ type: 'chain', items: c.filter(Boolean) }];
  }
  if ((/以[東西南北]/.test(text) && /區域|範圍/.test(text)) || /管制範圍外/.test(text)) return [{ type: 'area', text: text.trim() }];
  const add = (name, from, to, raw) => {
    const span = name.match(new RegExp(`^(.*[路道街])(${NUM})至(${NUM})段$`));
    out.push({ type: 'road', name, from, to, raw, span: span ? [span[1], span[2], span[3]] : undefined });
  };
  // 里程：24K~19K、49.8公里
  const km = text.match(/(台\d+[甲乙丙丁]?線).*?(\d+(?:\.\d+)?)\s*(?:K|公里)(?:\+(\d+))?(?:\s*[~～\-至]\s*(\d+(?:\.\d+)?)\s*(?:K|公里)(?:\+(\d+))?)?/i);
  if (km) { const v = (a, b) => a === undefined ? undefined : +a + (b ? +b / 1000 : 0); return [{ type: 'km', name: km[1], a: v(km[2], km[3]), b: v(km[4], km[5]) }]; }
  // 引號內「A至B旁自行車道」
  const q = text.match(/「([^」]+?)至([^」]+?)旁?(自行車道|河濱車道)[^」]*」/);
  if (q) return [{ type: 'between', from: q[1], to: q[2], what: q[3], raw: q[0] }];
  // 路名（起點至終點）
  rest = rest.replace(/([^\s、，。；：:（）()「」]+)[（(]([^（）()]+?)(?:至|到|[-~～])([^（）()]+)[）)]/g, (all, n, a, b) => { add(strip(n), a.trim(), b.trim(), all); return '、'; });
  rest = rest.replace(/[（(][^）)]*[）)]/g, '');
  // A至B（沒有路名）
  rest = rest.replace(/(?:管制)([^、，。；\s]+?(?:停車場|橋|公園|水門))至([^、，。；\s]+?(?:停車場|橋|公園|水門))/g, (all, a, b) => { out.push({ type: 'between', from: a, to: b, what: '', raw: all }); return '、'; });
  // 河濱與橋上自行車道
  rest = rest.replace(/[^\s、，。；：]*(?:河濱|橋)[^\s、，。；：]*?(?:道路及自行車道|自行車道|防汛道路)/g, n => { out.push({ type: 'riverside', name: strip(n), raw: n }); return '、'; });
  for (const tok of rest.split(/[\s、，,。；：及並]+/)) {
    if (/匝道/.test(tok)) { out.push({ type: 'ramp', name: strip(tok), raw: tok }); continue; }
    const s = strip(tok); const m = s.match(new RegExp(`^(.*?${ROAD})`)); if (!m || m[1].length < 3 || /改道|往返|施工/.test(s)) continue;
    if (!/管制|封閉/.test(text)) continue;
    add(m[1], undefined, undefined, tok);
  }
  return out;
}

function parse(a) {
  const ctx = { year: +a.date.slice(0, 4), month: +a.date.slice(5, 7) };
  if (ctx.month <= 2) ctx.month = 0; // publishing-year hint only
  const segs = [], notes = []; let last = [];
  const clauses = a.text.split(/\n|；|。(?!\d)/).filter(x => x.trim());
  for (const c of clauses) {
    const r = T.ranges(c, ctx); notes.push(...r.issues);
    let w = r.windows; const open = /開放時間/.test(c) && /封閉/.test(c);
    if (open) w = T.closedFromOpen(w, a.date);
    const ms = mentions(r.rest.replace(/^\s*(?:[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）)/, ''));
    if (w.length) last = w;
    for (const m of ms) segs.push({ ...m, windows: w.length ? w : last, problems: r.issues.length ? [...r.issues] : (w.length || last.length ? [] : ['沒有時段']) });
  }
  return { segs, notes };
}
module.exports = { parse };
