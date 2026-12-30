# 部署流程（GitHub 建映像、Coolify 只拉取）

## 一句話

合併到 `main` 後的流程：

1. GitHub Actions（`.github/workflows/release.yml`）建好 Docker 映像，推到 GHCR。
2. 把 `deploy` 分支移到這個 commit。
3. Coolify 跟著 `deploy` 分支部署，用的是 `Dockerfile.backend-release` / `Dockerfile.storefront-release`。這兩個檔案只有一行：`FROM <GHCR 映像>:<commit>`。

VPS 不再自己編譯。以前每次部署都在 VPS 上建置：後端約 10 分鐘、前台約 6 分鐘，還會跟同一台主機上的正式站 WordPress 和 ERP 搶 CPU。

## 正式站在哪台主機

2026-12-22 起，正式站在台中主機；Coolify 本身和其他服務仍在東京。兩台都由同一個 Coolify 管理。

| 在哪裡 | 服務 |
|---|---|
| 台中（環境 `production`） | `storefront-taichung`、`medusa-api-taichung`、`medusa-worker-taichung`、`postgres-taichung`、`redis-medusa-taichung`、`rustfs-taichung` |
| 東京 | Coolify、Plasmic（環境 `production`）、測試站（環境 `staging`）、ERP |

- **東京的舊正式站**（`storefront`、`medusa-api`、`medusa-worker` 等，名稱沒有 `-taichung`）只留作退路，自動部署已關閉。
  **不要啟動東京的 `medusa-worker`**：兩個背景程式同時跑，會重複寄信、重複建物流單。
- **台中主機也要能拉私有映像**，登入方式見「主機要能拉私有映像」。

## 映像

| 映像 | 用在哪些 Coolify app | 用哪個 Dockerfile 建 | 什麼改了會重建 |
|---|---|---|---|
| `ghcr.io/richard880502/neverland-medusa-backend` | `medusa-api-taichung`、`medusa-worker-taichung`（同一個映像，由 `MEDUSA_WORKER_MODE` 決定模式） | `Dockerfile` | `apps/backend/**`、`Dockerfile`、`Dockerfile.backend-release`、`.dockerignore`、`package.json`、`package-lock.json` |
| `ghcr.io/richard880502/neverland-medusa-storefront` | `storefront-taichung` | `Dockerfile.storefront` | `apps/storefront/**`、`Dockerfile.storefront`、`Dockerfile.storefront-release`、`.dockerignore`、`package.json`、`package-lock.json` |

- **標籤：** 每個映像有兩種。
  - `:<完整 commit sha>`：每個 main commit 都有。
  - `:main`：最新一次建好的版本。
- **沒改到的那邊不重建。** workflow 把 `:main` 直接加上這個 commit 的標籤（`docker buildx imagetools create`，幾秒鐘就好），所以 `deploy` 分支上任何一個 commit 都找得到兩個映像。
- **比對基準是 `deploy` 分支**（目前上線的版本），不是上一次 push。就算前一次執行被取消或失敗，改動也不會漏掉。
- **這些路徑要和 Coolify 各 app 的 Watch Paths 一致。** Coolify 只部署 Watch Paths 有改到的 app，workflow 也只等這些 app 的部署結果。
- **PR 會先試建。** 改到 Dockerfile、依賴（`package*.json`）或 `release.yml` 的 PR，會在 GitHub 上試建受影響的映像，但不推送、不部署。只改程式的 PR 不會建映像，不花分鐘數。

## 前台建置時寫死的變數（`NEXT_PUBLIC_*`）

- 以下四個變數會在建置時寫進瀏覽器端的程式：
  - `NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY`
  - `NEXT_PUBLIC_MEDUSA_BACKEND_URL`
  - `NEXT_PUBLIC_DEFAULT_REGION`
  - `NEXT_PUBLIC_BASE_URL`
- **在哪裡改：** GitHub repo 的 Settings → Secrets and variables → Actions → **Variables**（名稱相同）。
- **改了要重建前台映像：** 到 Actions → Release → Run workflow，勾「rebuild」。只在 Coolify 改沒有用。
- **其他環境變數**（CORS、資料庫、金流等）是執行時才讀的，還是在 Coolify 改。改完在 Coolify 按 Redeploy，只會重新拉映像、重啟，大約 1–2 分鐘。

