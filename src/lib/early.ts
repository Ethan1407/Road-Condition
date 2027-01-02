// 首頁的封路資料在頁首就開始抓，不等程式下載完；client.ts 直接接手同一次下載，所以不會抓兩次。
// 不用 <link rel="preload">：WebKit 會再抓一次，寫在伺服器元件裡還會讓其他頁也跟著下載。
import { DATA_BASE } from "./data-base.ts";
export type Early = Partial<Record<string, Promise<Response>>>;
const FILES = ["index.json", "closures/soon.json"];
/** 指定了某個日期的網址不先抓：過去的日期用不到合併檔 */
export const EARLY_SCRIPT = `if(location.pathname==="/"&&!/[?&]date=\\d/.test(location.search)){window.__early={};${JSON.stringify(FILES)}.forEach(function(f){(window.__early[f]=fetch(${JSON.stringify(DATA_BASE)}+"/"+f,{priority:"low"})).catch(function(){})})}`;
/** 拿走先抓的那一次；每個檔案只給一次，重試時才會重新下載 */
export function takeEarly(file: string): Promise<Response> | undefined {
  const all = (globalThis as { __early?: Early }).__early, p = all?.[file]; if (all) delete all[file]; return p;
}
