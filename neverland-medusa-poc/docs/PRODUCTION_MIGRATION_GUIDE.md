# Neverland WooCommerce → Medusa 正式站遷移指南

本文件基於 `~/Desktop/neverland-medusa-poc/` 這個本機沙盒的完整實作與驗證結果整理而成(Phase 1-3,2026-08-12~14)。所有腳本、外掛程式碼都已經在本機用**真實的正式站資料備份**(2026-08-04 WPvivid 備份)驗證過,可以直接參考套用到正式站,但**本文件本身不會、也不該直接對正式站執行任何操作**——套用前務必先在 staging 環境跑一次。

## 現況總結

- 已證實可行:Medusa 商品顯示在 Elementor(Phase 1)、購物車+結帳完整流程(Phase 2)、商品/會員/歷史訂單資料遷移(Phase 3)、停用 WooCommerce 後網站仍正常運作
- 核心交付物:`plugin-src/neverland-medusa-plugin/`(橋接外掛)+ `scripts/`(三支遷移腳本)
- 會員架構已決定採用 **WordPress 前端入口 + Medusa 唯一會員資料來源**：顧客從 WordPress 畫面註冊/登入,實際帳號、分級、地址與訂單儲存在 Medusa；WordPress 只保留網站管理員/編輯者帳號與必要的短效 session
- 綠界 ECPay 信用卡 AIO 已完成程式串接及 Stage 環境付款驗證；正式上線仍受**永久公開 HTTPS 回呼網址、付款完成頁、監控/對帳機制**阻擋。第一階段退款採綠界後台人工處理；Medusa 全自動退款列為後續功能
- 商品圖片的新上傳路徑與可靠搬遷工具已完成；單張端到端套用/驗證/回滾通過，但 441 筆正式站既有圖片資料尚未批次切換

### 2026-08-15 Zeabur staging 實際執行紀錄

- 已建立完全獨立的 `neverland-medusa-staging` 專案；正式站專案、正式網域及正式服務未切換。
- 最新 WPvivid 全站備份共 19 個分卷、3,083,084,526 bytes，已逐檔比對來源大小與 SHA-256，且 19/19 通過 `unzip -t`。傳輸工具已加上來源雜湊預檢、靜默 EOF 偵測、重試與續傳狀態驗證，避免只看 HTTP 成功卻收到截斷檔案。
- WordPress、MariaDB 與媒體已完成還原；OceanWP、Elementor、首頁、商店頁、Apple Tee 商品頁及本機媒體公開讀取皆通過。測試站強制 `blog_public=0`，不讓搜尋引擎收錄。
- staging 已建立獨立 PostgreSQL、Redis、MinIO 與持久化磁碟；Medusa API／worker 均為 `RUNNING`，API `/health` 回 200。
- 已遷移 63 件商品、145 組 WooCommerce 來源變體至台灣/TWD Medusa；商品路由、分類路由、主選單、圖庫、規格、加入購物車及兩種宅配選項均已在 staging 實測。
- 商品圖片 URL 已改指向 staging 自己的 uploads；正式環境仍應依第十節改為 MinIO/CDN 上傳流程，不能依賴 WordPress uploads 作長期商品媒體來源。
- **正式站沒有停用任何外掛。** staging 已停用第一批已被 Bridge 取代的 `woo-checkout-field-editor-pro`、`neverland-buy-now`、`neverland-cart-tracker`，均保留檔案與回復紀錄。`woocommerce`、`ry-woocommerce-tools` 與促銷/像素外掛仍保留，須通過完整交易回歸才可處理。

#### Medusa Zeabur 部署事故與固定修正

本次 staging 首次部署遇到兩個只在 Zeabur 雲端環境出現、本機快取建置不容易發現的問題。正式部署與日後重部署都必須保留以下修正與驗證：

1. **症狀：API image build 失敗，顯示 `Cannot find module 'ts-node'`，接著無法載入 `medusa-config.ts`。**
   - 原因：Zeabur 將 production 環境變數帶入 Docker builder，`npm ci` 因此省略 dev dependencies；Medusa build 仍需要 `ts-node` 讀取 TypeScript 設定檔。
   - 固定修正：builder 使用 `npm ci --include=dev`，編譯指令使用 `NODE_ENV=development npm run build --workspace=@dtc/backend`；runtime 階段另在 `.medusa/server` 執行 `npm install --omit=dev`，正式映像不保留開發套件。
   - 驗證：部署前執行 `docker build --no-cache`，不可只依賴既有 Docker cache。本次修正版已從零完成後端、Medusa Admin 與 runtime image 建置。
2. **症狀：Redis 連線成功，但 PostgreSQL migration 10 秒逾時。**
   - 原因：模板輸出的 PostgreSQL host 參照在 Medusa service 內沒有正確解析成可連線的跨服務 DNS。
   - 固定修正：`DATABASE_URL` 的 host 明確使用 Zeabur 內網 DNS `postgres.zeabur.internal:5432`；使用者、密碼與資料庫名稱仍由 Zeabur secret references 注入，禁止寫入文件或映像。
   - 驗證：PostgreSQL service 必須為 `RUNNING` 且顯示 ready；API 執行 `db:migrate` 成功後 `/health` 必須回 200。
3. **API／worker 啟動順序：**只有 API/server 執行 `db:migrate`；worker 不執行 migration，必須等 API health check 通過後再部署，避免兩個容器競爭 schema migration。

事故發生期間 WordPress、MariaDB 與 MinIO 均維持正常，WooCommerce 未停用，因此不影響正式站，也沒有造成 staging 原始商店資料中斷。API 回 502 時不得進行橋接外掛切換或 WooCommerce 停用。

#### ⚠️ 從正式站備份還原 staging 後，Medusa 橋接會整組消失（2026-08-15 實測）

**每次用正式站 WPvivid 備份重新還原 staging，都必須重跑本節的重建程序。** 還原是拿正式站的資料庫覆蓋 staging，而正式站沒有任何 Medusa 設定，所以橋接會被抹掉——這不是故障，是還原的必然結果，但不知道的話會誤判成「Medusa 壞了」。

**症狀：** 還原後商品加入購物車沒有反應、`/product/`、`/category/` 404、Medusa 完全收不到訂單。

**原因：** WPvivid 全站還原會替換 `wp_options`、`wp_posts`、`wp_postmeta`。Medusa 橋接的啟用狀態、頁面與設定全部存在這些表裡。

| 項目 | 還原後狀態 | 說明 |
|---|---|---|
| `plugins/neverland-medusa-plugin/` 檔案 | **保留** | WPvivid 不刪除備份中沒有的多餘檔案；md5 與 `plugin-src/` 一致 |
| `active_plugins` 中的橋接外掛 | **消失** | 被正式站的啟用清單覆蓋 |
| `/product/`、`/category/` 模板頁 | **消失** | 頁面本身被覆蓋 |
| `medusa-cart-test`、`medusa-checkout-test` | **消失** | 同上 |
| `neverland_medusa_settings` | **消失** | option 被覆蓋 |
| 舊商品路由對照 (`legacy_product_handles`) | **消失** | option 被覆蓋 |
| 主選單商業連結 | **還原成 WooCommerce 版** | 選單存在 `wp_posts` |
| `_nvmd_pre_medusa_page_backup` 快照 meta | **消失** | 見下方腳本注意事項 |
| Zeabur 服務環境變數 | **保留** | `MEDUSA_BASE_URL`、`MEDUSA_PUBLISHABLE_KEY` 不在資料庫裡 |
| Medusa 自己的 PostgreSQL | **完全不受影響** | 獨立服務，商品、region、運費、金流設定都在 |

**固定重建程序（依序執行，容器內無 wp-cli，腳本都在 `wp-content/.migration-tmp/`）：**

1. 重新啟用 `neverland-medusa-plugin/neverland-medusa-plugin.php`（直接改 `active_plugins`，記得維持排序）。設定不必重建——外掛優先讀 `MEDUSA_BASE_URL` / `MEDUSA_PUBLISHABLE_KEY` 環境變數，金鑰不會進資料庫。
2. `php create-staging-medusa-template-pages.php` → 建 `/product/`、`/category/`。**執行前先確認這兩個 slug 不存在**，腳本是 upsert，若正式站剛好有同名頁面會被覆蓋。
3. `php build-staging-legacy-product-route-map.php` → 舊 WooCommerce slug 對照（本次 118 筆）。
4. 建立 `/medusa-cart-test/`、`/medusa-checkout-test/` 並寫回 `cart_url` / `checkout_url`。**不能直接跑 `create-staging-medusa-cart-test-pages.php`**：它開頭會呼叫 `nvmd_restore_page_snapshot(10)` / `(11)`，而快照 meta 已被還原清掉，會直接 fatal error（`No original snapshot exists for page 10`）。該步驟的用途是「撤銷先前對 Woo 購物車頁的改動」，全新還原後 Woo 的 `/cart`、`/checkout` 本來就是原版，不需要撤銷——**只執行腳本後半段的建頁與設定寫入即可**。
5. `php update-staging-medusa-menu.php` → 主選單商業連結（本次 20 個）。
6. 驗證：WordPress 容器內以 PHP 打 `$MEDUSA_BASE_URL/store/products`，帶 `x-publishable-api-key` 標頭，須回 200 與商品數。

**驗證用的 PHP 注意事項：** 用 `php -r` 搭配跳脫過的字串很容易讓 `\r\n` 變成字面反斜線，導致 HTTP 標頭損毀、Medusa 回 `400 A valid publishable key is required`，看起來像金鑰錯誤但其實是測試腳本自己的 bug。**改用 `stream_context_create` 的陣列形式標頭，或把腳本寫成檔案再執行**，不要在命令列硬塞。

#### ⚠️ WP Rocket 會把 Medusa 購物車頁快取成「空購物車」（2026-08-15 實測）

**症狀：** 加入購物車後 Medusa 資料庫確實有 cart 與 line item，但 `/medusa-cart-test/` 一律顯示「購物車目前是空的」，且不分使用者、重新整理也一樣。

**原因：** WP Rocket 對 WooCommerce 的 `/cart`、`/checkout` 有內建排除，但不認識新建的 Medusa 橋接頁，於是把「沒有 `nvmd_cart_id` cookie 時產生的空購物車 HTML」存成靜態快取供所有人使用。頁面原始碼可見 `<!-- Debug: cached@... -->`。

**固定修正：** 在 `wp_rocket_settings` 補上排除規則，兩者都要：

- `cache_reject_uri`：`/medusa-cart-test/(.*)`、`/medusa-checkout-test/(.*)`
- `cache_reject_cookies`：`nvmd_cart_id`

改完呼叫 `rocket_clean_domain()` 與 `rocket_generate_config_file()`。**正式切換時，Medusa 接管的 `/cart`、`/checkout` 也必須套用同樣的排除**，否則會重現同一個 bug。

**這個坑的殺傷力在於誤導：** 症狀（購物車永遠是空的）看起來像橋接失效或 WooCommerce 沒停乾淨，實際與兩者都無關。若在停用 WooCommerce 的同一批作業中才發現，幾乎一定會歸咎錯對象。

#### 購物車圖示在 WooCommerce 啟用期間不會顯示 Medusa 數量（設計如此，非 bug）

`class-oceanwp-cart-icon.php` 的 `maybe_register()` 在 `class_exists( 'WooCommerce' )` 時直接 return，避免與 OceanWP 內建的 Woo 圖示重複。因此並行期間頁首圖示是 WooCommerce 的，Medusa 購物車有東西時它仍顯示 0，**這是正確行為**。

並行期間進入 Medusa 結帳的路徑不經過該圖示：商品頁「立即結帳」、購物車頁「前往結帳」、或直接輸入 `/medusa-cart-test/`。等 WooCommerce 停用後，Medusa 圖示會自動接手。

