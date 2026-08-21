# 綠界 ECPay 金流串接（信用卡）

> 2026-08-14 建立。狀態：**信用卡付款流程已串通並驗證**。
> ATM／超商條碼／退款／超商取貨物流尚未實作，見文末缺口清單。

---

## 資料流

```
WordPress 結帳表單
   │  送出（admin-post.php）
   ▼
Neverland_Cart_Controller::handle_checkout()
   │  建立 payment session（provider = pp_ecpay_ecpay）
   ▼
Medusa EcpayPaymentProviderService::initiatePayment()
   │  產生 AIO 參數 + CheckMacValue，存進 session.data
   ▼
render_ecpay_redirect_form()  ← 自動送出的 <form>
   │
   ▼
綠界付款頁（payment-stage.ecpay.com.tw）
   │  消費者付款
   ├──────────────────────────────┐
   │ ① 伺服器對伺服器（權威）      │ ② 瀏覽器導回（純 UX）
   ▼                              ▼
POST /ecpay/callback          OrderResultURL
   │  驗 CheckMacValue           （只顯示結果，
   │  回應 1|OK                    不決定訂單成立）
   │  寫入付款結果到 session
   │  觸發 processPaymentWorkflow
   ▼
Medusa 自動 complete cart → 訂單成立
```

### 為什麼訂單由回呼建立，而不是等瀏覽器導回

若依賴消費者導回前台才呼叫 complete cart，只要客人付完款關掉分頁，
就會變成「錢收了但沒有訂單」—— 這是最常見的金流事故。
綠界的伺服器回呼與消費者的瀏覽器行為完全無關，所以用它當唯一權威來源。

Medusa 的 `processPaymentWorkflow` 內建 `completeCartAfterPaymentStep`，
收到 `AUTHORIZED` + `session_id` 就會自動把對應購物車轉成訂單，
不需要我們自己實作這段。

---

## 檔案位置

### Medusa 後端（`~/Desktop/medusa-trial-workspace/medusa-trial/apps/backend/`）

| 檔案 | 用途 |
|---|---|
| `src/modules/ecpay-payment/lib/checkmacvalue.ts` | CheckMacValue 演算法（含 .NET 相容 URL encode） |
| `src/modules/ecpay-payment/lib/ecpay-aio.ts` | AIO 參數組裝、回呼解析 |
| `src/modules/ecpay-payment/service.ts` | Medusa payment provider |
| `src/modules/ecpay-payment/index.ts` | 模組定義 |
| `src/api/ecpay/callback/route.ts` | ReturnURL 回呼端點 |
| `src/api/middlewares.ts` | 讓回呼路由能解析 form-urlencoded |
| `medusa-config.ts` | 註冊 provider |
| `.env` | `ECPAY_*` 設定 |

### WordPress 外掛

| 檔案 | 變更 |
|---|---|
| `includes/class-cart-controller.php` | 結帳改為導轉綠界，不再直接 complete cart |
| `includes/class-medusa-client.php` | provider 說明更新 |

---

## 已驗證的項目

| 驗證 | 方法 | 結果 |
|---|---|---|
| CheckMacValue 演算法正確 | 綠界官方 8 個測試向量 | 7 通過 / 1 略過（E-Ticket 專用公式，用不到） |
| 綠界真的接受我們的參數 | 把參數 POST 到綠界 stage 伺服器 | 回傳付款頁「選擇支付方式\|綠界科技」 |
| Medusa provider 正確接上 | Store API 完整結帳流程 | 產生合法參數，CustomField1 = session id |
| 回呼會建立訂單 | 模擬帶正確簽章的回呼 | 訂單 #13 成立（已查資料庫確認） |
| 回呼回應格式 | 檢查 response body | `1|OK`（綠界不會重試） |
| 重複回呼冪等 | 連送兩次相同回呼 | 只產生 1 筆訂單 |
| 偽造回呼被擋 | 5 種攻擊手法 | 全部拒絕，訂單數 11→11 未變 |
| 前台完整流程 | 瀏覽器實際操作 | 成功導到綠界付款頁，金額/訂單編號正確 |

重跑驗證：

```bash
# CheckMacValue vs 官方向量
node ~/Desktop/medusa-trial-workspace/medusa-trial/apps/backend/src/modules/ecpay-payment/lib/verify-against-official-vectors.mjs

# 台灣出貨選項（結帳能不能進到付款步驟）
node ~/Desktop/neverland-medusa-poc/scripts/verify-taiwan-shipping.js

# 三段式端到端測試
node ~/Desktop/neverland-medusa-poc/scripts/test-ecpay-checkout.js

# 回呼端點安全性
node ~/Desktop/neverland-medusa-poc/scripts/test-ecpay-security.js
```

---

## 唯一還沒做的驗證：真實刷卡的回呼

目前 `ECPAY_RETURN_URL` 指向 `localhost:9000`，**綠界的伺服器連不到**。
所以「真的在綠界付款頁刷卡 → 綠界回呼我們」這一段還沒實際跑過。

