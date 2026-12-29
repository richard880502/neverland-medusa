# 商品圖片：多尺寸、放大鏡、相機原檔

每張商品圖在儲存空間（RustFS）裡有三種檔案：

| 檔案 | 放在哪 | 內容 | 誰用 |
|---|---|---|---|
| 母檔 | 商品圖儲存桶（公開），例如 `foo-01ABC.jpg` | 上傳時處理過的 JPEG：HEIC 轉 JPG、長邊 2000、畫質 82、清掉 EXIF | 商品資料裡的網址、訂單信、放大鏡與全螢幕看圖 |
| 縮圖 | 母檔旁邊，`foo-01ABC.w600.webp`、`.w1200.webp` | WebP 畫質 90，原圖比較窄時不放大 | 前台列表、商品頁、購物車、搜尋 |
| 相機原檔 | 另一個儲存桶 `neverland-originals`（**不公開**） | 店家上傳的原始檔案，一個位元組都沒動 | 之後要重做更大或更清楚的版本時用 |

## 圖片網址

- 公開網址是 `https://media.neverland-shop.com/neverland-products/<檔名>`。
- 前台只在 `apps/storefront/src/lib/util/media-url.ts` 儲存網址，請用 `mediaUrl("檔名")`，不要在元件中寫完整網址。
- 舊網址 `staging-media.neverland-shop.com/neverland-products-staging` 對舊訂單、信件和分享連結仍然有效；`legacyImageUrl` 會把 Plasmic 內容裡的舊網址換成新網址。

## 怎麼產生

1. 後台上傳（含商品說明裡的圖）和 MCP 加圖都會經過 `apps/backend/src/lib/prepare-image.ts`：
   - 轉檔、壓縮成母檔。
   - 有處理過的，就把相機原檔存進 `neverland-originals`（`lib/archive-original.ts`）。存失敗只記警告，不擋上傳。
   - 沒處理的（例如去背 PNG、本來就很小的圖），原檔就是母檔，不另外存。
2. 排程 `jobs/ensure-image-variants.ts` 每 5 分鐘在 worker 上跑一次：
   - 掃所有商品（含草稿）的主圖和圖片。
   - 母檔旁邊缺縮圖的就補做，每輪最多 30 張（`MAX_IMAGES_PER_RUN`），避免吃滿主機 CPU。
   - 舊圖第一次上線時要分好幾輪補完，約一到兩小時。
   - 壞掉、轉不出來的圖記一次警告，同一次啟動期間不再重試；服務重新啟動後會再試。

## 上傳大小

- 商品「媒體」欄每張圖最大 **30 MB**，設定在 `apps/backend/medusa-config.ts` 的 `admin.maxUploadFileSize`（Medusa 預設是 1 MB）。超過時後台會直接提示檔名和上限，不會送出。
- 這個上限只在後台畫面檢查，改了要重新建置後台才會生效。「商品描述（含圖片）」和直接呼叫 API 上傳不受它限制。
- 不設成無上限的原因：
  - 同一次存檔的圖會放在同一個請求裡，全部進到 API 的記憶體後才開始一張一張壓縮。
  - 反向代理（Traefik）預設約 60 秒內要收完整個請求，檔案太大、網路太慢會中斷。
  - 去背 PNG、GIF、SVG 不壓縮，原檔多大，客人就下載多大。
- 照片很多時分批上傳，一次 10 張以內。

## 前台怎麼挑

- `apps/storefront/src/modules/common/components/responsive-image` 會輸出 `srcset`（600w、1200w 縮圖，加上標成 1600w 的母檔）和 `sizes`，由瀏覽器依版面寬度和螢幕解析度挑一張。
- 最大一級用母檔、不做 1600 寬的縮圖：牛仔布這類紋理多的照片，1600 寬的 WebP 畫質 90 實測比母檔 JPEG 大（Shao 分類 11 張：2.68 MB 對 2.56 MB）。12/21 起後端不再產生，先前做好的 `.w1600.webp` 已刪除。
- 商品卡片的 `sizes` 集中在 `PRODUCT_CARD_IMAGE_SIZES`。電腦版卡片約 260–330px 寬，2 倍螢幕挑 600w；版面欄數大改時要跟著調。
- 縮圖還沒產生（新上傳幾分鐘內）會載入失敗，元件會自動改用母檔，客人看不到破圖。
- 只有 `lib/util/image-variants.ts` 的 `MEDIA_ORIGINS` 裡的網域有縮圖；其他網址（Plasmic 圖庫、外部圖）照原樣用。測試站換了圖片網域時要加進去。
- 商品頁大圖框是 4:5（商品照都是 4:5，正方形框會讓照片在電腦上縮小）。
- 電腦上滑鼠移到大圖，會在框內把母檔放大 2.5 倍（`image-gallery/constants.ts` 的 `ZOOM_SCALE`）。點大圖或右上角放大鏡，開全螢幕看母檔：點一下放大或縮回，左右鍵、箭頭或手指左右滑換張，Esc 關閉。

## 要改的時候

- **寬度**：後端 `apps/backend/src/lib/image-variants.ts` 的 `IMAGE_VARIANT_WIDTHS` 決定做哪些縮圖，前台 `apps/storefront/src/lib/util/image-variants.ts` 的同名常數決定用哪些；前台用到的寬度後端一定要有。新增的寬度會由排程自動補做。
- **畫質**：後端 `IMAGE_VARIANT_WEBP_QUALITY`。排程只看「縮圖在不在」，不看畫質，所以改了之後要把舊縮圖（檔名結尾 `.w數字.webp`）刪掉，排程才會用新畫質重做。刪除前先列清單確認。
- **同網址換母檔**（例如 12/17 的換圖腳本）：要一起刪掉那張圖的三個縮圖，不然前台會繼續顯示舊縮圖。

## 找回相機原檔

- 原檔的檔名是「母檔內容的 SHA-256」：`neverland-originals/<雜湊前兩碼>/<雜湊><原副檔名>`。
- 拿任何一張母檔算 SHA-256 就找得到它的原檔，不需要對照表。
- 只有這個功能上線後才上傳的圖有原檔。12/17 以前的舊圖：壓縮前的檔案在 Mac 的 `~/Desktop/neverland-image-backup`，以及商品圖儲存桶裡還沒刪的舊檔。

## 安全與備份

- 原檔可能帶拍攝位置（GPS），`neverland-originals` 絕對不能設成公開，也不能放進商品圖儲存桶（那個桶開放讀取）。
- `rustfs-taichung` 的資料卷每天備份（本機與 R2）。原檔會讓備份變大，接近 Coolify 備份設定的容量上限時要調高。