#### 還原後橋接重建的實測驗收結果（2026-08-15）

WooCommerce 全程啟用，兩套系統並行且互不干擾：

| 階段 | 結果 |
|---|---|
| WP → Medusa Store API | HTTP 200，64 件商品 |
| 商品分類頁／單頁 | 正常渲染，含變體選擇與 `貨號 WC-xxxx` 舊 ID 對應 |
| 加入購物車 | 寫入 Medusa，`cart` + 1 筆 `cart_line_item` |
| 購物車頁 | 修正 WP Rocket 後正確顯示品項與金額 |
| 結帳頁 | 收件欄位、兩種宅配選項正常載入 |
| 送出訂單 | 建立 `payment_collection`（NT$460 = 商品 380 + 郵局宅配 80，計算正確）與 `payment_session`（`pp_ecpay_ecpay`，`pending`） |
| `order` 資料表 | **尚未建立**——需綠界付款完成並回呼後才寫入，此為正常設計 |

`PRODUCTION_READINESS.md` 中列為阻斷級的 B1「台灣沒有任何出貨選項導致無法結帳」已解除：台灣 region（TWD/TW）、郵局宅配與黑貓宅配（台灣本島 service zone）、`pp_ecpay_ecpay` 與 2 個 stock location 均已就緒。

**尚未驗證：** 綠界付款完成 → 回呼 → `order` 建立 → `payment_collection` 轉 `paid` → 庫存扣減這一段，需在綠界測試頁完成實際付款才能確認。

---

## 一、外掛清理建議(呼應最早的後台稽核發現)

正式站目前有 43 個外掛,重複度很高。為了讓回歸結果可比較，**本次 staging 先原樣還原並記錄啟用清單，不在資料與替代功能驗證前提前瘦身**；清理只在 staging 分批執行，每批都要跑公開頁面與交易回歸：

- 追蹤/像素/SEO 重複:Rank Math SEO、Jetpack、Site Kit by Google、PixelYourSite、Meta Pixel for WordPress、Kliken Ads+Pixel for Meta——留 1 套,砍其餘
- Elementor/佈景相關重複:Ocean Elementor Widgets、Ocean Pro Demos、Ocean Sticky Header、Sticky Header Effects for Elementor、News Ticker Widget for Elementor——盤點實際用到哪些再決定去留
- 效能/快取重複:WP Rocket、Jetpack Boost、Redis Object Cache、Imagify——留 1-2 套

一旦決定要走 Medusa 路線,**WooCommerce 相關外掛**(Google for WooCommerce、Kliken Ads+Pixel for Meta 的 WooCommerce 相依部分、RY Tools for WooCommerce、Checkout Field Editor for WooCommerce)最終都會失去作用,但建議等商品/訂單資料完全遷移驗證完成、WooCommerce 停用測試通過後才移除,不要提前刪除。

## 二、商品資料遷移

**腳本**:`scripts/migrate-products.js`(本機驗證:62 個商品、158 個變體,全部遷移成功且可重複執行不會重複建立)

套用到正式站前,務必處理以下三個在本機發現的資料品質問題:

1. **⚠️ 貨幣單位——最重要,一定要修正**:正式站商品價格是台幣(TWD),腳本目前把數字原封不動塞進 Medusa 商品的 EUR 金額欄位。正式套用時,Medusa store 需要先設定 TWD 為支援幣別、建立台灣 region(參考 Task J 的作法,用 `POST /admin/stores/{id}` 加 `supported_currencies`、`POST /admin/regions` 建 TWD region),商品價格要建在正確的 TWD region 下,不能沿用本機這個掛在 EUR region 的版本。
2. **SKU 缺失**:正式站商品完全沒有填寫 SKU,腳本用 `WC-<WordPress文章ID>` 產生替代 SKU。建議正式遷移時跟營運團隊確認是否要在遷移前先補齊真實 SKU,否則之後對帳、盤點會不方便。
3. **規格值格式問題**:部分尺寸/顏色規格值有多餘的 `*` 符號或全角字元(例如「Ｍ」而非「M」),腳本會自動正規化,但建議遷移前人工過一次規格清單,確認沒有需要保留的特殊標記被誤刪。

**圖片**:遷移腳本讓 Medusa 商品的圖片欄位直接指向正式站現有網址(`https://neverland-shop.com/wp-content/uploads/...`)。這只適合過渡期。2026-08-14 已在本機建立持久化 MinIO、`neverland-products` bucket，並把 Medusa 官方 S3 File Provider 接到 MinIO；透過 Admin Upload API 上傳、公開讀取、長效 Cache-Control 與容器重啟後持久化均已驗證成功。

既有圖片最新盤點為 455 筆：441 筆 Neverland 正式站資料（379 張 image + 62 張 thumbnail），以及 14 筆 Medusa seed S3 圖片。Medusa 專案新增 `scripts/media-migration.cjs` 與以下命令：

```bash
npm run media:plan
npm run media:stage -- --manifest=/absolute/path/to/manifest.json
npm run media:apply -- --manifest=/absolute/path/to/manifest.json
npm run media:verify -- --manifest=/absolute/path/to/manifest.json
npm run media:rollback -- --manifest=/absolute/path/to/manifest.json
```

流程具備來源白名單、逐筆續跑、SHA-256、S3/公開 HTTP/資料庫三層驗證、資料庫原子交易與原網址回滾。單張端到端測試已通過；完整 441 筆尚未 apply。正式環境仍須先部署持久化 MinIO、綁定 `img.neverland-shop.com`、配置正式 secrets/CDN，並建立 PostgreSQL/MinIO 備份後才可批次切換。操作細節見 Medusa 專案 `docs/local-media-storage.md`。

## 二點五、⚠️ Elementor「Element Caching」踩坑記錄(重要,套用時務必注意)

本機驗證時發現:Elementor 有一個實驗性效能功能叫「Element Caching」(`e_element_cache`),**在 Elementor 3.23 以後的新安裝預設是開啟的**。這個功能會把頁面上每個 widget**第一次渲染時的設定值凍結快取起來**,之後不管怎麼透過程式/資料庫直接修改 `_elementor_data`,前台永遠只會讀那份舊快取,除非透過 Elementor 編輯器介面正常存檔(那樣才會觸發它自己的快取清除機制)。

**症狀**:直接寫資料庫修改頁面上 widget 的設定(例如這次改商品網格的分類篩選),前台完全沒反應,商品還是顯示成修改前的樣子,看起來像「改了沒生效」或「資料沒搬過去」,很容易誤判成遷移失敗。

**檢查方式**:
```
wp option get elementor_experiment-e_element_cache
```
如果是 `default` 或 `active`,就代表這個功能是開著的。

**解決方式**:
```
wp option update elementor_experiment-e_element_cache inactive
```
關掉之後,前台會立刻讀取最新的 `_elementor_data`,不需要重啟任何服務。

**套用到正式站時的提醒**:如果之後要用程式化的方式(不是透過 Elementor 編輯器手動點)去建立/修改正式站的商品頁面版面,一定要先檢查並關閉這個功能,否則會出現「改了看起來沒生效」的困惑,誤以為是遷移或程式碼的問題。

**另一個相關的坑**:如果用程式(`update_post_meta`)寫入包含 HTML 內容的 `_elementor_data`(例如塞一個含雙引號屬性的 HTML 區塊),WordPress 的 `update_post_meta()` 會自動對字串「去反斜線」,把 JSON 裡本來正確跳脫的 `\"` 吃掉,導致整段 JSON 損毀、Elementor 直接顯示空白版面(沒有任何錯誤訊息)。解法:寫入前用 `wp_slash()` 包一層(`update_post_meta($id, "_elementor_data", wp_slash($json))`),或乾脆讓 HTML 屬性都用單引號,避免產生需要跳脫的雙引號。寫入後務必**讀回來重新 `json_decode` 驗證一次**,確認格式沒壞,不要只看寫入時有沒有報錯。

**第三個坑:`_elementor_data` 裡的網址字串是跳脫過斜線的**(`https:\/\/...`,PHP `json_encode` 預設行為)。如果要用 `wp search-replace` 批次修正網址(例如網域搬遷),搜尋字串也要用跳脫過的格式(`https:\/\/舊網域\/`),否則對不到,會誤以為「已經改過了」但其實 Elementor 資料裡的網址完全沒被動到。

**第四個坑,套用到正式站時務必先盤點**:正式站首頁實際用了 **Elementor Pro 才有的 widget**(輪播 Slides、WooCommerce Products 商品區塊)。本機沒裝 Elementor Pro(刻意的決定,避免授權提示,而且我們自己的 widget 不需要它),這兩個區塊會**安靜地顯示空白、不報任何錯誤**,很容易誤判成圖片沒載入或資料沒搬好。判斷方式:檢查該 widget 的 class 檔案是否存在於免費版 `wp-content/plugins/elementor/` 目錄下(`find ... -iname "*widget名稱*"` 找不到,就是 Pro 專屬)。正式遷移前要決定:(a) 買/沿用 Elementor Pro 授權保留原本的輪播效果,或 (b) 比照本機做法,換成免費版的 Image widget(靜態橫幅)+ 我們自己的 Medusa Product Grid widget——後者反而更符合這次遷移「脫離 WooCommerce」的方向,不需要再依賴 Elementor Pro。

**2026-08-19 在 staging 上又踩到同一個坑一次**:把首頁的 WooCommerce Products 區塊換成我們自己的 `neverland_medusa_grid` 小工具(見六.5節「首頁新品區塊補上」)時,直接用 SQL 改 `_elementor_data`,前台完全沒反應——花了不少時間排查(一路查到 Elementor 核心的 `create_element_instance()`/`Document::print_elements()`,才想到回頭看這份文件早就記錄過同一件事)。**教訓:下次遇到「明明改了 `_elementor_data` 前台卻沒變」,第一步永遠是先查這一節,不要直接動手追 Elementor 原始碼。** 這次順手把 staging 的 `elementor_experiment-e_element_cache` 選項永久設為 `inactive`(原值是 `default`,也就是開啟狀態),不再只是每次改完手動清 `_elementor_element_cache` 這個 postmeta——因為這個專案往後所有 Elementor 版面變更都是走程式化 SQL 而不是編輯器介面,把這個實驗性功能整個關掉比每次記得清快取更可靠。**正式站套用時,務必在任何程式化編輯 `_elementor_data` 之前,先執行同樣的 `wp option update elementor_experiment-e_element_cache inactive`(或等效的直接 SQL UPDATE/INSERT ... ON DUPLICATE KEY)。**

## 三、Elementor 排版能力

橋接外掛(`plugin-src/neverland-medusa-plugin/`)提供兩個 Elementor widget:

- **Medusa Product Grid**(`includes/class-elementor-widget.php`):商品網格,支援分類篩選、數量控制
- **Medusa Single Product**(`includes/class-single-product-widget.php`):單一商品完整頁面,含規格選擇(即時換價格)、加入購物車

這兩個 widget 不依賴 WooCommerce,可以直接把整個 `neverland-medusa-plugin` 資料夾部署到正式站的 `wp-content/plugins/`,並在 Settings → Neverland Medusa 設定正式站要連接的 Medusa base URL(**注意**:正式環境不會是 `host.docker.internal`,要填實際部署的 Medusa 服務網址)跟 publishable key。

套用建議:先在既有商品頁旁邊建立平行的測試頁面(像本機這次做法),用新 widget 重新排版,跟舊版 WooCommerce 頁面並存比對,確認顯示無誤後才切換正式頁面內容,不要直接覆蓋舊頁面。

## 四、會員資料遷移

