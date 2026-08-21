# 正式上線前待辦清單（已查證版）

> 2026-08-14 建立。本文件的每一項都經過實際查證（讀正式站資料庫設定、打本機 Medusa API、curl 前台頁面），
> 不是憑印象列的。查證指令附在各項底下，之後可以重跑確認狀態有沒有變。

## 2026-08-20 最新狀態摘要

| 項目 | 狀態 | 下一個驗收點 |
|---|---|---|
| OceanWP / Elementor 商品前台 | POC 已接通 | staging 桌機、手機逐頁回歸 |
| 購物車、訪客與會員結帳 | POC 已接通（棄單恢復彈窗 Medusa 相容，已 merge 並發布 [neverland-cart-tracker v0.2.5](https://github.com/richard880502/neverland-wordpress-suite/releases/tag/neverland-cart-tracker-v0.2.5)） | 台灣運費與正式付款整合測試 |
| Medusa 會員 | ✅ 忘記密碼/Email驗證/資料編輯已完成並端對端驗證（2026-08-20，見 I3） | 訪客訂單歸戶、舊會員 identity 搬遷 |
| 快取自動失效 | ✅ 已完成並端對端驗證（2026-08-20，見 I1） | — |
| ECPay 信用卡＋非同步付款（ATM/CVS/BARCODE） | ✅ 已完成並端對端驗證（2026-08-19，見 B2） | 永久 HTTPS ReturnURL、正式對帳 |
| ECPay 超商取貨物流（自動建單） | ✅ 已完成並端對端驗證（2026-08-19，見 B3） | 門市代碼長度地雷需綠界確認、上線後盯 log |
| 庫存管理 | ✅ 已完成並端對端驗證（2026-08-18，含低庫存/售完通知） | — |
| 商品圖片 / MinIO | ✅ 已完成並端對端驗證（2026-08-19，見 P3；2026-08-20 起不再需要「切到新正式環境」這個步驟） | 切換前抓一次備份時間點之後的正式站圖片異動差異 |
| Email 通知 | ✅ 已完成並端對端驗證（2026-08-18） | Resend 網域驗證，才能寄給真正的顧客 |
| 獨立 staging 部署 | 核心服務完成 | API／worker 健康、備份與回復演練、容量監控 |
| 正式部署 | 未開始切換 | staging 全項驗收後才規劃正式網域切換與備份監控 |

> Zeabur staging 的 Medusa API／worker 已恢復正常，API `/health` 回 200。**部署這個 monorepo 一定要從
> workspace 根目錄（`medusa-trial/`）上傳，不能只傳 `apps/backend`**——根目錄有一個自訂
> `Dockerfile`，用 `NODE_ENV=development` 建置（Medusa 的 TypeScript config loader 在編譯期需要
> development 版的 loader，即使最終image是 production），只傳 `apps/backend` 會讓 Zeabur 找不到這個
> Dockerfile、退回用自己的 zbpack 通用 Node 建置流程，直接建置失敗在 `Cannot find module
> '/src/medusa-config'`（2026-08-18 實測踩到，不是理論上的風險）。仍需完成持久化、重啟、備份與容量驗證。

> 「完成」只表示本機 POC 的對應功能通過驗證，不代表已可直接正式收單。正式切換仍須完成本文件所有阻斷項與 staging 驗收。

---

## 🔴 上線阻斷級（沒做完就不能收單）

### B0. 【進行中】Medusa 已有獨立 Zeabur staging，尚未完成正式切換資格

這一項不在原本的待辦清單裡，但它是**其他所有項目的前提**。

**2026-08-20 架構決策**：正式上線不另外新建一個正式環境再把 staging 的資料搬過去，而是
**staging 驗收穩定後直接把這個環境升級/切換成正式站**（換網域、換成正式金鑰/憑證，資料庫、
MinIO、Medusa 服務本身都是同一組，不重新部署）。這讓下面表格裡「上線後需要什麼」那欄，
性質從「搬到新環境」變成「把現有 staging 環境正式化」——例如 P3 的圖片搬遷因此不再需要，
但備份/監控/自訂網域這些「正式化」動作仍然要做，只是不涉及資料搬遷。

現況：

| 元件 | 現在在哪 | 上線後需要什麼 |
|---|---|---|
| WordPress | 正式站維持不變；獨立 Zeabur staging 已還原 | staging 驗收後才決定正式切換 |
| **Medusa** | production Docker build 已通過；Zeabur API／worker 皆為 `RUNNING`（2026-08-20） | 健康檢查、重啟、容量與監控驗證 |
| **PostgreSQL** | staging 已部署持久化服務 | 遷移驗證、備份與還原演練 |
| **Redis** | staging 已部署持久化服務 | API／worker 事件、workflow、lock、cache 驗證 |
| **MinIO** | staging 已部署持久化服務與 bucket 初始化器 | 批次圖片搬遷、公開讀取、備份與重啟驗證 |

目前採用的解法是獨立 Zeabur staging 專案，不與正式站資料庫及網域共用。正式架構仍需要：

- 一個給 Medusa 的公開網域（例如 `api.neverland-shop.com`）+ HTTPS 憑證
- 綠界的 `ReturnURL` 指向那個網域（上線後就不需要隧道了）
- 兩邊的 CORS / 網路設定
- 監控：Medusa 掛掉 = 整個商店的商品、購物車、結帳全部消失（WordPress 只剩空殼），
  這比 WooCommerce 時代的風險集中度高很多

**粗估月成本**（小型商店規模）：

| 方案 | 月費 | 備註 |
|---|---|---|
| Railway / Render / Fly.io（含 DB + Redis） | 約 US$25–60 | 最省事，適合沒有專職維運的團隊 |
| VPS 自架（DigitalOcean / Linode）+ 自管 DB | 約 US$15–30 | 便宜但要自己處理備份、更新、資安 |
| 現況（WooCommerce） | **$0 額外** | 跑在既有的共享主機上 |

這筆持續成本 + 維運負擔，是評估「換 Medusa 划不划算」時必須算進去的部分——
技術可行性已經證明了，但這一項屬於商業決策，不是工程問題。

staging 的 `JWT_SECRET` 與 `COOKIE_SECRET` 已改成獨立隨機值且未寫入文件或命令輸出；正式環境仍須另外產生新值，不可沿用 staging。

### B1. ✅ 台灣出貨選項已建立（原本根本無法結帳）

**原本的問題**（2026-08-14 查證時的狀態，已過時，留著當背景)：Medusa 裡當時只有
seed 出來的歐洲示範資料——`Standard Shipping`/`Express Shipping`，隸屬
`European Warehouse delivery` fulfillment set，定價只有 `10 USD`/`10 EUR`，完全沒有
TWD 價格、也沒有綁到台灣 region。Phase 2 當初驗證「結帳流程可以跑完」是用德國
地址 + EUR region 測的，所以台灣地址這條路徑從來沒被真正走過，`shipping_options`
查回來是空陣列，使用者連「選擇付款方式」那一步都到不了。

