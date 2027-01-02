# 階段 1 設計（待使用者確認）

目標：網站骨架、資料驗證、地圖頁、活動行事曆頁，兩頁互相連結。不做 GPX 檢查、審核工具、抓取和即時狀況。

## 資料模型：在原規格上改這些

```ts
type Window = { start: string; end: string };           // ISO 8601，+08:00

type Closure = {
  id: string;
  eventId?: string;
  title: string;
  category: "race" | "event" | "riverside" | "roadwork" | "mountain" | "floodgate";
  status: "confirmed" | "estimated" | "cancelled";
  basis: "government" | "organizer" | "route";          // 新增：依據誰的說法
  severity: "full" | "partial" | "unknown";             // 新增 unknown
  bicycleAccess: "closed" | "open" | "unknown";
  windows: Window[];
  daily?: {                                             // 新增：每天重複、可沒有結束日
    from: string; until: string | null;                 // YYYY-MM-DD；null = 尚未公布
    closed: { start: string; end: string }[];           // HH:mm，end 可為 "24:00"
  };
  segments: {
    name: string;
    geometry: LineString | MultiLineString | Polygon | MultiPolygon;
    extent: "exact" | "approximate";                    // 新增：approximate = 實際範圍可能較短
    level: "ground" | "bridge" | "elevated" | "riverside" | "tunnel" | "unknown";
    direction: "both" | "forward" | "backward" | "unknown";
    severity?: "full" | "partial" | "unknown";          // 新增：各路段不同時覆寫
    bicycleAccess?: "closed" | "open" | "unknown";      // 新增：同上
    windows?: Window[];
  }[];
  city: ("taipei" | "new_taipei" | "taoyuan")[];
  sources: { name: string; url: string; publishedAt?: string; fetchedAt: string;
             readFrom?: ("text" | "image")[] }[];       // 新增：資訊來自文字或附圖
  rainPolicy?: string;
  supersedes?: string[];
  verification: "verified" | "unverified" | "live";
  verifiedAt?: string;
  notes?: string;
};

// SportsEvent 只加一欄，其餘照原規格
previousDates?: { startDate: string; changedAt: string }[];   // 改期前的日期
```

### 自動檢查的規則

- 結束必須晚於開始；時間一律帶 +08:00；`windows` 和 `daily` 至少要有一個。
- `basis` 不是 `government` 時，`status` 不能是 `confirmed`。所以主辦單位簡章和跑步路線都會是橘色虛線。
- `verified` 一定要有 `verifiedAt`。
- `eventId`、`supersedes` 指到的資料必須存在；被取代的舊公告不顯示。
- 活動要有合法縣市才能發布。活動的 `closureStatus` 必須和實際封路資料一致。
- 測試資料放 `tests/fixtures/`，建置時若混進 `data/` 就失敗。

「追蹤中」是抓取流程的狀態，不是活動的事實，留到階段 4 放在草稿裡，網站只顯示「尚未公布」。

## 檔案與載入

- 原始資料：`data/closures/<年>/<id>.json`、`data/events/<年>/<id>.json`，一筆一檔，審核紀錄清楚。
- 建置時驗證，再切成每月一個檔。跨月的封路會放進每一個月，頁面只載入所選月份。
- 沒有結束日的 `daily` 每次用所選日期展開，不預先產生。

## 顯示規則

- 一筆封路只要當天有任何時段就算當天；跨午夜兩天都查得到。
- 沒有封路時寫「目前沒有查到已公告的封路」；早期歷史沒有資料時寫「沒有這天的紀錄」。
- `approximate` 的路段在詳情註明「實際範圍可能較短」。
- `bicycleAccess: "unknown"` 寫「公告沒有說明自行車能否通行」。

## 第一批資料

階段 0 的 10 則中：

| 處理 | 公告 |
|---|---|
| 放上網站 | 早安臺北、統一發票盃、圓山施工、跨年、新北耶誕接力、林口仁愛路、大溪落羽松（推測）、台7線大曼、陽明山馬拉松 |
| 只放部分 | 統一發票盃去掉新生高架與匝道；成蘆橋、洲后路、龍岡到石門大圳、三坑老街步道缺線段，不畫，在備註寫明 |
| 不收 | 台61線主線（汽車專用道路） |

早於 2026-06-26 的不收。每筆線段上線前都要使用者看過。

## 技術

Next.js 16、React 19、TypeScript 7、MapLibre GL 6、Zod 4、Vitest 5、Playwright 1.66（2026-12-27 查到的最新主版本）。動工時先確認彼此相容，不相容就退一版並記錄。Turf 等階段 2 需要時再裝。
