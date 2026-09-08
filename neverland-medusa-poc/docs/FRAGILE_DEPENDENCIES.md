# 容易被悄悄覆蓋/弄壞的地方——檢查清單

> 建立日期：2026-08-20。
>
> 用途：這個橋接架構大量「借用」OceanWP 佈景跟 WooCommerce 外掛原本就有的 CSS／class／版面邏輯，
> 而不是整套重寫。好處是省工，代價是：**任何會動到還原、佈景更新、外掛狀態的操作，都可能悄悄讓
> 這些借用失效，而且通常沒有任何錯誤訊息**——網站不會壞掉、不會 500，只是某個版面看起來「怪怪的」，
> 使用者要自己看出來才會發現。這份文件把已知的每一個這種脆弱點列出來，附上「怎麼檢查有沒有壞」跟
> 「修在哪個檔案」，遇到下面任何一種情況時，照這份清單過一輪，不要等使用者一項一項回報才發現。

## 什麼情況要重新檢查這份清單

- 從 WPvivid（或任何方式）拿正式站/舊備份還原到這個環境之後
- OceanWP 佈景更新版本之後
- WooCommerce 外掛被重新啟用、或被完全移除（不只是停用）之後
- Elementor / Elementor Pro 更新版本之後
- 任何人反映「版面/比例跟正式站不一樣」，但看起來又不是明顯的程式錯誤時

---

## 一、備份還原會整組清掉的東西

還原是拿正式站資料庫覆蓋 staging，正式站的資料庫裡完全沒有 Medusa 橋接的痕跡，所以這些東西
**每次還原後都會消失，要重建**（完整重建程序在 `PRODUCTION_MIGRATION_GUIDE.md` 第 6 節）：

- 外掛啟用狀態（`active_plugins`）——外掛檔案還在硬碟上，但不是啟用狀態。
- `neverland_medusa_settings`（Medusa 連線設定：base URL、publishable key、各頁面網址）。
- `/product/`、`/category/`、`/cart/`、`/checkout/` 等橋接用的頁面與短代碼設定。
- 主選單（`主選單` nav menu）指向 Medusa 路由的項目。
- WP Rocket 的 `cache_reject_uri`（購物車/結帳/忘記密碼/驗證信頁面的快取排除設定，見下方
  第三節）。
- **Elementor 頭部樣板**（2026-08-26 新增，見第六節）——整個頭部（Logo、選單、購物車側滑
  面板、會員彈窗）是一篇 `elementor_library` 文章，還原會直接把這篇文章連同它的
  `_elementor_data`/`_elementor_conditions` meta 一起蓋掉，消失後**不會出錯，只會悄悄退回
  OceanWP 原生頭部**（見第六節說明——這是設計上的安全網，但也代表「頭部看起來變舊了」不會有
  任何錯誤訊息）。

**不會**被還原影響（各自獨立系統，資料庫還原不會動到）：

- Medusa 自己的 PostgreSQL 資料（商品、訂單、會員都在裡面，完全獨立）。
- Zeabur 上設定的環境變數（`MEDUSA_BASE_URL`、`NEVERLAND_CACHE_FLUSH_SECRET` 等）。
- 外掛程式碼本身（PHP/CSS/JS 檔案）——除非還原的來源本身就包含舊版外掛檔案。

驗證方式、還原後的完整重建步驟：見 `PRODUCTION_MIGRATION_GUIDE.md` 第 39 行起（「從正式站備份
還原 staging 後，Medusa 橋接會整組消失」）。

## 二、快取——改完 CSS/JS 卻看不出來，八層要一次清

改完任何前台 CSS/JS，只清「WP Rocket 快取」通常不夠。已知需要清的：

1. `wp-content/cache/{wp-rocket,min,critical-css,page_optimize,busting,background-css}/*`
   （六個目錄，只清前三個不夠——2026-08-19 才補齊後三個）。
2. 資料庫表 `wp_wpr_rocket_cache`（WP Rocket「移除未使用 CSS」的逐頁狀態表，要 `TRUNCATE`，
   清目錄救不了這張表）。
3. Jetpack Boost 的 `_jb_static/??<hash>` 合併快取——伺服器端清乾淨後，**瀏覽器自己的 HTTP
   快取**還是會擋（`Cache-Control: max-age=31536000`）。驗證要繞過瀏覽器快取直接
   `curl` 或 `fetch(url,{cache:'no-store'})`，不能只看瀏覽器畫面。

詳細診斷過程見 memory `neverland_staging_restore_gotchas`。

## 三、快取排除名單（`cache_reject_uri`）——新加的橋接頁面要記得補

WP Rocket 預設會把「訪客沒有 cookie 時看到的頁面」快取成靜態檔給所有人。WooCommerce 原生的
`/cart/`、`/checkout/` 有內建排除，但這個專案新增的橋接頁面沒有，每次新增一個帶個人化內容
（購物車、表單 token、驗證碼）的新路由，都要記得加進 `wp_rocket_settings` 的 `cache_reject_uri`：

