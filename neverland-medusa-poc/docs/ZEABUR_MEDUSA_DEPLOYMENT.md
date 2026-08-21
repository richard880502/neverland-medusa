# Medusa on Zeabur 建置說明

從 2026-08-14 的 crash-loop 排錯整理而成。目標是讓下次建置一次到位，不用重跑一遍當時的偵錯。

環境參考：Zeabur 專案 `neverland-medusa-staging`（`6a7f0ffebdeaa87e2c520fa8`）、Medusa v2、Postgres 16 Alpine、Node 20。

---

## TL;DR — 三件一定要做的事

1. `DATABASE_URL` 結尾**必須**加 `?sslmode=disable`。Zeabur 的 Postgres `ssl = off`，Medusa 在 `NODE_ENV=production` 下會嘗試 SSL。
2. Postgres 密碼**不會**跟著環境變數改。密碼在 initdb 當下寫進 volume，之後改變數只會造成漂移。
3. `predeploy` 跑 `medusa db:migrate`，**api 和 worker 都會跑**。任何加在 predeploy 的指令都要能重複執行。

---

## 1. 建置前的決策

### 誰負責跑 migration

目前 api 和 worker 共用同一個 image，兩邊的 `predeploy` 都會執行 `medusa db:migrate`。這次僥倖沒撞在一起，但兩個服務同時搶 migration 是結構性風險。

建議擇一：

- 讓 worker 的啟動指令跳過 predeploy
- 或在 predeploy 前面加一道 advisory lock

如果暫時不改，至少要知道這個風險存在。

### 密碼由誰產生

Postgres / Redis / MinIO 都用 Zeabur 的 `${PASSWORD}`（每個服務自動產生的隨機值）。**不要**在建好之後手動改這些變數，原因見第 3 節。

---

## 2. 環境變數：可用與不可用的寫法

### 巢狀 `${}` 是正常的

一個重要澄清：排錯過程中我曾懷疑巢狀變數跨服務引用不會展開，**這個懷疑是錯的**。

在 running 容器裡實測 `env`，以下全部完整展開：

```
MIGRATION_TEST_V1_DATABASE_URL=postgresql://user:***@service-6a7f10132b4272705cd1dc25:5432/medusa_migration_test_v1
REDIS_URL=redis://:***@service-6a7f10132b4272705cd1dc0b:6379
S3_ENDPOINT=http://service-6a7f10132b4272705cd1dc0d:9000
```

即使定義層層相扣（`MIGRATION_TEST_V1_DATABASE_URL` → `${MIGRATION_TEST_V1_POSTGRES_HOST}` → `${CONTAINER_HOSTNAME}`）也一樣正確。

**所以排錯時不要先懷疑變數展開，先查 SSL 和密碼。**

### 主機名兩種寫法等價

```
postgres.zeabur.internal              → 10.43.6.34
service-6a7f10132b4272705cd1dc25      → 10.43.6.34
```

兩者解析到同一個 IP，都可用。容器內 `/etc/resolv.conf` 的 search domain 是 `environment-<env-id>.zeabur.internal`。

我在排錯中途一度斷定 `postgres.zeabur.internal` 是壞的，那是誤判 —— 它從頭到尾都正常。

### medusa-api / medusa-worker 的關鍵變數

```bash
# 唯一必須手寫的一項：sslmode
DATABASE_URL=postgresql://<user>:<pw>@postgres.zeabur.internal:5432/<db>?sslmode=disable

REDIS_URL=${MIGRATION_TEST_V1_REDIS_URL}
S3_ENDPOINT=http://${MIGRATION_TEST_V1_MINIO_HOST}:${MIGRATION_TEST_V1_MINIO_PORT}

MEDUSA_WORKER_MODE=server     # worker 服務設 worker
DISABLE_MEDUSA_ADMIN=false    # worker 服務設 true
PORT=${WEB_PORT}

# 選用：預設 10 秒太緊，放寬有助於看到真正的錯誤
MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT=120000
```

CORS 三項要跟實際網域一致，否則後台登入會被擋：

```bash
STORE_CORS=https://<前台網域>
ADMIN_CORS=https://<api 網域>
AUTH_CORS=https://<前台網域>,https://<api 網域>
```

---

## 3. SSL：這次的真正主因

Zeabur 的 Postgres 是 `ssl = off`：

```bash
psql -tAc "show ssl;"                    # → off
PGSSLMODE=require psql "postgresql://..." # → server does not support SSL, but SSL was required
```

Medusa 在 `NODE_ENV=production` 下會嘗試 SSL 連線，每次建立連線都失敗，knex 的連線池永遠是空的。

**症狀會誤導人**，因為 Medusa 預設 10 秒就放棄，吐出的是通用訊息：

```
Could not connect to the database while running migrations.
The connection timed out after 10 seconds, which usually indicates
an incorrect database URL or an SSL configuration issue.
```

把 `MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT` 放寬到 120000 之後，真正的錯誤才浮出來：

```
Knex: Timeout acquiring a connection. The pool is probably full.
```