## 主機要能拉私有映像（只需做一次）

repo 是私有的，GHCR 上的映像也是私有的，所以跑這些映像的每台主機（台中、東京）都要先登入 GHCR。

1. 到 GitHub → Settings → Developer settings → Personal access tokens (classic)，建一個只勾 `read:packages` 的 token。
2. 在那台主機上以 root 執行下面的指令，再自己貼上 token。不要把 token 寫進任何檔案或對話。

   ```bash
   docker login ghcr.io -u richard880502
   ```

Coolify 部署時的建置容器會讀主機的 `/root/.docker/config.json`，所以登入一次就好。token 過期時，部署會在拉映像那一步失敗，重新登入即可。

## Coolify 設定（三個 app）

| 設定 | medusa-api-taichung | medusa-worker-taichung | storefront-taichung |
|---|---|---|---|
| Branch | `deploy` | `deploy` | `deploy` |
| Dockerfile Location | `/Dockerfile.backend-release` | `/Dockerfile.backend-release` | `/Dockerfile.storefront-release` |
| Include Source Commit in Build | 開 | 開 | 開 |
| Watch Paths | 後端清單 | 後端清單 | 前台清單 |
| Custom Docker Options | 不設 | 不設 | `--add-host medusa.neverland-shop.com:host-gateway`（見下方「前台在主機內部連後端」） |
| Healthcheck | 開（見下方「後端的健康檢查」） | **不開** | 不開 |

後端清單（API、worker）：

```
apps/backend/**
Dockerfile
Dockerfile.backend-release
.dockerignore
package.json
package-lock.json
```

前台清單：

```
apps/storefront/**
Dockerfile.storefront
Dockerfile.storefront-release
.dockerignore
package.json
package-lock.json
```

打開 Include Source Commit in Build 後，Coolify 會把 commit sha 當成 build arg `SOURCE_COMMIT` 傳進去，`Dockerfile.*-release` 用它決定要拉哪個標籤。

切換前（app 還在追 `main` 時），workflow 照樣建映像、移動 `deploy` 分支，但不會影響 Coolify。Coolify 會照舊自己建置，workflow 會在結果頁註明「not tracked」。

### 後端的健康檢查

後端啟動約要 50 秒。沒開健康檢查時，Coolify 一啟動新容器就關掉舊的，這 50 秒 API 全部回 502
（2026-12-29 實測），結帳和登入會失敗。開啟後，Coolify 等新容器的 `/health` 回 200 才關舊的；新版起不來
就留著舊版，部署顯示失敗。

| 欄位（app → Healthcheck） | 值 |
|---|---|
| Type / Method / Scheme / Host | HTTP / GET / http / localhost |
| Port | 空白（用 Ports Exposes） |
| Path | `/health` |
| Interval / Timeout / Retries | 15 / 5 / 5 |
| Start Period | 120 |

- 檢查是在容器裡用 `curl` 執行，所以 `Dockerfile` 的執行階段要裝 `curl`。
- **worker 不開。** 開了會讓新舊兩個背景程式多重疊將近一分鐘，可能重複寄信、重複建物流單。
- 新版要做很久的資料庫更新、啟動超過 2 分鐘時，先把 Start Period 調大。

### 前台在主機內部連後端

前台伺服器和後端在同一台主機上，但程式用的是後端的公開網址。不另外設定的話，每次讀商品、購物車都會
繞出去經過 Cloudflare 再回來：比較慢，主機對外線路不通時也會跟著失敗（2026-12-17 斷線時，前台 log
有多次 522）。

`--add-host <後端網域>:host-gateway` 讓前台容器把後端網域指到主機本身，請求直接進 Coolify 的 proxy。
2026-12-17 實測每次約從 700 毫秒降到 35 毫秒。

- **只影響前台容器。** 瀏覽器、後台、綠界通知還是走公開網址，程式和 `NEXT_PUBLIC_*` 都不用改。
- **為什麼不直接連後端容器：** 容器名稱每次部署都會變，而且部署途中新舊容器會同時存在；經過 proxy
  就和平常的流量走同一套切換。
- **後端換網域時要一起改**，否則前台會悄悄變回繞路。
- **憑證由 proxy 自己的 Let's Encrypt 提供**，連線照常驗證。憑證過期時前台會連不到後端。
- 在 Coolify 的 app → General → Custom Docker Options 設定，改完按 Redeploy 才生效。