**已修好**：`scripts/setup-taiwan-shipping.js` 建了台灣倉、fulfillment set、
service zone 跟 TWD 計價的宅配選項，2026-08-14 接 ECPay 時當作前置阻斷點一起清掉。
這件事本身在這之後已經是既成事實、不是待辦——2026-08-14 之後這個 staging 環境上
用台灣地址、TWD 計價完整走完 ECPay 結帳流程的真實訂單已經有好幾筆（含這次
session 測試通知信用的訂單 #3～#5），不是只測過一次就沒再驗證過。

### B2. ✅ ECPay 非同步付款（ATM／超商代碼／超商條碼）已完成並端對端驗證（2026-08-19）

查正式站啟用中的付款/物流設定：

```
woocommerce_ry_ecpay_credit_settings          → 綠界 信用卡
woocommerce_ry_ecpay_atm_settings             → 綠界 ATM 虛擬帳號（非同步、延遲付款）
woocommerce_ry_ecpay_barcode_settings         → 綠界 超商條碼繳費（非同步、延遲付款）
woocommerce_ry_shipping_customer_cvs_store_settings → 超商取貨付款（COD）
woocommerce_bacs_settings                     → 銀行轉帳
```

重點：**ATM 和超商條碼是「非同步付款」** —— 客人下單當下只拿到一組虛擬帳號／繳費條碼，
可能三天後才去繳費，綠界那時才回呼。這代表訂單生命週期跟信用卡完全不同
（要有「待付款」狀態、繳費期限、逾期自動取消），不是把信用卡那套複製一份就好。

**2026-08-19 更新：這一項本文件先前一直寫「完全還沒做」，是錯的、已過時**——查證發現
ATM／超商條碼（BARCODE）當時就已經有完整的前後端串接，只有超商代碼（CVS，不同於超商
條碼）還沒接上白名單。這次補完整個非同步付款生命週期，**用真實 staging 訂單＋自己簽名
的合法 ECPay 測試回呼端對端驗證過**（不是只讀程式碼判斷）：

- **超商代碼（CVS）白名單補上**：`EcpayPaymentMethod` 加入 `"CVS"`，含獨立的分鐘制
  繳費期限設定（CVS 的 `StoreExpireDate` 單位是分鐘，跟 BARCODE 同名參數卻是天數，
  是文件明確提醒過的地雷）。
- **提早建立訂單**：取號成功（客人拿到虛擬帳號/代碼，但還沒付款）時，`authorizePayment()`
  回傳 Medusa 原生的 `pending_authorization` 狀態，讓訂單提早建立、後台立刻看得到
  `payment_status: awaiting`，不用等真正付款完成才知道有這筆單。
- **正確的付款完成後更新**：真正付款完成時改用 Medusa 專門為這個情境設計的
  `authorizePaymentSessionForOrderWorkflow`（會正確建立 Payment 記錄、更新後台付款金額），
  而不是泛用的 `processPaymentWorkflow` 分支。
- **正確的信件分流**：`order.placed` 事件現在依付款狀態分流——待付款寄「請完成付款」信
  （帶虛擬帳號/代碼），真正付款完成後才寄「訂單確認」信，不會讓客人在還沒繳費時就收到
  一封聽起來已經完成的信。
- **自動請款（capture）**：授權成功後自動呼叫 Medusa 的 `capturePaymentWorkflow`——這是
  用真的 ATM 結帳＋模擬付款回呼才發現的地雷：Medusa 把「授權」跟「請款」當成兩個獨立
  狀態，授權完不會自動請款，後台「已付款總額」原本永遠卡在 $0，不能拿來對帳。
- **逾期自動取消排程**：`src/jobs/expire-ecpay-async-orders.ts`，每小時掃描過期未付款的
  非同步訂單，取消前一定先呼叫綠界 `QueryTradeInfo` 主動查詢確認（避免回呼遺失/延遲導致
  誤取消一筆其實已經付款的訂單），取消時機對齊每筆訂單自己的繳費期限（照綠界官方文件
  建議），不是另外訂一個較短的全域時間。