已知已加入的：`/cart/`、`/checkout/`、`/forgot-password/`、`/reset-password/`、`/verify-email/`。

漏加的症狀：第一個訪客的個人化內容（例如帶 `?token=` 的重設密碼連結）被存成靜態頁面，之後所有
訪客都看到同一份內容。

## 四、依賴 OceanWP／WooCommerce 原始碼結構的補償性修正（2026-08-20 新增，最容易被佈景更新弄壞）

這些修正的共同前提：**OceanWP 佈景大量的 CSS 選擇器，要求特定的 class／`<body>` class／
外層包裝存在才會生效**，而這些 class 本來是 WooCommerce 外掛啟用時自動加上的。WooCommerce
在 Phase 11（2026-08-19）被停用後，這些 class 全部不會自動出現了，下面每一項都是「我們自己的
程式碼把它加回來」，一旦 OceanWP 或 WooCommerce 更新版本改了原始碼結構，這些補償措施可能悄悄失效。

| # | 補的是什麼 | 補在哪個檔案 | 怎麼檢查還活著 |
|---|---|---|---|
| 1 | OceanWP 客製化面板（Customizer）產生的所有 `ocean_woo_*` CSS（購物車下拉框寬度/底色、選單圖示大小顏色、購物車/結帳頁版面寬度等好幾十項）——原本只在 `OCEANWP_WOOCOMMERCE_ACTIVE` 為真時才會被佈景載入 | `includes/class-checkout-assets.php` 的 `force_customizer_woocommerce_css()`，直接 `require` 佈景檔案 `inc/customizer/css-output/woocommerce.php` | 瀏覽器主控台：`getComputedStyle(document.querySelector('.current-shop-items-dropdown')).width` 應該是 Customizer 設定的值（目前是 `300px`），不是佈景寫死的 `350px` |
| 2 | `<body>` 上的 `woocommerce`／`woocommerce-page`／`woocommerce-cart`／`woocommerce-checkout` class——原本由 WooCommerce 外掛的 `wc_body_class()` 加上，該外掛的 `is_cart()`/`is_checkout()` 函式現在完全不存在了 | `includes/class-checkout-assets.php` 的 `add_woocommerce_body_classes()` | 在 `/cart/`／`/checkout/` 頁面：`document.body.className` 要包含對應的 `woocommerce-cart`/`woocommerce-checkout`；`getComputedStyle(document.querySelector('td.product-thumbnail img')).width` 應該是 `60px`，不是圖片原始尺寸 |
| 3 | 頭部購物車下拉框的外層包裝 `<div class="widget_shopping_cart_content">` 缺少更外層的 `.widget_shopping_cart`——真正的 WooCommerce 小工具會自動包這一層，我們自己補的沒有 | `includes/class-oceanwp-cart-icon.php` 的 `render_icon()` | `getComputedStyle(document.querySelector('.owp-grid-wrap')).display` 要是 `flex`，不是 `block`（縮圖應該佔 25% 寬、跟文字並排，不是縮圖佔滿整行） |
| 4 | 購物車主圖連結被 Elementor 全站「圖片自動開燈箱」設定搶走，蓋掉我們自己會左右切換的燈箱 | `templates/single-product-widget.php` 的 `data-elementor-open-lightbox="no"` 屬性 | 點商品主圖，跳出來的燈箱要是簡單的 `‹ › ×`（我們自己的），不是有縮放/分享/全螢幕圖示那種（Elementor 的） |
| 5 | 移除商品按鈕（`<button>`）被 OceanWP 客製化面板那條「所有 submit 按鈕統一橄欖色 CTA 樣式」規則影響，該規則同時帶 `padding: 14px 20px`，把原本設計的 25×25 圓圈撐大成約 67×55 的長方形 | `assets/css/widget.css` 的兩條 `button.neverland-medusa-cart__remove[type="submit"]` 規則，各自補了 `padding: 0` | `getComputedStyle(document.querySelector('button.neverland-medusa-cart__remove')).padding` 要是 `0px` |

**這張表的規律，之後遇到新的「版面比例跟正式站不一樣」時可以直接套用的診斷順序：**

1. 先確認我們自己的元素上該有的 class 是不是都在（通常都在——這不是這類 bug 的問題所在）。
2. 找出佈景/外掛那條真正在管這個版面的 CSS 規則的**完整選擇器**（不是只看 class 名稱對不對，
   要看它要求哪些**祖先層**的 class／`<body>` class／外層包裝）。
3. 檢查我們的 DOM 裡，那個規則要求的每一層祖先 class 是否真的存在。
4. 如果祖先缺一層，通常是因為那層 class 本來是 WooCommerce 外掛的執行期行為自動加上的
   （小工具外層包裝、`body_class()` filter），外掛停用後沒人補。
5. 修法固定套路：在我們自己的外掛裡把缺的那層 class／包裝補回去，不改佈景/外掛任何檔案本身
   （下次佈景更新不會被覆蓋掉）。