確認有沒有生效（在主機上執行，應該看到一行內部 IP）：

```bash
docker exec <前台容器名稱> grep medusa /etc/hosts
```

要還原，清空這個欄位再 Redeploy。

## staging（測試環境）

新功能先在 staging 試，確認沒問題再合併到 `main`。staging 和正式站完全分開：自己的資料庫、Redis、圖片儲存，綠界用公開測試帳號，不連 ERP。

### 怎麼部署到 staging

把要試的分支推到 `staging`：

```bash
git push --force origin HEAD:staging
```

之後流程和正式站一樣：Release workflow 建映像，再把 `deploy-staging` 分支移到這個 commit，Coolify 的 staging app 跟著部署。

- **後端映像和正式站共用**（`neverland-medusa-backend`），標籤 `:<sha>`、`:staging`。
- **前台映像另外一個套件**：`neverland-medusa-storefront-staging`，因為 `NEXT_PUBLIC_*` 建置時就寫死了。
  - 用 `STAGING_NEXT_PUBLIC_*` 這組 Actions 變數，加上 `NEXT_PUBLIC_SITE_ENV=staging`。
  - `NEXT_PUBLIC_SITE_ENV=staging` 會關掉 GA／Ads／Meta 追蹤，並讓全站 noindex（`apps/storefront/src/lib/util/site-env.ts`）。
  - 正式站不用設這個變數，預設就是 production。
- **staging 永遠不會退回去用正式站的變數。** 少設任何一個 `STAGING_NEXT_PUBLIC_*`，前台映像就建置失敗，不會建出一個指向正式後端的 staging 前台。
- **staging 的 app 不設 Watch Paths。** 每次推 `staging`，後端和前台都會部署。`deploy-staging` 是用 force push 覆寫的（staging 可以隨時重設），Watch Paths 在 force push 時不可靠。

### Actions 變數（Settings → Secrets and variables → Actions → Variables）

| 變數 | 內容 |
|---|---|
| `STAGING_NEXT_PUBLIC_MEDUSA_PUBLISHABLE_KEY` | staging 後端的 publishable key |
| `STAGING_NEXT_PUBLIC_MEDUSA_BACKEND_URL` | `https://medusa-staging.neverland-shop.com` |
| `STAGING_NEXT_PUBLIC_DEFAULT_REGION` | `tw` |
| `STAGING_NEXT_PUBLIC_BASE_URL` | `https://staging.neverland-shop.com` |
| `STAGING_BACKEND_APPS` | staging 後端 app 的 Coolify UUID |
| `STAGING_STOREFRONT_APPS` | staging 前台 app 的 Coolify UUID |
| `STAGING_DEPLOY_ENV_URL` | `https://staging.neverland-shop.com`（GitHub Deployment 旁邊顯示的網址） |

### Coolify 設定（專案 neverland 的 `staging` 環境）

| 設定 | staging 後端 | staging 前台 |
|---|---|---|
| Branch | `deploy-staging` | `deploy-staging` |
| Dockerfile Location | `/Dockerfile.backend-release` | `/Dockerfile.storefront-staging-release` |
| Include Source Commit in Build | 開 | 開 |
| Watch Paths | 不設 | 不設 |
| Custom Docker Options | 不設 | `--add-host medusa-staging.neverland-shop.com:host-gateway` |
| 其他 | `MEDUSA_WORKER_MODE=shared`：API 和 worker 合成一個容器，省記憶體 | 開 HTTP Basic Auth：整站要密碼 |

staging 後端的執行時環境變數和正式站的差別：

- `DATABASE_URL`、`REDIS_URL`、`S3_*` 指到 staging 自己的資源。
- `ECPAY_*` 用綠界公開測試帳號，`ECPAY_ENVIRONMENT=stage`。
- 不設 `ERP_API_*`（不連 ERP），也不設 `WORDPRESS_SITE_URL`。
- 網址類（`STOREFRONT_URL`、CORS、`MEDUSA_BACKEND_URL`）都換成 staging 網域。

**資料庫裡的「Neverland 設定」會蓋過環境變數。** 從正式站複製資料後，要先把綠界金流／物流改成測試帳號、清掉訂單通知收件人和 ERP 設定，才能啟動 staging 後端。做法和檢查清單在 issue #10 的「新的測試環境 staging」。