- **WordPress 顯示繳費資訊**：結帳完成頁與確認信都會顯示虛擬帳號/繳費代碼/條碼+繳費期限。

**過程中意外抓到兩個真的會影響客人的 bug**（不是這次新增功能才有的，是既有的隱性缺陷，
藉著這次端對端驗證才浮現）：`order.payment_status` 其實是 Medusa 的計算欄位，直接用
`query.graph()` 查 `entity: "order"` 一律拿到 `undefined`，讓「是否待付款」的判斷全部
失效——這個地雷同時影響了 WordPress 確認頁的顯示邏輯、以及 `order.placed` 訂閱者的
寄信分流，兩處都已改成從 payment session 的 `data` 直接判斷（跟 `authorizePayment()`
判斷 `pending_authorization` 用同一套邏輯來源），不再依賴這個查不到的欄位。

**明確不在這次範圍內**：銀行轉帳（bacs）在 WordPress 端仍是刻意擋下的占位選項，顯示
「尚未開放」，未處理。

**2026-08-20 三種方式各自獨立、完整走過一次真實訂單，逐一確認（不是共用一次測試結果推論）**：
之前的驗證比較集中在用 ATM 訂單找出並修好 payment_status／capture 這兩個地雷，CVS
（超商代碼）跟 BARCODE（超商條碼）沒有各自單獨走完整生命週期驗證過。這次三種都各開一筆
全新訂單，「取號」那一步全部走**真實**綠界測試環境（不是自己模擬）——實際在 WordPress
結帳頁選擇該付款方式、送出、在綠界測試站的付款頁完成取號動作，取得真的虛擬帳號／繳費
代碼／條碼，確認 WordPress 確認頁正確顯示這些資訊：
- ATM：訂單 #10，銀行代碼 004、虛擬帳號 3833316235093857
- 超商代碼：訂單 #11，繳費代碼 LLL26232927814
- 超商條碼：訂單 #12，三段條碼皆正確顯示

「付款完成」那一步用已確立的自簽章技術（真實 CheckMacValue SHA256 演算法＋綠界公開
測試金鑰）觸發，直接查 Postgres 驗證三筆訂單的 `payment_session` 都正確轉成
`authorized`、`payment` 記錄都正確建立且 `captured_at` 已填（即之前修好的自動請款
邏輯，三種付款方式都適用，不是只對 ATM 生效）。另外針對 ATM 訂單額外測了重複回呼
（模擬綠界重送同一筆通知），確認不會產生第二筆 `payment` 記錄，冪等處理正確。

### B3. ✅ 超商取貨——已串接完成並用真實訂單端對端驗證（2026-08-19）

**2026-08-18 更正記錄（背景，仍然有效）**：這一項先前一直寫「完全沒做」，是錯的——查證
發現 `src/modules/ecpay-logistics/`（+ `src/workflows/ecpay-logistics/` +
`src/api/ecpay/logistics/`)早在 **2026-08-15**（commit `be91dc6`)就已經完整實作並 commit：

- 三張資料表：`ecpay_logistics_order`（含 `all_pay_logistics_id`／
  `cvs_payment_no`／`cvs_validation_no`／目前貨態／收件門市)、
  `ecpay_logistics_status_log`（逐筆貨態異動的稽核紀錄)、
  `ecpay_logistics_map_nonce`（因為綠界 `ExtraData` 只有 20 碼放不下
  27 碼的 Medusa cart id，用一次性短碼中轉)
- 完整 workflow：`start-map-selection`（發 nonce、組地圖表單)→
  `record-store-selection`（消耗 nonce、把選到的門市寫進
  `cart.metadata.ecpay_cvs`)→ `create-logistics-order`（真的打綠界
  `/Express/Create`,MD5 CheckMacValue——注意物流用 MD5、金流用 SHA256，
  兩套簽章邏輯不同)→ `record-status-notification`（驗證回呼簽章、防重放)
- 對外路由都在 `src/api/ecpay/logistics/`：`map/`、`map-result/`、
  `notify/`，都已經掛在 `src/api/middlewares.ts` 的 `urlencoded()` 中介層
- 後台「Neverland 設定」的 `ecpay_logistics` 群組（特店編號/HashKey/HashIV/
  環境/寄件人資訊/三個回呼網址,11 個欄位)也已經存在

**2026-08-19 更新：當時真正缺的三塊已經全部補完，並用真實 staging 訂單端對端驗證過**
（不是只看程式碼、也不是只 mock `fetch` 的單元測試）：

1. **Medusa 出貨選項已加上「超商取貨」**（Task #12，2026-08-16 完成）：7-11／全家
   兩個 C2C 出貨選項已建立。
2. **WordPress 前台選店流程已串接**（Task #13，完成）：結帳頁選超商取貨時會出現
   「選擇取貨門市」連結，導去綠界電子地圖選店，選完導回結帳頁正確顯示選到的門市。
3. **付款完成後自動建立真實物流單**（Task #14，2026-08-19 完成）：新增
   `maybeCreateEcpayLogisticsOrder`（`src/api/ecpay/callback/route.ts`），在真正收到
   綠界付款完成通知的同一刻（跟 B2 的自動請款是同一個觸發點），如果這筆訂單有超商
   取貨的選店資料（`order.metadata.ecpay_cvs`，結帳時的 `cart.metadata` 會原封不動
   帶進訂單），就自動呼叫已經寫好的 `createEcpayLogisticsOrderWorkflow`，固定帶
   `IsCollection: "N"`（不代收——Neverland 只有線上先付款，沒有真的貨到付款這種
   商業模式）。**用真實 staging 訂單完整走過一次 7-11 取貨（選店→ATM 付款→模擬
   付款完成）驗證過**：真的在綠界測試站建立了物流單（`all_pay_logistics_id`／
   `cvs_payment_no`／`cvs_validation_no` 都是真實回傳值），Admin 後台的「綠界物流
   資訊」小工具正確顯示；也驗證過重複收到同一筆付款回呼（模擬綠界重送）不會建立
   第二張物流單；也驗證過走郵局宅配的訂單完全不會觸發物流建單。

