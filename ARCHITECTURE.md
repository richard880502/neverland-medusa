# Neverland 架構總覽

現況快照（2026-08-21，staging 環境）。細節異動快，若發現跟實際狀況不符，以
Zeabur 後台／程式碼為準，並回頭更新這份文件。

> **⚠️ 本文件大部分內容已過時（截至 2026-11-04）**：平台已經從 Zeabur 整組搬到
> 自架 Coolify VPS（107.149.104.100，Coolify project `neverland`，
> uuid `2gn5garhdictgjq0bv5zxfgz`），**正式站 neverland-shop.com 也已完成切換**
> （plain WooCommerce，跟這個 repo 的 Medusa 橋接是 staging-only 的不同東西）；
> staging 的 Medusa 後台現在在 `https://medusa.neverland-shop.com`，WordPress
> 在 `https://staging.neverland-shop.com`。下面「平台」那張服務表、目錄結構裡
> 「Zeabur 部署用的 Template YAML」都是舊的，還沒有人回頭整份重寫——需要的話
> 之後另外處理，不要照抄這份文件的 Zeabur 細節。

## 平台

全部跑在 Zeabur 的 `neverland-medusa-staging` 專案（staging 環境），8 個服務：

| 服務 | 角色 | 對外網址 |
|---|---|---|
| **wordpress** | 前台網站本體 | `neverland-medusa-staging.zeabur.app` |
| **medusa-api** | 電商後端 API + Medusa 自己的後台（`/app`） | `neverland-medusa-api-staging.zeabur.app` |
| **medusa-worker** | 背景工作（排程、事件處理），同一套程式碼，不對外開放 | — |
| **postgres** | Medusa 的資料庫 | 內部 |
| **mariadb** | WordPress 的資料庫 | 內部 |
| **minio** | 商品圖片等媒體檔案的物件儲存（S3 相容） | `neverland-media-staging.zeabur.app` |
| **redis-red-wordpress** | WordPress 專用快取（Redis Object Cache 外掛） | 內部 |
| **redis-red-medusa** | Medusa 專用（事件佇列 + 排程工作） | 內部 |

兩個 Redis 刻意分開、各自設 `maxmemory` 上限：`redis-red-wordpress`
256MB + `allkeys-lru`（純快取，滿了自動丟舊資料安全）；`redis-red-medusa`
512MB + `volatile-lfu`（裡面是排程/事件佇列，不能被自動淘汰,只淘汰有
TTL 的 key，滿了拒絕寫入而不是默默丟工作）。

## WordPress 這邊的實際角色

只負責畫面，不是電商系統本體——這是整個專案最核心的架構決定：

- **主題**：OceanWP + Elementor / Elementor Pro 做版面。
- **商品/訂單/會員/金流全部交給 Medusa**：WooCommerce 外掛還裝著但已停用，
  只是歷史遺留；真正的商品資料、購物車、結帳、訂單、會員登入/密碼/Email
  驗證，全部經由自訂外掛 `neverland-medusa-plugin`
  （`neverland-medusa-poc/plugin-src/neverland-medusa-plugin/`）呼叫
  Medusa 的 Store/Admin API。
- **快取**：WP Rocket 已停用（授權過期，續用會擋更新）；改用 Redis Object
  Cache 外掛，接到獨立的 `redis-red-wordpress`，跟 Medusa 的 Redis 完全
  分開。
- **自己的一層快取（I1）**：商品/分類資料查 Medusa API 有結果會存進
  WordPress 的 transient，Medusa 那邊商品異動時會打一個 webhook 過來清
  快取（`flush-wordpress-cache.ts` 訂閱者），避免每次都即時打 API。
- **版本**：WordPress 核心 7.0.4（後台有提示可更新到 7.1，還沒更新）。

## Medusa 這邊

- **金流**：綠界（ECPay）——信用卡、ATM、超商代碼/條碼等。
- **物流**：綠界超商取貨（物流單建立/查詢已完成，但 storefront 還沒有
  選店 UI，還沒有真正走過這條路）。
- **通知信**：統一走 `neverland-notification` 模組（Resend 或 SMTP
  二選一），涵蓋訂單確認/待付款/忘記密碼/Email 驗證/庫存警示。
- **訂單編號**：對外顯示（信件、確認頁、會員訂單列表）一律用
  `metadata.order_code`（「日期 + 隨機碼」格式，不依序、猜不到規律）；
  Medusa 內建的 `display_id`（資料庫自增序列）只留後台內部看，不對外
  顯示——依序編號會洩漏訂單量，也容易被亂猜去查到別人的訂單。

## 評估中：Medusa 官方 Next.js storefront（`apps/storefront`）

