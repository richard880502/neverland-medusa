# 前台快取規則

前台（`apps/storefront`，Next.js）哪些頁面有快取、後台改了東西多久會出現在前台。

## 頁面

| 頁面 | 快取 | 後台改商品後多久看到 |
|---|---|---|
| 首頁、商品頁、商店頁 `/store`、分類頁 `/categories/...`、聯絡／政策等固定頁 | `force-static` + `revalidate = 60` | 最慢約 60 秒 |
| 購物車、結帳、會員、訂單查詢、搜尋 | 每次請求重新產生 | 馬上 |

- 60 秒到期後，第一個訪客仍會拿到舊版，同時在背景重新產生；之後的訪客才看到新版。
- 後台儲存時不會主動通知前台清快取。
- Plasmic 發布的新設計也遵守同一個 60 秒規則。

## 伺服器端抓資料一定要帶到期時間

靜態頁沒有 cookie，用 `fetch` 抓的資料如果沒設到期時間，會被永久快取。結果是頁面每 60 秒重新產生，拿到的卻一直是第一次的舊資料，要重新部署才會更新。

- 到期秒數只定義在一個地方：`src/lib/util/store-data-cache.ts`（`STORE_DATA_REVALIDATE_SECONDS`）。
- `lib/data/*` 透過 `getCacheOptions()` 帶到期時間。
- `lib/plasmic/medusa-fetch.ts` 的所有 `fetch` 都用 `STORE_FETCH_INIT`。這個檔案瀏覽器也會用到，所以不能從 `lib/data/cookies.ts`（只能在伺服器跑）引入常數。

## 商品列表預先放進 HTML

商店頁和分類頁的商品列表是 Plasmic 的 `ProductListingGrid`，用 `usePlasmicQueryData` 抓資料。

- 頁面在伺服器先用 `prefetchProductListing(handle)` 抓預設排序的列表，再透過 `PlasmicClientRoot` 的 `prefetchedQueryData` 傳進去，所以商品已經在 HTML 裡，瀏覽器不用再打 `/store/regions`、`/store/products`。
- 快取鍵只定義在 `lib/plasmic/listing-query.ts`（`productListingQueryKey`），伺服器和元件共用，鍵對不上就會退回瀏覽器自己抓。
- 抓到 0 筆或出錯時不放進快取，讓瀏覽器自己再抓，避免把一時的錯誤凍結 60 秒。
- 在瀏覽器切換排序會用另一個鍵，照舊由瀏覽器抓。

## 商品圖片

- 圖片網址（`staging-media.neverland-shop.com`）回應 `Cache-Control: public, max-age=31536000, immutable`，瀏覽器會快取一年。
- 後台上傳圖片時，檔名會加上新的編號，網址跟著改變，所以換圖不受一年快取影響。
- **不要用同一個檔名覆蓋圖片儲存裡的舊圖**：已經快取舊圖的瀏覽器，一年內都不會重新下載。
