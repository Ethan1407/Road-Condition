import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NOTICE_SOURCES } from "../scripts/collect/notices.ts";
import { canRead } from "../src/lib/no-read.ts";

const files = (dir: string): string[] => fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile());
describe("授權", () => {
  it("腳本不得連到底圖服務：對方不允許用自動方式收集資料", () => { expect(files("scripts").filter((f) => /tiles\.openfreemap\.org|BASEMAP_STYLE/.test(fs.readFileSync(f, "utf8")))).toEqual([]); });
  it("robots.txt 禁止的桃園交警大隊已停用，也不會從其他地方讀", () => { for (const id of ["tytpd", "tytpdinfo"]) expect(NOTICE_SOURCES.find((s) => s.id === id)!.refuses, id).toBe(true); expect(canRead("https://traffic2.tyhp.gov.tw/index-15")).toBe(false); });
});
