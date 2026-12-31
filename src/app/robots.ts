import type { MetadataRoute } from "next";
import { SITE_HOST } from "../lib/config.ts";
export default function robots(): MetadataRoute.Robots { return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `https://${SITE_HOST}/sitemap.xml` }; }
