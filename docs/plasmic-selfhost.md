# 自架 Plasmic：架構與流程

前台的頁首、首頁和商品列表版面用 Plasmic 編輯。從 2026-12-21 起，編輯器（Studio）和前台讀版面的 API
都跑在自己的主機上，不再用 Plasmic 雲端。元件和欄位怎麼用，見 [plasmic-components.md](./plasmic-components.md)。

## 一張圖看懂

```mermaid
flowchart LR
  editor["版面管理者的瀏覽器"]
  customer["客人的瀏覽器"]

  subgraph plasmic["Coolify 服務 plasmic（plasmic.neverland-shop.com）"]
    web["plasmic-web<br/>nginx：Studio 網頁、轉送 API"]
    wab["plasmic-wab<br/>Studio API"]
    socket["plasmic-socket<br/>多人同步"]
    codegen["plasmic-codegen<br/>Loader API：把版面編成程式"]
    db[("plasmic-db<br/>Postgres")]
    s3[("plasmic-s3<br/>RustFS")]
  end

  subgraph shop["Coolify 前台（neverland-shop.com）"]
    next["Next.js 前台"]
    host["/plasmic-host<br/>畫布：載入網站元件"]
  end

  editor -->|"編輯、Publish"| web
  web --> wab
  web --> socket
  web -->|"/api/v1/loader/"| codegen
  wab --> db
  codegen --> db
  wab --> s3
  codegen --> s3
  editor -.->|"Studio 的畫布 iframe"| host
  host -.->|"載入 /static/js/studio.js"| web
  next -->|"每 60 秒讀已發布的版面"| web
  customer --> next
```

## 改版面的流程

1. 到 https://plasmic.neverland-shop.com 用 Google 登入，打開專案「neverland」。
2. Studio 的畫布是一個 iframe，載入 `https://neverland-shop.com/plasmic-host`。這一頁把網站的程式元件
   （頁首、商品格、浮動按鈕…）登記給 Studio，所以畫布看到的和網站一樣，也會讀 Medusa 的真實商品。
3. 改完按「Publish」。Studio 發布一個新版本，並請 codegen 先把版面編譯好（prefill）。
4. 前台用 Loader API 讀「最新已發布、已編譯」的版本，頁面約 60 秒內更新（`docs/storefront-caching.md`）。

前台讀哪個網址、哪個專案、信任哪個 Studio，都在 `apps/storefront/src/lib/plasmic/plasmic-config.ts`。

## 容器

設定檔是 `infra/plasmic/docker-compose.yml`，和 Coolify 服務 `plasmic`（neverland／production）裡的 compose
相同。**以 Coolify 裡的為準**：在 Coolify 改了要同步回這個檔，改這個檔也要貼回 Coolify 再 Redeploy。

| 容器 | 做什麼 | 映像 |
|---|---|---|
| plasmic-web | nginx。提供 Studio 網頁；`/api/v1/socket` 轉 socket、`/api/v1/loader/` 轉 codegen、其他 `/api/` 轉 wab；`/site-assets/` 轉 S3。開機時把編譯時寫死的 `http://localhost:3003` 換成正式網址。 | `plasmic-wab-frontend:595917f` |
| plasmic-wab | Studio 的 API：登入、專案、發布。開機時跑資料庫 migration 和初始化。 | `plasmic-wab-backend:595917f` |
| plasmic-codegen | Loader API，把已發布的版面編成前台能用的程式。 | 同上 |
| plasmic-socket | 多人同時編輯的即時同步。沒有它 Studio 會報 `reading 'room'`。 | 同上 |
| plasmic-db | Postgres，存帳號、專案、每個版本。 | `postgres:18` |
| plasmic-s3 | RustFS，存編好的 Loader 程式和 Studio 裡上傳的圖片。沒有對外網域，圖片經 plasmic-web 的 `/site-assets/` 讀。 | `rustfs/rustfs:1.0.6` |

網域（Cloudflare 灰雲，A 記錄指到主機）：

- `plasmic.neverland-shop.com`：Studio、Studio API、Loader API 都在這裡。
- `plasmic-host.neverland-shop.com`：Plasmic 內建的畫布框架（`/static/host.html`），給沒有自己畫布網址的專案用。
  「neverland」專案用網站自己的 `/plasmic-host`，不會用到它。

## 登入與帳號

- 只開 Google 登入。Google Cloud 專案 `neverland-plasmic` 的同意畫面維持「測試中」，
  **測試使用者清單就是白名單**：要加人就把對方的 Gmail 加進「目標對象 → 測試使用者」，不用 Redeploy。
- 密碼註冊和 SSO 由 nginx 擋掉（`PLASMIC_SIGNUP_OPEN=1` 才開放密碼註冊）。
- 寄信走 Resend（寄件人 plasmic@neverland-shop.com）。沒設 `RESEND_API_KEY` 時，Google 第一次登入會卡住。
- 初始化時建的 3 個示範帳號（`@example.com`）密碼已換成隨機，不能登入。
- 每個人第一次打開「neverland」專案時，Studio 會問要不要信任 `https://neverland-shop.com`，按確認才會載入畫布。

## 備份與還原

- **資料庫**：Coolify 排程每天 03:00 備份到 S3（已確認備份有成功跑完，還沒做過還原演練）。專案、版本、帳號都在資料庫裡。
- **S3 資料卷**（`plasmic-s3-data`，Studio 上傳的圖片在這裡）：Coolify 排程每天 03:30（台灣時間）備份，本機和 R2 各留 7 份、14 天，超過 2 天沒有備份會通知。
  12/22 手動跑過一次並逐檔比對，內容和資料卷一樣。還原：把 tar.gz 解壓縮回資料卷，再重開 `plasmic` 服務。
