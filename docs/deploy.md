# 部署流程（GitHub 建映像、Coolify 只拉取）

## 一句話

合併到 `main` 後的流程：

1. GitHub Actions（`.github/workflows/release.yml`）建好 Docker 映像，推到 GHCR。
2. 把 `deploy` 分支移到這個 commit。
3. Coolify 跟著 `deploy` 分支部署，用的是 `Dockerfile.backend-release` / `Dockerfile.storefront-release`。這兩個檔案只有一行：`FROM <GHCR 映像>:<commit>`。

VPS 不再自己編譯。以前每次部署都在 VPS 上建置：後端約 10 分鐘、前台約 6 分鐘，還會跟同一台主機上的正式站 WordPress 和 ERP 搶 CPU。

## 映像

| 映像 | 用在哪些 Coolify app | 用哪個 Dockerfile 建 | 什麼改了會重建 |
|---|---|---|---|
| `ghcr.io/richard880502/neverland-medusa-backend` | `staging-medusa-api`、`staging-medusa-worker`（同一個映像，由 `MEDUSA_WORKER_MODE` 決定模式） | `Dockerfile` | `apps/backend/**`、`Dockerfile`、`Dockerfile.backend-release`、`.dockerignore`、`package.json`、`package-lock.json` |
| `ghcr.io/richard880502/neverland-medusa-storefront` | `staging-storefront` | `Dockerfile.storefront` | `apps/storefront/**`、`Dockerfile.storefront`、`Dockerfile.storefront-release`、`.dockerignore`、`package.json`、`package-lock.json` |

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

repo 是私有的，GHCR 上的映像也是私有的，所以 VPS 要先登入 GHCR。

1. 到 GitHub → Settings → Developer settings → Personal access tokens (classic)，建一個只勾 `read:packages` 的 token。
2. 在 VPS 上以 root 執行下面的指令，再自己貼上 token。不要把 token 寫進任何檔案或對話。

   ```bash
   docker login ghcr.io -u richard880502
   ```

Coolify 部署時的建置容器會讀主機的 `/root/.docker/config.json`，所以登入一次就好。token 過期時，部署會在拉映像那一步失敗，重新登入即可。

## Coolify 設定（三個 app）

| 設定 | staging-medusa-api | staging-medusa-worker | staging-storefront |
|---|---|---|---|
| Branch | `deploy` | `deploy` | `deploy` |
| Dockerfile Location | `/Dockerfile.backend-release` | `/Dockerfile.backend-release` | `/Dockerfile.storefront-release` |
| Include Source Commit in Build | 開 | 開 | 開 |
| Watch Paths | 後端清單 | 後端清單 | 前台清單 |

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

## 回滾

- **最快：** 用 Coolify app 頁面的 Rollback。Coolify 會保留之前的本機映像。
- **或把 `deploy` 分支移回舊 commit**，再到 Coolify 按 Redeploy：

  ```bash
  git push --force origin <舊 commit sha>:refs/heads/deploy
  ```

  下次合併到 `main` 時，workflow 會再把 `deploy` 移到新的 commit。

## 失敗時看哪裡

- **GitHub Actions 的 Release 執行頁：** 建映像、推 `deploy`、等 Coolify 部署結果都在這裡。commit 上的「Coolify」check 也會顯示結果。
- **「Coolify did not start a deployment ... within 15 minutes」：** Coolify 沒收到 `deploy` 分支的 webhook，或這次改動不在該 app 的 Watch Paths 裡。到 Coolify 按 Redeploy，再到 GitHub 重跑失敗的 job。
- **拉映像失敗（`unauthorized` / `denied`）：** VPS 的 GHCR 登入過期了。照「主機要能拉私有映像」那一節重新登入。

## GitHub Actions 分鐘數

- 私有 repo 的 Actions 分鐘數有月額度。
- 每次合併只建改到的映像。只改文件或腳本的合併幾乎不花分鐘數。
- 建置快取存在 GitHub Actions cache（`type=gha`）。依賴沒變時，`npm ci` 那一層會直接用快取。
