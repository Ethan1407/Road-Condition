import { CONTACT_EMAIL, REPORT_FORM_URL, REPORT_URL, SITE_URL } from "./config.ts";
/** 要回報的那一筆。只有公開的標題、編號和網址，不含使用者的位置、路線或查詢條件 */
export type About = { title: string; id: string; path: string };
export type ReportLink = { kind: "form" | "email" | "github"; text: string; href: string };
/** 回報的方式，最方便的在前面。沒有填表單和信箱時只有 GitHub */
export function reportLinks(about?: About, to: { form: string | null; email: string | null } = { form: REPORT_FORM_URL, email: CONTACT_EMAIL }): ReportLink[] {
  const url = about ? SITE_URL + about.path : SITE_URL, title = about?.title.slice(0, 120) ?? "", id = about?.id ?? "", enc = encodeURIComponent, out: ReportLink[] = [];
  const body = about ? `標題：${title}\n編號：${id}\n網址：${url}\n\n哪裡有誤：\n` : "";
  if (to.form) out.push({ kind: "form", text: "填表單", href: to.form.replaceAll("{title}", enc(title)).replaceAll("{id}", enc(id)).replaceAll("{url}", enc(url)) });
  if (to.email) out.push({ kind: "email", text: "寄信", href: `mailto:${to.email}?subject=${enc(`回報：${title || "網站"}`)}&body=${enc(body)}` });
  out.push({ kind: "github", text: "到 GitHub 回報（要有帳號）", href: about ? `${REPORT_URL}&title=${enc(`［回報］${title}`)}&what=${enc(body)}` : REPORT_URL });
  return out;
}
