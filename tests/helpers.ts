import type { Closure, SportsEvent } from "../src/lib/schema.ts";
const source = { name: "測試來源", url: "https://example.com/a", fetchedAt: "2026-12-27T00:00:00+08:00" };
export const closure = (o: Partial<Closure> = {}): Closure => ({
  id: "test-c", title: "測試封路", category: "race", status: "confirmed", basis: "government", severity: "full", bicycleAccess: "unknown",
  windows: [{ start: "2026-12-31T22:00:00+08:00", end: "2027-01-01T03:00:00+08:00" }],
  segments: [{ name: "測試路", geometry: { type: "LineString", coordinates: [[121.5, 25], [121.51, 25]] }, extent: "exact", level: "ground", direction: "both" }],
  city: ["taipei"], sources: [source], verification: "verified", verifiedAt: "2026-12-27T00:00:00+08:00", ...o,
});
export const event = (o: Partial<SportsEvent> = {}): SportsEvent => ({
  id: "test-e", name: "測試賽事", sport: "cycling", startDate: "2027-01-10", venue: { name: "測試公園", city: "臺北市" }, distances: ["10K"],
  registration: {}, status: "scheduled", closureStatus: "not_announced", sources: [source], ...o,
});
