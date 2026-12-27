// 臺北市交通局公告列表：只取標題、日期和連結，用來提醒可能漏掉的封路。
import { text } from "./events.ts";
export type Notice = { title: string; url: string; date: string };
export function parseNotices(h: string): Notice[] {
  return h.split(/<tr\b/).slice(1).flatMap((r) => {
    const a = /<a href="(News_Content\.aspx[^"]*)"[^>]*>([\s\S]*?)<\/a>/.exec(r), d = /(\d{3})-(\d{2})-(\d{2})/.exec(text(r.replace(/<a[\s\S]*?<\/a>/, ""))); if (!a || !d) return [];
    return [{ title: text(a[2]!), url: new URL(a[1]!.replaceAll("&amp;", "&"), "https://dot.gov.taipei/").href, date: `${+d[1]! + 1911}-${d[2]}-${d[3]}` }];
  });
}
