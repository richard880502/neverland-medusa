# 新訂單管理員通知（Email／Discord）

每筆新訂單成立時（含尚未付款的 ATM／超商代碼取號），通知店家自己。設定在後台「設定 → Neverland 設定 → 新訂單管理員通知」，存檔立即生效，不用重新部署。

## 兩條管道，互相獨立

| 管道 | 需要填 | 走哪裡 |
|---|---|---|
| Discord | 「Discord Webhook 網址」 | 主機直接 POST 到 Discord（`lib/discord-webhook.ts`） |
| Email | 收件人＋寄件地址＋SMTP 主機／連接埠／帳號／密碼 | 這組自己的 SMTP 帳號，不走 Resend（`modules/neverland-admin-alert`） |

- 兩條線路各有開關（「啟用 Discord 通知」「啟用 Email 通知」），**預設開啟**；關掉時不送，但網址與 SMTP 設定會保留。開關沒存過時視為開啟（`settings-schema.ts` 的 `defaultValue`，讀取一律用 `isSwitchOn()`），設定頁會標「預設」。
- 可以只開一條，或兩條都開；都關或都沒填就不通知，也不影響客人收到的訂單信。
- 設定頁收合時的狀態圖示看 `channels`：開著的線路都填好（Discord 網址；或 Email 的收件人、寄件地址、SMTP 主機／連接埠／帳號／密碼）就打勾，有開但沒填完是進行中，兩條都關是未開始。
- 順序：**先送 Discord，再寄 Email**。SMTP 連不上時要等到逾時，不該拖到 Discord。
- 任一條失敗只記 warning（`[neverland-admin-alert]`），不影響訂單、客人的信或另一條管道。沒有重送；後台鈴鐺仍會有「新訂單成立」。
- 主機商擋了 SMTP 的 465／587 埠，所以目前 Email 這條實際上寄不出去，Discord 是主要管道。

## Discord 訊息內容

`modules/neverland-admin-alert/lib/discord-order-alert.ts` 組訊息：

- 標題「新訂單 #編號」，尚未付款加「（尚未付款）」並用黃色，已付款綠色。
- 欄位：金額、付款狀態、商品×數量（超過 Discord 上限 1024 字會截斷加「…」）。
- 連結到後台訂單頁。
- **不放客人姓名與 Email**：Discord 是外部服務，要看客人資料請點後台連結。
- 一律帶 `allowed_mentions: { parse: [] }`，商品名稱裡有 `@everyone` 也不會觸發提及。

## Webhook 網址等同密碼

拿到網址的人都能往頻道發訊息，所以：

- 只接受 `https://discord.com`（及 `discordapp.com`、`ptb.`、`canary.`）的 `/api/webhooks/…`，其他網址直接拒絕、不送出。
- 錯誤訊息與 log 不會出現網址（逾時回「Discord 沒有在 10 秒內回應」，其他連線錯誤回「連不上 Discord」，Discord 拒絕回「Discord 回應 HTTP 狀態碼」）。
- 沒有後台設定時，會回退到環境變數 `ADMIN_ORDER_ALERT_DISCORD_WEBHOOK_URL`。

## 設定與測試

1. Discord 頻道「編輯頻道 → 整合 → Webhook → 新 Webhook」，複製網址。
2. 貼到後台「Discord Webhook 網址」→ 儲存。
3. 按「傳送 Discord 測試訊息」（`POST /admin/neverland-settings/admin-order-alert/test-discord`，只送一則測試訊息、不寫資料庫）。有未儲存的修改時按鈕不能按。
4. 換頻道或停用：在 Discord 刪掉 Webhook，或把欄位清空再儲存。

## 後台鈴鐺提醒（站內）

後台右上角的鈴鐺和上面兩條管道無關，是 Medusa 內建的 `feed` 通知。所有鈴鐺提醒一律呼叫 `apps/backend/src/lib/notify-staff.ts` 的 `notifyStaff()`，不要在別處直接呼叫 `createNotifications` 的 `feed` channel。

- 推送失敗只記 warning（`[notify-staff]`），不會讓主流程失敗，呼叫端不用再包 try/catch。
- 同一件事只該響一次的（排程會重跑、同一個問題會重複偵測到），要給 `key`；同一個 `key` 只會提醒一次。每次都該提醒的（例如客人要求取消訂單）不給 `key`。
- 內容不放客人的姓名、Email、電話，只放訂單編號。

