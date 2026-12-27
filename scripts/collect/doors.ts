// 臺北市門牌位置：公告寫「某路 79 巷 12 弄 18 號」時找出座標。資料由 npm run doors 產生，只存在使用者的電腦。
import type { LngLat } from "../../src/lib/gpx.ts";
import type { Landmark } from "./river.ts";
import { roadKey } from "./routes.ts";

/** 路名 → 「79巷12弄18號」→ 座標 */
export type DoorBook = Record<string, Record<string, LngLat>>;
/** TWD97（121 分帶）→ 經緯度 */
export function fromTwd97(E: number, N: number): LngLat {
  const a = 6378137, f = 1 / 298.257222101, k0 = 0.9999, e2 = 2 * f - f * f, ep = e2 / (1 - e2), e1 = (1 - Math.sqrt(1 - e2)) / (1 + Math.sqrt(1 - e2));
  const mu = N / k0 / (a * (1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256)), p = mu + ((3 * e1) / 2 - (27 * e1 ** 3) / 32) * Math.sin(2 * mu) + ((21 * e1 ** 2) / 16 - (55 * e1 ** 4) / 32) * Math.sin(4 * mu) + ((151 * e1 ** 3) / 96) * Math.sin(6 * mu);
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2, C = ep * c * c, n = a / Math.sqrt(1 - e2 * s * s), r = (a * (1 - e2)) / (1 - e2 * s * s) ** 1.5, d = (E - 250000) / (n * k0);
  const lat = p - ((n * Math.tan(p)) / r) * (d ** 2 / 2 - ((5 + 3 * t + 10 * C - 4 * C * C - 9 * ep) * d ** 4) / 24), lng = (d - ((1 + 2 * t + C) * d ** 3) / 6 + ((5 - 2 * C + 28 * t - 3 * C * C + 8 * ep + 24 * t * t) * d ** 5) / 120) / c;
  return [+(121 + (lng * 180) / Math.PI).toFixed(5), +((lat * 180) / Math.PI).toFixed(5)];
}
/** 欄位：縣市代碼、行政區代碼、村里、鄰、街路段、地區、巷、弄、號、橫座標、縱座標。只留路名、號和座標，樓層合併 */
export function parseDoors(csv: string): DoorBook {
  const out = new Map<string, Map<string, LngLat>>();
  for (const l of csv.split(/\r?\n/).slice(1)) {
    const c = l.split(","); if (c.length !== 11 || !c[4] || !+c[9]! || !+c[10]!) continue; const no = /^[\d之]+號/.exec(c[8]!.normalize("NFKC"))?.[0]; if (!no) continue;
    const road = roadKey(c[4]), key = `${c[6]}${c[7]}`.normalize("NFKC") + no, m = out.get(road) ?? out.set(road, new Map()).get(road)!; if (!m.has(key)) m.set(key, fromTwd97(+c[9]!, +c[10]!));
  }
  return Object.fromEntries([...out].map(([r, m]) => [r, Object.fromEntries(m)]));
}
const ROAD = /[\p{Script=Han}]{1,8}?(?:大道|路|街)(?:[一二三四五六七八九十]段)?/gu, NO = /((?:\d+巷)?(?:\d+弄)?)(?:(\d+(?:之\d+)?)號|(底)?)/g;
export class Doors {
  private book: DoorBook;
  constructor(book: DoorBook) { this.book = book; }
  /** 路名前面常黏著公園名，從長到短找 */
  private road(s: string): string | null { for (const m of [...s.matchAll(ROAD)].reverse()) for (let i = 0; i < m[0].length - 2; i++) if (this.book[m[0].slice(i)]) return m[0].slice(i); return null; }
  /** 「至」後面常省略路名，沿用前面那條路。只寫到巷弄時，整條巷弄的門牌都算 */
  find(s: string, before = ""): Landmark | null {
    const t = roadKey(s), own = this.road(t), road = own ?? this.road(roadKey(before)); if (!road) return null; const rest = own ? t.slice(t.lastIndexOf(own) + own.length) : t, book = this.book[road]!;
    for (const m of rest.matchAll(NO)) {
      if (!m[1] && !m[2]) continue; if (!own && m.index > 0) return null; const name = `${road}${m[1]}${m[2] ? `${m[2]}號` : ""}`;
      if (m[2]) { const p = book[`${m[1]}${m[2]}號`]; return p ? { kind: "door", name, p } : null; }
      const all = Object.entries(book).filter(([k]) => k.startsWith(m[1]!)).map(([, p]) => p); return all.length ? { kind: "door", name, p: all[0]!, any: all } : null;
    }
    return null;
  }
}
