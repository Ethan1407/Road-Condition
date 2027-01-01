# 警廣即時通報：由台灣的電腦轉送

警廣的開放資料從 GitHub 和 Vercel 都連不上，也不允許網頁直接讀取，所以由一台在台灣的電腦定時抓取，整理後送到 GitHub。

```
警廣 →（你的電腦，每週一 22:00）→ GitHub 的 live-data 分支 → 網站的 /api/live
```

網站讀取的順序：直接連警廣（最多等 3 秒）→ `live-data` 的檔案 → TDX 省道事件（有金鑰才有）。

## 指令

| 指令 | 作用 |
|---|---|
| `npm run live:once` | 手動送一次。20 分鐘內送過就略過 |
| `npm run live:install` | 在 Windows 工作排程器建立每週一晚上 10 點的工作，沒送成就週二 22:00 再試；那時電腦沒開，會在下次開機登入後補送。不會跳出視窗，只用你目前的權限，不需要系統管理員 |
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

## 送出的內容

只有一個 `radio.json`：抓取時間、警廣最新一則通報的時間，以及機關通報的坍方、道路中斷和封閉（路名、縣市、公里數、種類、時間、代表點）。不送通報原文。內容像電話、信箱或網頁標籤時，整份拒絕送出。

`live-data` 分支每次都會被覆蓋，只留最新一份。程式只准強制更新這個分支，其他名稱一律中止。工作在系統暫存資料夾裡進行，不會動到專案檔案。分支裡另有一個 `vercel.json`，作用是告訴 Vercel 不要部署這個分支。

登入用的是電腦上既有的 GitHub 登入，程式不存金鑰。

## 在 Linux 執行

需要 Node.js 24 以上、git，以及能推送到這個 repo 的登入。

```bash
git clone https://github.com/Ethan1407/Road-Condition.git && cd Road-Condition
npm ci --omit=dev --ignore-scripts
node scripts/publish-radio.ts   # 先手動確認一次
```

`crontab -e` 加上這行，路徑換成實際位置：

```
*/30 * * * * cd /home/you/Road-Condition && /usr/bin/node scripts/publish-radio.ts >> /tmp/live-radio.log 2>&1
```

主機要在台灣，國外的主機可能連不上警廣。改用 Linux 後，記得在 Windows 執行 `npm run live:uninstall`，免得兩邊重複送。

## TDX 備援

在 GitHub repo 的 Settings → Secrets and variables → Actions 加入 `TDX_CLIENT_ID` 和 `TDX_CLIENT_SECRET` 後，每 2 小時抓一次省道的即時事件，只在前兩種方式都失敗時使用。沒有金鑰時不會執行。每月資料查詢到 800 次就停。
