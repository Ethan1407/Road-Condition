import { chromium } from "@playwright/test"; import { spawn } from "node:child_process"; import fs from "node:fs";
const O="test-results/v"; fs.mkdirSync(O,{recursive:true});
const srv=spawn(process.execPath,["node_modules/next/dist/bin/next","start","-p","3111"],{stdio:"ignore"});
for(let i=0;i<60;i++){try{if((await fetch("http://localhost:3111/about")).ok)break}catch{}await new Promise(r=>setTimeout(r,300))}
const b=await chromium.launch({channel:"msedge",args:["--enable-unsafe-swiftshader"]});
const shot=async(name,url,w,h,scheme,act)=>{const c=await b.newContext({viewport:{width:w,height:h},colorScheme:scheme,locale:"zh-TW",serviceWorkers:"block"});const p=await c.newPage();const errs=[];p.on("console",m=>{if(m.type()==="error")errs.push(m.text().slice(0,200))});p.on("pageerror",e=>errs.push(String(e).slice(0,300)));
 try{await p.goto("http://localhost:3111"+url);if(act)await act(p);await p.waitForTimeout(3500);await p.screenshot({path:`${O}/${name}.png`});}catch(e){errs.push("ACT "+String(e).slice(0,300))}
 const over=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);console.log(name,"over",over,errs);await c.close()};
const only=process.argv.slice(2);
const L=[["home-m","/",390,844,"light"],["home-d","/",1440,900,"light"],["home-m-dark","/",390,844,"dark"],["home-d-dark","/?range=month",1440,900,"dark"],
["open-m","/",390,844,"light",async p=>{await p.locator(".summary-toggle").click()}],
["sel-m","/?date=2027-01-10",360,740,"light",async p=>{await p.waitForTimeout(1500);await p.locator(".item h2 button").first().click()}],
["check-m","/check",390,844,"light",async p=>{await p.getByText("看範例路線").click();await p.locator(".finder>summary").click();await p.locator(".cells").waitFor()}],
["check-d","/check",1440,900,"dark",async p=>{await p.getByText("看範例路線").click();await p.locator(".finder>summary").click();await p.locator(".cells").waitFor()}],
["events-m","/events",390,844,"light"],["events-d","/events",1440,900,"dark"],["about-m","/about",390,844,"dark"],["event-d","/events/2027-good-morning-taipei",768,1024,"light"]];
await Promise.all([0,1,2].map(async k=>{for(let i=k;i<L.length;i+=3)if(!only.length||only.includes(L[i][0]))await shot(...L[i])}));
await b.close();srv.kill();