**⚠️ 架構決策更新，跟本文件先前記錄的舊決定不同，已跟使用者重新確認過（2026-08-19）**：
本文件先前記錄使用者提供的正式站 WooCommerce 截圖顯示——原站流程是**訂單成立後，
店務人員手動按「取得物流單號」按鈕才建立物流單**，不是結帳/付款當下自動建立，且當時
使用者表示 Medusa 後台先做「顯示一個欄位」的最小範圍。這次改成**付款完成當下自動建立**，
是經過使用者重新確認後的更新決定（原因：綠界物流單一旦建立在綠界那邊沒有取消 API，
這個選擇之前特別跟使用者核對過，不是工程面自行決定）。後台目前顯示的是「物流交易編號」
＋「物流狀態」兩個欄位（比原站的完整表格簡化，但比先前規劃的「只顯示一個欄位」多一項）。

**已知但尚未處理的風險**（已記錄在程式碼註解中，不是遺漏）：
- 防重複建單目前是「先查有沒有建過、沒有才建」的檢查，不是資料庫層級的原子操作
  （`ecpay_logistics_order.order_id` 只有普通索引，不是唯一索引）——理論上兩個幾乎
  同時抵達的付款回呼有極小機率都通過檢查、各自建一次物流單，且沒有取消 API。
- 門市代碼（`ReceiverStoreID`）目前有 6 碼上限的防呆，但電子地圖回傳的 `CVSStoreID`
  宣告是 9 碼，綠界文件對 7-11／全家 C2C 實際回傳幾碼沒有確認過——超過 6 碼的訂單
  會建單失敗、只記錄 error，需要人工事後處理，上線後前幾天要盯緊 log。
- 銀行轉帳（bacs）付款方式若之後開放，尚未跟超商取貨物流一起測試過組合情境。

### B4. 商品頁 SEO 目前是「主動告訴 Google 這些頁面都是重複內容」

```bash
curl -s "http://localhost:8080/product/neverland-jersey/" | grep -E '<title>|canonical'
# <title>商品詳情 – Neverland</title>          ← 60+ 個商品共用同一個標題
# <link rel="canonical" href=".../product/" />  ← 全部指向樣板頁本身
```

這比「SEO 還沒做」更嚴重。canonical 全部指向 `/product/`，等於明確告訴搜尋引擎
「這些商品頁都是 `/product/` 的複本，請不要收錄」。加上 `wp-sitemap.xml` 裡
**一個商品網址都沒有**（實測只有 post/page/oceanwp_library/category/users 五個 sitemap），
現在的狀態是所有商品對搜尋引擎隱形。

正式站切換過去的當下，原本 WooCommerce 商品頁的自然搜尋流量會直接歸零。
這一項建議跟金流平行處理，不要排在後面。

---

## 🟠 上線前必須處理

### P1. ✅ 庫存管理已開啟（含低庫存示警／售完通知）

**原本的問題**：178 個 variant 裡 158 個 `manage_inventory=false`，可以無限超賣，
也沒有「售罄」狀態。原本 WooCommerce 是有在管庫存的（正式站商品頁看得到「已售完」
標示）。

**2026-08-18 完成，端對端驗證過（不是只改設定，是真的用真實購物車測試過)**：

- 直接查 WooCommerce 的 `_manage_stock`／`_stock`／`_stock_status` postmeta（不是
  猜的),發現 WooCommerce 自己也不是「每個商品都在管庫存」：206 筆商品/款式
  （扣掉多選項商品自己的父層 post 後,可購買的是 172 筆)裡：
  - 110 筆 `_manage_stock=yes`、帶真實數量 → 開 `manage_inventory`,把真實數字
    寫進 Medusa 台灣倉
  - 14 筆 `_manage_stock=no` 但人工標 `outofstock` → 也開 `manage_inventory`,
    庫存設 0
  - 其餘 48 筆 → **維持現狀**,不開 `manage_inventory`——忠實照搬 WooCommerce
    現在的行為,不是遺漏
  - 遷移腳本：`scripts/setup-inventory.js`（含完整的三步驟 Medusa Admin API
    流程紀錄：開 `manage_inventory` → 建 inventory item → 連結 variant →
    建 location level,`required_quantity` 這個必填欄位在官方 route 原始碼
    看起來像選填,是實測抓到的地雷)
  - 已知缺口：2 筆《Shao》商品有追蹤庫存但 Medusa 完全沒有這個商品
    （`WC-1428`/`WC-1429`),是產品目錄搬遷的缺口,不是這次任務範圍
  - 真實購物車測試確認：庫存 0 的商品被 `insufficient_inventory` 正確擋下;
    庫存 1 的商品買 1 件成功、買第 2 件被擋下
