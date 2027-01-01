export type SourceGroup = "gov" | "organizer" | "other";
export const SOURCE_GROUPS: Record<SourceGroup, string> = { gov: "政府機關", organizer: "主辦單位", other: "媒體與其他" };
export type SourceRow = { name: string; group: SourceGroup; fetchedAt: string };
/** 查證用的法條和行事曆，不是封路或活動的來源 */
export const REFERENCE = /處罰條例|安全規則|行政程序法|辦公日曆/;
/** 畫面上分成「公告來源」和「判斷依據」。只有依據、沒有公告時，依據也要直接看得到 */
export function splitSources<T extends { name: string }>(list: readonly T[]): { notices: T[]; basis: T[] } {
  const notices = list.filter((s) => !REFERENCE.test(s.name)), basis = list.filter((s) => REFERENCE.test(s.name));
  return notices.length ? { notices, basis } : { notices: basis, basis: [] };
}
