# 前台商品搜尋

## 浮動搜尋視窗（主要入口）

頁首的放大鏡（桌機和手機都有）和手機選單裡的「搜尋」，按一下就在**原頁面**從上方展開搜尋視窗，不換頁：

- 邊打字邊出結果：停止打字 0.3 秒後搜尋；按 Enter 立刻搜尋（不會跳到搜尋頁），手機會收起鍵盤。
- 結果是商品小卡（圖片、名稱、價格），點了進商品頁，視窗自動關閉。
- 關閉：右上角 ✕、按 Esc、點視窗外的暗色背景、或換頁。
- 再次打開時保留上一次的關鍵字和結果。
- 視窗打開時背後的頁面不能捲動。

用 Cmd／Ctrl 點放大鏡（開新分頁），或頁面沒有載入視窗時，照舊連到 `/search` 頁。

## `/search` 頁（保留）

給沒開 JavaScript 的瀏覽器、Google 搜尋結果裡的站內搜尋框、舊 WordPress 搜尋網址（`/?s=…`，見
`lib/util/legacy-redirects.ts`）和 AI 代理程式（`llms.txt`）使用，結果和浮動視窗相同。不讓 Google 收錄（noindex）。

## 規則與數字

- 關鍵字長度上限、每次最多幾件、停止打字後等多久：集中在 `apps/storefront/src/lib/util/search.ts`。
  搜尋頁和浮動視窗共用。
- 搜尋本身交給 Medusa 的商品查詢（`q` 參數），浮動視窗透過伺服器動作 `lib/data/search.ts` 呼叫，
  只回傳顯示需要的欄位（編號、網址代稱、名稱、縮圖、價格）。
- 追蹤：每個關鍵字第一次有結果時送一次 GA4 `search`（`search_term`）和 Meta `Search`
  （`lib/tracking/events.ts` 的 `trackSearch`）。浮動視窗不換頁，所以 GA4 不會再從網址的 `?q=` 自動記錄站內搜尋。

## 程式位置

| 檔案 | 負責 |
|---|---|
| `modules/search/components/search-overlay/store.ts` | 視窗開關（頁首和視窗在不同的 React 樹，所以用模組層級狀態） |
| `modules/search/components/search-overlay/index.tsx` | 視窗外框：輸入框、關閉、Esc、鎖捲動 |
| `modules/search/components/search-overlay/use-product-search.ts` | 等停止打字、送出搜尋、丟掉過時的回應、送追蹤 |
| `modules/search/components/search-overlay/search-results.tsx` | 結果與提示文字 |
| `modules/search/components/search-trigger/index.tsx` | 放大鏡／「搜尋」按鈕 |

視窗掛在 `app/[countryCode]/(main)/layout.tsx` 和 `(checkout)/layout.tsx`。
