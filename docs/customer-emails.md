# 客人的通知信：寄送與自動補寄

訂單確認、待付款、出貨、訂單認領、重設密碼、驗證信都走同一套流程。
規劃與背景見 issue #73。

## 一封信怎麼寄出去

1. Workflow 呼叫 `sendNotificationStep`，Medusa 先在 `notification` 表存一筆 `pending`。
2. 走 Resend 的 API（`api.resend.com`），最多等 4 秒建立連線。
3. 連不上就改走 Resend 的 SMTP（`smtp.resend.com:2465`），用同一把 API Key。
4. 寄出記成 `success`，寄不出去記成 `failure`。訂單、付款、物流流程不受影響。

如果信已經送出、只是沒等到回應，**不會**換第二條路，因為客人可能會收到兩封。這種信
記成 `failure`，下一輪用同一個編號再送，由 Resend 認出重複（編號保留 24 小時）。

如果前後兩次走了不同的路（例如第一次走 API、補寄時 API 連不上改走 SMTP），信的內容格式
不同，Resend 會回「這個編號已經用過，但內容不一樣」（API 是 409 `invalid_idempotent_request`，
SMTP 是 550）。這代表 Resend 先前已經收下這封信，所以記成 `success`、不再補寄，也不會
觸發鈴鐺提醒。Resend 回「同一個編號還在處理中」（409 `concurrent_idempotent_requests`）時
仍記成 `failure`，下一輪再送。判斷寫在 `send-email.ts`。

後台選「SMTP」寄信時只有那一條路，補寄規則相同。

## 自動補寄

`src/jobs/retry-failed-emails.ts` 每 5 分鐘執行一次，規則在 `src/lib/email-retry-policy.ts`：

| 信件 | 補寄間隔 | 補到什麼時候 |
|---|---|---|
| 訂單相關 | 第 1 小時每 5 分鐘，之後每 30 分鐘 | 滿 24 小時 |
| 重設密碼、驗證信 | 每 5 分鐘 | 12 分鐘（連結 15 分鐘失效） |
| 庫存通知、沒有編號的舊信 | 不補寄 | — |

卡在 `pending` 超過 10 分鐘（寄到一半伺服器停了）也會補寄。訂單相關的信超過 30 分鐘
還沒寄出，後台鈴鐺提醒一次。

## 版面

範本在 `src/modules/neverland-notification/emails/`，一封信一個檔案，只寫自己的內容。外框、標題、
按鈕、商品列、頁尾都從 `emails/shared/` 拿，改一個地方全部的信一起變：

| 檔案 | 內容 |
|---|---|
| `shared/layout.tsx` | 版面元件：`EmailLayout`、`EmailButton`、`TrackOrderButton`、`ProductRow` 等 |
| `shared/styles.ts` | 顏色、字級、間距 |
| `shared/format.ts` | 姓名、地址、款式的寫法 |

- 跟訂單有關、寄給客人的信，最後都放 `TrackOrderButton`（查詢訂單狀態），不要用文字連結。
- 地址順序是郵遞區號、縣市、鄉鎮市區、路名。
- 排版用表格（`Row`／`Column`），很多信箱軟體不支援 flex。
- 新訂單的店家通知在另一個模組（`neverland-admin-alert`），沒有用這套版面。

## 新增一種信的時候

一定要帶 `idempotency_key`，同一封信永遠算出同一個值，否則不會補寄。跟訂單有關的信再帶
`resource_type: "order"` 和 `resource_id`，訂單頁的「通知信」區塊才看得到。

## 後台重寄

訂單頁右側「通知信」可以按「重寄」。沒寄成功的信會更新原本那筆；已經寄成功的會另寄一封新的。

`success` 代表 Resend 收下了，不代表已經進到客人的信箱；真正的結果看下一節。

## 送達結果（Resend webhook）

Resend 把信送到對方信箱主機、或被退回時，會通知 `POST /hooks/resend`。結果存在
`email_delivery_report` 表（只有信件編號、結果、時間，不存客人資料），訂單頁「通知信」跟著顯示：

| Resend 事件 | 訂單頁顯示 | 後台鈴鐺提醒 |
|---|---|---|
| `email.delivered` | 已送達 | — |
| `email.bounced` | 被退信 | 有 |
| `email.suppressed` | Resend 未寄出（這個信箱以前退過信） | 有 |
| `email.failed` | 寄送失敗 | 有 |
| `email.complained` | 被標成垃圾信 | — |

- 「已送達」是送到對方的信箱主機，信還是可能被分到垃圾郵件匣。
- 只有訂單相關的信會提醒，同一封信只提醒一次。
- 用後台「SMTP」寄的信不經過 Resend，只會顯示「已寄出」。
- 同一個 Resend 帳號底下別的系統（例如自架 Plasmic）寄的信也會通知進來，找不到對應的訂單就只存結果。

設定步驟：

1. Resend 後台 → Webhooks → Add Webhook，網址填 `https://medusa.neverland-shop.com/hooks/resend`，
   勾選上表五個事件。
2. 在這個 webhook 的詳細頁複製 Signing Secret（`whsec_` 開頭），填到 Coolify 的 API app 環境變數
   `RESEND_WEBHOOK_SECRET`，再 Redeploy。worker 不用填。

沒填時這個網址一律回 503，訂單頁照舊顯示「已寄出」。一直失敗的話 Resend 會自動停用 webhook，
要到 Resend 後台重新啟用。

## 演練斷線

在測試站設定 `RESEND_API_URL=https://10.255.255.1`，信應該改從 SMTP 寄出。再加上
`RESEND_SMTP_URL=smtps://10.255.255.1:2465`，信會記成 `failure`；把兩個都清空後，
下一輪排程會補寄。