不過這條路徑的兩端都已各自驗證：
- 送出去那半段：綠界真實伺服器接受了我們的參數
- 收回來那半段：用正確簽章模擬回呼，訂單確實會成立

要補完整驗證，開一個隧道即可：

```bash
brew install cloudflared
cloudflared tunnel --url http://localhost:9000
# 取得 https://xxx.trycloudflare.com 後，改 .env：
#   ECPAY_RETURN_URL=https://xxx.trycloudflare.com/ecpay/callback
# 重啟 Medusa，然後用測試卡號實際刷一次：
#   卡號 4311-9522-2222-2222／有效期限任意未來日期／CVV 222／3DS 驗證碼 1234
```

---

## 設定（可從後台編輯，不必改 .env）

**Medusa 後台 → Neverland 設定**（`http://localhost:9000/app/settings/neverland`）

店務人員可以在這一頁編輯全部綠界設定：特店編號、HashKey、HashIV、測試/正式環境切換、
三個回呼與導回網址。**改完立即生效，不需要重新啟動伺服器。**

每個欄位會標示值的來源：

| 標示 | 意思 |
|---|---|
| 已儲存 | 值存在資料庫，是後台編輯過的 |
| 來自環境變數 | 資料庫沒有，目前用 `.env` 的值 |
| 未設定 | 兩邊都沒有 |

清空某個欄位再儲存，就會刪掉資料庫那筆、還原成環境變數的值。

### 這一頁是「通用」的

欄位不是寫死在前端的。要新增設定（運費、發票、通知信…）只需要在
`apps/backend/src/modules/neverland-settings/settings-schema.ts` 加一個群組定義，
後台頁面會自動長出對應的表單，**前端一行都不用改**。

（驗證方式：建置後在後台的 JS bundle 裡搜尋「特店編號 MerchantID」找不到 ——
因為那些標籤只存在後端 schema，由 API 動態提供。）

### 一個非顯而易見的架構限制

Payment provider 在 Medusa 裡是**模組隔離**的：它的容器解析不到我們的設定模組
（實測 `Could not resolve 'neverland_settings'`），即使該模組確實註冊在 app 層也一樣。

所以設定不是由 provider 自己去查資料庫，而是由 **app scope 的 HTTP middleware**
（`src/api/middlewares.ts`）在請求進入時讀出設定、推進一個行程內共享的快取
（`src/modules/ecpay-payment/lib/runtime-config.ts`），provider 再從那裡讀。

已知限制：沒有經過 HTTP 請求的路徑（例如背景排程直接呼叫 provider）不會觸發
middleware，那時會退回環境變數。目前綠界的所有進入點都是 HTTP，所以不影響。

### 環境變數（部署時的初始值 / 後備）

`.env` 目前用的是**綠界官方公開測試帳號**（非任何人的私密憑證）：

```
ECPAY_MERCHANT_ID=3002607
ECPAY_HASH_KEY=pwFHCqoQZGmho4w6
ECPAY_HASH_IV=EkRm7iFT261dpevs
ECPAY_ENVIRONMENT=stage
```

正式上線要換成自有帳號，並且：
- `ECPAY_ENVIRONMENT=production`（端點會自動切到 `payment.ecpay.com.tw`）
- 金鑰改由環境變數/密鑰管理服務提供，不寫進檔案
- `ECPAY_RETURN_URL` 指向正式網域的 HTTPS 網址

---

## 尚未實作（依重要性）

1. **ATM／超商條碼繳費** — 正式站有在用（`ry_ecpay_atm`、`ry_ecpay_barcode`）。
   這是**非同步付款**：客人當下只拿到虛擬帳號或繳費條碼，可能三天後才繳費。
   需要「待付款」訂單狀態、繳費期限、逾期自動取消，以及第二組取號回呼（PaymentInfoURL）。
   目前 `ChoosePayment` 寫死 `Credit`。
2. **超商取貨（綠界物流 API）** — 正式站 7-11／全家取貨都在用，與金流是**兩套獨立系統**。
   要做門市地圖選店導轉、門市代號存進訂單、寄件單產生。
3. **退款** — `refundPayment()` 目前明確拋錯（刻意不做半套，避免「以為退了其實沒退」）。
   需要接綠界信用卡退刷 API，且已請款/未請款處理方式不同。
4. **電子發票** — 完全未碰。
5. **付款失敗的前台處理** — 目前失敗回呼只會記錄，前台沒有對應的失敗頁面。
6. **對帳機制** — 若回呼在 Medusa 端處理失敗（已回 1|OK 但建單失敗），
   目前只有錯誤日誌，沒有自動補救。正式環境需要定期用綠界的查詢訂單 API 對帳。

完整的上線缺口清單見 [PRODUCTION_READINESS.md](./PRODUCTION_READINESS.md)。