6. 如果祖先都對，但視覺仍然跟正式站不同，改用 `getComputedStyle()` 逐項比對兩邊的完整運算後
   樣式（不要只挑幾個「應該」有關的屬性看），找出真正不一樣的那個屬性——第 4 項的 `padding`
   洩漏就是這樣抓到的，光看 class/選擇器對不對看不出來。

## 五、還沒發現但架構上同樣脆弱、值得之後主動排查的地方

以上五項都是使用者實際回報才發現的，不代表已經排查完整。同一類「WooCommerce 停用後，原本
外掛自動處理的東西沒人補」的問題，理論上還可能藏在：

- 結帳頁（`/checkout/`）本身有沒有類似的縮圖/按鈕比例問題（這次只實測了購物車頁跟頭部下拉框，
  結帳頁只確認了 `body_class` 補上去、兩欄版面正常，沒有逐個元件比對）。
- 訂單完成頁、我的帳號頁的訂單列表，是否也有商品縮圖/按鈕的相同尺寸問題。
- 任何 `<button>` 元素只要出現在被 WooCommerce class 覆蓋的版面裡，都可能中同一條
  `button[type="submit"]` 的客製化 CTA 樣式（padding 洩漏），不限於購物車的移除鈕——這次是
  被動發現兩個實例才修，沒有主動全站搜尋還有沒有第三個。

## 六、Elementor 頭部樣板——資料庫內容，不是外掛檔案，遷移/還原不會自動帶過去（2026-08-26 新增）

頭部（Logo、主選單、搜尋圖示、購物車側滑面板、會員登入彈窗）現在是**一篇 `elementor_library` 文章**，
不是寫死在佈景或外掛的 PHP 裡。這篇文章要靠三個 postmeta 才會生效：

- `_elementor_data`：實際版面 JSON（Logo、Nav Menu、`oew-search-icon`（OceanWP 內建的
  搜尋圖示 widget，2026-09-08 補上——原本的頭部完全沒有搜尋入口，`class-search-shortcode.php`
  攔截 `template_redirect` 查 Medusa 商品的後端邏輯其實一直都在運作，只是沒有前台按鈕能觸發，
  直接測 `/?s=關鍵字` 就能看到結果）、`neverland_cart_drawer`、
  `neverland_member_popup` 幾個 widget 的排版）。
- `_elementor_template_type` = `header`。
- `_elementor_conditions` = `['include/general']`（全站套用）——這個欄位比較特殊，光改
  postmeta 不夠，Elementor Pro 還有一份**快取過的 option**（`elementor_pro_theme_builder_conditions`）
  才是實際渲染時查的來源，必須透過 `\ElementorPro\Modules\ThemeBuilder\Module::instance()
  ->get_conditions_manager()->save_conditions($post_id, [['include','general']])` 這個
  官方 API 寫入，才會同時更新 postmeta 跟重建那份快取——單純用 SQL/wp-cli 改 postmeta 不會
  讓頭部生效。

**這篇文章能不能生效，完全靠 OceanWP 自己的原生機制**（`partials/header/layout.php` 呼叫
Elementor Pro 的 `elementor_theme_do_location('header')`）——這代表：

- 這篇文章消失（還原覆蓋、或搬家時資料庫沒帶過去）→ 頭部自動退回 OceanWP 原生版本，
  **不會報錯、不會 500**，只是購物車/會員入口變回舊版，選單也可能因為條件被拿掉而跟著消失，
  但整個網站仍然照常運作。
- 但草稿化這篇文章 (`post_status` 改成非 `publish`) 也一樣會觸發同一個退路——這是刻意設計的
  「一鍵回滾」開關，不是 bug。

**檢查是否還活著**：`wp post list --post_type=elementor_library --post_status=publish
--fields=ID,post_title` 應該看得到一篇 `_elementor_template_type=header` 的文章；前台檢查
更快的方式是看首頁有沒有購物車側滑面板觸發鈕（點了會滑出面板，不是連去 `/cart-2/`）。

**重建方式**：不要在 Elementor 編輯器裡從零手動拖——目前的作法是整份 `_elementor_data` JSON
（含選單 slug、widget 設定）已經寫好在部署紀錄裡，透過 Zeabur `executeCommand` 對 wordpress
服務跑一段 PHP（`require wp-load.php` 後照上面三個 meta + `save_conditions()` 的順序寫入）
直接重建，比在 UI 裡重新排版快也不容易排版跑掉。前提是 `includes/class-cart-drawer-widget.php`
／`includes/class-member-popup-widget.php` 這兩個 widget 類別的外掛檔案本身要先存在（外掛檔案
不受資料庫還原影響，正常情況下不用擔心，除非還原來源本身就是更早期、還沒有這兩個檔案的外掛版本）。

**選單裡的「會員中心」文字連結**：搬到 Elementor 頭部後這個連結被移除了（改用會員彈窗觸發鈕取代），
如果哪次還原/遷移後主選單又跑出這個項目，是正常的（代表選單資料被還原成更早的版本），不影響
運作，但視覺上會跟彈窗觸發鈕重複，可以直接刪掉。
