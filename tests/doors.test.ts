import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { Doors, fromTwd97, parseDoors } from "../scripts/collect/doors.ts";
import { parseSections, River, type Landmarks } from "../scripts/collect/river.ts";

const row = (lane: string, alley: string, no: string, x: number, y: number) => `63000,63000080,木新里,030,木新路二段,,${lane},${alley},${no},${x},${y}`;
const csv = ["省市縣市代碼,鄉鎮市區代碼,村里,鄰,街路段,地區,巷,弄,號,橫座標,縱座標", row("１６１巷", "１９弄", "１號", 307489.9, 2763990.7), row("７９巷", "１２弄", "１８號", 307629.0, 2764144.2), row("７９巷", "１２弄", "１８號二樓", 307629.0, 2764144.2), row("", "", "９之１號", 307600, 2764100)].join("\n");
const book = parseDoors(csv), doors = new Doors(book);
describe("門牌", () => {
  it("座標換算和官方里程牌一致（誤差 1 公尺內）", () => { const [x, y] = fromTwd97(301584.084, 2776664.834); expect(Math.abs(x - 121.5114367) * 100890).toBeLessThan(1); expect(Math.abs(y - 25.09741215) * 110770).toBeLessThan(1); });
  it("樓層合併，只留號和座標", () => { expect(Object.keys(book["木新路二段"]!)).toEqual(["161巷19弄1號", "79巷12弄18號", "9之1號"]); expect(JSON.stringify(book)).not.toContain("木新里"); });
  it("前面黏著公園名、後面省略路名都找得到", () => { expect(doors.find("道南河濱木新路2段161巷19弄1號")?.name).toBe("木新路二段161巷19弄1號"); expect(doors.find("79巷12弄18號", "木新路二段161巷19弄1號")?.name).toBe("木新路二段79巷12弄18號"); });
  it("查不到的號碼不猜；只寫巷弄用整條巷弄", () => { expect(doors.find("木新路二段79巷12弄99號")).toBeNull(); expect(doors.find("不存在路5號")).toBeNull(); expect(doors.find("木新路二段79巷底")?.any).toHaveLength(1); });
  it("水防道路用門牌定位時只列候選", () => { const river = new River(JSON.parse(fs.readFileSync("scripts/collect/landmarks.json", "utf8")) as Landmarks, doors), [s] = parseSections("木新路二段161巷19弄1號至79巷12弄18號水防道路"); expect(s!.cycle).toBe(false); expect(river.find(s!).map((x) => x.along)).toEqual(["景美溪河濱自行車道(右岸)"]); });
});
