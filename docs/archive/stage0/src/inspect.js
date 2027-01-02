// Read-only helper: list OSM ways / landmarks whose name matches a pattern.
const fs=require('fs'),path=require('path');
const [,,region,re,kind='way']=process.argv;const R=new RegExp(re);
const d=JSON.parse(fs.readFileSync(path.join(__dirname,'../cache',region+'.json'),'utf8')).elements;
const N=new Map();for(const e of d)if(e.type==='node'&&e.lat)N.set(e.id,e);
if(kind==='way'){const g={};for(const e of d)if(e.type==='way'&&e.tags&&e.tags.highway&&e.nodes){const n=[e.tags.name,e.tags['bridge:name'],e.tags.ref].filter(Boolean).join('|');if(!R.test(n))continue;
 const k=n+' ['+e.tags.highway+(e.tags.bridge?' bridge':'')+(e.tags.oneway==='yes'?' 1way':'')+']';const p=e.nodes.map(i=>N.get(i)).filter(Boolean);let L=0;for(let i=1;i<p.length;i++)L+=Math.hypot((p[i].lat-p[i-1].lat)*111000,(p[i].lon-p[i-1].lon)*100700);
 const o=g[k]??={c:0,L:0,a:[99,999,0,0]};o.c++;o.L+=L;for(const q of p){o.a[0]=Math.min(o.a[0],q.lat);o.a[1]=Math.min(o.a[1],q.lon);o.a[2]=Math.max(o.a[2],q.lat);o.a[3]=Math.max(o.a[3],q.lon)}}
 for(const k of Object.keys(g).sort())console.log(k,g[k].c+'x',Math.round(g[k].L)+'m',g[k].a.map(x=>x.toFixed(4)).join(','));}
else for(const e of d)if(e.tags&&!e.tags.highway&&e.tags.name&&R.test(e.tags.name)){const c=e.center||e;console.log(e.type,e.id,e.tags.name,(c.lat||0).toFixed(5),(c.lon||0).toFixed(5),e.tags.leisure||e.tags.man_made||e.tags.barrier||e.tags.tourism||e.tags.place||e.tags.railway||'')}