這才指向連線池。**修法就是 `?sslmode=disable`。**

> 這個逾時保護的只是 `knex.raw("SELECT 1")`，程式碼在
> `@medusajs/modules-sdk/dist/medusa-app.js` 的 `verifyMigrationConnection()`。

---

## 4. 密碼漂移

Postgres 容器只在 **volume 為空時**跑 initdb，並把當下的 `POSTGRES_PASSWORD` 寫進資料庫。之後：

- 改 Zeabur 變數 → 資料庫**不會**跟著改
- 服務重建拿到新的 `${PASSWORD}` → 舊 volume 仍是舊密碼

這次就是這樣壞掉的：變數是一組值，資料庫裡是另一組，兩邊對不上。

### 修法

initdb 的 `trust` 認證只對 unix socket 生效，所以可以在容器內免密碼直接改：

```bash
psql -U <user> -d <db> -c "ALTER USER <user> WITH PASSWORD '$PASSWORD'"
```

`$PASSWORD` 直接引用容器自身的環境變數，密碼不需要經過任何外部通道。

改完記得把 medusa 的 `DATABASE_URL` 一起同步。

---

## 5. 排錯方法（這次學到最有用的部分）

### Postgres log 空白 ≠ 沒有連線

Postgres 預設**只記 FATAL，不記成功連線**。我一度把「log 一片空白」讀成「封包沒到達」，因而誤判了 hostname，繞了不少路。

要看真實 session 必須查 `pg_stat_activity`：

```sql
SELECT now()::time(0),
       client_addr,
       state,
       wait_event_type,
       left(query, 60)
FROM pg_stat_activity
WHERE client_addr IS NOT NULL;
```

### 診斷順序建議

| 步驟 | 指令 | 判讀 |
|---|---|---|
| 1. 服務狀態 | GraphQL `service.status` | `CRASHED` / `RUNNING` |
| 2. 應用層錯誤 | `runtimeLogs` | 找 `[error]`，忽略 `[Zeabur]` 事件 |
| 3. DB 有沒有收到 | `pg_stat_activity` | 有 row = 網路與認證都通 |
| 4. 認證失敗 | Postgres log 的 `FATAL` | 有 = 密碼錯；無 = 還沒走到認證 |
| 5. 網路 | 從另一個 pod `/dev/tcp/host/5432` | 排除 pod 間網路 |
| 6. 遷移進度 | `select count(*) from mikro_orm_migrations` | 確認實際套用數 |

### 注意 BackOff 會拉長

CrashLoop 的重試間隔會退避到數分鐘。取樣時如果剛好落在空檔會看到「零連線」，那不代表服務沒在嘗試 —— 要先對照 log 裡的嘗試時間再下判斷。我就被這個騙過一次。

---

## 6. 建置檢查清單

**部署前**

- [ ] `DATABASE_URL` 有 `?sslmode=disable`
- [ ] CORS 三項對應實際網域
- [ ] worker 設 `MEDUSA_WORKER_MODE=worker`、`DISABLE_MEDUSA_ADMIN=true`
- [ ] 確認誰負責跑 migration

**部署後**

- [ ] 兩個服務 status 都是 `RUNNING`
- [ ] api log 出現 `Server is ready on port: 8080`
- [ ] `curl https://<api>/health` → `200 OK`
- [ ] `select count(*) from information_schema.tables where table_schema='public'` 合理（本次 144 張表 / 177 個 migration）

**建立管理員**

在 **medusa-api**（不是 worker）的 Terminal：

```bash
cd /app && npx medusa user -e <email> -p <password>
```

不想讓密碼進指令歷史就改用 `--invite`，會回傳 token，再開 `/app/invite?token=<token>` 自己設密碼。

---

## 7. 本次最終可用設定

```bash
DATABASE_URL=postgresql://medusa_migration_test_v1:<pw>@postgres.zeabur.internal:5432/medusa_migration_test_v1?sslmode=disable
REDIS_URL=${MIGRATION_TEST_V1_REDIS_URL}
S3_ENDPOINT=http://${MIGRATION_TEST_V1_MINIO_HOST}:${MIGRATION_TEST_V1_MINIO_PORT}
MEDUSA_DB_MIGRATION_CONNECTION_TIMEOUT=120000
```

結果：兩服務 `RUNNING`、144 張表、177 個 migration、`/health` 回 200。

---

## 附錄：我在這次排錯中的兩個誤判

留著當提醒，避免下次重蹈：

1. **誤判 hostname。** 因為 Postgres log 空白，我斷定 `postgres.zeabur.internal` 不通。實際上它和 `service-<id>` 指向同一個 IP，一直都正常。
2. **誤判變數展開。** 我以為巢狀 `${}` 跨服務不會展開。實測容器內 `env` 證明全部正確展開。

兩個誤判的共同來源是**從「沒有證據」推論出「證據不存在」**。正確做法是換一個能直接觀察的角度（`pg_stat_activity`、容器內 `env`）拿到正面證據，而不是從沉默反推結論。
