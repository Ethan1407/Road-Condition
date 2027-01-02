import { describe, expect, it } from "vitest";
import { GpxError, parseGpx } from "../src/lib/gpx.ts";
import { CHECK } from "../src/lib/check-config.ts";

const enc = (s: string) => new TextEncoder().encode(s);
const pts = (a: [number, number][], tag = "trkpt") => a.map(([lat, lon]) => `<${tag} lat="${lat}" lon="${lon}"/>`).join("");
const gpx = (body: string) => enc(`<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`);
const A: [number, number][] = [[25, 121.5], [25, 121.501], [25, 121.502]], B: [number, number][] = [[25.01, 121.5], [25.01, 121.501]];
const message = (b: Uint8Array) => { try { parseGpx(b); } catch (e) { expect(e).toBeInstanceOf(GpxError); return (e as Error).message; } throw new Error("應該要失敗"); };

describe("GPX 解析", () => {
  it("沒有時間戳的軌跡", () => { const r = parseGpx(gpx(`<trk><name>河濱</name><trkseg>${pts(A)}</trkseg></trk>`)); expect(r.pieces).toEqual([[[121.5, 25], [121.501, 25], [121.502, 25]]]); expect(r.name).toBe("河濱"); expect(r.notices).toEqual([]); });
  it("多個 segment 不相連，並提示", () => { const r = parseGpx(gpx(`<trk><trkseg>${pts(A)}</trkseg><trkseg>${pts(B)}</trkseg></trk>`)); expect(r.pieces).toHaveLength(2); expect(r.gaps).toHaveLength(1); });
  it("相鄰的 segment 首尾相接時不用提示", () => { const r = parseGpx(gpx(`<trk><trkseg>${pts(A.slice(0, 2))}</trkseg><trkseg>${pts(A.slice(1))}</trkseg></trk>`)); expect(r.pieces).toHaveLength(2); expect(r.gaps).toHaveLength(0); });
  it("支援 rte", () => { expect(parseGpx(gpx(`<rte>${pts(A, "rtept")}</rte>`)).pieces[0]).toHaveLength(3); });
  it("同時有 trk 和 rte 時只用 trk 並提示，避免同一條路算兩次", () => { const r = parseGpx(gpx(`<rte>${pts(A, "rtept")}</rte><trk><trkseg>${pts(A)}</trkseg></trk>`)); expect(r.pieces).toHaveLength(1); expect(r.notices.join()).toContain("規劃路線"); });
  it("多條軌跡會提示接續計算", () => { expect(parseGpx(gpx(`<trk><trkseg>${pts(A)}</trkseg></trk><trk><trkseg>${pts(B)}</trkseg></trk>`)).notices.join()).toContain("2 條"); });
  it("相鄰點距離異常大時切開", () => { const r = parseGpx(gpx(`<trk><trkseg>${pts([...A, [25.1, 121.6], [25.1, 121.601]])}</trkseg></trk>`)); expect(r.pieces).toHaveLength(2); expect(r.gaps[0]!.meters).toBeGreaterThan(10_000); });
  it("命名空間前綴、單引號屬性、CDATA 名稱", () => { const r = parseGpx(enc(`<g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:name><![CDATA[<b>x</b>]]></g:name><g:trkseg><g:trkpt lat='25' lon='121.5'></g:trkpt><g:trkpt lat='25' lon='121.501'></g:trkpt></g:trkseg></g:trk></g:gpx>`)); expect(r.name).toBe("<b>x</b>"); expect(r.pieces[0]).toHaveLength(2); });
  it("只取路線自己的名稱，不取航點的", () => { expect(parseGpx(gpx(`<wpt lat="25" lon="121"><name>家</name></wpt><trk><name>路線</name><trkseg><trkpt lat="25" lon="121.5"><name>點</name></trkpt><trkpt lat="25" lon="121.501"/></trkseg></trk>`)).name).toBe("路線"); });
  it("UTF-16 檔案", () => { const s = `<?xml version="1.0" encoding="UTF-16"?><gpx><trk><trkseg>${pts(A)}</trkseg></trk></gpx>`, b = new Uint8Array(2 + s.length * 2); b.set([0xff, 0xfe]); [...s].forEach((c, i) => { b[2 + i * 2] = c.charCodeAt(0); }); expect(parseGpx(b).pieces[0]).toHaveLength(3); });
  it("空檔", () => { expect(message(enc(""))).toContain("空的"); expect(message(enc("  \n"))).toContain("空的"); });
  it("壞檔、截斷的檔案", () => { expect(message(enc("<gpx><trk><trkseg>"))).toContain("不完整"); expect(message(enc("<gpx><trk></gpx>"))).toContain("損壞"); });
  it("不是 GPX", () => { expect(message(enc("hello"))).toContain("不是 GPX"); expect(message(enc("<kml></kml>"))).toContain("不是 GPX"); expect(message(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]))).toContain("不是 GPX"); });
  it("只有航點或只有一個點", () => { expect(message(gpx(`<wpt lat="25" lon="121"/>`))).toContain("沒有路線"); expect(message(gpx(`<trk><trkseg>${pts(A.slice(0, 1))}</trkseg></trk>`))).toContain("沒有路線"); });
  it("壞座標略過並提示；全部都壞就失敗", () => { expect(parseGpx(gpx(`<trk><trkseg>${pts(A)}<trkpt lat="abc" lon="1"/><trkpt lat="95" lon="1"/></trkseg></trk>`)).notices.join()).toContain("2 個點"); expect(message(gpx(`<trk><trkseg><trkpt lat="" lon=""/><trkpt/></trkseg></trk>`))).toContain("沒有路線"); });
  it("超過 10 MB", () => { expect(message(new Uint8Array(10 * 1024 * 1024 + 1))).toContain("10 MB"); });
  it("實體展開攻擊不會展開", () => { const m = message(enc(`<!DOCTYPE gpx [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;">]><gpx><trk><name>&b;</name><trkseg>${pts(A)}</trkseg></trk></gpx>`)); expect(m).toContain("損壞"); });
});
describe("很大或很怪的檔案不會讓頁面當掉", () => {
  it("28 萬個點在 5 秒內讀完", () => { const many = Array.from({ length: 280_000 }, (_, i): [number, number] => [+(25 + (i % 5000) * 1e-5).toFixed(5), 121.5]), file = gpx(`<trk><trkseg>${pts(many)}</trkseg></trk>`); expect(file.length).toBeLessThan(CHECK.maxBytes); const t = performance.now(), r = parseGpx(file); expect(performance.now() - t).toBeLessThan(5000); expect(r.pieces.flat().length).toBe(280_000); });
  it("包了兩萬層標籤", () => { expect(parseGpx(gpx(`<extensions>${"<a>".repeat(20_000)}${"</a>".repeat(20_000)}</extensions><trk><trkseg>${pts(A)}</trkseg></trk>`)).pieces[0]).toHaveLength(3); });
  it("多層實體：不展開，直接說檔案不能用", () => { const lol = Array.from({ length: 9 }, (_, i) => `<!ENTITY l${i + 1} "${`&l${i};`.repeat(10)}">`).join(""); expect(message(enc(`<!DOCTYPE gpx [<!ENTITY l0 "lol">${lol}]><gpx><trk><name>&l9;</name><trkseg>${pts(A)}</trkseg></trk></gpx>`))).toContain("損壞"); });
  it("少了經緯度屬性就略過", () => { const r = parseGpx(gpx(`<trk><trkseg>${pts(A)}<trkpt/><trkpt lat="25"/></trkseg></trk>`)); expect(r.pieces[0]).toHaveLength(3); expect(r.notices.join()).toContain("2 個點"); });
  it("東京的路線照樣讀得出來，由畫面說明在範圍外", () => { expect(parseGpx(gpx(`<trk><trkseg>${pts([[35.68, 139.76], [35.681, 139.76]])}</trkseg></trk>`)).pieces).toHaveLength(1); });
});