- **低庫存示警 + 售完通知**：照搬原本 WooCommerce 的兩層設定
  （`woocommerce_notify_low_stock_amount=2`／`woocommerce_notify_no_stock_amount=0`／
  `woocommerce_stock_email_recipient=neverland1332@gmail.com`),做成「Neverland
  設定」頁新的「庫存警示」群組（三個欄位都可以在後台改,不用碰程式碼)。訂閱
  Medusa 原生的 `inventory-level.updated` 事件（`src/subscribers/inventory-level-updated.ts`),
  用 inventory item 的 metadata 記錄「上一次通知等級」避免同一次售完被重複通知、
  補貨後旗標會重置（下次真的再賣完會再通知一次)。用真實庫存異動測試過四種情境
  （3→1 觸發低庫存信、1→0 觸發售完信、0→0 不重複通知、0→5 補貨只重置旗標不寄信),
  全部行為正確。寄信本身卡在跟訂單通知信一樣的 Resend 測試模式限制（只能寄給
  `richard880502@gmail.com`),不是這次功能的 bug。

### P2. 運費規則要重建（正式站的完整規則已挖出來，照抄即可）

| 出貨區域 | 方式 | 費用 |
|---|---|---|
| 台灣本島 | 郵局宅配 | NT$80 |
| 台灣本島 | 7-11 超商取貨 | NT$60 |
| 台灣本島 | 全家 超商取貨 | NT$60 |
| 台灣本島 | 全館滿 NT$2,000 | 免運 |
| 台灣外島 | 郵局宅配 / 黑貓宅配 | NT$220 |
| 港澳 | 宅配 | NT$180 |

另外有一個 shipping class `店到店 (convenience, term_id 47)`，超商取貨的兩個方式都綁在這個 class 上
（`class_available_47: yes`），代表**有商品是不能超商取貨的**（體積/材質限制），
遷移到 Medusa 時這個限制要一併帶過去，否則會收到無法出貨的訂單。

稅務方面：Medusa 現在有 7 個 tax region（se/de/es/it/fr/gb/dk），**沒有 `tw`**。
另外台灣的電子發票（財政部 API 或綠界電子發票加值服務）完全還沒碰。

**2026-08-19 更正「滿 NT$2,000 免運」的難度評估**：先前以為 Medusa 沒有原生機制、
需要另外寫 workflow——查錯地方了，只查了 Promotion 模組（確實沒有金額門檻)。
真正的機制在**出貨選項的價格規則**：同一個出貨選項對同一種幣別建兩筆價格，一筆
原價、一筆金額 0 但帶 `rules: [{attribute:'item_total', operator:'gte', value:2000}]`，
Medusa 官方的價格選擇引擎會依購物車小計自動切換，不用寫任何自訂邏輯。已在
staging 用真實購物車驗證（NT$380 購物車拿到原價、NT$1,140 購物車拿到 0，兩邊
都正確,測完即刪除測試用出貨選項)。這代表 P2 除了電子發票之外，**離島/港澳運費、
店到店限制商品、滿額免運全部都只需要照現有 `setup-taiwan-shipping.js`／
`setup-cvs-shipping.js` 的模式寫設定腳本，不需要額外的工程邏輯**——只有電子發票
是真的要另外整合 API。

### P3. ✅ 圖片已搬遷完成——架構決策改變後，這項不再需要「正式切換」這個額外步驟

```bash
# 2026-08-14 有效資料統計（舊：假設會另外架一個正式環境時的估算）
image 表：neverland-shop.com                379
image 表：其他遠端網址                       10
商品 thumbnail：neverland-shop.com           62
商品 thumbnail：其他遠端網址                  4
```

本機已建立持久化 MinIO、公開 `neverland-products` bucket，Medusa 已改用官方 S3 File Provider；
Admin Upload API 上傳、圖片公開讀取、`Cache-Control: public, max-age=31536000, immutable`，以及
MinIO 容器重啟後檔案仍存在均已驗證。這完成的是「未來新上架商品的圖片儲存路徑」。

`scripts/media-migration.cjs` 把既有圖片搬遷拆成 `plan → stage → apply → verify → rollback`
五個階段：來源主機白名單、可續跑清單、SHA-256、S3 物件校驗、公開 HTTP 逐位元組校驗、資料庫單一
交易、並行異動保護與原網址回滾均已實作，單張圖片端到端測試（含回滾）通過。

**2026-08-19 已在 staging 對全部 445 筆圖片資料執行完整的 plan → stage → apply → verify**
（跟上面舊統計的差異：staging 上這 445 筆圖片網址當時已經指向 staging 自己的 WordPress
uploads，不是正式站網域，因為 WPvivid 還原時把媒體檔案本身也一併還原過去了——所以搬遷時用
`--allow-host=neverland-medusa-staging.zeabur.app` 才找得到，用正式站網域反而找不到候選)，
全部成功套用，前台圖片正常。

**2026-08-20 架構決策：正式上線不另外架一個新的正式環境，而是直接把這個 staging 升級/切換成
正式站**（不是「staging 驗收完 → 搬到另一個正式環境」的兩段式流程）。既然沒有「另一個環境」，
原本規劃的「把 441 筆正式站圖片搬進新正式環境」這個步驟就不存在了——staging 自己的 445 筆已經
在 MinIO 上，切換網域之後這些就是正式圖片，不需要再搬一次。

**唯一還算數的殘留工作，但性質已經不同，屬於 B0 切換清單的一部分，不是圖片搬遷專案**：
staging 的媒體庫是某個時間點的 WPvivid 備份還原結果——如果正式站在那個備份之後有上架新商品
/換過圖片，切換前要抓一次差異、把這段期間的異動補齊，不是重跑一次 441 筆搬遷。

