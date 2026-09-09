# 測試站前台細節比對與修正（2026-09-08）

本次對照正式站 `https://neverland-shop.com/`，所有修改僅部署至
`https://neverland-medusa-staging.zeabur.app/`。正式站只讀查看，沒有寫入、部署或資料異動。

## 已完成

| 觀察到的問題 | 修正與實測結果 |
| --- | --- |
| `/shop/` 缺少分類側欄，商品區域被撐寬 | 補入現有 OceanWP 商店版型判斷，恢復搜尋、Medusa 分類與數量；桌機左側欄＋右側三欄商品 |
| 商店與分類頁只顯示前 N 件，沒有下一頁 | 增加頁碼、上一頁、下一頁與目前頁標記；實際點選第二頁，商品從 Twig Tee 開始，與第一頁不同 |
| 價格排序只抓前 100 件，ALL 只抓 200 件 | 依 Store API count 分批取完整分類後排序或顯示全部；排序與每頁數量切換重設頁碼；越界頁碼回到末頁 |
| 首頁精選區無法繼續瀏覽其餘商品 | 保留原本固定 16 件設定，加上「查看全部商品」入口 |
| 手機一列只有一件商品 | 改成兩欄，桌機仍使用 Elementor 設定的欄數 |
| 手機 Logo、選單、工具列分成三排 | 現有 Elementor 頭部改為緊湊一列；Logo、搜尋、會員、購物車、選單保留；下拉選單浮在內容上方，寬度符合螢幕 |
| 導覽字體比正式站粗 | 比對正式站計算樣式後，主選單採 Open Sans、13px、400 字重 |
| 售完狀態在卡片底部，不容易看見 | 在商品圖片上加上「已售完」標示，原庫存政策與購買限制維持原狀 |
| Select 主選單指向不存在的舊分類，顯示了全部商品 | `/category/select-選品品牌/` 302 導向 `/category/select/`，實測正確顯示 9 件選品 |
| ALL 主選單另走 category/all 模板 | `/category/all/` 302 導向 `/shop/`，保留分頁、排序與顯示數量參數 |

## 驗證

- Docker `php:8.2-cli`：外掛 PHP 語法檢查通過。
- `scripts/test-product-grid.php`：10 項回歸通過，使用 237 件商品覆蓋跨頁、不重複、跨 100 件價格排序、24 件切頁、ALL 超過 200 件、分類限制、首頁固定設定、越界頁碼、中途 API 失敗與空目錄。
- 公開 HTTP：首頁、商店、第二頁、末頁、24／ALL、價格排序前兩頁、NL-Top 分類第二頁、Select 分類、Apple 搜尋與商品頁皆回 200。
- 當次 Medusa Store API **count=63**；ALL 顯示 63 件，12 件模式共 6 頁，末頁 3 件。舊文件的 65 件不是本次驗收依據。
- 公開 HTTP 價格排序前兩頁合併後仍為遞增順序；Select 舊網址導向後顯示 9 件。
- Chrome 實際點擊下一頁、切換排序、展開／收合手機選單；桌機與窄螢幕截圖檢查。會員入口可開啟既有登入面板，未送出登入或訂單。
- Zeabur WordPress、API、worker 等服務部署前均為 RUNNING；本次只更新 WordPress 外掛檔案，沒有重建 Medusa、執行 migration 或異動商品／訂單資料。

## 部署與回復

