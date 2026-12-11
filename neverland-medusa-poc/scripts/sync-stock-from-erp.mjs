#!/usr/bin/env node
/**
 * Manual fallback for issue #54. The server endpoint runs the same reconciliation
 * workflow as the webhook and ten-minute job, including unsynced-order and kit logic.
 *
 *   node sync-stock-from-erp.mjs
 *   node sync-stock-from-erp.mjs --apply
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const apply = process.argv.slice(2).includes("--apply");
const baseUrl = (process.env.MEDUSA_URL || "https://medusa.neverland-shop.com").replace(/\/$/, "");
const keyFile = process.env.MEDUSA_SECRET_KEY_FILE || `${homedir()}/.neverland-medusa-staging-key`;
const key = readFileSync(keyFile, "utf8").trim();
if (!key.startsWith("sk_")) throw new Error(`${keyFile} 不是有效的 Medusa Secret API Key`);

const response = await fetch(`${baseUrl}/admin/erp-sync/stock`, {
  method: "POST",
  headers: {
    Authorization: `Basic ${Buffer.from(`${key}:`).toString("base64")}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ dry_run: !apply }),
});
const payload = await response.json();
if (!response.ok) throw new Error(`同步失敗（HTTP ${response.status}）：${JSON.stringify(payload)}`);

const adjustments = payload.result?.adjustments ?? [];
console.log(apply ? "【已寫入】" : "【試跑，不寫入】");
console.log(`需要調整 ${adjustments.length} 個規格`);
for (const row of adjustments) {
  console.log(`${row.sku}: 可賣 ${row.previousStockedQuantity - row.reservedQuantity} → ${row.availableQuantity}（ERP ${row.erpWarehouse}、未同步訂單 ${row.unsyncedQuantity}、保留 ${row.reservedQuantity}）`);
}