**腳本**:`scripts/migrate-members.js`(本機驗證:PMPro 會員資料成功寫入 Medusa Customer 的 `metadata` 欄位)。執行前必須以環境變數提供 `MEDUSA_ADMIN_EMAIL`、`MEDUSA_ADMIN_PASSWORD`;腳本不再內建管理員密碼。

**現有腳本範圍提醒**:這支腳本目前只搬資料,尚未建立 Medusa 登入 identity 或完整 Customer Group 搬遷。2026-08-14 已完成 WordPress 前端登入橋接的第一版：顧客仍從 WordPress/OceanWP/Elementor 畫面註冊與登入,但表單實際呼叫 Medusa Auth/Customer API；Medusa 是會員資料的唯一真實來源。完整設計與遷移步驟見第九節。

**已知邊界案例**:腳本只遷移「有 PMPro 會籍記錄」的使用者,對於「有下單但從未付費成為會員」的 WooCommerce 顧客,腳本刻意不處理(避免資料失真,誤植會籍身分)。正式遷移時,如果要讓所有 WooCommerce 顧客(不只會員)都在 Medusa 有對應 Customer 記錄,需要另外寫一支涵蓋全部顧客名單的腳本,可以參考 `migrate-members.js` 的架構修改。

## 五、歷史訂單遷移

**腳本**:`scripts/migrate-orders-sample.js`(本機驗證:5 筆樣本全部遷移成功,金額/品項/客戶資訊都正確對應)

**可行,但不建議一次全量執行**,原因(本機驗證中實際發生過):

1. **訂單建立日期沒辦法保留**:透過官方 API 遷移的訂單,`created_at` 會是遷移執行當下的時間,不是原始下單日。**已驗證的替代方案**:把原始下單日期存進 Medusa 訂單的 `metadata.original_wc_date` 欄位,雖然不是系統層級的「建立時間」,但至少查得到、报表可以用。
2. **商品比對務必用 SKU,不要用商品名稱模糊比對**:本機驗證時曾經因為用名稱子字串比對(`"XL".includes("L")`)把 XL 規格誤配到 L 規格,已修正為用 SKU 精確比對。正式遷移前確認商品/變體都已經有本文件第二節提到的正確 SKU,再做訂單遷移,否則會有品項對應錯誤的風險。
3. **部分歷史訂單引用的商品已經在 WordPress 被刪除**:本機 35 筆已完成訂單裡,已發現 2 筆訂單引用的商品/規格已經從 WordPress 徹底刪除,資料救不回來。正式遷移前建議先跑一次「訂單品項 vs 現存商品」的比對報表,篩出這類訂單,人工決定要跳過還是用其他方式記錄(例如只記金額,不記具體品項)。
4. **前置設定**:正式環境要先確認 Medusa store 有支援 TWD 幣別跟對應 region(跟第二節的貨幣問題是同一件事,一次設定好)。

**建議做法**:先用這份腳本的邏輯,依 SKU 比對批次跑過全部歷史訂單,**自動標記**任何「找不到對應 SKU」或「比對到多個可能商品」的訂單為「需人工確認」,不要讓腳本自己用模糊邏輯猜——人工複核完這批之後才真正寫入 Medusa。

## 六、停用 WooCommerce 檢查清單

本機驗證停用 WooCommerce 後,首頁、商品頁、購物車、結帳頁均正常運作,OceanWP/ocean-extra 沒有因此報錯(這兩個外掛對 WooCommerce 的整合是防禦性寫法,偵測不到 WooCommerce 就優雅跳過)。正式站套用前:

1. 確認第二~五節的資料遷移都已完成且驗證過
2. 確認新的 Elementor 頁面已經取代所有原本依賴 WooCommerce 商品/購物車元件的頁面
3. **⚠️ 檢查主選單**:本機驗證發現,停用 WooCommerce 會讓 WordPress **自動且無聲地隱藏所有連到商品分類(`product_cat`)的選單項目**(TOP、Bottoms、Outerwears、期間SALE、Select/選品品牌 這幾個都是這樣消失的),不會有任何錯誤訊息,只是選單看起來「變短了」。正式站停用前,要先把 `wp-admin → 外觀 → 選單` 裡所有連到商品分類的項目,改成直接指向新的 Elementor 分類頁面網址(一般連結,不要用「分類」這個連結類型)。另外正式站選單資料本身有一些既有的父子關係錯亂(`NL-Top`/`NL-Bottoms`/`Shao-*` 這些子選單的父項目在資料庫裡已經是空的,推測是先前刪除選單項目沒清乾淨),這個跟這次遷移無關,但建議一併整理。
4. **先在 staging 環境停用,不要直接在正式站停用**,重新檢查每一個公開頁面(不只是商品頁,包含任何可能嵌入 WooCommerce 短代碼/元件的行銷頁面)
5. 保留一個「緊急恢復」方案:記錄停用前的外掛啟用清單,萬一發現遺漏的相依功能,可以立刻重新啟用 WooCommerce 而不影響其他資料

staging 的停用批次固定如下；每批停用後都要跑首頁、分類、商品、搜尋、購物車、訪客結帳、會員登入/訂單、SEO metadata 與手機版回歸，失敗就只回復該批：

1. **第一批（WooCommerce 直接相依）**：`woo-checkout-field-editor-pro`、`ry-woocommerce-tools`，以及確認只服務 WooCommerce 的像素/廣告整合。
2. **第二批（舊交易功能）**：確認 Neverland Medusa 橋接已接管後，停用舊的 `neverland-buy-now`、`neverland-cart-tracker` 與 WooCommerce 專用促銷邏輯；不是依名稱猜測，須先檢查每個外掛的 hook 與短代碼使用情況。
3. **第三批（WooCommerce 本體）**：所有替代功能與選單網址驗收通過後，最後才停用 `woocommerce`。
4. **第四批（一般瘦身）**：Jetpack/Jetpack Boost/WP Rocket/Redis/Imagify、追蹤像素與 OceanWP 擴充逐一盤點；OceanWP、Ocean Extra、Elementor、Elementor Pro 及實際被模板引用的 Ocean Elementor 元件預設保留。
5. WPvivid 在 staging 驗收及正式切換觀察期內保留；任何外掛先停用、不直接刪除檔案或資料表。

### 6.1 只換 `/cart/` `/checkout/` 兩頁，實測踩到的三個坑（2026-08-16）

範圍：**只換 `/cart/`（page 10）與 `/checkout/`（page 11），刻意不動 `/my-account/`（page 12）**——會員功能這一輪還沒實測過，換了風險太高，等會員測完再換。用的是 `replace-staging-commerce-pages-with-medusa.php` 的邏輯，只是拿掉 `nvmd_switch_page(12, ...)` 那行。

`woocommerce` 外掛全程保持啟用（還沒進入第一～三批停用），純粹只是把這兩個頁面的**內容**換成 Medusa 短代碼。就是這個「內容換了、外掛沒停用」的中間狀態，讓下面三個坑第一次浮現——本機驗證與 staging 稽核都沒踩到，因為之前測試都在 `/medusa-cart-test/`、`/medusa-checkout-test/` 這兩個獨立測試頁上跑，從未真正切換過官方的 `/cart/` `/checkout/` 頁面 ID。

**坑 1：換完頁 `/cart/` 整頁空白，只剩頁尾殘留字元**

`nvmd_switch_page()` 把 `post_content` 設空字串、內容改放進 `_elementor_data`（Elementor 短代碼小工具的 JSON），呼叫 `update_post_meta( $page_id, '_elementor_data', wp_json_encode( $doc ) )`。

`wp_json_encode()` 本身沒問題，產出的 JSON 轉義完全正確（已實測：`{"shortcode":"...checkout_url=\"https:\/\/...\"]"}`，`json_decode` 可還原）。**但 `update_post_meta()` 對字串型 meta value 會做 WordPress 沿用已久的 unslash 正規化**，把 JSON 字串裡的 `\"` 轉義吃成 `"`，存進資料庫的就是無效 JSON（`checkout_url="https://...".."`，多出裸露雙引號）。Elementor 讀到壞掉的 JSON 會靜默不輸出任何內容，不會報錯，只會讓 `.entry` 區塊完全空白——非常難從畫面猜出原因。

已用實測隔離出因果（在測試 meta key 上分別存「有 `wp_slash()`」跟「沒有」兩個版本，讀出來比對）：
- 沒有 `wp_slash()`：存進去又讀出來，`\"` 已經被吃成 `"`，`json_decode` 回傳 `null`
- 有 `wp_slash()`：存進去又讀出來，轉義完整保留，`json_decode` 正常還原

**固定修正**：往 `_elementor_data`（或任何其他打算原樣存回 JSON 字串的 postmeta）寫入前，一律用 `wp_slash()` 包一層再交給 `update_post_meta()`：

```php
update_post_meta( $page_id, '_elementor_data', wp_slash( wp_json_encode( $doc ) ) );
```

**這個 bug 原本就存在於 `replace-staging-commerce-pages-with-medusa.php` 本身**（沒有 `wp_slash()`），只是這支腳本先前從未被實際執行過，所以一直沒被發現。**日後要換 `/my-account/`（跑那支腳本原本的三頁版本）之前，必須先把這支腳本也套用同樣的修正**，否則會員頁一樣會整頁空白。

**坑 2：`/checkout/` 被 302 導回 `/cart/`**

WooCommerce 核心 `includes/wc-template-functions.php` 的 `wc_template_redirect()`（掛在 `template_redirect`）有這段：

```php
if ( is_page( wc_get_page_id( 'checkout' ) ) && ... && WC()->cart->is_empty() && ... && apply_filters( 'woocommerce_checkout_redirect_empty_cart', true ) ) {
    if ( ! is_cart() ) { wp_safe_redirect( wc_get_cart_url() ); exit; }
}
```

WordPress 是用 `woocommerce_checkout_page_id` 這個 option 認「哪一頁是結帳頁」，不是看頁面內容，所以就算內容換成 `[medusa_checkout]`，`is_checkout()` 照樣是 true。而 WooCommerce **自己的**購物車（跟 Medusa 的購物車是兩回事）在橋接期間永遠是空的，這條判斷式就會在頁面內容渲染之前把訪客導離。

**固定修正**：WooCommerce 官方就留了這個 filter 給這種情境用，不用改核心檔案：

```php
add_filter( 'woocommerce_checkout_redirect_empty_cart', '__return_false' );
```

**坑 3：換完頁跳出「您的連線已經逾期」錯誤橫幅**

這個坑是兩個問題疊加，缺一個都不會這麼難查：

1. 本專案 `Neverland_Checkout_Assets::is_medusa_commerce_page()`（負責判斷要不要載入結帳版面樣式／腳本）原本只檢查 `$post->post_content` 有沒有 `medusa_checkout`/`medusa_cart` 短代碼文字。換頁後 `post_content` 是空字串（見坑 1），短代碼實際存在 `_elementor_data` 裡，這個判斷式因此對 `/cart/` `/checkout/` 永遠回傳 false——在 `/medusa-cart-test/` 這類「post_content 本身就是短代碼文字」的測試頁上不會出現這個問題，兩種來源都吃得到，所以先前一直沒被抓到。
2. 因為坑 2 的同一個原因（`is_checkout()` 仍是 true），WooCommerce 仍然照樣 enqueue 自己的 `wc-checkout` 腳本。那支腳本一載入就會在背景打一個 `update_order_review` AJAX 更新訂單摘要，而我們的頁面沒有它期待的 `#order_review` 結構／nonce，AJAX 失敗後 `checkout.js` 就會在畫面最上方插入「Sorry, your session has expired.」（中文站是「您的連線已經逾期」）錯誤橫幅。**伺服器端渲染其實完全正常**（curl 抓原始 HTML 可以看到 `billing_first_name`、`woocommerce-checkout` 等欄位都在），這個錯誤純粹是客戶端 JS 誤判，非常容易被誤診成後端壞掉。

