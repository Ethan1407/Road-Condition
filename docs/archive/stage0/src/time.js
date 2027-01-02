'use strict';
// Rule-based time parsing. Everything is Asia/Taipei wall-clock, computed with UTC arithmetic so the host timezone never matters.
const pad = n => String(n).padStart(2, '0');
const Q = '上午|下午|晚間|晚上|夜間|清晨|凌晨|中午|早上';
const DATE = '(?:(?:(?:民國)?(\\d{3,4})[年\\/])?(\\d{1,2})(?:月|\\/)((?:\\d{1,2}、)*\\d{1,2})日?)';
const CLOCK = `(${Q})?(\\d{1,2})(?:[:：](\\d{2})|[時點](?:(\\d{1,2})分|(半))?)`;
const RANGE = new RegExp(`(?:${DATE}|(當日|當天))?起?(?:每日)?(?:開放時間為)?\\s*${CLOCK}起?\\s*(?:至|到|[-–~～‐])\\s*(?:${DATE}|(隔日|翌日|次日))?\\s*${CLOCK}止?`, 'g');
const norm = s => s.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/（當）|（(?:一|二|三|四|五|六|日)）(?=\d)/g, '');

function hour(q, h, m, half) {
  h = +h; let min = half ? 30 : +(m || 0);
  if (/下午|晚間|晚上|夜間/.test(q || '') && h < 12) h += 12;
  return h * 60 + min; // may be 24:00
}
const yearOf = (y, mo, ctx) => y ? (+y < 1000 ? +y + 1911 : +y) : (ctx.month >= 11 && mo <= 2 ? ctx.year + 1 : ctx.year);
const iso = (y, mo, d, min) => { const t = new Date(Date.UTC(y, mo - 1, d) + min * 60000); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:00+08:00`; };

// ctx = { year, month } publishing-date hint, ctx.days = dates inherited from an earlier heading
function ranges(text, ctx) {
  const out = [], issues = []; let rest = norm(text), m;
  RANGE.lastIndex = 0; const src = rest;
  while ((m = RANGE.exec(src))) {
    const [all, y1, mo1, ds1, , q1, h1, a1, b1, half1, y2, mo2, ds2, next, q2, h2, a2, b2, half2] = m;
    const days = mo1 ? ds1.split('、').map(d => [yearOf(y1, +mo1, ctx), +mo1, +d]) : ctx.days;
    if (!days) { issues.push('時段沒有日期'); continue; }
    const s = hour(q1, h1, a1 || b1, half1), e = hour(q2 || (!mo2 && !next && +h2 < 12 && hour(q1, h2, a2 || b2, half2) > s ? q1 : ''), h2, a2 || b2, half2);
    for (const [y, mo, d] of days) {
      const start = iso(y, mo, d, s); let end;
      if (mo2) end = iso(yearOf(y2, +mo2, ctx), +mo2, +ds2, e);
      else end = iso(y, mo, d, e + (next ? 1440 : 0));
      if (end <= start) { issues.push(`結束早於開始（${all.trim()}）`); continue; }
      out.push([start, end]);
    }
    if (mo1) ctx.days = days;
    rest = rest.replace(all, ' ');
  }
  const only = rest.match(new RegExp(DATE));
  if (!out.length && only) ctx.days = only[3].split('、').map(d => [yearOf(only[1], +only[2], ctx), +only[2], +d]);
  return { windows: out, rest, issues };
}
// "每日開放 A–B、C–D，其餘封閉" → closed windows on one given day
function closedFromOpen(openRanges, day) {
  const [y, mo, d] = day.split('-').map(Number), mins = openRanges.map(r => r.map(t => +t.slice(11, 13) * 60 + +t.slice(14, 16))).sort((a, b) => a[0] - b[0]);
  const out = []; let cur = 0;
  for (const [s, e] of mins) { if (s > cur) out.push([iso(y, mo, d, cur), iso(y, mo, d, s)]); cur = e; }
  if (cur < 1440) out.push([iso(y, mo, d, cur), iso(y, mo, d, 1440)]);
  return out;
}
module.exports = { ranges, closedFromOpen, norm };