- **映像**：主機上是本機建的，Coolify 只在本機沒有時才去拉。備份在 GitHub 的私有套件：
  `ghcr.io/richard880502/plasmic-wab-backend:595917f`、`ghcr.io/richard880502/plasmic-wab-frontend:595917f`。
  主機上的映像被清掉時，先拉下來改回本機名稱，再 Redeploy：

  ```bash
  docker pull ghcr.io/richard880502/plasmic-wab-backend:595917f
  docker tag ghcr.io/richard880502/plasmic-wab-backend:595917f plasmic-wab-backend:595917f
  docker pull ghcr.io/richard880502/plasmic-wab-frontend:595917f
  docker tag ghcr.io/richard880502/plasmic-wab-frontend:595917f plasmic-wab-frontend:595917f
  ```

## 重建映像（升級 Plasmic 時）

映像從 [plasmicapp/plasmic](https://github.com/plasmicapp/plasmic) 的 commit `595917f` 建。建置很吃記憶體
（前端編譯給 Node 16 GB），不要在正式站主機上建。

- 後端：用官方的 `platform/wab/Dockerfile`，建置目錄是 `platform/`：
  `docker build -f platform/wab/Dockerfile -t plasmic-wab-backend:<commit> platform/`
- 前端：把 `infra/plasmic/frontend.Dockerfile` 和 `infra/plasmic/nginx.conf` 複製到 plasmic repo 根目錄，
  `docker build -f frontend.Dockerfile --build-arg PUBLIC_URL=http://localhost:3003 -t plasmic-wab-frontend:<commit> .`
  （nginx.conf 只是預設值，實際用 compose 裡的 `web_nginx`。）
- 換版本後，專案資料格式可能要升級：先在一份資料庫備份上試開專案。

## Plasmic 連不上時

客人的瀏覽器不直接連 Plasmic，只有前台伺服器會。連不上時，前台照這個順序找版面：

1. **問 Plasmic**：手上有存檔時最多等 2 秒，沒有存檔時最多等 5 秒。
2. **用上次成功的版面**：每次拿到新版本就把整站的版面存成一份，記憶體和硬碟（`.plasmic-copies/`）都有，
   所以主機重開機後還在。
3. **用程式內建的版面**：連存檔都沒有時才會用到。商品、價格、庫存照樣從後台拿，只是樣子比較簡單。

失敗一次之後，30 秒內不再問 Plasmic，直接用第 2 或第 3 項，不讓每個客人都等。恢復後自動換回最新的版面。

- 頁面一律呼叫 `getPlasmicLayout()`（`src/lib/plasmic/get-plasmic-layout.ts`），不要直接呼叫
  `PLASMIC.maybeFetchComponentData()`：那個沒有逾時，連不上時會讓客人等 10 秒，或整頁變成 500。
- 前台用到哪些版面、等幾秒，都在 `src/lib/plasmic/plasmic-config.ts`。新增版面要加進 `PLASMIC_LAYOUTS`。
- 部署新版本會換新的容器：先用建置映像時存進去的那一份（`/plasmic-demo` 在建置時會讀一次版面），
  第一次成功讀到 Plasmic 後就換成最新的。
- 前台 log 出現 `[plasmic] unavailable` 就是正在用存檔或內建版面。
- 測試：`node apps/storefront/scripts/test-last-good-copy.mjs`。
- **升級 `@plasmicapp/*` 套件後要重測一次「斷線＋重啟」**：存檔會一起放回套件內部的全域變數
  `__PLASMIC_BUNDLES`，套件改了名字的話，伺服器送出的頁面會缺版面（瀏覽器仍會自己補畫）。

## 要注意的地方

- **從後台程式發布的版本，前台讀不到**，直到呼叫 `POST /api/v1/loader/code/prefill/<pkgVersionId>`
  把它標成已編譯。Studio 按 Publish 會自動做；Loader 回 404「version=latest not found」就是缺這一步。
- 手動打 Loader API 要帶 `x-plasmic-loader-version: 10`，否則會回 412「Please upgrade your @plasmicapp/* packages」。
- 自架版不允許把專案移進沒有付費方案的組織，所以「neverland」放在管理者的個人工作區。
- S3 的內部別名要放在獨立網路 `plasmic-s3-net`：Coolify 部署時會覆寫它自己那個網路的設定。

## 從 Plasmic 雲端搬過來的方法（2026-12-21）

1. 用已登入雲端的瀏覽器讀 `https://studio.plasmic.app/api/v1/projects/<專案 id>`，把 `rev.data`
   （和 `depPkgs`，這個專案沒有）組成 `[[專案 id, 專案資料]]` 存成 JSON。
2. 自架的 `/api/v1/projects/import` 只限 Plasmic 管理員，所以在 plasmic-wab 容器裡用
   `node -r esbuild-register` 跑一次性腳本，以管理者帳號呼叫 `doImportProject`，先在交易裡試跑再回滾，確認後才正式匯入。
3. 設定專案的畫布網址、發布、prefill，比對自架和雲端 Loader 回的元件相同後，前台再切換（PR #106）。

雲端的舊專案（`3naPFvPPYNpLvCxWeDiKMB`）留作備份，改了不會出現在網站上。要退回雲端：還原 PR #106。