**固定修正**：`is_medusa_commerce_page()` 除了原本的 `post_content` 檢查，要**額外**檢查 `_elementor_data` 這個 postmeta 裡有沒有短代碼字串；並新增一支只 dequeue `wc-checkout`（不動 `wc-cart-fragments`、`woocommerce-general` 等其他腳本，避免影響 WooCommerce 仍在正常服務的其他頁面）：

```php
protected function is_medusa_commerce_page() {
    // ...原本的 post_content 檢查...
    $elementor_data = get_post_meta( $post->ID, '_elementor_data', true );
    return $elementor_data && (
        false !== strpos( $elementor_data, 'medusa_checkout' )
        || false !== strpos( $elementor_data, 'medusa_cart' )
    );
}

public function maybe_dequeue_woocommerce_checkout_scripts() {
    if ( ! $this->is_medusa_commerce_page() ) return;
    wp_dequeue_script( 'wc-checkout' );
    wp_deregister_script( 'wc-checkout' );
}
```

**驗證方式**：不能只看瀏覽器截圖（坑 3 的錯誤橫幅是 JS 動態插入，畫面看起來像後端壞掉）。要交叉驗證：`curl` 直接看原始 HTML 確認表單欄位真的有渲染出來（排除坑 1／坑 3 誤判成同一種「空白」）、`curl -D -` 確認 HTTP 狀態碼與 `Location` 表頭沒有 302（排除坑 2）、瀏覽器截圖確認畫面上沒有多餘的錯誤橫幅（排除坑 3 的 JS 症狀）。三者缺一都可能誤判修好了。

### 6.2 頁首購物車圖示數量與實際購物車不符——三層各自獨立的快取疊在一起（2026-08-16）

換完頁之後回報「購物車明明有商品，頁首圖示卻顯示 0」。這個坑分三層，各自獨立、順序修才看得出全貌，只修一層看起來會像「修好了」但下一次操作又故態復萌：

1. **第一層：`WC()->cart->get_cart_contents_count()` 本身沒有接到 Medusa 的真實數量。** OceanWP 頁首圖示（`inc/woocommerce/woocommerce-helpers.php` 的 `oceanwp_wcmenucart_menu_item()`）直接呼叫這支 WooCommerce 官方方法，橋接期間 `WC()->cart` 永遠是空的（真正的購物車活動都在 Medusa）。
   固定修正：接上 WooCommerce 官方留的 `woocommerce_cart_contents_count` filter，讓它回傳從 `nvmd_cart_id` cookie 讀出的 Medusa 購物車真實件數（見 `class-oceanwp-cart-icon.php` 的 `filter_woocommerce_cart_count()`）。

2. **第二層：接上 filter 後，獨立測試 `wc-ajax=get_refreshed_fragments` 仍然回傳舊數字。** 追查發現 WP Rocket 內建的「WooCommerce 空購物車快取」功能（`wp-rocket/inc/ThirdParty/Plugins/Ecommerce/WooCommerceSubscriber.php` 的 `serve_cache_empty_cart()`，掛在 `init` priority 11）判斷 `WC()->cart` 是空的之後，會直接吐出一份寫死的靜態快取內容並立刻 `die()`，完全搶在第 1 層的 filter 有機會執行之前結束請求。橋接期間 WooCommerce 自己的購物車永遠是空的，這個判斷式因此對每個人都成立，全站被塞同一份「空購物車」快取。這一層是實測寫除錯訊息進檔案、追蹤到請求連 filter callback 都沒進去才抓到的，不是憑空猜的。
   固定修正：WP Rocket 官方留的 filter，一行解決，不用改外掛檔案：
   ```php
   add_filter( 'rocket_cache_wc_empty_cart', '__return_false' );
   ```
   還要記得清掉已經寫入的舊 transient（`rocket_get_refreshed_fragments_cache`），不然當次請求前就已經快取好的舊值還是會留到下一次才失效。

3. **第三層：前兩層都修好後，「加入購物車再移除」這種場景，頁首圖示還是會卡在移除前的數字。** 這次不是伺服器端問題——直接用 `fetch(url, {cache:'no-store'})` 重新要同一頁 HTML，圖示數量已經是對的。問題出在瀏覽器端：WooCommerce 內建的 `wc-cart-fragments` 腳本會在每一頁載入時，用 `sessionStorage` 裡上一次快取的 `wc_fragments_*` 內容覆蓋掉 `.wcmenucart-details count` 這個節點，蓋掉伺服器端剛算對的數字。它只有在自己發出的 `wc-ajax=add_to_cart`／`get_refreshed_fragments` 等 AJAX 呼叫回來時才會更新這份快取；但橋接期間所有購物車動作都是本外掛的 `admin-post.php` 表單提交＋整頁 redirect（刻意不用 JS/AJAX，見 6.3），這支腳本永遠沒有機會知道購物車變了，快取因此永遠停在建立當下的數字。
   固定修正：真正的購物車活動全部搬到 Medusa 後，這支「保持 mini-cart 同步」的腳本已經沒有存在意義，直接全站停用（不是只在 `/cart/` `/checkout/` 這兩頁——頁首圖示每一頁的 nav menu 都會出現）：
   ```php
   add_action( 'wp_enqueue_scripts', function () {
       wp_dequeue_script( 'wc-cart-fragments' );
       wp_deregister_script( 'wc-cart-fragments' );
   }, 100 );
   ```

驗證方式：跟坑 3 一樣不能只看一次截圖。完整驗證需要：加入商品後看頁首圖示（第 1 層）→ 用 `fetch(no-store)` 或直接 curl `wc-ajax=get_refreshed_fragments` 確認伺服器端數字對（排除第 2 層）→ 瀏覽器實際點擊移除後，不清 sessionStorage、不重新整理，直接看頁首圖示是否即時更新（排除第 3 層，這層必須是瀏覽器互動測試，純 curl 測不出來）。

### 6.3 購物車移除單一商品功能（2026-08-16 新增）

`[medusa_cart]` 原本只能加入、看總計，沒有移除單一品項的功能。新增 `Neverland_Cart_Controller::handle_remove_from_cart()`，走跟加入購物車一致的模式（`admin_post` 表單提交＋nonce＋整頁 redirect，非 JS/AJAX），呼叫 `Neverland_Medusa_Client::remove_line_item()`。

實作時的一個地雷：Medusa `DELETE /store/carts/{cart_id}/line-items/{line_item_id}` 的回應形狀跟其他購物車端點不一樣——是 `{"id":..., "object":"line-item", "deleted": true, "parent": {...cart...}}`，購物車物件在 `parent` 鍵，不是慣用的 `cart` 鍵。這是實測 curl 直接打 API 才發現的，寫依賴這支 API 的程式前務必先驗證回應形狀，不要沿用其他端點的假設。

已在 staging 完整驗證：加入商品→頁首圖示即時更新→點擊移除→「已從購物車移除」提示→購物車清空→頁首圖示同步歸零，全程不需手動清快取或重新整理。

### 6.4 購物車頁重現 WooCommerce 版面——含一個嚴重的 WC_Form_Handler 撞名地雷（2026-08-17）

`[medusa_cart]` 原本只是陽春表格。這次重現正式站 `/cart/` 的完整版面：商品縮圖、數量批次更新（「更新購物車」）、折價券（真的串 Medusa Promotions API）、購物車頁即時選貨運方式、「您可能對此有興趣」交叉銷售。做法是直接用瀏覽器打開正式站 `/cart/` 抓 `outerHTML` 取得逐字 class 結構，然後在 Medusa 版輸出同樣的 WooCommerce 原生 class（`.woocommerce-cart-form`、`.product-quantity`、`.cart_totals` 等）——WooCommerce 外掛全程保持啟用，這些 CSS 本來就已經載入，版面因此免費繼承，不用重寫。

**架構取捨**：真正 WooCommerce 的購物車表單把數量更新、套用折價券、移除單一品項全部塞進同一個 `<form>`，靠不同 name 的送出按鈕分流（`update_cart` / `apply_coupon`），整份表單共用一個 nonce。這裡完全比照辦理——不能像之前移除單一品項那樣每個動作各自包一個 `<form>`，因為數量輸入格跟移除按鈕要出現在同一個 `<table>` 同一列裡，各自包表單會變成表單巢狀（無效 HTML）。改用「送出按鈕自帶 name/value」：只有真正被點擊的按鈕的 name/value 會出現在送出的資料裡，沒被點的按鈕完全不送出，這是標準、不需要 JS 的正確做法。實作見 `Neverland_Cart_Controller::handle_cart_form()`。

**⚠️ 踩到的坑：折價券按鈕的 name 不能跟 WooCommerce 自己的一樣叫 `apply_coupon`。** WooCommerce 外掛整站啟用期間，它自己的 `WC_Form_Handler::update_cart_action()`（掛在全站的 `wp_loaded`，不分頁面、不分是不是我們自己的 admin-post.php 請求）裡有一段完全不檢查 nonce 的邏輯：

```php
if ( ! empty( $_POST['apply_coupon'] ) && ! empty( $_POST['coupon_code'] ) ) {
    WC()->cart->add_discount( wc_format_coupon_code( wp_unslash( $_POST['coupon_code'] ) ) );
}
```

只要一個請求同時帶有 `apply_coupon` 跟 `coupon_code` 這兩個 POST 欄位，不管 nonce 對不對，這段就會執行，去 WooCommerce 自己的優惠券系統（跟 Medusa 完全無關）查這個代碼，當然查不到，於是印出「優惠券「xxx」不存在！」這種官方錯誤訊息，蓋掉我們自己真正的處理結果——代碼還會被 WC 自動轉小寫（`wc_format_coupon_code()` 的行為）。這是實測 staging 環境套用一組剛建立好、Medusa 端確認有效的測試促銷碼時，親眼看到「不存在」錯誤才抓到的，一開始完全誤以為是 Medusa API 出問題。

同一支檔案裡 `update_cart` 這個 name 沒有這個問題——它下面真正處理數量的邏輯有檢查 `wp_verify_nonce( $nonce_value, 'woocommerce-cart' )`，我們的 nonce action 是自己的 `nvmd_cart_form`，驗不過，WC 自己的邏輯因此不會執行；純粹是巧合地安全，不是設計保證，日後任何要沿用 WooCommerce 按鈕 name 的地方，都要先讀一次 `class-wc-form-handler.php` 對應邏輯有沒有不檢查 nonce 就動作的分支，不能只假設「同名按鈕」是安全的。

**固定修正**：折價券按鈕的 name 改成不會撞名的 `nvmd_apply_coupon`，`handle_cart_form()` 對應檢查 `isset( $_POST['nvmd_apply_coupon'] )`。已確認 `shipping_option_id`、`nvmd_remove_line_item` 等其他欄位名稱都跟 `class-wc-form-handler.php` 裡任何無 nonce 分支不撞名。

**另一個已知取捨（非 bug）**：

- **交叉銷售用分類替代，不是精確複製**：WooCommerce 的「您可能對此有興趣」是每個商品手動設定的關聯，這個關聯從沒被遷移進 Medusa（`migrate-products.js` 沒有處理這塊），Medusa 核心也沒有對應概念。目前用「購物車裡商品所屬分類，找同分類其他商品，排除已在購物車裡的」做替代，不是同一件事。
- **運費試算是純視覺版**：正式站運費是固定費率、不分地址，`<details>` 展開的地址表單刻意不接任何運算邏輯，欄位都是 disabled。
- **購物車頁跟結帳頁各自獨立呼叫 `add_shipping_method()`**：已實測驗證同一顆購物車重複呼叫（含換不同方式）不會疊加運費，兩邊不用互相協調狀態。

