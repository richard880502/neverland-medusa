# Neverland 架構總覽

現況快照（2026-08-21，staging 環境）。細節異動快，若發現跟實際狀況不符，以
Zeabur 後台／程式碼為準，並回頭更新這份文件。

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

## 目錄結構（這個 repo）

```
apps/backend/               Medusa 後端（medusa-api / medusa-worker 共用）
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
