# 避封港

查雙北、桃園某一天的封路，以及全台的自行車、路跑、鐵人賽事。免費、非營利、不用登入。

階段 1（本機網站）、階段 2（路線檢查）和階段 3（本機審核工具，說明見 `docs/review.md`）已完成，還沒有上線。

## 在自己的電腦上看

需要 Node.js 24。在這個資料夾開終端機：

    npm install
    npm run dev

然後用瀏覽器打開 http://localhost:3000 。按 Ctrl+C 停止。
`npm run dev` 會包含尚未審核的草稿，頁面上方有黃色提示。

## 路線檢查

打開 http://localhost:3000/check ，選 GPX 檔、日期、出發時間和均速。GPX 只在瀏覽器裡處理。
沒有現成的檔案時，可以用 `tests/fixtures/` 裡的測試路線。判斷門檻集中在 `src/lib/check-config.ts`。

## 收集資料

    npm run collect:events     # 全台賽事
    npm run collect:closures   # 臺北、新北機關公告
    npm run update             # 取得 GitHub 最新草稿，再抓警廣路況

**審核前先執行 `npm run update`。** 警廣從 GitHub 連不上，只能在自己的電腦上抓；超過 2 天沒抓，審核頁會提醒。

GitHub 每天早上 5 點多也會自動執行一次（`.github/workflows/collect.yml`），新草稿會直接提交到 `main`。要手動執行，到 GitHub 的 Actions 頁面，選「每天收集資料」，按 Run workflow。

只會新增或更新 `data/drafts/` 和 `data/status/`，不會改已核准的資料。

## 審核資料

用 `npm run dev` 後打開 http://localhost:3000/review ，分「封路」和「活動」兩區；活動可以整批核准。也可以用指令：

草稿在 `data/drafts/`。確認路線和時間都對之後：

    npm run approve -- 2026-12-31-taipei-new-year

草稿會移到 `data/closures/` 或 `data/events/`，並記下審核時間。可以一次給多個 id。封路和活動分開審核。

## 檢查

    npm run typecheck
    npm run lint
    npm test
    npm run build            # 正式建置，不含草稿；瀏覽器測試用的就是它
    npm run e2e              # 使用電腦上的 Microsoft Edge

## 授權標示

道路線形與底圖資料 © OpenStreetMap 貢獻者（ODbL）。底圖由 OpenFreeMap 提供。