已在 staging 完整驗證：縮圖/價格/小計顯示正確、數量批次更新、折價券套用/移除（含總計連動）、購物車頁選貨運方式（總計連動）、移除單一品項、交叉銷售正確排除購物車既有商品。

### 6.5 WooCommerce 全面停用完成，含一個 Jetpack Boost Critical CSS 撞名快取地雷（2026-08-19）

在 staging 上完成了第三批（WooCommerce 本體）與第一、二批殘留項目的實際停用，不再只是「本機驗證過理論上可行」：

1. **停用前先修好三個會出問題的地方**（依 6 節開頭的清單逐項確認過，不是憑猜測跳過）：
   - `neverland-cart-tracker`（棄單提醒外掛）的「恢復購物車」處理函式裡有兩處直接呼叫 `wc_add_notice()`／`wc_get_cart_url()`，沒有 `class_exists('WooCommerce')` 防呆——WooCommerce 一停用，客人點恢復購物車連結會直接 500。這個外掛本來就沒有真的接上 Medusa 購物車（見 I4），乾脆直接停用，不修這兩處呼叫。
   - `/my-account/`（page 12）原本刻意留著 `[woocommerce_my_account]`（見 6.1 的說明），這次換成外掛既有的 `[medusa_member_account]` shortcode（`class-member-controller.php` 已經有現成的登入/註冊/會員中心表單，不用重寫）。
   - 主選單：跑 `scripts/sync-medusa-primary-menu.php`（本文件先前提到的坑 3 已經有現成腳本，這次才第一次真的在 staging 執行），把所有連到商品分類的選單項目改成固定網址（`menu-item-type: custom`），不再依賴 `product_cat` 分類法本身。
2. **`/shop/` 這個網址比想像中更頑固**：WooCommerce 把 `product` 這個 post type 註冊成 `has_archive`，預設值就是字面上的 `shop`，這個歸檔路由**不是**靠 `woocommerce_shop_page_id` 這個 option 控制的——清空這個 option 之後 `is_post_type_archive('product')` 照樣為真，`/shop/` 依然被導去 WooCommerce 自己的 `archive-product.php`，顯示的是完全脫鉤、從沒更新過的舊 WooCommerce 商品資料（跟 Medusa 資料庫是兩份獨立的東西）。加一條 `add_rewrite_rule('^shop/?$', ..., 'top')` 也沒用：實測直接反序列化 `rewrite_rules` 這個 option 檢查，WooCommerce 自己那條 `shop/?$ => index.php?post_type=product` 規則的順序**始終**排在我們加的規則前面，不管我們的規則掛在 `init` 的哪個 priority 都一樣。真正有效的作法是加一個 `request` filter，直接檢查 `$_SERVER['REQUEST_URI']` 是不是 `/shop/`，是的話整個覆蓋掉查詢條件成 `array('pagename' => 'shop')`——完全不管哪條 rewrite rule 贏，見 `class-rewrite-routes.php` 的 `force_shop_page_query()`。`/shop/` 頁面本身則比照 `/product/`、`/category/` 的既有作法，用 Elementor 放一個 `neverland_medusa_grid` 小工具取代空白內容。
3. **⚠️ Jetpack Boost 的 Critical CSS／合併 CSS 快取，看不到外掛層級的條件式判斷**：`Neverland_Checkout_Assets`（負責在 WooCommerce 不在時接手載入佈景的 `woo/woocommerce.min.css`）原本寫成 `if (class_exists('WooCommerce')) { ...不動作... } else { ...載入補償樣式... }`。WooCommerce 真的停用後，購物車頁排版整個跑掉（`.cart-collaterals tr th` 這類欄位標題儲存格擠成逐字換行，跟正式站看起來完全不同）——**清過所有相關的 WordPress 端快取（`nvmd_` transient、WP Rocket 頁面快取）都沒用**，直接反序列化 Jetpack Boost 的 `jb_transient_concat_paths_*`／`jetpack_boost_ds_critical_css_state` 確認過，問題出在 Jetpack Boost 自己的合併/Critical CSS 快取：它只在 `save_post`、換佈景、或手動點「重新產生」時才會重新掃描頁面需要哪些樣式表，**完全沒有機制偵測「某個外掛的 `wp_enqueue_style()` 呼叫結果因為 PHP 執行期條件變了」**——WooCommerce 停用是外掛層級的狀態變化,不是上述任何一種觸發條件，快取因此永遠停在「WooCommerce 還在、不需要載入補償樣式」的舊快照，即使程式碼邏輯已經在跑「WooCommerce 不在了」那個分支，最終吐給瀏覽器的合併 CSS 內容裡就是沒有這個樣式表。實測驗證：把 Jetpack Boost 的「合併 CSS」「Critical CSS」「精簡 JS」「延遲載入 JS」四個功能整個關掉，補償樣式表立刻正確出現在頁面裡；重新打開後手動清一次 `jb_transient_concat_paths_*` 與 `jetpack_boost_ds_critical_css_state`，也能讓它正確重新掃描一次。

   **固定修正（架構決策，不是暫時關掉 Jetpack Boost 了事）**：既然 WooCommerce 已經確定永久停用、不會再重新啟用，把 `Neverland_Checkout_Assets::maybe_enqueue_theme_woo_styles()` 的 `class_exists('WooCommerce')` 條件式判斷整個拿掉，改成固定載入。這樣 enqueue 的樣式表清單變成常數，不再是 PHP 執行期才決定，Jetpack Boost 的快取自然就不會跟實際狀態脫鉤——不需要每次都記得手動清快取。唯一的代價：如果這個外掛未來被安裝到「剛好也還開著 WooCommerce」的其他網站，佈景會自己再 enqueue 一次同一個檔案，變成兩個指向同網址的 `<link>` 標籤，但瀏覽器對同網址的請求會直接用快取，沒有實際效能成本。

   **這個教訓的推廣意義**：日後任何「依 PHP 執行期條件決定要不要 enqueue 某個資源」的寫法，只要這個條件不是 Jetpack Boost 認得的觸發點（`save_post`／換佈景／手動重新產生），都可能踩到同一種「快取跟實際狀態脫鉤」的地雷——最穩妥的作法是盡量讓 enqueue 的資源清單保持靜態、不隨執行期狀態變化，真的需要條件式載入時，該功能狀態改變後要記得手動觸發 Jetpack Boost 重新產生（或乾脆把該頁面排除在 Critical CSS／合併 CSS 範圍外——但實測 Jetpack Boost 目前只有「頁面快取」功能有排除清單，Critical CSS／合併 CSS 沒有對應設定）。

4. **驗證方式**：比照 6.1～6.4 的做法，不只看一次截圖。桌面版／手機版（不同 viewport 寬度分開測，這次的 bug 在窄螢幕更早出現，但根因確認後兩種寬度都受影響）、Jetpack Boost 功能開啟／關閉兩種狀態都要各測一次，並且直接反序列化相關的 `wp_options`（`rewrite_rules`、`jb_transient_concat_paths_*`）而不是只憑畫面猜測快取有沒有真的更新。

已在 staging 完整驗證：首頁、`/shop/`、`/cart/`、`/checkout/`、`/my-account/`、`/product/{handle}/`、`/category/{handle}/` 全部回應 200、標題正確、無 PHP 錯誤；加入購物車動作正常；桌面版購物車版面欄位對齊正確，不再逐字換行；`ry-woocommerce-tools`、`woo-checkout-field-editor-pro` 這兩個原本服務 WooCommerce 金流/物流與結帳表單編輯的外掛已確認是純粹的殭屍外掛（沒有東西可以掛了），一併停用，煙霧測試沒有異常，但這兩個沒有逐行讀過原始碼，正式上線前建議再多測幾輪邊角頁面。

## 七、還沒解決、正式上線前必須處理的缺口

- **ECPay 正式化**:信用卡 AIO Payment Provider 已完成且通過 Stage 實測,不再是「完全沒開始」。**2026-08-16 更新**:`ReturnURL` 已改指向 staging 自己的固定網址（不再是臨時隧道）；付款完成頁的斷點（`OrderResultURL` 指向不存在的頁面、`MerchantTradeNo` 反查訂單邏輯有 `query.graph` 巢狀欄位地雷）已查出並修好，實測驗證過真實訂單的商品明細與總額正確。目前仍不可直接正式收單,因為 ATM／超商條碼的完整流程、超商取貨前台（B3）、監控與自動對帳都還沒完成。第一階段退款由綠界後台人工處理,不列為上線阻塞；Medusa 全自動退款列入後續開發。完整狀態與搬遷步驟見第八節。
- **商品圖片實體遷移 + 正式 MinIO/CDN**:見第二節。**2026-08-18 更新**：staging 的 MinIO＋S3 File Provider 這條路已經是真的在跑的服務，不是只有本機驗證——直接用 Admin API 上傳一張測試圖、建立一筆測試商品驗證過完整鏈路：上傳 → 存進 staging 自己的 MinIO（`neverland-media-staging.zeabur.app`，不是舊站網址）→ 商品建立後 Store API 正確回傳新網址的縮圖 → WordPress／Elementor 前台（沿用既有的 `nvmd-product-card` 元件）正確顯示圖片，測試商品驗證完已刪除。

  **2026-08-27 更新（現況修正）**：直接查證 staging 目前**已經遷移進 Medusa 的全部商品**——用 Store API 拉出所有 65 件商品的縮圖網址逐一檢查，**65/65 件全部指向 `neverland-media-staging.zeabur.app`（MinIO），0 件還指向舊站網址**。也就是「這 65 件商品的圖片還沒搬完」這個講法已經不成立，這批圖片是完成的，不是待辦。之前這裡寫的「441 筆既有 Neverland 圖片資料仍引用正式站網址」講的**不是**這 65 件已遷移商品，範圍應該是正式站 WordPress 媒體庫裡更大量、還沒被商品遷移腳本碰過的圖片（例如尚未匯入 Medusa 的其餘商品、或跟商品無關的媒體內容）——但這個「441」的實際定義/範圍這次沒有重新查證，不確定是否仍準確，下次要處理這塊時應該先重新盤點正式站媒體庫，不要直接沿用這個舊數字。

  **仍然沒做的**：正式環境要綁 `img.neverland-shop.com`、接 CDN、建立 PostgreSQL/MinIO 備份後才能執行完整 plan/stage/apply/verify；上述「441 筆」所指的範圍待重新盤點後才能列出具體遷移清單。圖片驗證與觀察期完成前不得移除舊站檔案或 manifest。