**狀態：只是程式碼骨架，尚未部署、尚未對外開放** —— 這是在評估「把前台從
WordPress+Elementor 換成 Medusa 自己的 Next.js storefront」這個方向時，Phase 0
（見 `richard880502/neverland-medusa` PR 的 Phase 0-4 計畫）建立的，目的是跟現有
WordPress 前台**並行比對**，不是要立刻取代它——WordPress 服務維持原狀，不受影響。

- 來源：Medusa 官方 **DTC Starter** 範本的 `apps/storefront`（這個 repo本來就是
  從這個 template 建立的，`package.json`/`turbo.json` 一直都有
  `@dtc/storefront` 的 workspace/filter 設定，只是當初選了 WordPress 路線，
  從未真的建立這個目錄）。
- 內建功能：商品瀏覽、購物車、多步驟結帳、會員中心/訂單歷史，透過
  `@medusajs/js-sdk` 直接打 Medusa Store API，不用再經過 WordPress 那層 PHP
  橋接外掛。
- 已知的 monorepo 坑：`apps/backend` 的 admin dashboard 需要 React 18，
  storefront 需要 React 19——npm workspaces 會把 `@headlessui/react` 這類
  storefront 專用套件 hoist 到根目錄，型別解析到錯的 React 版本。已在根
  `package.json` 的 `overrides` 裡針對 `@headlessui/react` 強制指定
  react/react-dom 19.0.5，並在 `apps/storefront/tsconfig.json` 加
  `typeRoots` 限制只讀自己的 `node_modules/@types`。`next build`
  （Turbopack）本身不受影響，只是 `npx tsc --noEmit` 單獨跑可能還會報幾個
  殘留的型別衝突——不影響實際 build/dev，之後要徹底乾淨可以再查。
- 已驗證（本機 Docker）：`Dockerfile.storefront`（根目錄，build context 用
  repo 根目錄，只 COPY `apps/storefront`，不會把整個 monorepo 的依賴一起裝進
  image）接上 staging 真實的 `https://medusa.neverland-shop.com` +
  真實 publishable key，build 成功、容器起得來、首頁/商品頁/sitemap 都正確
  顯示真實商品與 NT$ 價格（例如 `/tw/products/neverland-bbcall-tee`）。
  **`next build` 本身需要能連到 Medusa 後端**（sitemap.xml 會在 build 時打
  API），本機測試走的是公開網址，Coolify 在同一台主機 build 應該沒問題。
  `/tw/store` 分類頁用的是 `react-instantsearch`（Algolia/Meilisearch 那套），
  沒接搜尋服務的話列表頁目前是空的——這是 Phase 1/2 要處理的功能缺口，不是
  這次的 bug。
- **已部署到 Coolify（2026-11-04）**：`neverland` 專案 staging 環境新建了
  `staging-storefront` Application（uuid `kznznicu2jtdgtzxqprjrsbm`），追蹤
  `feature/nextjs-storefront-scaffold` 分支（PR #4 尚未合併到 main，合併後要
  把分支改回 main），Dockerfile 用 `/Dockerfile.storefront`，對外埠 8000，目前
  只有 Coolify 自動產生的臨時網址
  `http://kznznicu2jtdgtzxqprjrsbm.107.149.104.100.sslip.io`（還沒配正式
  子網域），現有 `staging-wordpress`/`staging-medusa-api` 完全沒動。部署後
  實際 curl 驗證過首頁與商品頁都是 200、真實商品資料正常顯示。
- 還沒做：跟正式站逐頁視覺比對、商品頁以外頁面套用 Tailwind token 化的
  OceanWP 樣式、Puck Editor 行銷區塊整合、購物車/登入要用的話需要把這個新
  網址加進 `staging-medusa-api` 的 `STORE_CORS`（目前只允許
  `staging.neverland-shop.com`）。這些是後續階段，不要假設已經做完。

## 目錄結構（這個 repo）

```
apps/backend/               Medusa 後端（medusa-api / medusa-worker 共用）
apps/storefront/            【評估中，見上】Medusa 官方 Next.js storefront，
                             尚未部署
neverland-medusa-poc/
  plugin-src/               WordPress 自訂外掛原始碼（唯一權威來源）
  deployment/               Zeabur 部署用的 Template YAML
  docs/                     遷移/整合過程的技術文件
  scripts/                  一次性遷移腳本、驗證腳本
  wordpress-site/           本機開發用 docker-compose（不含 WordPress 核心/
                             第三方外掛本體/正式站資料庫備份，這些都被
                             .gitignore 排除，是下載/vendored 內容或含真實
                             顧客個資，不進版控）
```

## 目前還沒收尾的事

- 舊的暫時管理員帳號（遷移過程建立的幾個）還沒撤銷。
- 訪客訂單歸戶、舊會員搬遷，還在排隊中，尚未開始。
- WordPress 7.1 更新還沒做。