### P4. ✅ WordPress 外掛的 Medusa 後台憑證已移除

外掛已改成用 Medusa 顧客登入 token 呼叫 Store API，會員訂單只查目前登入的 customer，
不再保存 Medusa 管理員帳密，也不再用 `/admin/orders` 掃描訂單。

只會由管理者手動執行的 `scripts/migrate-members.js` 也已移除預設管理員帳密；執行時必須由
環境變數提供 `MEDUSA_ADMIN_EMAIL` 與 `MEDUSA_ADMIN_PASSWORD`。正式搬遷後應立即撤銷該臨時帳號或憑證。

### P5. ✅ 綠界付款失敗時會明確告知客人（原本會卡在「訂單建立中」）

**原本的問題**：2026-08-18 用一筆刻意失敗的測試訂單抓到：
`/store/ecpay/order-by-merchant-trade-no` 這個查詢端點只會回兩種狀態——找到訂單
（`found`）或 `pending`——沒有 `failed` 狀態。綠界的伺服器回呼（ReturnURL）已經
明確判定付款失敗，但因為沒有對應的訂單被建立，這個端點只能回 `pending`，客人
重新整理幾次都不會有結果，畫面上完全看不出「這筆付款失敗了，請重新下單或改用
其他方式」。真實客人的信用卡會因為餘額不足、發卡行擋下等各種原因失敗，這不是
邊緣案例。

**已修好，用同一筆歷史上的失敗訂單重新驗證過**：`get-order-by-merchant-trade-no.ts`
現在會先檢查 payment session 的 `data.failed`（綠界回呼確認失敗時寫入的旗標，見
`record-payment-result.ts`），是就直接回傳新的 `failed` 狀態＋綠界原本的 RtnMsg
（例如「付款失敗：付款失敗(p.ecpay.com.tw/5DD6AAF)」），不會落到 `pending` 分支。
`render_ecpay_order_result()`（`class-cart-shortcodes.php`）新增對應的失敗畫面，
附「重新結帳」連結（購物車 cookie 本來就有保留，不用重新加商品）。抽成
`isFailedSession()`/`getFailureReason()` 兩個純函式並補了單元測試。實測：拿
先前那筆真的失敗的訂單（`NLMSYG2TZLNWRM4C`）重打這個端點，從卡住的 `pending`
變成正確回傳 `{"status":"failed","reason":"付款失敗：付款失敗(p.ecpay.com.tw/5DD6AAF)"}`。

---

## 🟡 上線後可以迭代

### I1. ✅ 快取自動失效機制已完成並端對端驗證（2026-08-20）

`cache_ttl` 預設 300 秒。原本全專案沒有任何 `delete_transient` / webhook / REST endpoint（grep
過，零結果），營運人員在 Medusa 後台改價格或上架新商品後只能等 5 分鐘才會反映到前台。

**新增的機制**：

- **WordPress 端**：`includes/class-cache-flush-endpoint.php` 註冊 REST route
  `POST /wp-json/neverland-medusa/v1/flush-cache`，用共享密鑰（`NEVERLAND_CACHE_FLUSH_SECRET`
  環境變數，`hash_equals()` 比對，沒設定密鑰時直接拒絕）驗證，通過後呼叫
  `Neverland_Medusa_Client::flush_cache()`（跟後台手動「Flush cache now」按鈕共用同一段清除
  transient 的邏輯，這次順手把它從 `class-settings-page.php` 抽成共用方法）。
- **Medusa 端**：新的 subscriber `src/subscribers/flush-wordpress-cache.ts` 訂閱
  `product.*`／`product-variant.*`／`product-category.*`／`inventory-level.updated`，事件觸發時
  POST 到上面那個端點；呼叫失敗只記 warning log，不影響任何真正的業務流程（fail open，退回原本
  5 分鐘 TTL，不是新增的風險）。

**端對端驗證（不是只讀程式碼判斷）**：

1. 端點層：沒帶密鑰／密鑰錯誤都回 401；帶對的密鑰呼叫後，資料庫裡的 `_transient_nvmd_*` 列
   從有資料變成 0 筆。
2. 真實觸發：訪問 `/shop/?` 帶 cache-busting 參數繞過 WP Rocket 整頁快取，確認產生 3 筆
   `_transient_nvmd_*`；接著透過 Medusa Admin API 對一筆真實商品（`prod_01M00G7KF91779C1PZ3DXBWK1K`）
   送出一次 metadata 更新（事後已還原），觸發 `product.updated` 事件；不到幾秒後直接查資料庫，
   3 筆 transient 全部消失——確認是這次更新自動觸發清除，不是巧合或既有排程清掉的（兩次查詢間
   沒有其他會清 transient 的動作）。
3. 部署：`medusa-api`／`medusa-worker` 兩個服務都已帶著這份新程式碼部署到 staging 並跑在
   `RUNNING` 狀態。

驗證用的臨時管理員帳號（`nvmd-i1-verify@neverland-migration.local`）事後已直接從資料庫刪除，
不會留在系統裡。

### I2. ✅ 訂單通知信（已完成，Resend 網域驗證前只能寄給自己)

2026-08-18 已完成：自建 Medusa Notification Module（統一 provider，可在後台「Neverland 設定」
切換 Resend／SMTP，不用碰程式碼),React Email 樣板,order.placed 訂閱者/workflow,用真實訂單
端對端驗證過整條路徑（下單 → workflow → provider → 實際收到信)。

