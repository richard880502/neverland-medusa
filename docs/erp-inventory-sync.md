# ERP 庫存同步

ERP 是貨號、定價與實體庫存的來源；Medusa 決定商品是否上架，以及網路售價、圖片、文案與分類。

ERP 寫入庫存或商品後，會向 `/hooks/erp/changed` 送出只含 SKU 的 HMAC 通知。Medusa worker 合併短時間內的通知，再向 ERP 的唯讀 inventory API 拉最新資料。即使通知遺失，`sync-stock-from-erp` job 也會每 10 分鐘完整比對。

可賣數量的唯一算法是：

```text
available = max(0, ERP warehouse - orders not completed in erp_order_sync)
stocked_quantity = available + current reserved_quantity
```

預購品項（規格開了「沒庫存也能下單」）不送 ERP，也不算進未同步數量；整張都是預購的訂單不會留下同步紀錄，見 `docs/preorder.md`。套裝訂單先用 `buildErpItems` 展開成零件 SKU。ERP 找不到的 SKU 不會被修改。只處理 `Taiwan Warehouse`。

環境變數：

- ERP：`MEDUSA_NOTIFY_URL`、`MEDUSA_NOTIFY_SECRET`
- Medusa：`ERP_API_BASE_URL`、`ERP_API_KEY`、`ERP_NOTIFY_SECRET`

手動備援腳本在 `neverland-medusa-poc/scripts/sync-stock-from-erp.mjs`。預設只試跑，加 `--apply` 才寫入。後台「Neverland 設定 › ERP 整合」也有「立即同步庫存」。

ERP 有、Medusa 沒有的 SKU 會出現在「ERP 新商品」。建立草稿時，同品名的不同尺寸預設組成一個商品，保持草稿狀態，待店家補完內容後自行發佈。
