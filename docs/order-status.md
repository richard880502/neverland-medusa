# 客人看到的訂單狀態

## 一句話

訂單狀態只有一個算法，在後端 `apps/backend/src/workflows/steps/lib/order-status-view.ts`；前台只負責顯示，不自己推算。

## 資料從哪裡來

| 入口 | 誰可以用 | 路徑 | 程式 |
|---|---|---|---|
| 訪客查詢 | 知道訂單編號＋下單 Email 的人 | `POST /store/order-status/lookup` | `workflows/steps/lookup-order-status.ts` |
| 會員頁面 | 登入的會員，只看得到自己的訂單 | `POST /store/customers/me/order-statuses` | `workflows/steps/list-customer-order-statuses.ts` |

- 訪客查詢永遠回 200，不透露是編號錯還是 Email 錯。

- 會員頁面的 body 是 `{ "order_ids": [...] }`，一次最多 50 筆；不是自己的訂單不會出現在結果裡。

- 兩個入口回傳同一種格式。

## 狀態怎麼算

- 進度條的階段由後端決定。超商取貨五段：下達訂單 → 正在處理 → 已寄出 → 備妥待取 → 已取貨。宅配四段：下達訂單 → 正在處理 → 已出貨 → 已送達。

- 有綠界超商物流單就是超商取貨，進度看物流單的 `semantic_stage`（已寄出、到店、已取、逾期退回，對照見 `docs/logistics-orders.md`）；沒有就是宅配，看 Medusa 的出貨紀錄。

- 訂單取消、逾期未取、出貨取消不畫進度條，改顯示一句說明（`failed_label`）。

- 「訂單總計」用 subtotal：付款取消時 Medusa 的 total 會變成 0。

- 物流編號：7-ELEVEN 是寄貨編號接驗證碼，其他超商只有寄貨編號。

- 回傳內容不含 Email、電話、地址。

## 前台哪裡顯示

以下路徑相對於 `apps/storefront/src`。

| 元件或檔案 | 用途 |
|---|---|
| `lib/util/order-status-labels.ts` | 付款狀態、訂單狀態的中文、目前階段的文字與日期格式，全站共用。 |
| `modules/order/components/order-progress` | 進度條，有幾段就畫幾段（查詢訂單狀態頁、會員訂單詳情共用）。 |
| `modules/order/components/order-status-badge` | 訂單列表、帳號總覽的狀態標籤。 |
| `modules/order/components/order-status-panel` | 會員訂單詳情最上面的狀態區塊。 |
| `lib/data/order-status.ts` | 會員頁向後端查狀態；不快取，因為物流通知隨時會改狀態。 |

## 會員頁面的版面

會員各頁（帳號總覽、個人資料、收件地址、訂單紀錄、訂單詳情）共用下面幾個元件，字的大小只在元件裡定義，各頁不要自己寫。

| 元件或檔案 | 用途 |
|---|---|
| `modules/account/components/page-header` | 每一頁最上面的標題、說明，以及標題右邊的動作（例如「返回訂單列表」）。 |
| `modules/common/components/section-heading` | 頁面裡每一段的小標題（「最近訂單」「運送資訊」「訂單摘要」）。 |
| `lib/util/customer-name.ts` | 會員的顯示名稱與問候語；沒填姓名時只說「您好」。 |

- 訂單完成頁和會員訂單詳情共用 `shipping-details`、`order-summary`、`help`；會員頁傳 `compact`，小標題才會跟同一頁其他段落一樣大。
- 會員訂單詳情的「總計」傳訂單狀態裡的金額（`order-summary` 的 `total`），取消的訂單才不會顯示空白。
- 分頁標題由 `account/@dashboard` 底下各頁自己定義；`account/@login/default.tsx` 不能匯出 metadata，否則每一頁的標題都會被蓋成「我的帳號」。

## 要改的時候

1. 要多顯示一個欄位或改階段名稱：改 `order-status-view.ts`，兩個入口會一起變；同步更新前台型別 `OrderLookupResult`（`lib/data/order-lookup.ts`）。

2. 要改中文字樣：改 `order-status-labels.ts`。

3. 不要在前台元件裡用 `fulfillment_status`、`payment_status` 自己判斷狀態。

4. 測試：後端 `workflows/steps/__tests__/` 裡 `order-status-view`、`lookup-order-status-progress`、`list-customer-order-statuses` 三個單元測試，以及整合測試 `integration-tests/http/order-lookup.spec.ts`、`customer-account.spec.ts`。
