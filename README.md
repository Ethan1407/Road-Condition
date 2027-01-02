# 避封港

騎車出門前，先看哪裡封路。

**網站：https://road-condition.vercel.app**（免費、不用登入、沒有廣告）

- **封路地圖**：選日期和縣市，看哪裡因賽事、活動、施工、河濱管制或山區道路封閉，以及自行車能不能過。首頁先列接下來半年。
- **路線檢查**：放進 GPX 檔，看會在第幾公里、幾點遇到封路，也可以比較哪個時間出發影響最少。**檔案只在你的瀏覽器裡處理，不會上傳。**
- **活動行事曆**：全台自行車、路跑、鐵人賽事的日期、報名和封路狀態。

## 使用前請知道

- 這不是政府網站。資料可能有誤或延遲，請以主管機關公告和現場指揮為準。
- **沒有查到封路，不代表一定沒有。** 各縣市收錄的程度不同，網站的「關於」頁會寫明。
- 每筆資料都附原始公告的連結，並標出是政府已公告、主辦單位公布，還是推測。

## 回報錯誤

網站上每筆封路和活動都有「回報」。也可以直接[開一個 Issue](https://github.com/Ethan1407/Road-Condition/issues/new?template=report.yml)。請不要寫電話等個人資料。

發現資安問題請看 [SECURITY.md](SECURITY.md)，不要公開貼出來。

## 授權

- **資料**：各來源的授權不同，見 [DATA-LICENSE.md](DATA-LICENSE.md) 和網站的[授權頁](https://road-condition.vercel.app/licenses)。道路資料 © OpenStreetMap 貢獻者（ODbL），底圖由 OpenFreeMap 提供。
- **程式碼**：[MIT](LICENSE)。可以自由使用、修改和商用，只要保留著作權標示和授權文字。MIT 只管程式碼，不包含上面的資料。

---

## 給開發者

需要 Node.js 24。

    npm install
    npm run dev              # http://localhost:3000，包含還沒審核的草稿

用 Next.js、TypeScript 和 MapLibre。資料是 `data/` 裡的 JSON 檔，建置時檢查格式並產生網站讀取的檔案，沒有資料庫。

    政府和主辦單位的公告 → 每天自動收集 → data/drafts/（草稿）→ 人工審核 → data/closures/、data/events/ → 網站

### 檢查

    npm run typecheck
    npm run lint
    npm test
    npm run build            # 正式建置，不含草稿；瀏覽器測試用的就是它
    npm run e2e              # 使用電腦上的 Microsoft Edge
    npm run e2e:review       # 審核頁
    npm run check:site       # 檢查正式網站

### 收集和審核

    npm run update             # 取得 GitHub 最新草稿，再抓警廣路況；審核前先執行
    npm run collect:events     # 全台賽事
    npm run collect:closures   # 各縣市機關公告
    npm run collect:missing    # 重查缺資料的活動
    npm run completeness       # 活動還缺哪些資料
    npm run links              # 檢查來源連結是否失效

審核在 http://localhost:3000/review ，只有本機有，正式網站沒有這個頁面。自動收集只會新增草稿和狀態，不會改已核准的資料。

### 文件

| 文件 | 內容 |
|---|---|
| [docs/operations.md](docs/operations.md) | 平常要做的事、出問題怎麼處理、還原、設定聯絡方式 |
| [docs/review.md](docs/review.md) | 審核、更正和移除 |
| [docs/live-radio.md](docs/live-radio.md) | 由台灣的電腦轉送警廣和部分縣市公告 |
| [docs/sources.md](docs/sources.md) | 每個資料來源和使用條款 |
| [docs/launch.md](docs/launch.md) | 測試結果、用量估算、部署步驟 |
| [docs/decisions.md](docs/decisions.md) | 做過的決定和原因 |
| [docs/progress.md](docs/progress.md) | 目前進度 |
| `docs/archive/` | 舊規格和早期試作，程式沒有用到 |
