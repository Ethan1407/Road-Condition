// Lists places where a way named A comes within 25 m of a way named B. Used by hand while drafting the answers.
const fs=require('fs'),path=require('path');const [,,region,...pairs]=process.argv;
const d=JSON.parse(fs.readFileSync(path.join(__dirname,'../cache',region+'.json'),'utf8')).elements;
const N=new Map();for(const e of d)if(e.type==='node'&&e.lat)N.set(e.id,e);
const pts=re=>{const o=new Map();for(const e of d)if(e.type==='way'&&e.tags?.highway&&e.nodes&&new RegExp('^('+re+')$').test(e.tags.name||''))for(const i of e.nodes)if(N.has(i))o.set(i,N.get(i));return [...o.values()]};
for(const p of pairs){const [a,b]=p.split('~');const A=pts(a),B=pts(b);const c=[];for(const x of A)for(const y of B){const D=Math.hypot((x.lat-y.lat)*111000,(x.lon-y.lon)*100700);if(D<25&&!c.some(q=>Math.hypot((x.lat-q[0])*111000,(x.lon-q[1])*100700)<40))c.push([x.lat,x.lon,Math.round(D)])}
console.log(p,'::',c.map(q=>q[0].toFixed(5)+','+q[1].toFixed(5)+'('+q[2]+')').join('  ')||'NONE')}
