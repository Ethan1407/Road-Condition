// 「關於」頁的來源列表：同一個機關或網站合併成一列。只在建置時使用。
import type { SourceGroup, SourceRow } from "./source-types.ts";

type Info = [name: string, group: SourceGroup];
const SITES: Record<string, Info> = {
  "heo.gov.taipei": ["臺北市政府工務局水利工程處", "gov"], "nco.gov.taipei": ["臺北市政府工務局新建工程處", "gov"], "dot.gov.taipei": ["臺北市政府交通局", "gov"], "roadsafety.taipei": ["臺北市政府交通局", "gov"],
  "td.police.gov.taipei": ["臺北市交通警察大隊", "gov"], "2027newyear.travel.taipei": ["臺北市政府觀光傳播局", "gov"], "newtaipei.travel": ["新北市政府觀光旅遊局", "gov"], "publicwork.ntpc.gov.tw": ["新北市政府工務局", "gov"],
  "opc.tycg.gov.tw": ["桃園市政府新建工程處", "gov"], "thb.gov.tw": ["交通部公路局", "gov"], "taipeicitymarathon.com": ["臺北馬拉松", "organizer"],
  "ctrun.com.tw": ["全統運動報名網", "organizer"], "ctta.org.tw": ["中華民國鐵人三項運動協會", "organizer"], "ctau.org.tw": ["中華民國超級馬拉松運動協會", "organizer"], "cycling.org.tw": ["中華民國自由車協會", "organizer"], "cyclist.org.tw": ["中華民國自行車騎士協會", "organizer"],
  "taiwanbike.org": ["中華民國自行車協會", "organizer"], "twbike.org": ["台灣自行車協會", "organizer"], "sportsnet.org.tw": ["中華民國路跑協會", "organizer"], "neverstop.org.tw": ["NeverStop／臺北市自由車協會", "organizer"], "ironman.org.tw": ["臺灣鐵人運動協會", "organizer"],
  "challenge-taiwan.com": ["Challenge Taiwan", "organizer"], "cimarathon.china-airlines.com": ["華航馬拉松", "organizer"], "evaairrun.com": ["長榮航空馬拉松", "organizer"], "garmin.com.tw": ["Garmin Run", "organizer"], "letsrun.tw": ["Let's Run", "organizer"],
  "ltsports.com.tw": ["LTSports", "organizer"], "mad.madbackclub.tw": ["瘋系列", "organizer"], "lovbitw.com": ["瘋系列", "organizer"], "malteserun.com": ["線條小狗路跑", "organizer"], "nanshanrun.com": ["NS RUN", "organizer"], "natgeomedia.com": ["國家地理野生動物路跑", "organizer"],
  "nb10krun.com": ["NB 10K", "organizer"], "ntcja.org": ["淡水河正念悠遊跑", "organizer"], "psr2026.pocari.com.tw": ["寶礦力路跑", "organizer"], "scbmarathon.com": ["渣打臺北公益馬拉松", "organizer"], "shuangximarathon.com.tw": ["雙溪馬拉松", "organizer"], "superace-sport.com": ["SUPERACE", "organizer"],
  "taipeicityrun.com": ["台北城市路跑賽", "organizer"], "taiwankom.org": ["臺灣 KOM", "organizer"], "tstgroup.com.tw": ["tSt 鐵人賽", "organizer"], "wanjinshi-marathon.com.tw": ["新北市萬金石馬拉松", "organizer"], "womenruntpe.com": ["台新新光女子路跑", "organizer"],
  "taipei-wine-marathon-visual-2026.chienhuaihsu.chatgpt.site": ["台北紅酒馬拉松活動頁", "organizer"], "pe.ntu.edu.tw": ["國立臺灣大學", "organizer"], "m.ntu.edu.tw": ["國立臺灣大學", "organizer"], "docs.google.com": ["主辦單位公開的簡章和路線圖", "organizer"], "google.com": ["主辦單位公開的簡章和路線圖", "organizer"],
  "taipeimarathon.org.tw": ["跑者廣場全國賽會", "other"], "ctyeh.com": ["CT Yeh 賽事表", "other"], "paobaodao.com": ["跑寶島", "other"], "marathonsworld.com": ["馬拉松世界", "other"], "myswiss.life": ["PERNATON 賽事列表", "other"], "raceshot.app": ["運動拍檔 RaceShot", "other"],
  "joinnow.com.tw": ["Joinnow 一起報名", "other"], "lohasnet.tw": ["樂活報名網", "other"], "sportaiwan.com": ["SporTaiwan 報名網", "other"], "accupass.com": ["ACCUPASS", "other"], "beclass.com": ["BeClass", "other"], "bhuntr.com": ["獎金獵人", "other"], "fltmkt.kktix.cc": ["KKTIX", "other"], "eventpal.com.tw": ["活動咖 EventPal", "other"],
  "focusline.com.tw": ["FocusLine", "other"], "fun3sport.com": ["fun3sport", "other"], "kaimaiday.com": ["開賣DAY", "other"], "eventgo.tw": ["EventGo", "other"], "don1don.com": ["動一動", "other"],
  "cna.com.tw": ["中央社", "other"], "news.ltn.com.tw": ["自由時報", "other"], "udn.com": ["聯合新聞網", "other"], "money.udn.com": ["經濟日報", "other"], "ettoday.net": ["ETtoday", "other"], "nownews.com": ["NOWnews", "other"], "ctinews.com": ["中天新聞網", "other"], "news.pchome.com.tw": ["PChome 新聞（轉載市府新聞稿）", "other"],
  "n.yam.com": ["蕃新聞", "other"], "travel.yam.com": ["輕旅行", "other"], "mypeoplevol.com": ["民眾新聞網", "other"], "tw.news.yahoo.com": ["Yahoo 新聞", "other"], "hk.sports.yahoo.com": ["Yahoo 新聞", "other"], "scooptw.com": ["臺灣郵報", "other"], "peoplenews.tw": ["民報", "other"], "lifenews.com.tw": ["民生電子報", "other"],
  "contentplatform.info": ["報新聞", "other"], "ksnews.com.tw": ["更生新聞網", "other"], "taiwanreports.com": ["taiwanreports", "other"], "gnn.gamer.com.tw": ["巴哈姆特", "other"], "goutplay.com": ["走趣玩", "other"], "yololab.net": ["YOLO LAB", "other"],
};
/** 查證用的法條和行事曆，不是封路或活動的來源 */
const REFERENCE = /處罰條例|安全規則|行政程序法|辦公日曆/;
const ORDER: SourceGroup[] = ["gov", "organizer", "other"];

function site(name: string, url: string): Info {
  const host = new URL(url).host.replace(/^www\./, "");
  if (host === "data.gov.tw") return [name.startsWith("警廣") ? "內政部警政署警察廣播電臺（即時路況）" : name.replace(/（.*$/, ""), "gov"];
  if (/^TDX|tdx\.transportdata/.test(name + host)) return ["交通部 TDX 運輸資料流通服務", "gov"];
  return SITES[host] ?? (/(^|\.)gov\.tw$|\.gov\.taipei$/.test(host) ? [name.replace(/[（：:].*$/, ""), "gov"] : [name.replace(/[（：:].*$/, "") || host, "other"]);
}
export function groupSources(all: { name: string; url: string; fetchedAt: string }[]): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  for (const s of all) {
    if (REFERENCE.test(s.name)) continue;
    const [name, group] = site(s.name, s.url), old = rows.get(name);
    if (!old) rows.set(name, { name, group, fetchedAt: s.fetchedAt }); else if (old.fetchedAt < s.fetchedAt) old.fetchedAt = s.fetchedAt;
  }
  return [...rows.values()].sort((a, b) => ORDER.indexOf(a.group) - ORDER.indexOf(b.group) || a.name.localeCompare(b.name, "zh-Hant"));
}