⚠️ 正式上線前還要做：Resend 帳號目前是測試模式,只能寄給申請 API key 的那個信箱,寄給任何
其他收件人都會被 Resend 直接擋掉（`You can only send testing emails to your own email address`)。
要去 resend.com/domains 驗證一個網域,並把後台的寄件人信箱改成該網域下的地址,才能真的寄給顧客。

**2026-08-18 使用者決定：功能本身已經確定沒問題（整條路徑端對端驗證過),網域驗證
之後再做**——這不是遺漏,是刻意延後的決定,不用在這之前的工作項目裡重複提醒。
會員註冊歡迎信尚未做（使用者已確認「先不用」)。

### I3. 會員登入架構——忘記密碼／Email 驗證／資料編輯已完成並端對端驗證（2026-08-20）

2026-08-14 已決定：WordPress/OceanWP/Elementor 只提供顧客看得到的註冊、登入與會員頁畫面,
實際 identity、Customer、地址、Customer Group、訂單與會籍資料以 Medusa 為唯一來源。
WordPress 原生帳號只保留給網站管理員/編輯者；顧客登入由 WordPress BFF 代理 Medusa Auth。

目前已完成 Medusa 註冊/登入/登出、WordPress BFF 安全 session、預設「一般會員」Customer Group、
會員 cart/customer 綁定，以及用 Store API customer token 讀取自己的訂單；外掛已移除為了掃描訂單而保存的
Medusa 管理員帳密。訪客結帳也已驗證會在 Medusa 建立 Order 並連到 guest Customer。

**2026-08-20 補完並用真實 staging 帳號端對端驗證過**（不是只讀程式碼判斷）：

- **忘記密碼**：Medusa Auth Module 內建兩段式 API（`/auth/customer/emailpass/reset-password` 產生
  15 分鐘效期 JWT、`/auth/customer/emailpass/update` 憑 JWT 設新密碼），但**Medusa 自己完全不會寄信**
  （只 emit `auth.password_reset` 事件）——這是官方文件明講、故意留給整合方接手的洞。新增
  `src/subscribers/auth-password-reset.ts` + `src/workflows/send-password-reset-email.ts`
  接上既有的 `neverland-notification` 模組寄信。WordPress 新增 `/forgot-password/`、
  `/reset-password/` 兩個頁面（`[medusa_forgot_password]`／`[medusa_reset_password]`）。
  驗證：真的觸發一次重設、從資料庫的 `notification` 資料表確認信件寄送狀態是 `success`、
  用信件裡的重設連結真的改了密碼、**再用新密碼實際登入成功**，全程真實可用。
- **Email 驗證**：同樣是 Medusa 內建 API（`/auth/verification/request`＋`/auth/verification/confirm`）
  但不會寄信，新增對應的 subscriber/workflow（`auth-verification-requested.ts`／
  `send-verification-email.ts`）接上寄信。**已跟使用者確認的決定：只寄信、不當登入閘門**——
  Medusa 本身也不會因為未驗證就擋登入，註冊完可以正常使用會員功能，帳號頁只顯示「尚未驗證」
  提示＋「重新寄送」連結。驗證狀態存在 Auth Module 自己的 `auth_verification` 表、Store API
  讀不到，解法是驗證成功當下順手把 `email_verified_at` 寫回 Customer 自己的 `metadata`（帳號頁
  本來就會讀這個欄位判斷要不要顯示提示）。驗證：真的走一次 WordPress 註冊→自動收到驗證信
  （資料庫確認 `notification` 狀態 `success`）→點驗證連結→帳號頁「尚未驗證」提示正確消失。
- **會員資料／地址編輯**：純 WordPress 端工作，Medusa 端零開發——`POST /store/customers/me`
  （姓名/電話，**email 不可在此修改**，那是 Auth Identity 的欄位不是 Customer 欄位，需要的話是
  另一條沒做的流程）、地址 CRUD 四支 API 全部是現成的、跟既有查訂單用同一套 customer token
  驗證機制。驗證：真的改過姓名電話、新增一筆地址、確認顯示正確、再刪除，全部正常。

仍未完成、留到下一輪（已跟使用者確認的排序）：**「訪客後來註冊」的安全訂單轉移**——依賴
上面剛做完的 Email 驗證基礎建設（Medusa 標準註冊會把同 Email 的 guest 與 registered Customer
分開，不可只憑 Email 自動合併，須先驗證信箱、再走官方 order transfer request/accept workflow，
查證過 Medusa v2.18 本身有這個內建 workflow 但一樣不會自動寄「認領此訂單」的信,需要自己接
subscriber），以及**既有會員 identity/群組搬遷**（現有 `scripts/migrate-members.js` 只搬
PMPro 會員、只寫 Customer Module metadata、完全沒建立 Auth Module identity，且用
`docker exec` 連本機 sandbox MySQL，正式搬遷前這幾點都要重寫——性質是一次性上線前腳本，
跟這次做的「持續性會員功能」不同，另外排時間）。
完整架構與驗收清單見 `PRODUCTION_MIGRATION_GUIDE.md` 第九節。

### I4. ✅ 不再是待辦項——WooCommerce 停用後，這個外掛跟著自動消失（2026-08-19）

原本這一節記錄的是「恢復購物車」按鈕沒接回 Medusa 購物車的 SKU 對應問題（內容保留在下面
當歷史記錄）。**2026-08-19 WooCommerce 已在 staging 全面停用**，而 `neverland-cart-tracker`
外掛檔頭寫死 `Requires Plugins: woocommerce`——WooCommerce 一停用，WordPress 會連帶自動
停用這個外掛，「棄單恢復」整個功能（不只是按鈕）已經跟著消失，不需要再花力氣修 SKU 對應。
下面的分析內容當初就已經寫明這個依賴關係，這次只是把狀態正式標記為「不用做了」。

