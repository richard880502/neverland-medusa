# 商品頁與購物車的數量

客人在商品頁選好規格後，可以用「− 數字 ＋」選要買幾件，再按「加入購物車」或「立即結帳」。
購物車頁用的是同一組按鈕。

## 規則

| 情況 | 最多能選幾件 |
|---|---|
| 有管庫存的一般規格 | 剩餘庫存和 10 取較小的 |
| 預購（Allow backorders）或不管庫存的規格 | 10 |
| 已售完、還沒選規格 | 不顯示數量按鈕 |

- 換規格時數量回到 1，避免帶著超過新規格庫存的數量。
- 選到上限時，旁邊顯示「已達可購買數量上限」。
- 商品頁只知道這個規格的庫存，不知道購物車裡已經放了幾件。加上購物車裡的超過庫存時，後端會拒絕，
  商品頁顯示「加入購物車失敗，可能是庫存不足，請減少數量後再試一次。」
- 購物車頁的上限目前只看 10，沒有看庫存（購物車資料沒帶庫存數）；超過庫存一樣由後端拒絕並顯示錯誤。

## 程式在哪裡

| 檔案 | 負責什麼 |
|---|---|
| `apps/storefront/src/lib/util/inventory.ts` | `MAX_SHOPPER_QUANTITY`（上限 10 只寫在這裡）、`maxPurchasableQuantity()` |
| `apps/storefront/src/modules/common/components/quantity-stepper/index.tsx` | 「− 數字 ＋」按鈕，商品頁和購物車共用 |
| `apps/storefront/src/modules/products/components/product-actions/index.tsx` | 商品頁的數量狀態，加入購物車與追蹤事件都帶這個數量 |
| `apps/storefront/src/modules/cart/components/item/index.tsx` | 購物車每一列的數量 |

`apps/storefront/src/lib/util/server-cart.ts` 的 `MAX_LINE_ITEM_QUANTITY`（100）是另一回事：那是「直接購買連結」和
沒有 JavaScript 時表單送出的防呆上限，不是給客人選的上限。