- **staging 部署與正式切換**：獨立 Zeabur staging 的 WordPress、MariaDB、PostgreSQL、Redis、MinIO 已建立，Medusa API／worker 正在部署驗證。這不等於正式站已切換；完成全項 staging 驗收、備份/回復演練及容量監控前，不得把正式網域導過去。
- ~~**Quick View（商品快速預覽）尚未補上**~~（2026-08-19 已解決）：新增 `includes/class-quick-view.php`，架構刻意仿照 OceanWP 原本的做法（`themes/oceanwp/inc/woocommerce/woocommerce-config.php`／`woocommerce/quick-view*.php`）——同一顆 `#owp-qv-wrap` 彈窗殼、同樣的 `.owp-qv-open`/`.is-visible` 開關 class，直接沿用佈景自己的 `assets/css/woo/woo-quick-view.min.css`(免費、無需 WooCommerce)取得外殼視覺(背板、置中、淡入動畫、關閉鈕)。三個原本綁死 WooCommerce 的地方換成 Medusa 版本：觸發鈕帶的是商品 *handle*（不是 WP 文章 ID）；AJAX handler（`nvmd_quick_view` action）改用 `Neverland_Medusa_Client::get_product_by_handle()` 查商品；彈窗內容**直接 include 既有的 `templates/single-product-widget.php`**（新增一個 `$nvmd_quick_view_mode` 旗標，跳過上下一頁導覽／描述頁籤／相關商品，對齊 WooCommerce 原本 Quick View 只顯示圖庫+購買區的範圍)——內容渲染邏輯零重複，跟真正的 `/product/{handle}/` 頁面共用同一份樣板。新的 `assets/js/quick-view.js`(vanilla JS，未沿用佈景原本吃 jQuery/babel 的 `woo-quick-view.min.js`)。**過程踩到兩個坑，值得記錄**:(1) `single-product.js` 的變體切換只在 `DOMContentLoaded` 時掃描一次 DOM,彈窗事後注入的內容原本抓不到——改成把 `initSingleProductWidget()` 掛到 `window.NeverlandMedusaSingleProduct`,彈窗內容注入後由 `quick-view.js` 直接呼叫,只初始化剛注入的那個節點(不是重新掃描全頁,避免在同時有多個 `.neverland-medusa-single-product` 的頁面上重複綁定)。(2) 手機版一直顯示不出快速預覽按鈕(`@media (hover: none)`覆寫規則明明比對了但沒生效)——**又是 WP Rocket 的快取**,這次是 CSS 合併/最佳化快取(`wp-content/cache/{min,page_optimize,busting,background-css,critical-css}/`,不是先前處理過的那個 `wp-content/cache/wp-rocket/` 頁面快取目錄),跟 `?ver=` 版本號無關,必須把這幾個目錄也一起清掉;順手把兩條 hover 判斷式都加上 `body` 前綴墊高選擇器優先權,避免佈景自己的 CSS 剛好排在後面時打平specificity後反而蓋掉我們的規則。

(3) 2026-08-19 稍晚,修「立即結帳」按鈕排版位置時,又踩到比六個快取目錄更深一層的坑:改完 CSS、清完六個目錄,前台**還是**沒反應——查到還有 `wp_wpr_rocket_cache` 這張自訂資料表(WP Rocket「Remove Unused CSS」功能專用,跟六個目錄完全獨立),某個網址一旦在這張表裡標記 `completed`,WP Rocket 就不會重新分析該頁的 CSS,要 `TRUNCATE TABLE wp_wpr_rocket_cache` 才會重新生效。清完這張表後**用瀏覽器手動測還是看起來沒改**——最後才發現問題出在瀏覽器自己的 HTTP 快取:Jetpack Boost 合併 CSS/JS 用的 `_jb_static/??<hash>` 這個路由,回應帶了 `Cache-Control: max-age=31536000`(一年),已經載入過同一個網址的瀏覽器分頁會直接用本機快取、完全不會再问伺服器,即使伺服器端內容其實已經正確更新也一樣。判斷方式:不要只看瀏覽器畫面,改用 `curl` 直接打當次頁面回傳的 `_jb_static/??<hash>` 網址,或在瀏覽器主控台跑 `fetch(url, {cache:'no-store'})`,兩者結果一致才代表部署真的有問題,不一致就代表只是自己測試用的瀏覽器分頁快取太舊,正式訪客(沒載入過舊版本那個網址)不受影響。
- ~~**首頁「新品」區塊尚未補上**~~（2026-08-19 已解決）：`neverland_medusa_grid` 小工具新增了「精選/固定排序」開關（`is_curated`）與獨立的「排序方式」設定（`fixed_sort`），讓特定實例可以固定顯示指定排序/數量，完全不受商店/分類列表頁的 `?nvmd_sort=`/`?nvmd_view=` 網址參數影響，兩者互不干擾。首頁（post ID 17）原本的 WooCommerce Products 區塊已換成這個小工具的新實例（分類篩選設為「Neverland」、`is_curated=yes`、`fixed_sort=newest`、數量 16，對齊正式站原本顯示的商品數），並關掉了 curated 實例預設會顯示的分類名稱標題（避免跟旁邊既有的「NEW ARRIVALS」標題小工具重複）。套用時踩到的坑是 Elementor Element Caching 又發作了一次，細節見二點五節最後一段。
- **購物車頁手機版排版**：2026-08-19 曾經懷疑手機版有獨立於桌面版的響應式排版問題，但後續查出真正根因（Jetpack Boost Critical CSS 快取跟外掛條件式判斷脫鉤，見 6.5 節）修好之後，桌面版與手機版都已確認正常——**列在這裡只是提醒**：如果之後又看到類似的排版跑掉，先比照 6.5 節的方法檢查 Jetpack Boost 相關的 `wp_options`，不要假設是全新的 bug。

## 八、ECPay 信用卡金流搬遷與驗收（2026-08-14 實測版）

