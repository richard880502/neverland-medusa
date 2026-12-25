# 行銷與分析追蹤

前台送哪些追蹤、送到哪裡、在哪裡看。程式在 `apps/storefront/src/lib/tracking/`
（編號在 `config.ts`、事件在 `events.ts`）和 `src/modules/tracking/components/`。

只有正式站會送資料，其他地方都不送：

- **測試站**（`IS_STAGING`）：整個追蹤元件不輸出。
- **本機預覽和其他網域**：`tracking.tsx` 的兩段程式開頭會檢查網址的主機名稱，
  不在 `config.ts` 的 `TRACKING_HOSTNAMES` 裡（目前只有 `neverland-shop.com`，子網域不算）就不建立
  gtag／fbq、也不下載追蹤碼，事件函式找不到 gtag／fbq 會自己略過。
  這一層是 2026-12-25 加的，在那之前本機測試的瀏覽、加購、加入最愛都送進了正式的 GA4；
  看那之前的報表要加次要維度「主機名稱」，只算 `neverland-shop.com`。
- **要在本機試追蹤**：暫時把 `"localhost"` 加進 `TRACKING_HOSTNAMES`，試完拿掉，不要 commit。
  送出去的資料會進正式報表，試的次數越少越好。

## 編號與擁有者

| 服務 | 編號 | 擁有者 | 頁面瀏覽由誰送 |
| --- | --- | --- | --- |
| GA4（新） | `G-847PCVDMY5` | 店家 Google 帳號：帳戶「Neverland」、資源「neverland-shop.com」、串流「Neverland 官網」 | 程式（見下） |
| GA4（舊） | `G-CZGFSY4W1Y` | 舊站沿用，擁有者不明，店家帳號看不到 | GTM |
| GTM | `GTM-KLC8FW9M` | 同上，擁有者不明 | — |
| Google Ads | `AW-18590776231` | 店家 Google 帳號：帳戶「Neverland」193-039-7345 | — |
| Meta Pixel | `1924498948030290` | 未核對：不在開發者的 Facebook 帳號底下，要請店家的 Meta 管理者確認 | 程式 |

報表看新的 GA4。舊的 GA4 照樣送，等找到擁有者再決定要不要留；
不要的話刪掉 `GA4_LEGACY_MEASUREMENT_ID`，並從 `GA4_SEND_TO` 拿掉。
要讓別人看報表，在 GA4「管理 → 帳戶存取權管理」加使用者，不要共用帳號。

## 誰送什麼

- **頁面瀏覽（新 GA4）**：第一次載入由 `tracking.tsx` 的 `gtag('config')` 送；
  站內換頁由 `PageViewTracker` 呼叫 `trackPageView` 送。
  新串流的加強型評估已關閉「頁面根據瀏覽器記錄事件而變更」，否則換頁會被算兩次。
  重建串流時要記得再關一次。
- **頁面瀏覽（舊 GA4）**：GTM 負責；程式只把 `page_view` 推進 dataLayer。
- **電商事件**（`view_item`、`add_to_cart`、`add_to_wishlist`、`begin_checkout`、`purchase`）和**站內搜尋**（`search`）：
  直接用 gtag 送到 `GA4_SEND_TO`（新舊兩個）。金額規則寫在 `events.ts` 註解。
- **交易編號**：`purchase` 送給三個平台的都是 `NL…` 訂單編號（`getTransactionId`），可以直接和後台訂單對。
  2026-12-22 以前送的是內部編號 `order_…`。
- **Google Ads 轉換**：只有 `purchase`，送到 `GOOGLE_ADS_PURCHASE_SEND_TO`。
- **Meta**：`PageView`、`ViewContent`、`AddToCart`、`AddToWishlist`、`InitiateCheckout`、`Purchase`、`Search`。
- **加入我的最愛**（`add_to_wishlist`）：真的新增成功才送，已經收藏過、取消收藏不送（`docs/wishlist.md`）。

## 新增事件

在 `events.ts` 加函式，GA4 一律 `send_to: GA4_SEND_TO`，用 `safe()` 包起來
（廣告攔截器擋掉追蹤碼時不能影響購物流程）。
