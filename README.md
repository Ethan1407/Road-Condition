# 避封港

查全台某一天的封路，以及自行車、路跑、鐵人賽事。免費、非營利、不用登入。網址：https://road-condition.vercel.app

各縣市的資料多寡不同，分成「每天檢查」「部分收集」「基本」三級，網站會寫出你選的縣市是哪一級。沒有查到封路不代表一定沒有，請以主管機關公告和現場指揮為準。

測試結果和部署步驟見 `docs/launch.md`，審核說明見 `docs/review.md`，資料來源見 `docs/sources.md`，做過的決定見 `docs/decisions.md`。

## 在自己的電腦上看

需要 Node.js 24。在這個資料夾開終端機：

    npm install
    npm run dev

然後用瀏覽器打開 http://localhost:3000 。按 Ctrl+C 停止。
`npm run dev` 會包含尚未審核的草稿，頁面上方有黃色提示。

## 路線檢查

打開 http://localhost:3000/check ，選 GPX 檔、日期、出發時間和均速。GPX 只在瀏覽器裡處理。也可以比較一段期間裡哪個出發時間遇到的封路最少。
沒有現成的檔案時，可以用 `tests/fixtures/` 裡的測試路線。判斷門檻集中在 `src/lib/check-config.ts`。

## 即時狀況

看「今天」時，網站伺服器會查省道封閉示警和警廣通報，結果共用 5 分鐘。抓不到時顯示「目前無法取得」。河濱水門沒有可用的即時資料。

警廣常常不接受國外連線，所以可以由台灣的電腦轉送（警廣每週一次，GitHub 連不上的縣市公告每天一次）：執行 `npm run live:install` 安裝排程，`npm run live:status` 看有沒有成功，`npm run live:uninstall` 移除。說明見 `docs/live-radio.md`。

## 收集資料

    npm run collect:events     # 全台賽事
    npm run collect:closures   # 各縣市機關公告
    npm run collect:missing    # 重查缺資料的活動
    npm run completeness       # 列出活動還缺哪些資料
    npm run update             # 取得 GitHub 最新草稿，再抓警廣路況

**審核前先執行 `npm run update`。** 警廣的施工資料和部分機關從 GitHub 連不上，只能在自己的電腦上抓；超過 2 天沒抓，審核頁會提醒。

GitHub 每天早上 5 點多也會自動執行一次（`.github/workflows/collect.yml`），新草稿會直接提交到 `main`。要手動執行，到 GitHub 的 Actions 頁面，選「每天收集資料」，按 Run workflow。

只會新增或更新 `data/drafts/` 和 `data/status/`，不會改已核准的資料。

## 審核資料

用 `npm run dev` 後打開 http://localhost:3000/review ，分「封路」和「活動」兩區；活動可以整批核准。活動區的「缺資料的活動」可以貼上簡章文字，找出時間和距離後補進空白欄位；貼上的原文不會存檔。也可以用指令：

草稿在 `data/drafts/`。確認路線和時間都對之後：

    npm run approve -- 2026-12-31-taipei-new-year

草稿會移到 `data/closures/` 或 `data/events/`，並記下審核時間。可以一次給多個 id。封路和活動分開審核。

## 檢查

    npm run typecheck
    npm run lint
    npm test
    npm run build            # 正式建置，不含草稿；瀏覽器測試用的就是它
    npm run e2e              # 使用電腦上的 Microsoft Edge
    npm run e2e:review       # 審核頁

## 授權標示

道路線形與底圖資料 © OpenStreetMap 貢獻者（ODbL）。底圖由 OpenFreeMap 提供。政府資料依政府資料開放授權條款第 1 版標示，完整清單在網站的「關於」頁。
