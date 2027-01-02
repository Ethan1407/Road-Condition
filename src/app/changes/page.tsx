import type { Metadata } from "next";
import { CHANGES } from "../../lib/changes.ts";
import { pageMeta } from "../../lib/meta.ts";
import { longDate } from "../../lib/time.ts";
export const metadata: Metadata = pageMeta("更正紀錄", "避封港重要的資料更正和網站更新。", "/changes");
export default function Page() {
  const days = [...new Set(CHANGES.map((c) => c.date))];
  return <div className="page prose"><h1>更正紀錄</h1><p>這裡只列會影響你判斷的更正和更新。</p>{days.map((d) => <section key={d}><h2>{longDate(d)}</h2><ul>{CHANGES.filter((c) => c.date === d).map((c) => <li key={c.text}><b>{c.kind}</b>：{c.text}</li>)}</ul></section>)}</div>;
}