## 資料庫更新（migration）

API 容器啟動前會自動跑 `npm run predeploy`（`medusa db:migrate --execute-safe-links`）。worker 不會跑這個指令。

`--execute-safe-links` 不會跳出互動式選單，所以容器不會卡在等按鍵的畫面。Medusa 升級時如果有 unsafe 的 link 表變更（`alter column`、`drop column`、砍表），這個旗標會套用安全的變更、跳過 unsafe 的。

**注意：** 即使跳過了 unsafe 的變更，指令還是會印「Database already up-to-date」。這則訊息不能證明沒有變更待套用。

**先上線、確認穩定，最後才套用 unsafe 變更。** 沒套用之前，新版程式照常運作，也能直接退回舊版；套用之後，predeploy 還是 `medusa db:migrate`（沒有旗標）的舊映像啟動時會停在選單等按鍵，退不回去（2026-12-15 用拋棄式資料庫演練 2.24 → 2.18 確認過）。

Medusa 升級時照以下步驟手動做：

1. 先備份資料庫。
2. 新版上線並確認穩定後，在 API 容器內執行（`--execute-all-links` 會套用全部變更，包含 unsafe 的，只能手動跑，跑之前要先備份、先看過會改什麼）：

   ```bash
   npx medusa db:migrate --execute-all-links
   ```

3. 確認欄位型別：

   ```sql
   select data_type from information_schema.columns where table_name = 'product_variant_inventory_item' and column_name = 'required_quantity';
   ```

   升級到 2.24 後，`required_quantity` 的 `data_type` 預期是 `numeric`。

**2.24 的這一步正式站已於 2026-12-22 做完。** 只有 `required_quantity` 從 `integer` 變成 `numeric`，資料沒有變。
執行前的備份在主機 `/root/backups/before-links-20261222-1002/`（先還原到隔離的資料庫演練過）。

## 新增 migration 時

**migration 檔只能匯出 migration 類別一個東西。** Medusa 載入時拿的是檔案的「第一個匯出」，多匯出一個常數，
正式環境建置後就可能拿錯，啟動時報 `MigrationClass is not a constructor`，API 整個起不來（2026-12-24 發生過，
退回上一版後恢復）。測試環境的匯出順序不同，一般測試抓不到，所以有 `src/lib/__tests__/migration-files.unit.spec.ts`
專門檢查。

想在本機用正式站的方式跑一次：`npx medusa build` 後，到 `apps/backend/.medusa/server` 對一個拋棄式資料庫執行
`npx medusa db:migrate --execute-safe-links`。

## 升級 Medusa 版本（改版號與鎖定檔）

**不要只改 `package.json` 再跑 `npm install`。** `@medusajs` 套件之間用完全相同的版本互相宣告 peer dependency，npm 會把新版裝進 `apps/backend/node_modules`，後台介面就找不到 `@medusajs/types`、`medusa build` 失敗；`npm dedupe` 會順便動到幾十個無關的套件（2026-12-19 升 2.24.1 時兩種都踩過）。

用 `scripts/bump-medusa-lock.py`，它會改三個 `package.json`，並把鎖定檔裡的 `@medusajs` 項目原地換成新版，其他套件不動：

```bash
python3 scripts/bump-medusa-lock.py 2.24.0 2.24.1 --ui 4.3.3:4.3.4
rm -rf node_modules apps/*/node_modules
npm install
```

- `--ui` 是 `@medusajs/ui` 的舊版:新版，它的版號自成一套；新版號看 `npm view @medusajs/dashboard@<新版> dependencies`。
- `npm install` 之後 `git diff --stat` 應該只有三個 `package.json` 和 `package-lock.json`，而且鎖定檔只有 `@medusajs` 項目變動。
- 升級前先讀官方 release notes 的 Behavior change，逐條對照我們的程式。
- 後台繁中補充翻譯要重新比對，做法寫在 `apps/backend/src/admin/i18n/index.ts` 開頭。
- 後台預設繁體中文靠的是 Medusa 存語言的位置（`lng`）。升級後用無痕視窗開一次 `/app`，登入頁應該是中文；不是的話看 `apps/backend/src/lib/admin-default-language.ts`。
- **選項值的順序**：2.24.2 起尺寸、顏色依 `rank` 排序，沒有 `rank` 的舊資料順序會亂。升級到 2.25.7 時已用 `scripts/one-off/rank-option-values.js` 把當時的順序寫進去（用法在檔案開頭）；之後新建的商品 Medusa 會自己給 `rank`，要調整順序在後台商品頁拖曳。從更舊的備份還原資料後，要再確認一次。
- 先推到 `staging` 驗證，再開 PR。

