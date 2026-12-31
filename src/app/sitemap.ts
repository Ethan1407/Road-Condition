import type { MetadataRoute } from "next";
import { SITE_HOST } from "../lib/config.ts";
import { publishedEvents } from "../lib/published.ts";
const url = (path: string) => `https://${SITE_HOST}${path}`;
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: url("/"), changeFrequency: "daily", priority: 1 }, { url: url("/check"), changeFrequency: "monthly", priority: 0.8 },
    { url: url("/events"), changeFrequency: "daily", priority: 0.8 }, { url: url("/about"), changeFrequency: "monthly", priority: 0.3 },
    ...publishedEvents().map((e) => ({ url: url(`/events/${e.id}`), lastModified: e.sources.map((s) => s.fetchedAt).sort().at(-1)!, changeFrequency: "weekly" as const, priority: 0.5 })),
  ];
}
