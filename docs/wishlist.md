# 我的最愛

會員可以把喜歡的商品收藏起來，之後在會員中心的「我的最愛」看。Medusa 沒有內建這個功能，是我們自己的模組。

## 規則

- **收藏的單位是商品，不是尺寸或顏色。** 規格被刪掉重建時編號會變，收藏到規格的話客人的最愛會跟著消失。
- **要登入才能收藏。** 沒登入按愛心會打開頁首的會員視窗；在那個視窗登入後，剛剛按的那一件會自動補上（10 分鐘內有效）。
- **只能收藏上架中的商品。**
- **收藏後商品下架**：紀錄留著，但「我的最愛」頁不會顯示它（前台 API 只給上架中的商品）；重新上架就會再出現。
- **下架的商品不會一直佔名額**：會員看不到、也拿不掉下架的商品，所以收藏滿了、要再加新商品時，會先把他清單裡已下架或已刪除的清掉，再試一次（`workflows/steps/change-wishlist.ts` 的 `removeUnavailableProducts`）。平常不清，免得商品只是暫時下架，重新上架後大家的收藏卻不見了。
- **收藏後商品被刪除**：所有會員對它的收藏一起刪掉（`src/subscribers/wishlist-product-deleted.ts`）。
- **一位會員最多 200 件**（`WISHLIST_MAX_ITEMS`）。滿了會提示先移除幾件。
- 取消收藏是直接刪掉那一筆，不留紀錄。會員帳號被刪除時，他的最愛也一起刪掉。

## 後端

| 東西 | 位置 |
|---|---|
| 模組（資料表 `wishlist_item`） | `apps/backend/src/modules/neverland-wishlist` |
| 上限 | `modules/neverland-wishlist/lib/limits.ts` |
| 會員的 API | `src/api/store/customers/me/wishlist` |
| 新增／移除（含「只能收藏上架中的商品」的檢查） | `src/workflows/add-wishlist-product.ts`、`remove-wishlist-product.ts`、`workflows/steps/change-wishlist.ts` |
| 後台收藏人數 | `src/api/admin/products/[id]/wishlist-count`、`src/admin/widgets/product-wishlist-count.tsx` |
| 帳號刪除時清資料 | `src/subscribers/wishlist-customer-deleted.ts` |
| 商品刪除時清資料 | `src/subscribers/wishlist-product-deleted.ts` |

API（都要登入，沒登入回 401）：

| 方法 | 路徑 | 回應 |
|---|---|---|
| GET | `/store/customers/me/wishlist` | `{ product_ids, limit }`，最新收藏的在前 |
| POST | `/store/customers/me/wishlist`，body `{ product_id }` | `{ result, product_ids, limit }` |
| DELETE | `/store/customers/me/wishlist/:product_id` | `{ product_ids, limit }` |

`result` 是 `added`、`exists`（已經收藏過）或 `limit_reached`（滿了）。三種都是 200：前台靠 `result` 顯示提示，不用解析錯誤訊息。

模組的 list 方法不帶 `take` 只會回前 15 筆，`service.ts` 裡每個查詢都明確帶了。

## 前台

商品頁、商店頁是所有訪客共用同一份快取（`docs/storefront-caching.md`），所以「我有沒有收藏」不能跟著頁面出來，由瀏覽器另外讀。

| 東西 | 位置 |
|---|---|
| 跟後端要資料（Server Action） | `apps/storefront/src/lib/data/wishlist.ts` |
| 瀏覽器裡的收藏狀態 | `src/lib/hooks/use-wishlist.ts` |
| 愛心按鈕 | `src/modules/wishlist/components/wishlist-button` |
| 「我的最愛」頁 | `src/app/[countryCode]/(main)/account/@dashboard/wishlist` |
| 登入狀態的事件 | `src/lib/util/account-events.ts` |

- **整頁只讀一次。** 一頁有幾十顆愛心，全部共用 `use-wishlist.ts` 裡的同一份狀態，不是每顆各打一次。沒登入的訪客不會打到後端。
- **按下去畫面先變，再等伺服器**；失敗就改回來並顯示提示。
- **愛心出現的地方**：商品卡（`components/plasmic/shared.tsx` 的 `ProductCard`，商店頁、分類頁、首頁、相關商品都用它）、商品頁標題旁、搜尋結果。要在新的地方放愛心，放一個 `WishlistButton` 就好。
- **登入、登出後要通知**：頁首會員視窗登入／登出、會員頁的選單，都會送 `ACCOUNT_CHANGED_EVENT`，收藏狀態收到後重讀。之後新增別的登入入口也要送。頁首會員視窗是在送出登入表單的函式裡送（`loginAndNotify`），不是在 effect 裡：登入成功後頁首可能整個重新掛載，寫在 effect 會來不及送，「登入後自動補上剛剛那一件」就會失效。
- 入口：會員中心左側選單、頁首會員視窗的「我的最愛」。舊站的 `/wishlist` 會轉到這裡。

## 追蹤

收藏成功時送 GA4 `add_to_wishlist`、Meta `AddToWishlist`（`docs/tracking.md`）。已經收藏過、取消收藏不送。