本次串接依照綠界官方的 [ecpay-api-skill](https://github.com/ECPay/ecpay-api-skill) 規格實作。架構是由 WordPress 結帳頁建立 Medusa payment session,再由 Medusa ECPay Payment Provider 產生 AIO POST 表單導向綠界；付款結果以 ECPay 伺服器送到 Medusa 的 `ReturnURL` 為唯一可信依據。瀏覽器導回的 `OrderResultURL` 只負責顯示結果,**不能用來判定已付款**。

### 8.1 已完成及已驗證項目

| 項目 | 2026-08-14 實測結果 |
|---|---|
| CheckMacValue SHA256 | 本機 7 pass / 0 fail / 1 skip；綠界官方驗證器 25 組向量全部通過（含 CheckMacValue、AES、URL encode） |
| ECPay Stage 建單 | Stage 正確接受參數並顯示信用卡付款頁 |
| 付款 Session 對應 | `CustomField1` 正確帶入 Medusa payment session ID |
| 回呼驗章與安全性 | 5 種偽造/異常回呼均未建立訂單；無效簽章有留下 log |
| 正常回呼 | 回應 HTTP 200 且 body 為 `1|OK`；購物車完成、訂單建立、payment session 標記為 paid |
| 重複回呼 | 已驗證冪等性,不會重複建立訂單 |
| 自動化端到端測試 | NT$90 Stage 測試成功,訂單數 11 → 12（Medusa display ID #14） |
| 瀏覽器完整付款 | NT$1,460 Stage 信用卡交易成功；綠界查詢為 `TradeStatus=1`、`Credit_CreditCard` |
| 實際交易補回呼驗證 | 因臨時隧道中斷未收到正式回呼；使用已驗章的測試回呼在本機復原後建立 display ID #15,訂單數 12 → 13 |
| 建置/靜態檢查 | Backend build 成功；lint 0 error、3 warning |

瀏覽器測試交易識別資料（僅供 Stage 對帳）：`MerchantTradeNo=NLMSSFVIFZ5C11WW`、`TradeNo=2608141220331808`、付款時間 `2026/08/14 12:22:32`。這是測試環境交易,沒有正式扣款。

### 8.2 目前阻塞正式上線的問題

1. **ReturnURL 仍是臨時 localtunnel**：`https://slow-boxes-swim.loca.lt/ecpay/callback` 實測先後出現 503、408、502,而且 tunnel 程序會無預警中斷。綠界端雖付款成功,Medusa 卻收不到通知,因此不會自動建立訂單。正式環境必須改成部署後 Medusa 的永久 HTTPS 網址,例如 `https://api.neverland-shop.com/ecpay/callback`。
2. **付款完成頁尚未完成**：付款後瀏覽器導回 WordPress 時會看到「購物車是空的」,而不是訂單完成畫面。跨站 POST 導回時不能假設原本的 WordPress cookie 一定存在；完成頁要用不可猜測的短效 reference 查詢 Medusa 訂單結果,不能只依賴購物車 session,也不能相信瀏覽器帶回的付款狀態。
3. **退款分兩階段處理**：第一階段不把全自動退款列為上線阻塞,營運人員可先在綠界後台執行退刷,再於 Medusa 訂單留下退款金額、時間及綠界交易編號。第二階段要實作 Medusa 全自動退款,詳細設計見 8.7。
4. **回呼完成時序仍有營運風險**：現況 callback 會先回 `1|OK`,再完成後續 workflow。若後續建立訂單失敗,綠界會因已收到成功回應而不再重試。正式上線前應改成可追蹤的 workflow/outbox,或至少建立失敗告警與定期對帳補償程序。
5. **目前只支援信用卡**：ATM、超商條碼等延遲付款方式需要 `PaymentInfoURL`、待付款/逾期/付款後通知等不同生命週期,不能直接把信用卡流程複製過去。第一階段建議維持 `ChoosePayment=Credit`。

### 8.3 正式環境變數

所有 MerchantID、HashKey、HashIV 都必須放在部署平台的 secret/environment variables,**不得寫進 Git、WordPress 資料庫匯出檔或本文件**。

| 變數 | Stage 現況 | 正式環境要求 |
|---|---|---|
| `ECPAY_ENVIRONMENT` | `stage` | 正式切換時改為 production 設定值,並確認程式選到無 `-stage` 的正式 endpoint |
| `ECPAY_MERCHANT_ID` | 綠界測試商店代號 | 正式商店代號（secret） |
| `ECPAY_HASH_KEY` / `ECPAY_HASH_IV` | 測試憑證 | 正式憑證（secret） |
| `ECPAY_RETURN_URL` | localtunnel | `https://<永久 Medusa 網域>/ecpay/callback` |
| `ECPAY_ORDER_RESULT_URL` | `http://localhost:8080/checkout-2/?nvmd_ecpay` | `https://neverland-shop.com/<付款完成頁>/?nvmd_ecpay` |
| `ECPAY_CLIENT_BACK_URL` | `http://localhost:8080/cart-2/` | `https://neverland-shop.com/<購物車頁>/` |

以下任一情況存在時**禁止正式收單**：ReturnURL 含 `localhost`、`127.0.0.1`、`loca.lt` 或隨機 ngrok 網址；付款 endpoint 仍為 `payment-stage.ecpay.com.tw`；HashKey/HashIV 出現在 repo；Medusa callback 沒有有效 HTTPS。

### 8.4 搬遷執行順序

1. 先部署 Medusa、PostgreSQL、Redis,設定固定網域與有效 HTTPS；確認服務重啟及重新部署後網址不變。
2. 在部署平台填入正式 ECPay secrets 與三個正式 URL,重新部署 Medusa。切換正式憑證前先用 Stage 完成以下驗收。
3. 確認外部網路可 POST 到 `https://<Medusa 網域>/ecpay/callback`,回應時間穩定且 log 可查；不要用開發者筆電或臨時 tunnel 當正式 callback。
4. 執行官方測試向量與本專案測試：

   ```bash
   cd ~/Desktop/medusa-trial-workspace/medusa-trial
   node apps/backend/src/modules/ecpay-payment/lib/verify-against-official-vectors.mjs

   cd ~/Desktop/neverland-medusa-poc
   node scripts/test-ecpay-security.js
   node scripts/test-ecpay-checkout.js
   ```

5. 從商品頁實際完成一筆 Stage 信用卡交易,確認四個地方資料一致：綠界交易查詢、Medusa payment session、Medusa order、WordPress 訂單完成頁。
6. 將同一筆有效 callback 重送一次,確認訂單數不增加；將錯誤 CheckMacValue 送入,確認回應符合協定但不建立/更新訂單且有安全 log。
7. 修好付款完成頁、建立 callback 失敗告警及每日對帳程序,再進行正式環境小額交易。
8. 正式小額交易成功後,保留 MerchantTradeNo、TradeNo、金額、付款時間、Medusa session/order ID 與 callback log 作為上線驗收證據；確認後再開放一般客戶。

### 8.5 上線驗收清單

- [ ] ReturnURL 是永久公開 HTTPS,連續重啟/部署後仍可用
- [ ] ECPay 正式 MerchantID、HashKey、HashIV 只存在 secret manager
- [ ] 正式 endpoint、ReturnURL、OrderResultURL、ClientBackURL 全部複核
- [ ] CheckMacValue 官方向量、安全測試、端到端測試全部通過
- [ ] 綠界付款成功後 callback 自動到達,不需人工重送
- [ ] callback 精確回 HTTP 200 `1|OK`,並有簽章失敗/流程失敗 log 與告警
- [ ] 重複 callback 不會重複訂單或重複扣庫存
- [ ] 付款完成頁顯示正確訂單,重新整理也不會重複下單
- [ ] 綠界交易、Medusa payment、訂單金額/幣別/編號可完整對帳
- [ ] 付款失敗、使用者取消、逾時、金額不符都不會建立 paid 訂單
- [ ] 已建立「綠界後台退刷 → Medusa 訂單人工註記 → 對帳」退款 SOP
- [ ] 已完成一筆正式小額付款與綠界後台退款/取消演練

### 8.6 異常復原與對帳

若綠界顯示付款成功但 Medusa 沒有訂單,先用綠界交易查詢核對 MerchantTradeNo、TradeNo、金額與付款時間,再查 callback/application log 及 `CustomField1` 對應的 payment session。**不得只憑顧客截圖手動標記付款,也不得讓顧客重新付款**。由管理者依已驗章的綠界查詢結果進行補單/補回呼,全程記錄操作者與原交易編號。

本次以手動簽章回呼補回 Stage 訂單只是在本機證明 recovery 可行,不是正式營運 SOP。正式上線前應把補償流程做成受權限控管、可稽核且可重複執行的管理命令或 workflow,並每天比對「綠界已付款交易」與「Medusa paid 訂單」。

### 8.7 後續功能：Medusa 全自動退款

綠界提供信用卡請款/退款 API,所以未來可以讓管理者直接在 Medusa 後台退款,不必再登入綠界後台操作。AIO 金流使用 `POST https://payment.ecpay.com.tw/CreditDetail/DoAction`,支援 `C`（關帳）、`R`（退刷）、`E`（取消關帳）、`N`（放棄交易）。實作時應依綠界官方的[請款與退款流程](https://developers.ecpay.com.tw/2883/)與[信用卡退款 API](https://developers.ecpay.com.tw/16567/)為準。

建議工作流：

```text
Medusa 管理員提出退款
→ 鎖定訂單並建立唯一 refund request
→ 查詢綠界信用卡交易狀態
→ 依狀態自動選擇 R／E／N（必要時先 C）
→ 呼叫綠界 API
→ 再次查詢確認退款結果
→ 更新 Medusa payment/order/refund 狀態
→ 留下操作者、金額、TradeNo、時間與完整稽核紀錄
```

開發驗收條件：

- [ ] 支援全額退款及一般信用卡部分退款
- [ ] 分期、紅利折抵等限制型交易會強制全額退款或明確拒絕
- [ ] 同一個 refund request 可安全重試,不會重複退刷
- [ ] 累計退款金額永遠不超過原交易金額
- [ ] API timeout 或未知結果時先查詢交易,不可直接重送退款
- [ ] 綠界成功但 Medusa 更新失敗時有補償 workflow 與告警
- [ ] 每日自動對帳可找出綠界與 Medusa 的退款狀態差異
- [ ] 權限限制為指定管理員,每次操作保留稽核紀錄
- [ ] 避開綠界每日自動關帳作業時段,並處理不同關帳狀態
- [ ] 以正式環境小額交易完成全額、部分、重複請求及失敗復原測試

注意：綠界 Stage 無法提供真實信用卡授權,因此退款 API 不能只靠 Stage 完成最終驗收。程式可先開發及做 mock/單元測試,但正式啟用前仍必須用 production 小額交易驗證。這項功能列為**上線後優先開發項目**,在它完成前沿用 8.5 的人工退款 SOP。

**目前結論：信用卡核心流程已接通；第一階段退款由綠界後台人工處理,全自動退款列入 8.7 的後續功能。但在 8.2 的永久 ReturnURL、完成頁及監控/對帳完成前,仍判定為不可正式上線。**

## 九、會員架構決策：WordPress 前端、Medusa 唯一會員資料來源

### 9.1 資料權責

完成後商務功能可完全脫離 WooCommerce,但 WordPress 仍是 CMS 與前端版面系統,不是完全無資料的靜態殼：

| 資料/功能 | 唯一真實來源 | 說明 |
|---|---|---|
| 頁面、文章、Elementor 模板、OceanWP 外觀、選單 | WordPress | WordPress 繼續作為 CMS 與前端畫面入口 |
| 網站管理員、編輯者帳號 | WordPress | 只供 `wp-admin` 管理內容,不等同商店顧客 |
| 顧客 identity、密碼、Email 驗證 | Medusa Auth Module | WordPress 登入/註冊頁只是 Medusa API 的前端 |
| 顧客姓名、電話、地址 | Medusa Customer Module | WordPress 不另存一份會員主資料 |
| 會員等級/分群 | Medusa Customer Group；進階規則用 Tier Module | 取代 PMPro 作為正式會員分級來源 |
| 會員價格、折扣 | Medusa Price List / Promotion | 依 Customer Group 或 Tier 套用 |
| 商品、規格、價格、庫存 | Medusa | Elementor/OceanWP 只呈現 API 資料 |
| 購物車、訂單、付款、退款 | Medusa | WordPress 不建立 WooCommerce 訂單 |
| 前台登入狀態 | WordPress BFF 的短效安全 session | 只保存 session/reference,不成為第二套會員資料庫 |

### 9.2 新會員註冊與登入

```text
WordPress／Elementor 註冊表單
→ WordPress BFF（同源、安全檢查、rate limit）
→ Medusa Auth 註冊與 Email 驗證
→ 建立 Medusa Customer
→ 加入預設 Customer Group
→ 建立 HttpOnly、Secure、SameSite session
→ 回到 WordPress「我的帳號」頁
```

登入、忘記密碼與登出同樣由 WordPress 畫面提交,但認證結果以 Medusa Auth 為準。瀏覽器不得把長效 JWT 放在 `localStorage`;由 WordPress BFF 管理短效 HttpOnly cookie,並在伺服器端代理需要認證的 Medusa Store API。登入會員建立購物車時必須綁定 Medusa Customer,使訂單天然帶有 `customer_id`,不再靠 email 掃描訂單。

**2026-08-14 實作狀態**：WordPress 註冊、登入、登出、安全 session、預設「一般會員」Customer Group、會員購物車綁定、會員 checkout Email 鎖定，以及用登入 Customer token 查詢自己的訂單已完成本機驗證。忘記密碼、Email 驗證寄信、會員資料/地址編輯及既有會員啟用流程仍待完成。

### 9.3 訪客結帳與日後歸戶

訪客不需登入即可結帳。已實測 ECPay Stage 回呼完成後，Medusa 會建立正式 Order，並把訂單連到一筆 `has_account=false` 的 guest Customer；WordPress 不建立自己的訂單副本。這表示「訪客訂單成功匯入 Medusa」已成立。

Medusa 2.18 的標準註冊不會把同 Email 的 guest Customer 原地升級，而會建立另一筆有 identity 的 registered Customer。這不是訂單遺失，但舊訪客訂單不會自動出現在新會員的「我的訂單」。不得只憑相同 Email 自動合併，否則尚未證明信箱所有權的人可能冒領別人的歷史訂單。

正式做法：先完成 Email 驗證，再使用 Medusa 官方 order transfer request/accept workflow，把該 Email 的 guest orders 逐筆轉給已驗證的 registered Customer；每次轉移要留下 order ID、來源/目標 customer ID、驗證時間與結果。Email 驗證與轉移尚未完成前，訪客訂單仍可正常付款、出貨與由後台管理，只是之後註冊不會自動歸戶。

### 9.4 既有會員搬遷

1. 搬遷所有 WooCommerce 顧客與 PMPro 會員,不只目前腳本涵蓋的 PMPro 紀錄。
2. 依正規化 email 尋找或建立唯一 Medusa Customer；既有 guest customer 必須合併,不可重複建立。
3. 將 PMPro 等級轉為 Medusa Customer Group,並保留開始日、到期日與舊系統 ID 作為 migration metadata。
4. WordPress 與 Medusa 使用不同密碼雜湊,不可直接搬移密碼。既有會員須走一次性的「設定新密碼」/啟用 Medusa identity 流程,不得匯出明文舊密碼或設共用密碼。
5. 歷史 WooCommerce 訂單遷移後要連到正確 Medusa Customer,不能只保留 email。
6. 搬遷後輸出比對報表：來源會員數、Customer 數、重複 email、缺少 group/identity、訂單未綁 customer 等異常必須為零或有人工處理紀錄。

#### 2026-12-10 新流程（取代下面 8/27 的做法）

- 腳本：`scripts/migrate-members-from-wc.mjs`（預設試跑；`--apply` 寫入；`--send-reset` 另外寄「設定新密碼」信；`--skip-ids=` 排除指定 WordPress 使用者；`--activity` 列出每位會員的訂單數與最後活動日）。讀正式站 WordPress（SSH、只 SELECT），搬角色為 `customer` 的使用者，管理員／商店經理不搬。
- 後台路由 `POST /admin/legacy-members`（`apps/backend/src/api/admin/legacy-members/route.ts`）一次做完下面 8/27 記錄的三步：建 emailpass 身分（隨機密碼）→ 建 `has_account=true` 的 Customer → `setAuthAppMetadataWorkflow` 掛上去，再加入「一般會員」群組。已在新站註冊的會員不重建，只補連結與群組；同 Email 的訪客紀錄不動。不需要再 `medusa exec`。
- metadata 記錄 `wc_user_id`、`wp_user_login`、`wp_registered_at`、PMPro 等級／狀態／起訖日、`migrated_from=woocommerce`、`migrated_at`；寄過信會記 `password_setup_sent_at`，重跑不會重寄。
- 地址：舊站有帳單／收件地址、Medusa 顧客還沒有地址時新增；縣市統一成新站下拉選單寫法（「台中」→「臺中市」）。
- 2026-12-10 試跑：50 位會員（47 新建、3 位已在新站註冊）、3 位有地址。**沒有任何會員有付款完成的訂單**；10/11–10/12 有約 20 個海外信箱集中註冊、另有拋棄式信箱，疑似機器人註冊——要搬哪些、要不要寄信由店家決定。

#### 2026-08-27 staging 實測記錄——一個關鍵坑，目前已回滾

在 staging 上實測跑過一次 `scripts/migrate-members.js` 的邏輯(改成直接讀 staging 自己的
`wp_pmpro_memberships_users`、寫 staging 的 Medusa Admin API，而不是本機沙盒的
`ee_*`/`localhost:9000`)。6 筆 PMPro 會員(5 active、1 inactive)全部成功建立成 Medusa
Customer，0 個錯誤——**但後來發現這樣建出來的 Customer 沒辦法真的完成「忘記密碼」**，已經
把這 6 筆全部刪除回滾，源頭的 PMPro 資料表本身沒有動過，之後隨時可以重跑。

**踩到的坑**：透過 `POST /admin/customers`(Admin API)建立的 Customer，**完全沒有對應的
登入身分(auth identity)**——`has_account` 是 `false`。這種情況下呼叫
`POST /auth/customer/emailpass/reset-password`，Medusa 表面上一律回 201(刻意不洩漏帳號是否
存在，這是它的資安設計，不是 bug)，但**背地裡什麼都不會發生**：用 `GET
/admin/notifications?to=...` 查證過兩次，都是零筆通知記錄——也就是說，不管 Resend 有沒有設定
好，重設密碼信根本不會被排入寄送。

**另一個踩到的坑**：直覺的補救方式是讓該 email 走一般的
`POST /auth/customer/emailpass/register`（建立身分）再呼叫
`POST /store/customers`（建立/掛上 Customer）——**這是錯的**：`@medusajs/core-flows` 的
`createCustomerAccountWorkflow`（`/store/customers` 底層邏輯）**一律呼叫
`createCustomersWorkflow` 建立全新 Customer，不會檢查/合併同 email 的既有 Customer**，實測
出來就是真的建出第二筆重複資料（`first_name`/`last_name`/metadata 全空，PMPro 資料留在原本
那筆孤兒記錄上）。這正好對應第 9.3 節那句「不得只憑相同 Email 自動合併」——Medusa 官方就是
不做這件事，得自己接對正確的底層 API。

**驗證過可行、不會建重複資料的正確流程**（3 步，已用合成測試帳號跑通、看到真實的
`resetUrl` 出現在 `/admin/notifications`）：

1. 對該 email 呼叫 `POST /auth/customer/emailpass/register`，帶一組隨機產生、沒人知道、
   之後也用不到的密碼——這步只會建立 auth identity，**不會**建立 Customer。從回傳的 JWT
   `token` 解出 payload 裡的 `auth_identity_id`。
2. 用 `medusa exec` 在 Medusa 容器內跑一段腳本，呼叫 `@medusajs/core-flows` 官方匯出的
   `setAuthAppMetadataWorkflow({authIdentityId, actorType: "customer", value: <既有
   customer_id>})`——這才是正確的「把身分掛到既有 Customer」低階 API，跳過
   `createCustomerAccountWorkflow` 那個一律新建的高階流程。
3. 這時候才呼叫 `POST /auth/customer/emailpass/reset-password`，通知才會真的被排入寄送。

**下次要重跑遷移時**：對每一筆遷移建立的 Customer，跑完 `migrate-members.js` 之後**必須**
再補跑上面這 3 步，不能只做完 Customer 建立/更新就結束——不然這批會員永遠卡在「帳號存在但
沒辦法登入也沒辦法重設密碼」的死巷。

**還沒決定的部分**（2026-08-27 討論到這裡先停下，之後再議）：要不要在建完 identity 後**立刻**
批次觸發重設密碼信，還是先只做「建 identity、不寄信」，讓會員自己下次登入失敗時，靠介面上
既有的「忘記密碼？」連結自然觸發（好處是不用等 Resend 就緒也能先把地基打好；壞處是 Medusa
的登入錯誤訊息「Email 或密碼不正確」在「帳號不存在」跟「帳號存在但沒密碼」兩種情況下**完全
一樣**，沒辦法在登入失敗當下顯示客製化的引導訊息，只能讓既有連結從原本的假動作變成真的能用）。

### 9.5 會員分級

第一階段把現有 PMPro 等級一對一映射為 Medusa Customer Group,價格與折扣使用 Price List/Promotion。第二階段如要依累積消費自動升降級,再建立 Tier Module 與訂單/退款事件 workflow。退款後是否降級、等級效期、續會與人工調整都必須有明確規則。

### 9.6 必須移除的 POC 作法

- 不再用 WordPress 登入者 email 去 Medusa Admin API 掃描最近 200 筆訂單。
- 不在 WordPress 外掛保存 Medusa 完整管理員帳密。
- 不讓登入會員的結帳成為 guest order。
- 不同時讓 PMPro 與 Medusa 各自修改會員等級；切換完成後 Medusa 是唯一來源。
- 不把 Medusa JWT 暴露在頁面 HTML、JavaScript 全域變數或 `localStorage`。

### 9.7 上線驗收

- [ ] WordPress 註冊會建立唯一 Medusa identity、Customer 與預設 Customer Group
- [x] 訪客可不登入完成結帳，訂單建立在 Medusa 且連到 guest Customer
- [ ] Email 驗證後可安全認領同 Email 的既有訪客訂單，且有可稽核轉移紀錄
- [ ] WordPress 畫面可完成登入、登出、Email 驗證及忘記密碼
- [ ] 登入會員的 cart/order 都有正確 `customer_id`
- [ ] 我的帳號只會讀到目前登入者的資料、地址與訂單
- [ ] 修改姓名、電話、地址後以 Medusa 資料為準且重新登入仍正確
- [ ] 會員等級會正確套用專屬價格/折扣
- [ ] 既有 PMPro/WooCommerce 顧客完成遷移,重複 email 與孤兒訂單已清理
- [ ] Medusa 暫時不可用時不會建立半套會員,有安全重試與告警
- [ ] 客戶 API 有 rate limit、CSRF 防護、HttpOnly/Secure cookie 與權限測試
- [ ] WordPress 資料庫不再被當成顧客、會籍或訂單的主資料來源

### 9.8 WooCommerce 完全移除門檻

會員架構完成只是其中一部分。要宣告完全脫離 WooCommerce,以下功能都必須由 Medusa 或橋接外掛接手並驗證：商品/分類、價格/庫存、搜尋、購物車、台灣運費、超商取貨、結帳、ECPay、訂單完成頁、會員/分級、我的帳號、訂單信件、SEO/sitemap、退款/對帳與商品圖片儲存。全部通過 staging 驗收後才停用 WooCommerce；觀察期確認無相依後再移除外掛與資料表。

## 十、訂單通知信：Resend／SMTP 二選一，後台可視覺化切換（2026-08-17）

### 為什麼這是 Medusa 後端的事，跟 WordPress 無關

WooCommerce 自己那套「裝 SMTP 外掛、綁 Gmail 寄信」的機制，對應的功能現在要接在 **Medusa**，不是 WordPress。原因很單純：訂單成立這件事橋接期間 100% 發生在 Medusa（綠界回呼 → Medusa 自動建立訂單），WooCommerce 完全不知情、也管不到這個時間點——它自己的訂單資料一直是空的。所以這次的異動完全不動 `plugin-src/neverland-medusa-plugin` 任何一行程式碼，只動後端 `medusa-trial-workspace`。

### 架構：一個 provider、後台切換，不是兩個 provider 二選一註冊

一開始考慮註冊兩個 Medusa notification provider（一個 Resend、一個 SMTP），讓後台切換用哪一個。**實測 Medusa 原始碼後放棄這個做法**：`@medusajs/notification` 的
`notification-module-service.js` 在同一個 channel 有多個 provider 時只用 `.find()` 取第一個相符的，沒有讓呼叫端指定要用哪一個的機制——如果真的註冊兩個,後台切換選項永遠不會生效,實際一律用設定順序上第一個。

因此改成**一個統一的 provider**（`src/modules/neverland-notification/`），內部依設定分流：`send()` 被呼叫時讀目前生效的設定,決定要用 Resend SDK 還是 Nodemailer 接 SMTP 寄。兩條路徑共用同一份用 React Email 寫的信件模板（先 render 成 HTML 字串,兩邊都吃同一份,保證客人收到的內容不會因為後台選哪一種而不同）。

### 後台設定 vs. provider 的模組隔離問題

Notification provider 跟 payment provider 一樣是**模組隔離**的：它的 Awilix 容器解析不到 `neverland_settings`（跟綠界金流 `ecpay-payment/lib/runtime-config.ts` 記錄的問題完全一樣）。但通知信沒有像結帳那種固定的 HTTP 進入點可以掛 middleware——事件可能來自綠界回呼觸發的訂單成立,也可能是其他路徑。解法：送信的 workflow step（`workflows/steps/send-notification.ts`）本身跑在 app scope,可以直接解析 `neverland_settings`（跟 `ecpay-logistics` 的 workflow step 一樣),在呼叫 `createNotifications()` 之前先把資料庫設定推進 provider 讀得到的行程內快取（`modules/neverland-notification/lib/runtime-config.ts`）——跟送信是同一次同步呼叫鏈,不會有競態問題,後台改完立即生效,不用重啟服務。

優先順序跟綠界金流一致：**後台設定（資料庫）> 環境變數**。環境變數只是初次部署還沒進後台設定時的回退。

### 後台設定頁

沿用既有的「Neverland 設定」通用設定頁機制（`neverland-settings` 模組,原本是為綠界金流/物流做的）——這個機制本來就是**完全依 schema 動態渲染**,新增設定只要在 `settings-schema.ts` 加一個群組定義,前端頁面完全不用改。這次加了 `notifications` 這個群組,欄位包括：寄信方式（Resend／SMTP 二選一）、寄件地址、回覆地址（選填）、Resend API Key、SMTP 主機/連接埠/SSL/帳號/密碼。已用真實 staging 環境的 Admin API（`GET /admin/neverland-settings`）驗證過新群組正確出現、所有欄位都能被讀取。

**Resend 跟 SMTP 只負責寄信,不負責收信**：客人在信件按「回覆」時,信要落在哪裡是靠「回覆地址」欄位設定,填一個真正在用的信箱（例如既有的 `neverland1332@gmail.com`）,客人的回信才有地方去,跟寄信網域/帳號是兩件獨立的事。

**Gmail SMTP 的已知地雷**：Gmail 帳號開了兩步驟驗證（建議一定要開)不能填登入密碼,要去 Google 帳戶「應用程式密碼」頁面產生一組專用密碼；沒開兩步驟驗證的話 Google 已經預設擋掉一般密碼登入 SMTP,一樣寄不出去。這點已經寫進設定頁欄位說明,不用等真的寄失敗才發現。

