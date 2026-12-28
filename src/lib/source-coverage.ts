// 六種封路在三個城市的資料來源，顯示在「關於」頁。null 代表沒有找到穩定的來源，要讓使用者知道。
import type { Closure } from "./schema.ts";
type Cities = { taipei: string | null; new_taipei: string | null; taoyuan: string | null };
export const SOURCE_COVERAGE: Record<Closure["category"], Cities> = {
  race: { taipei: "交通局、交通警察大隊、主辦單位", new_taipei: "交通局、主辦單位", taoyuan: "交通局、交警大隊、各警分局、主辦單位" },
  event: { taipei: "交通局、交通警察大隊、警廣", new_taipei: "交通局、警廣", taoyuan: "交通局、交警大隊、各警分局、警廣" },
  riverside: { taipei: "水利處", new_taipei: null, taoyuan: null },
  roadwork: { taipei: "新工處、警廣", new_taipei: "工務局、警廣", taoyuan: "新工處、養工處、警廣" },
  mountain: { taipei: "警廣、公路局（省道）", new_taipei: "警廣、公路局（省道）", taoyuan: "警廣、公路局（省道）" },
  floodgate: { taipei: "水利處（只有事先公告的關閉）", new_taipei: null, taoyuan: null },
};