- Project：`neverland-medusa-staging` / `6a7f0ffebdeaa87e2c520fa8`
- WordPress service：`6a7f10132b4272705cd1dc27`
- Environment ID：`6a7f0ffef8fa433a2b5dfc4c`。Zeabur 內部預設名稱雖為 `production`，此 ID 與網域已確認屬於獨立 **staging 專案**，不是 neverland-shop.com 正式站。
- 方式：Zeabur API 對既有 WordPress 服務部署 8 個已核對的 PHP／CSS 檔案。每次先比對遠端基準 SHA-256，PHP lint 通過後才替換，替換後再次核對 SHA-256。
- 本次最初版本保存在容器 `/tmp/neverland-parity-20260908-105603/old/`，最終套用紀錄為 `/tmp/neverland-parity-20260908-110126/`。`/tmp` 備份不保證跨容器重建持續存在；長期回復以本次 commit 的父版本為準，只回復本次 8 個外掛檔案。
- CSS 版本改用對應檔案的修改時間，讓 Jetpack Boost 合併資產產生新版本；一般網址也已驗證，並非只在測試 query string 下有效。
- Zeabur 這個專案的所有 service `gitTrigger` 均為 null；GitHub 推送本身不會觸發此專案部署。
- 原桌面工作目錄的未提交訂單／退款功能沒有納入本次 commit。工作在隔離 worktree 進行，再整合回主分支。

## 後續比較時需保留的已知差異

1. **商品資料差異**：首頁有「Neverland藍貓別針」與「Neverland」等正式站未見的項目；商品順序與庫存也不同。本次不修改這些商品、發布狀態或庫存政策，需由商品資料整理處理。
2. **首頁內容差異**：測試站仍有正式站目前沒有的「小物／配件」手風琴內容。這是 Elementor 資料庫內容，未在本次檔案部署中移除。
3. **SEO 與索引策略**：Apple 商品頁仍使用通用文件標題「商品 - Neverland」。本次只讀查到 `blog_public=1`，一般商品／商店 HTML 未見 noindex；舊文件「測試站強制 blog_public=0」不能直接當作現況。正式切換前應另行核對索引策略與商品 metadata。
4. **部署版本漂移**：遠端 `includes/class-rewrite-routes.php` 與 Git HEAD 不同，遠端有 `force_shop_page_query()` 補償。部署前的雜湊檢查攔下了這個差異；該檔案沒有被本次覆蓋。分類舊網址相容放在本次已核對的 layout adapter。未對齊其他遠端差異前，不應用整包外掛覆蓋代替選定檔案部署。

## 容易回歸的兩點

- 分頁連結不要加上商品區塊 `#fragment`：現有佈景平滑捲動把相同 path、不同 query 的分頁誤判為同頁錨點，實測會只捲動而不換頁。
- 手機頭部 CSS 對應既有 Elementor `hdrrow01`／`hdrrow02` 等 element IDs。重建頭部需保留這些 ID 或同步更新相容 CSS；Elementor 的清浮動 `::before` 要排除於 CSS Grid，且下拉選單需絕對定位，不能擠在 44px 的切換按鈕欄內。

## Follow-up: badge, image proportions and header spacing

- Sold-out badge now uses a black 80% background, white Chinese label, and a 20px top/left inset, matching the production badge placement.
- Catalogue images use a square crop, with 12.5px desktop gutters and the OceanWP archive container inset.
- Desktop Elementor header uses two 48px rows, a 122px logo, production menu spacing and account/cart/search order. Mobile keeps its existing compact header.
- Live browser verification at desktop: image 271.98px square (production 271.94px); header 96px; toolbar 63px. Production admin bar accounts for its additional 32px vertical offset. Mobile images remain square at 188px with two columns.
- Deployed only two CSS files to staging, with baseline hashes and backups verified. Final backup: `/tmp/neverland-parity-20260908-124755/`. No checkout, order, Medusa API or WooCommerce activation changes.

## 2026-09-09 Member and cart presentation

- Referenced Zipper public account popup: rounded floating card, segmented login/register, concise fields and account shortcuts. Kept existing Medusa email/password actions and nonce fields.
- Moved opened dialogs to body to escape the OceanWP header stacking context; banner no longer covers cart header/close control. Added focus containment, Escape dismissal and focus restoration.
- Styled drawer item thumbnails, summary and actions independently of header CSS. Account page uses responsive cards. CSS/JS filemtime cache versions added to both widget enqueues.
- Staging deployment verified six baseline hashes and PHP lint; backup `/tmp/neverland-parity-20260908-013104`. Browser checked desktop popup, existing cart rendering and close-button hit target, mobile registration switch and account layout. JS syntax and diff checks passed. No login submission or order placement was performed.
