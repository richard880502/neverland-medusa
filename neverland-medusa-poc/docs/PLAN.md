# Phase 1 POC：Medusa 商品 → Elementor 顯示

> 最新前台比對與部署紀錄：[2026-09-08 測試站細節修正](STOREFRONT_PARITY_2026-09-08.md)。以下保留初始 POC 計劃作為歷史背景。

## Context

Neverland 目前後台是 WordPress + WooCommerce + Elementor（43 個外掛),使用者在評估是否導入 Medusa.js 當商務後端、但保留 Elementor 排版,中間用一個自建橋接外掛 `neverland-medusa-plugin` 串接。在投入完整的購物車/結帳/金流工程之前,先做一個最小驗證:**證明 Medusa 裡的商品可以顯示在 Elementor 編輯的頁面上**(純顯示,不含購物車/結帳)。

已確認的既有資源:
- 本機已有一個跑起來的 Medusa v2(`~/Desktop/medusa-trial-workspace/medusa-trial/`),Store API 在 `http://localhost:9000`,已 seed 4 個示範商品。Postgres 跑在 Docker container `medusa-trial-db`(host port 5433)。
- 已確認 Store API 可用:`curl -H "x-publishable-api-key: pk_9f2cd9e7d656c25b4872c47c0a750d3d829a79ccf8d5a0621a4dc0123c2fb5e2" "http://localhost:9000/store/products?limit=1"` 回傳完整商品 JSON。**注意:Medusa v2 算價格需要 `region_id`**,沒帶會噴 `Missing required pricing context` 錯誤 — 已確認存在一個 region:`reg_01KZT6EW2V8HQBSE0X5XTMS1TE`(EUR),plugin 端要先打 `/store/regions` 拿到再快取。
- `~/Desktop/備份/` 有一份 2026-08-04 的 WPvivid 完整備份(core / content / db / plugin x2 / themes / uploads x5)。已拆解確認:
  - DB dump table prefix 是 `ee_`,原始 `site_url` 是 `https://neverland-shop.com`
  - **`backup_core.zip` 裡的 `wp-config.php` 含正式站真實 DB 密碼(連到 `sdb-54.hosting.stackcp.net`)—— 絕對不能沿用,要另外寫一份本機專用的**
  - plugin 備份是**同一批外掛拆成兩個 zip**(例如 `woocommerce.php` 本身只在 part002),不是各自獨立,兩個都要解壓到同一個目的地
  - 本機沒有裝 wp-cli / mysql client,WordPress 相關操作都要透過 Docker
  - 這次 POC 不需要還原全部 43 個外掛,只需要 `elementor`(自建 widget 不需要 Elementor Pro 授權,可以先跳過 pro 版避免授權提示)、`woocommerce`(僅作相依性存在,不啟用商務邏輯)、`oceanwp` + `ocean-extra` 主題;也不還原 uploads 媒體庫(不影響驗證目的)

## 目錄結構(使用者要求集中放在桌面、分類清楚)

```
~/Desktop/neverland-medusa-poc/
├── docs/                          # 這份計劃 + 風險筆記
├── wordpress-site/                # 還原出來的本機 WordPress
│   ├── docker-compose.yml
│   ├── wp-core/                   # 解壓 backup_core,移除原本的 wp-config.php
│   ├── wp-content/{plugins,themes,uploads,mu-plugins}/
│   ├── db-init/neverland.sql
│   └── scripts/                   # import / search-replace / activate 腳本
└── plugin-src/
    └── neverland-medusa-plugin/    # 真正的交付物:橋接外掛原始碼
        ├── neverland-medusa-plugin.php
        ├── includes/
        │   ├── class-medusa-client.php     # 打 Medusa Store API,含 transient 快取
        │   ├── class-settings-page.php     # Settings → Neverland Medusa
        │   ├── class-shortcode.php         # [medusa_product handle="..."] 備援方案
        │   └── class-elementor-widget.php  # Elementor 原生 widget:Medusa Product Grid
        └── templates/{product-grid.php, single-product.php}
```

`plugin-src` 用 bind mount(不是複製)進 `wordpress-site` 的 plugins 目錄,改程式碼即時生效。`~/Desktop/medusa-trial-workspace` 維持原地不動,單獨繼續跑。

## 執行任務拆解(對應開 subagent)

**Task A — 還原本機 WordPress 環境**(Docker Compose:MySQL + WordPress,匯入 DB,跑 `wp search-replace` 把網域從 `neverland-shop.com` 換成 `localhost:8080`,啟用 elementor/woocommerce/oceanwp,建立本機測試用管理員帳號)
- 關鍵風險:一定要用 `wp search-replace`(處理 PHP 序列化資料),不能用 sed/SQL REPLACE 硬換字串,否則 Elementor 版面資料會壞掉
- 只解壓/啟用上面列的必要外掛與主題,其餘全部停用,避免因缺檔案跳一堆錯誤通知

**Task B — 開發 `neverland-medusa-plugin`**(可與 Task A 平行進行,不需要等 WordPress 環境跑起來,只需要知道 Medusa API 契約)
- Medusa API client(`wp_remote_get` + transient 快取 + region_id 處理)
- 一個 Elementor 原生 widget「Medusa Product Grid」(用 `Widget_Base` + `elementor/widgets/register` hook,不需要 Elementor Pro)
- 一個 shortcode `[medusa_product handle="sweatshirt"]` 當最低成本的備援驗證方式
- 設定頁(Settings → Neverland Medusa):Medusa base URL(容器內預設 `http://host.docker.internal:9000`,不是 `localhost`)、publishable key、快取秒數

**Task C — 整合驗證**(依賴 A + B 都完成)
- 啟用外掛,建一個新頁面用 Elementor 編輯,拖入「Medusa Product Grid」,確認 4 個示範商品(含縮圖、標題、EUR 計價)正確顯示
- 另外測 shortcode 版本,確認前台(非編輯器 iframe)也正常顯示
- 截圖存證

## 明確排除在 Phase 1 之外

購物車邏輯、結帳流程、Medusa 端的綠界(ECPay)金流 provider、其餘 ~35 個非必要外掛的還原、媒體庫(uploads)還原、正式站部署 —— 這些留到後續 phase。

## 驗證方式

1. `docker compose up -d` 後跑過 import → search-replace → 啟用外掛/主題的腳本
2. 用重設好密碼的本機管理員登入 `http://localhost:8080/wp-admin`
3. Elementor 編輯器裡搜尋 widget 面板找到「Medusa Product Grid」,拖入測試頁,確認即時抓到 Medusa 資料(不是假資料)
4. Publish 後在前台(非編輯器)也重新確認一次
