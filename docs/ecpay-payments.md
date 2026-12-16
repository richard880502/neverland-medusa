# 綠界付款：通知、主動查詢與補成立訂單

刷卡的訂單，要等綠界的伺服器通知我們「付款成功」才會成立。主機和綠界之間的線路不穩時，通知
可能全部送不到：客人付了錢，卻沒有訂單。所以除了等通知，系統也會主動問綠界。背景見 issue #79。

## 一筆付款怎麼走

1. 客人選綠界付款時，送去綠界的編號（`MerchantTradeNo`）先存進 `ecpay_payment_attempt`，
   再把客人送去付款。
2. 綠界付款完成後通知 `/ecpay/callback`，訂單成立。
3. `reconcile-ecpay-payments` 每 2 分鐘找出「該問了、還沒有結果」的編號，用 QueryTradeInfo
   問綠界。已付款就照一般流程補成立訂單。

編號要自己存一份，是因為客人重選付款方式、或購物車金額改變時，Medusa 會**刪掉**舊的付款
session，之後就查不到那筆錢。

## 程式在哪裡

| 要改什麼 | 檔案（`apps/backend/src/`） |
|---|---|
| 確認付款後要做的事：訂單、收款、物流單、ERP、確認信 | `workflows/ecpay/settle-payment.ts` |
| 多久問一次、問到什麼時候 | `modules/ecpay-payment-attempts/lib/check-schedule.ts` |
| 每筆編號問完之後怎麼處理 | `jobs/reconcile-ecpay-payments.ts` |
| 怎麼問綠界、哪些回覆算數 | `modules/ecpay-payment/lib/query-trade-info.ts` |
| 存下編號 | `api/middlewares/record-ecpay-payment-attempt.ts` |

綠界通知、主動查詢、逾期取消（`jobs/expire-ecpay-async-orders.ts`）都呼叫同一個
`settleEcpayPayment`。付款後要多做一件事時，只改那裡。

## 問的頻率

| 選擇付款後 | 間隔 |
|---|---|
| 第一次 | 3 分鐘後 |
| 30 分鐘內 | 5 分鐘 |
| 2 小時內 | 10 分鐘 |
| 24 小時內 | 1 小時 |
| 超過 24 小時，信用卡 | 停止 |
| 超過 24 小時，ATM／超商代碼／條碼 | 6 小時，問到繳費期限後 24 小時 |

問不到結果（連不上、綠界回錯誤）時不會當成「沒付款」，24 小時內每 5 分鐘、之後每 6 小時再問。

## 編號的狀態

| `status` | 意思 |
|---|---|
| `open` | 等結果 |
| `settled` | 訂單已成立 |
| `closed` | 沒付款，不再問 |
| `attention` | 綠界說已付款，但系統不能自動成立訂單；後台鈴鐺提醒一次 |

會變成 `attention` 的情況：金額和當初送出的不同、客人付款後又重選了付款方式、自動成立失敗 3 次。
這時請到綠界後台用編號核對，再聯絡客人補單或退款。

## 為什麼不會重複成立訂單

通知在 API、排程在 worker，可能同時處理同一筆。`settleEcpayPayment` 用付款 session 的編號上鎖，
先看訂單和收款是不是都有了，有就什麼都不做。

## 哪些回覆算數

只認四種 `TradeStatus`：`1` 已付款、`0` 未付款、`10200047` 查無此編號、`10200095` 付款失敗。
其他都當作「這次沒問到」。2026-12-16 在綠界測試站實測：我們的時間不準時，綠界照樣回
HTTP 200，只是 `TradeStatus=10200084`；當成沒付款的話，逾期取消會砍掉已付款的訂單。

## 演練漏收通知

在測試站把 `ECPAY_RETURN_URL` 暫時改成收不到的網址，用綠界測試卡付一筆。約 3 到 5 分鐘後，
訂單應自動成立並顯示已收款。做完記得改回來。
