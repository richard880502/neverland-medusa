# Local product media storage

The local Medusa backend stores newly uploaded product media in MinIO rather
than in the backend container or WordPress uploads directory.

## Start MinIO

```bash
docker compose -f docker-compose.storage.yml up -d
```

- S3 endpoint: `http://localhost:9002`
- MinIO console: `http://localhost:9003`
- Public local bucket URL: `http://localhost:9002/neverland-products`
- Bucket: `neverland-products`

Copy the `S3_*` values from `apps/backend/.env.template` into the backend's
local secret environment before starting Medusa. Never reuse the documented
local credentials in production.

## Redis separation for production

WordPress and Medusa can use the same managed Redis server, but must not share
the same logical key space. Give WordPress Object Cache and each Medusa role
(cache, event bus, workflow engine, and locking) distinct databases or key
prefixes. Never let a WordPress cache flush delete Medusa queues or locks.

Redis does not store product image bytes. MinIO stores the images; a CDN in
front of the public image domain handles browser delivery and edge caching.

## Production mapping

Use a stable public domain such as `https://img.neverland-shop.com` for
`S3_FILE_URL`, a private/LAN MinIO S3 endpoint for `S3_ENDPOINT` when the
deployment network supports it, persistent storage for `/data`, and secrets
from the deployment platform. Keep the MinIO console private.

## Reliable migration of existing product images

Existing product URLs are never changed during upload. Migration is a gated,
resumable process:

1. Create a read-only inventory. It defaults to `neverland-shop.com`:

   ```bash
   npm run media:plan
   ```

2. Stage every file using the reported manifest. Each object is named by its
   SHA-256 digest, uploaded with immutable cache headers, and verified through
   S3 metadata. Progress is saved after every record, so interruptions are
   resumable:

   ```bash
   npm run media:stage -- --manifest=/absolute/path/to/manifest.json
   ```

3. Review the manifest and take a PostgreSQL backup. Then update all matching
   image and thumbnail URLs in one database transaction:

   ```bash
   npm run media:apply -- --manifest=/absolute/path/to/manifest.json
   ```

   The transaction aborts if even one original URL changed after planning.

4. Verify every object's byte size and SHA-256 metadata, every public HTTP
   response byte-for-byte, plus every database URL:

   ```bash
   npm run media:verify -- --manifest=/absolute/path/to/manifest.json
   ```

5. If storefront validation fails, atomically restore all original URLs:

   ```bash
   npm run media:rollback -- --manifest=/absolute/path/to/manifest.json
   ```

Rollback restores URLs but does not delete MinIO objects. Object deletion is a
separate retention decision after backups and the live site are verified. To
include another trusted source, pass
`--allow-host=neverland-shop.com,another.example.com` to `media:plan`.

### Required production safeguards

- Put MinIO `/data` on a persistent volume and back it up independently of
  PostgreSQL.
- Keep S3 credentials in the platform secret manager and use a dedicated
  non-root application key.
- Use a stable HTTPS image domain/CDN for `S3_FILE_URL`; never store an internal
  container hostname in product records.
- Retain the migration manifest and matching database backup through
  post-launch validation.
- Monitor MinIO health, disk capacity, backup age, and public image HTTP errors.

## 上傳圖片時的處理

圖片存檔前會先轉檔和縮小，網站不保留原始大圖，**原檔請店家自己留著**。

| 上傳的檔案 | 存下來的 |
|---|---|
| HEIC（iPhone 照片） | JPG；轉不出來會請使用者先轉好再上傳 |
| JPG、不透明的 PNG 和 WebP | 長邊最多 2000 像素的 JPG，清掉拍攝資訊（可能含 GPS 位置） |
| 有透明背景的圖、SVG、GIF、動圖、其他檔案 | 不變 |

用 JPG 而不是 WebP，是因為訂單確認信會放商品圖，有些信箱不能顯示 WebP。

要改尺寸或畫質，只改 `apps/backend/src/lib/compress-image.ts` 的 `IMAGE_LIMITS`。處理流程在
`apps/backend/src/lib/prepare-image.ts`，後台上傳（`prepare-image-uploads.ts`）和用 MCP 工具加的圖片
（`attach-product-media.ts`）共用。MCP 不接受 HEIC 和 SVG。只影響之後加的圖；在 Plasmic 編輯器裡上傳的
圖不經過這裡。