## 正式站版本（tag）

每個真的上線過的版本都有一個 tag，名稱是 `prod-<台灣日期>-<時間>-medusa-<版本>`：

| tag | 說明 |
|---|---|
| `prod-20261215-1454-medusa-2.18.0` | 升級到 2.24 之前的最後一版 |

之後的版本由 `release.yml` 在 Coolify 部署成功後自動加上，不用手動打。只改文件或 workflow、沒有部署任何 app 的合併不會有 tag。推 tag 不會觸發部署。

同一個 Medusa 版本只保留最新 2 個 tag（目前上線的，和退回用的上一版），部署成功後會自動刪掉更舊的；其他 Medusa 版本的 tag 不會動。刪 tag 不會刪程式：被刪的 tag 和 commit 編號會寫在那次 Release 的執行摘要，需要時仍可用 commit 編號退回。

看全部版本（最新的在最上面）：

```bash
git fetch --tags && git tag --list 'prod-*' --sort=-refname -n1
```

## 回滾

**退回 `prod-20261229-1120-medusa-2.24.1` 或更早的版本前，先到 Coolify 關掉 `medusa-api-taichung` 的
Healthcheck。** 那些映像沒有 `curl`，健康檢查一定不會過，部署會失敗。

1. **選版本。** 用上面的指令找到要退回的 tag。
2. **把 `deploy` 分支移到那個 tag**（把 `<tag>` 換成實際名稱，`^{commit}` 要保留）：

   ```bash
   git push --force origin '<tag>^{commit}:refs/heads/deploy'
   ```

   沒有 tag 的舊版本，把 `'<tag>^{commit}'` 換成完整的 commit 編號即可。

3. **到 Coolify 對三個 app 按 Redeploy**：`medusa-api-taichung`、`medusa-worker-taichung`、`storefront-taichung`。映像已經在 GHCR，不用重新建置。
4. **確認**首頁、商品頁、購物車和後台登入正常。

只想退一個 app 時，也可以用 Coolify app 頁面的 Rollback。Coolify 會保留最近幾個版本的本機映像，但 API 和 worker 一定要退到同一版。

**注意：**

- **tag 只退程式，不退資料庫。** 訂單和會員資料會留在最新狀態。
- **退回 2.18（2026-12-22 起不適用，見下一點）：** 先在 Coolify 停止 `medusa-worker-taichung`，等 API 換好再啟動。2.23 換了背景工作佇列的版本，新舊不能同時處理同一個佇列。資料庫不用還原（2026-12-15 已用本機和正式站資料的副本演練過）。
- **正式站已在 2026-12-22 跑過 `--execute-all-links`，不能再直接退回 2.18**，原因見上面「資料庫更新」。退回 2.24 的版本不受影響。
- 下次合併到 `main` 時，workflow 會再把 `deploy` 移到新的 commit。有問題的改動要先在 `main` 上 revert，否則會跟著再上線一次。

## 失敗時看哪裡

- **GitHub Actions 的 Release 執行頁：** 建映像、推 `deploy`、等 Coolify 部署結果都在這裡。commit 上的「Coolify」check 也會顯示結果。
- **「Coolify did not start a deployment ... within 15 minutes」：** Coolify 沒收到 `deploy` 分支的 webhook，或這次改動不在該 app 的 Watch Paths 裡。到 Coolify 按 Redeploy，再到 GitHub 重跑失敗的 job。
- **拉映像失敗（`unauthorized` / `denied`）：** VPS 的 GHCR 登入過期了。照「主機要能拉私有映像」那一節重新登入。

## GitHub Actions 分鐘數

- 私有 repo 的 Actions 分鐘數有月額度。
- 每次合併只建改到的映像。只改文件或腳本的合併幾乎不花分鐘數。
- 建置快取存在 GitHub Actions cache（`type=gha`）。依賴沒變時，`npm ci` 那一層會直接用快取。
