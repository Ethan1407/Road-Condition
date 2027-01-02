# 由台灣的電腦轉送：警廣通報和地方公告

警廣的開放資料從 GitHub 和 Vercel 都連不上，也不允許網頁直接讀取，所以由一台在台灣的電腦定時抓取，整理後送到 GitHub。

```
警廣 →（你的電腦，每週一 22:00）→ GitHub 的 live-data 分支 → 網站的 /api/live
```

有些縣市的公告網站也是這樣：從 GitHub 連不上，從台灣的電腦可以。同一個排程每天抓一次，送到同一個分支，GitHub 隔天早上收集時讀進草稿，照平常的流程審核。

```
縣市公告 →（你的電腦，每天 22:00）→ live-data 分支 → GitHub 每天的收集 → 草稿 → 人工審核
```

警廣通報的讀取順序：直接連警廣（最多等 3 秒）→ `live-data` 的檔案 → TDX 省道事件（有金鑰才有）。

## 指令

| 指令 | 作用 |
|---|---|
| `npm run live:once` | 手動送一次。20 分鐘內送過就略過 |
| `npm run live:notices` | 手動抓一次地方公告並送出。加 `-- --dry` 只顯示結果，不送出 |
| `npm run live:install` | 在 Windows 工作排程器建立每天晚上 10 點的工作：每天抓地方公告；警廣每週一送一次，沒送成就隔天再試。那時電腦沒開，會在下次開機登入後補做。不會跳出視窗，只用你目前的權限，不需要系統管理員。**2027-01-01 以前裝過的要再執行一次**，舊的排程只送警廣 |
| `npm run live:status` | 顯示有沒有安裝、上次成功時間和上次錯誤，不會改動電腦 |
| `npm run live:uninstall` | 移除上面的工作 |

結果寫在 `.cache/live-radio.json`，裡面有上次成功的時間和錯誤訊息。電腦關機、睡眠或登出時不會送，網站會依下表顯示。

| 距離上次抓取 | 網站顯示 |
|---|---|
| 45 分鐘內 | 正常顯示，寫出抓取時間 |
| 45 分鐘到 3 小時 | 顯示內容，標「資料可能已過時」 |
| 超過 3 小時，或警廣 6 小時沒有新通報 | 「目前無法取得，不代表沒有坍方」 |

每週只送一次，所以網站只有送出後 3 小時內看得到警廣通報，其他時間顯示「目前無法取得」。出門前想看最新的，執行 `npm run live:once`。

搬動專案資料夾或重裝 Node.js 後，要再執行一次 `npm run live:install`。

## 地方公告

- 只抓 GitHub 連不上的機關，名單依 GitHub 最近一次的抓取紀錄自動決定。GitHub 又抓得到時就不再代抓。
- 網站回 403 拒絕的（新竹市交通處）已停用，GitHub 和電腦都不再發請求，維持「基本」。
- 每個網站每次請求至少間隔 3 秒，遵守 robots.txt，遇到驗證就停。
- 送出 `notices.json`：各機關的抓取時間和結果、草稿、只有標題和網址的線索。含電話、信箱等個人資料的那幾筆不送。
- GitHub 讀進來時再檢查一次格式、縣市和網址，不符合的丟掉。不會直接公開，也不碰 `main`。
- 縣市等級看 7 天內有沒有成功抓到，GitHub 或電腦抓到都算。電腦送出後，要等 GitHub 下一次收集，網站上的等級才會更新。

## 送出的內容

警廣是一個 `radio.json`：抓取時間、警廣最新一則通報的時間，以及機關通報的坍方、道路中斷和封閉（路名、縣市、公里數、種類、時間、代表點）。不送通報原文。內容像電話、信箱或網頁標籤時，整份拒絕送出。

`live-data` 分支每次都會被覆蓋，只留最新一份；更新其中一個檔案時，另一個會保留。程式只准強制更新這個分支，其他名稱一律中止。工作在系統暫存資料夾裡進行，不會動到專案檔案。分支裡另有一個 `vercel.json`，作用是告訴 Vercel 不要部署這個分支。

登入用的是電腦上既有的 GitHub 登入，程式不存金鑰。

## 在 Linux 執行

需要 Node.js 24 以上、git，以及能推送到這個 repo 的登入。

```bash
git clone https://github.com/Ethan1407/Road-Condition.git && cd Road-Condition
npm ci --omit=dev --ignore-scripts
node scripts/publish-radio.ts    # 先手動確認一次
node scripts/publish-notices.ts --dry
```

`crontab -e` 加上這兩行，路徑換成實際位置：

```
*/30 * * * * cd /home/you/Road-Condition && /usr/bin/node scripts/publish-radio.ts >> /tmp/live-radio.log 2>&1
0 22 * * * cd /home/you/Road-Condition && /usr/bin/node scripts/publish-notices.ts >> /tmp/live-notices.log 2>&1
```

主機要在台灣，國外的主機可能連不上警廣。改用 Linux 後，記得在 Windows 執行 `npm run live:uninstall`，免得兩邊重複送。

## TDX 備援

在 GitHub repo 的 Settings → Secrets and variables → Actions 加入 `TDX_CLIENT_ID` 和 `TDX_CLIENT_SECRET` 後，每 2 小時抓一次省道的即時事件，只在前兩種方式都失敗時使用。沒有金鑰時不會執行。每月資料查詢到 800 次就停。
