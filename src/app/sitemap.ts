import type { MetadataRoute } from "next";
import { SITE_HOST } from "../lib/config.ts";
import { addDays, today } from "../lib/time.ts";
import { publishedEvents } from "../lib/published.ts";
const url = (path: string) => `https://${SITE_HOST}${path}`;
/** 辦完的活動優先順序降低，超過 90 天的最低 */
export const rank = (end: string, now: string) => (end >= now ? { changeFrequency: "weekly" as const, priority: 0.5 } : end >= addDays(now, -90) ? { changeFrequency: "monthly" as const, priority: 0.2 } : { changeFrequency: "yearly" as const, priority: 0.1 });
export default function sitemap(): MetadataRoute.Sitemap {
  const now = today(); return [
    { url: url("/"), changeFrequency: "daily", priority: 1 }, { url: url("/check"), changeFrequency: "monthly", priority: 0.8 },
    { url: url("/events"), changeFrequency: "daily", priority: 0.8 }, ...["/about", "/privacy", "/terms", "/licenses", "/changes"].map((p) => ({ url: url(p), changeFrequency: "monthly" as const, priority: 0.3 })),
    ...publishedEvents().map((e) => ({ url: url(`/events/${e.id}`), lastModified: e.sources.map((s) => s.fetchedAt).sort().at(-1)!, ...rank(e.endDate ?? e.startDate, now) })),
  ];
}