### 已驗證

- `npx tsc --noEmit` 與 `npx eslint` 全部通過（0 error）
- 已用 `deploy-to-zeabur` 技能重新部署 `medusa-api` 與 `medusa-worker` 兩個服務（monorepo 根目錄本地上傳,Dockerfile 從零建置,沒有依賴舊 layer cache),兩個服務都成功轉為 `RUNNING`,`/health` 回 200,runtime log 沒有任何跟新模組相關的錯誤或啟動失敗
- Admin API 確認新的 `notifications` 設定群組正確出現、欄位齊全

### 還沒驗證（下一步）

- **真正寄出一封信的成功路徑**：後台還沒填入真實的 Resend API Key／SMTP 帳密,目前只驗證到程式碼與部署層級,沒有真的觸發 `send()` 打過 Resend 或 SMTP。需要使用者自己到 Admin 後台「訂單通知信」設定頁填完設定,再用一筆真實或測試訂單觸發 `order.placed` 驗證。
- 信件內容的視覺呈現（在真實信箱收件端的實際排版)還沒有人眼驗證過,只驗證了程式碼邏輯與型別正確。

## 檔案索引

| 用途 | 路徑 |
|---|---|
| 橋接外掛原始碼 | `plugin-src/neverland-medusa-plugin/` |
| 商品遷移腳本 | `scripts/migrate-products.js` |
| 會員遷移腳本 | `scripts/migrate-members.js` |
| 歷史訂單遷移腳本(樣本) | `scripts/migrate-orders-sample.js` |
| ECPay 安全測試 | `scripts/test-ecpay-security.js` |
| ECPay 端到端結帳測試 | `scripts/test-ecpay-checkout.js` |
| 會員/訪客隔離回歸測試 | `scripts/test-member-auth.js` |
| ECPay Payment Provider | `~/Desktop/medusa-trial-workspace/medusa-trial/apps/backend/src/modules/ecpay-payment/` |
| ECPay callback API | `~/Desktop/medusa-trial-workspace/medusa-trial/apps/backend/src/api/ecpay/callback/route.ts` |
| 訂單通知信 Provider（Resend／SMTP） | `~/Desktop/medusa-trial-workspace/medusa-trial/apps/backend/src/modules/neverland-notification/` |
| 通用後台設定頁 schema（含綠界、通知信） | `~/Desktop/medusa-trial-workspace/medusa-trial/apps/backend/src/modules/neverland-settings/settings-schema.ts` |
| 本機還原的 WordPress 環境(供對照/重跑遷移腳本測試用) | `wordpress-site/` |
| 完整規劃過程與各階段設計取捨記錄 | `docs/PLAN.md` |
