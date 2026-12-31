export type SourceGroup = "gov" | "organizer" | "other";
export const SOURCE_GROUPS: Record<SourceGroup, string> = { gov: "政府機關", organizer: "主辦單位", other: "媒體與其他" };
export type SourceRow = { name: string; group: SourceGroup; fetchedAt: string };
