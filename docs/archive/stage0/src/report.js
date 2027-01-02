'use strict';
// Builds report.html from cache/results.json (made by: node src/run.js all --json cache/results.json)
const fs = require('fs'), path = require('path');
const R = JSON.parse(fs.readFileSync(path.join(__dirname, '../cache/results.json'), 'utf8'));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const gj = l => l.map(p => [+p[1].toFixed(5), +p[0].toFixed(5)]);
// 線段判定 → [標籤, 人工要做的事]
const J = { ok: ['正確', '看過即可'], 'choose-ok': ['候選中有正確答案', '選一條'], partial: ['部分正確', '裁切或補線'], manual: ['沒畫出來（有標示）', '手動畫線'], 'manual-ok': ['資料不足，正確標示', '手動畫線'], wrong: ['畫錯', '刪掉重畫'], missed: ['漏掉', '手動新增'] };
const NOTE = {
  A01: '公告只有「某某公園自行車道」，沒有起訖點。程式畫公園範圍內整段，比實際路線長；相鄰公園的界線也只能靠人判斷。',
  A02: '有起訖點的市區道路表現最好。需要人工：兩座同名中山橋、明水路與北安路有兩個路口、「新生高架出口」沒有對應地標。',
  A03: '改期取代判斷正確。但沒有路名，只有兩個地標；附圖的封閉範圍還延伸到大直橋旁，比文字寫的長。',
  A04: '時段全對。三個階段都是「某路以東、某路以北」的區域，程式不畫，要手動描範圍。附圖小字「全面禁止騎乘自行車」在新聞文字裡沒有。',
  A05: '路段全對。「凌晨24點」程式無法判定日期，標示需要確認；附圖證實是 12/6 00:00。',
  A06: '林口仁愛路正確。成蘆橋只封橋的一端和匝道，程式卻畫了整座橋；洲后路只封「橋下」，也畫了整條。這兩筆有附「實際範圍可能較短」提醒，但必須人工擋下。',
  A07: '只有跑步路線，沒有封路公告，所以一律是「依路線推測」。原文把「落羽松路」寫成「落雨松路」，程式找出候選並要求確認。',
  A08: 'OSM 把這段主線標為「施工中」，道路不連續，程式不畫。主線本來就禁行自行車，對車友影響小。',
  A09: '每天只開放三個時段，程式正確反推出封閉時段。沒有公布結束日，資料模型要能表達。',
  A10: '時段全對，路段全部要手動。原因是「台2甲線陽金公路」路號和路名連寫，端點是派出所、停車場。',
};
const feats = [], rows = []; let k = 0;
for (const r of R) for (const x of r.rows) {
  const id = ++k, add = (kind, lines, poly) => { if (lines?.length || poly) feats.push({ type: 'Feature', properties: { a: r.a.id, id, kind, st: x.got?.status || '', name: x.name }, geometry: poly ? { type: 'Polygon', coordinates: [gj([...poly, poly[0]])] } : { type: 'MultiLineString', coordinates: lines.map(gj) } }); };
  add('truth', x.truthLines); if (x.poly) add('truth-poly', null, x.poly);
  add('got', x.got?.lines); if (x.got?.options) add('option', x.got.options.flat());
  rows.push({ id, r, x });
}
const w = l => l.map(([s, e]) => `${s.slice(5, 10).replace('-', '/')} ${s.slice(11, 16)}–${s.slice(0, 10) === e.slice(0, 10) ? '' : e.slice(5, 10).replace('-', '/') + ' '}${e.slice(11, 16)}`).join('<br>');
const cnt = (rs, f) => rs.filter(f).length, act = x => x.line !== 'ok' || !x.time;
const sum = (label, s) => { const q = rows.filter(y => !s || y.r.a.set === s).map(y => y.x); return `<tr><th scope="row">${label}</th><td>${q.length}</td><td>${cnt(q, x => x.time)}</td><td>${cnt(q, x => x.line === 'ok' && x.time)}（${Math.round(100 * cnt(q, x => x.line === 'ok' && x.time) / q.length)}%）</td><td>${cnt(q, x => x.line === 'choose-ok')}</td><td>${cnt(q, x => x.line === 'partial')}</td><td>${cnt(q, x => /manual/.test(x.line))}</td><td>${cnt(q, x => x.line === 'wrong')}</td></tr>`; };
const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>階段 0：公告文字變線段測試</title>
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css"><script src="https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js"></script>
<style>body{margin:0;font:16px/1.6 system-ui,"Microsoft JhengHei",sans-serif;color:#1c2430;background:#fff}main{max-width:1200px;margin:auto;padding:16px}h1{font-size:1.5rem}h2{font-size:1.2rem;margin-top:2rem}#map{height:62vh;min-height:360px;border:1px solid #ccd3dc}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d5dbe3;padding:6px 8px;text-align:left;vertical-align:top}thead th{background:#eef2f6}.scroll{overflow-x:auto}select,button{font:inherit;min-height:44px;padding:4px 12px}.bar{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:8px 0}.key i{display:inline-block;width:34px;height:0;border-top:5px solid;vertical-align:middle;margin-right:6px}.note{background:#f5f7fa;padding:8px 12px;border-left:4px solid #7b8794}tr.bad td:nth-child(4){font-weight:700}tr[hidden]{display:none}</style></head><body><main>
<h1>階段 0：公告文字能不能自動變成地圖線段</h1>
<p>10 則真實公告，共 ${rows.length} 個路段。「調整集」用來修規則；「驗收集」在程式凍結後才第一次跑，結果沒有再拿來改規則，<strong>看驗收集比較接近真實表現</strong>。樣本小，比例只供參考。</p>
<div class="scroll"><table><thead><tr><th>組別</th><th>路段數</th><th>日期時段正確</th><th>線段和時段都對，不用改</th><th>要選候選</th><th>要裁切或補線</th><th>要手動畫</th><th>畫錯</th></tr></thead><tbody>${sum('驗收集（5 則）', 'check')}${sum('調整集（5 則）', 'tune')}${sum('合計')}</tbody></table></div>
<h2>地圖</h2><div class="bar"><label>公告：<select id="pick">${R.map(r => `<option value="${r.a.id}">${r.a.id} ${esc(r.a.title)}</option>`).join('')}</select></label>
<label><input type="checkbox" id="t" checked> 人工答案</label><label><input type="checkbox" id="g" checked> 程式結果</label></div>
<p class="key"><span><i style="border-color:#1f6fd6;opacity:.45;border-width:10px"></i>人工答案（藍色寬線）</span>　<span><i style="border-color:#c62828"></i>程式：有起訖點</span>　<span><i style="border-color:#d9730d;border-top-style:dashed"></i>程式：整段，需確認範圍</span>　<span><i style="border-color:#6b3fa0;border-top-style:dotted"></i>程式：候選，要人選</span></p>
<div id="map" role="region" aria-label="人工答案與程式結果比較地圖"></div><p id="note" class="note"></p>
<h2>每個路段的比較</h2><div class="scroll"><table><thead><tr><th>路段</th><th>正確時段</th><th>時段</th><th>線段</th><th>錯在哪裡／提醒</th><th>人工要做</th><th></th></tr></thead><tbody>
${rows.map(({ id, r, x }) => `<tr data-a="${r.a.id}" class="${act(x) ? 'bad' : ''}"><td>${esc(x.name)}</td><td>${w(x.truthW)}</td><td>${x.time ? '正確' : '錯誤'}</td><td>${J[x.line][0]}${x.pre != null && x.tLen && x.got?.lines.length ? `<br>覆蓋 ${Math.round(x.rec * 100)}%，準確 ${Math.round(x.pre * 100)}%` : ''}</td><td>${esc([...(x.got?.problems || []), x.note].filter(Boolean).join('；'))}</td><td>${J[x.line][1]}${x.time ? '' : '，補時段'}</td><td>${x.truthLines.length || x.poly || x.got?.lines.length ? `<button data-z="${id}">看地圖</button>` : ''}</td></tr>`).join('\n')}
</tbody></table></div>
<p>「覆蓋」＝正確路段有多少被畫出來；「準確」＝畫出來的線有多少是對的。兩者都達 90%（誤差 25 公尺內）才算正確。</p>
<h2>來源</h2><ul>${R.map(r => `<li>${r.a.id}（${r.a.set === 'tune' ? '調整集' : '驗收集'}，${esc(r.a.city)}，${esc(r.a.kind)}）：<a href="${esc(r.a.source)}" rel="noopener">${esc(r.a.title)}</a></li>`).join('')}</ul>
<p>道路資料 © OpenStreetMap 貢獻者（ODbL）；疏散門：臺北市政府（政府資料開放授權條款第 1 版）；底圖：OpenFreeMap。人工答案由 Claude 對照公告、附圖和 OSM 製作，尚待你抽查。</p></main>
<script>const F=${JSON.stringify({ type: 'FeatureCollection', features: feats }).replace(/</g, '\\u003c')},N=${JSON.stringify(NOTE)};
const pick=document.getElementById('pick'),note=document.getElementById('note');
const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/positron',center:[121.53,25.06],zoom:12,cooperativeGestures:true});map.addControl(new maplibregl.NavigationControl());
function fit(fs){const b=new maplibregl.LngLatBounds();const go=c=>typeof c[0]==='number'?b.extend(c):c.forEach(go);fs.forEach(f=>go(f.geometry.coordinates));if(!b.isEmpty())map.fitBounds(b,{padding:40,maxZoom:16,duration:0})}
const L=['tp','tl','gw','ga','go'];
function show(){const a=pick.value;note.textContent=N[a];document.querySelectorAll('tr[data-a]').forEach(r=>r.hidden=r.dataset.a!==a);if(!map.getLayer('tl'))return;
const base={tp:['==',['get','kind'],'truth-poly'],tl:['==',['get','kind'],'truth'],ga:['all',['==',['get','kind'],'got'],['==',['get','st'],'auto']],gw:['all',['==',['get','kind'],'got'],['==',['get','st'],'whole']],go:['==',['get','kind'],'option']};
for(const l of L){map.setFilter(l,['all',['==',['get','a'],a],base[l]]);map.setLayoutProperty(l,'visibility',document.getElementById(l[0]).checked?'visible':'none')}fit(F.features.filter(f=>f.properties.a===a))}
map.on('load',()=>{map.addSource('d',{type:'geojson',data:F});const line=(id,c,w,d,o)=>map.addLayer({id,type:'line',source:'d',layout:{'line-join':'round','line-cap':d?'butt':'round'},paint:{'line-color':c,'line-width':w,'line-opacity':o||1,...(d?{'line-dasharray':d}:{})}});
map.addLayer({id:'tp',type:'fill',source:'d',paint:{'fill-color':'#1f6fd6','fill-opacity':.2}});line('tl','#1f6fd6',12,null,.4);line('gw','#d9730d',4,[3,1.5]);line('ga','#c62828',4);line('go','#6b3fa0',4,[1,1]);show();document.body.dataset.ready='1'});
pick.onchange=show;document.getElementById('t').onchange=show;document.getElementById('g').onchange=show;
document.querySelectorAll('[data-z]').forEach(b=>b.onclick=()=>{fit(F.features.filter(f=>f.properties.id==b.dataset.z));document.getElementById('map').scrollIntoView({block:'center'})});
if(location.hash){pick.value=location.hash.slice(1)}show();</script></body></html>`;
fs.writeFileSync(path.join(__dirname, '../report.html'), html); console.log('report.html', Math.round(html.length / 1024), 'KB', feats.length, 'features');
