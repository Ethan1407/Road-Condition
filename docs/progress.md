# 進度

## 階段 0：文字變線段（2026-12-27 完成，等使用者審核）

- 報告：`stage0/report.html`（需要網路載入底圖）
- 公告：`stage0/data/announcements.js`；人工答案：`stage0/data/truth.js`
- 驗收集 27 段：時段對 26、線段與時段都對 9（33%）、要裁切 7、要手動畫 8、畫錯 2
- 調整集 35 段：時段對 35、線段與時段都對 18（51%）
- 驗收集只跑過，沒有拿來改規則。已知可改進但刻意沒改的：路號與路名連寫（台2甲線陽金公路）、「凌晨24點」、橋的一端、「橋下」

限制：
- 人工答案和程式都用 OSM 線形，OSM 本身的錯誤測不出來
- 公告文字和規則由同一個 AI 處理，寫規則前已看過驗收集原文，所以驗收結果仍可能偏樂觀
- 濱江街的人工答案在看過程式結果後更正過一次，理由寫在 `truth.js`
- 沒有測方向、全線或部分管制、自行車能否通行的判斷

重跑（需要 `stage0/cache/` 的 OSM 資料）：

    cd stage0
    node src/run.js all --json cache/results.json
    node src/report.js

## 下一步

階段 1 已同意開始。資料模型 `docs/stage1-design.md` 和草圖 `docs/mockups/stage1.html` 等使用者確認，確認後才寫網站。