<details>
<summary>歷史記錄（修好 SKU 對應的作法，僅供之後如果想重做這個功能參考）</summary>

原始標題：【漏掉的】棄單「恢復購物車」按鈕沒有真的把商品加回 Medusa 購物車

2026-08-18 發現：`neverland-cart-tracker`（購物車分析外掛）的「恢復購物車」彈窗已經改成
Medusa-aware（見 `neverland-wordpress-suite` PR #6：正確反映 Medusa 的購物車內容、訂單
真的成立後正確停止再問），**但按鈕本身按下去之後，`nlat_restore_cart_request()` 仍然只會
把商品加回 WooCommerce 原生的 `WC()->cart`**——橋接期間 storefront 早就不讀那個購物車了，
所以畫面會顯示「已恢復 N 件商品」，但客人在 Medusa 那邊的真實購物車裡什麼都不會出現。

要修好需要把儲存的 WooCommerce `product_id`/`variation_id` 換成對應的 Medusa `variant_id`，
再呼叫 `neverland-medusa-plugin` 的 `add_line_item()` 加進真正的購物車。查過現有搬遷腳本：

- `migrate-products.js` 幫沒有填 `_sku` 的商品/款式塞入 `WC-{id}` 當 SKU 後備值——一般商品用
  WooCommerce **商品** ID，多選項商品的每個款式用 WooCommerce **variation** ID（兩個 ID 空間
  沒有區分，`WC-2653` 單看字串看不出是哪一種）。目前這批資料 100% 原始 `_sku` 都是空的，所以
  現在能用，但只是「沒填 SKU 時的備案」，之後任何商品填了真的 SKU 就會悄悄配不到，不會報錯。
- `migrate-orders-sample.js:290-347`（`findMatchingVariant`）已經實作過類似查詢（用
  `GET /admin/product-variants?sku=WC-{variation_id}`），但註解自己就寫明這是「mapping
  ambiguity risk」，而且只處理款式 ID 這條路徑，一般商品（無款式）完全沒處理，退回模糊比對
  商品標題。PHP 外掛端（`plugin-src/`）目前完全沒有任何 SKU 查詢的程式碼。

不是上線阻斷項（沒有這顆按鈕，結帳本身完全正常），但要修的話，別只做 `WC-{variation_id}`
一條路徑，要連簡單商品的 `WC-{product_id}` 一起處理，並且在配不到時，比照
`nlat_restore_cart_request()` 已有的「上次購物車中的商品目前無法恢復，可能已售完或下架」
訊息優雅降級，不要整頁掛掉。

⚠️ **這個 SKU 對應問題本身是橋接期間才有的產物，不是長期要解的架構問題**：純 Medusa（沒有
WooCommerce)之後只剩 variant_id 一種身分，沒有兩套 ID 系統要對應，這個問題自然消失。更關鍵
的是`neverland-cart-tracker` 外掛檔頭寫著 `Requires Plugins: woocommerce`——WooCommerce
一旦停用，WordPress 會連帶自動停用這個外掛，整個「棄單恢復」功能（不只是恢復按鈕）都會跟著
消失，跟 SKU 對應修好沒修好無關。所以這裡要修 SKU 對應，只在「橋接期還要撐多久、這個功能在
這段時間內值不值得」的前提下才有意義；如果之後還想在 WooCommerce 停用後保留這個功能，需要的
是重寫成原生 Medusa 外掛（直接存 variant_id），不是延用現在這套橋接邏輯。

</details>

---

## 建議順序

```
第零階段（決定要不要做）    B0 Medusa 部署方案與成本 ← 商業決策，先確認再投入後續工程
第一階段（能收到錢）        B1 台灣出貨（✅ 已完成）→ B2 金流全付款方式（✅ 已完成，正式對帳待做）→ P5 付款失敗要告知客人（✅ 已完成）→ B3 超商取貨物流（✅ 已完成）→ P2 運費/發票
第二階段（不會賣錯東西）    P1 庫存（✅ 已完成，含庫存警示）→ I2 通知信（✅ 已完成，網域驗證待做）
第三階段（不會掉流量）      B4 SEO ← 可與第一階段平行，不要排到最後
第四階段（不依賴舊站/安全） P3 圖片搬遷（✅ 已完成）→ P4 憑證收斂（✅ 已完成）→ I1 快取失效（✅ 已完成）→ I3 會員架構實作（忘記密碼/Email驗證/資料編輯 ✅ 已完成，訪客訂單歸戶＋舊會員搬遷待做)
（I4 恢復購物車按鈕：已隨 WooCommerce／cart-tracker 外掛停用一併消失，不再是待辦項——見 I4 節說明）
```

**B0 排在最前面的理由**：它是唯一一個「答案可能是不做」的項目。
如果每月 US$25–60 的持續成本 + 兩台主機的維運負擔不划算，
那後面所有工程都不需要做——現在停損的成本遠低於做完才發現。

反過來說，如果決定要做，B0 的部署環境會影響後續每一項的測試方式
（有了正式網域就不需要隧道、可以做真實的綠界端到端測試）。

B4（SEO）建議提前跟第一階段平行做，因為它是這裡面**唯一一個「切換當下就會造成損失」**的項目
—— 其他項目沒做完可以延後上線，SEO 沒做好是上線瞬間就開始掉排名。
而且它相對獨立、工作量小，不需要等金流。
