#!/usr/bin/env node
/**
 * sync-stock-from-erp.mjs
 *
 * 以 ERP（stockflow-erp）的「倉庫庫存」為準，設定 Medusa 每個規格的可賣數量。
 * 2026-12-11 使用者決定庫存以 ERP 為準：寄賣、買斷、贈品出庫只記在 ERP，
 * 舊站 WordPress 的庫存沒有跟著扣，所以不再用 sync-products-from-wc.mjs 的
 * stock 動作。切換當天停止接單後跑這支。
 *
 *   node sync-stock-from-erp.mjs            # 試跑：只印出計畫，不寫入
 *   node sync-stock-from-erp.mjs --apply    # 真的寫入
 *
 * 規則：
 *   - 以 SKU 對應：Medusa 庫存項目（inventory item）的 sku ＝ ERP Product.sku。
 *   - ERP 倉庫數 ＝ 依 ERP lib/inventory.ts 的 deltas() 加總：進貨、銷貨退回、
 *     寄賣退回、庫存調整加；出貨、進貨退出、寄賣出庫、買斷、瑕疵扣；寄賣售出
 *     不影響倉庫。讀的是 ERP 自己維護的 InventoryBalance 投影表。
 *   - Medusa 的可賣數量 ＝ stocked_quantity − reserved_quantity。為了讓可賣數量
 *     等於 ERP 倉庫數，寫入 stocked_quantity ＝ max(ERP 倉庫數, 0) ＋ 目前保留量。
 *     保留量是已成立、還沒出貨的訂單；這些訂單同步到 ERP 時就已經扣過倉庫了。
 *   - ERP 找不到 SKU 的 Medusa 規格不動，只列出來。
 *   - 只處理名為 MEDUSA_STOCK_LOCATION（預設 Taiwan Warehouse）的庫存地點。
 *
 * 寫入權限：Medusa Secret API Key，放在 MEDUSA_SECRET_KEY_FILE（預設
 * ~/.neverland-medusa-staging-key）。ERP 用 ssh 進主機、docker exec psql 唯讀查詢。
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const APPLY = process.argv.slice(2).includes("--apply");

const MEDUSA_URL = (process.env.MEDUSA_URL || "https://medusa.neverland-shop.com").replace(/\/$/, "");
const KEY_FILE = process.env.MEDUSA_SECRET_KEY_FILE || `${homedir()}/.neverland-medusa-staging-key`;
const LOCATION_NAME = process.env.MEDUSA_STOCK_LOCATION || "Taiwan Warehouse";

const SSH_HOST = process.env.ERP_SSH_HOST || "VPS";
const ERP_DB_CONTAINER = process.env.ERP_DB_CONTAINER || "lzhcvxa2wn4ahs6krbdydico";
const ERP_DB_NAME = process.env.ERP_DB_NAME || "neverland_erp";

const log = (...a) => console.log(...a);

// ---------------------------------------------------------------------------
// ERP（唯讀）
// ---------------------------------------------------------------------------
const WAREHOUSE_SQL = `
SELECT json_build_object('sku', p.sku, 'warehouse', COALESCE(SUM(
  CASE
    WHEN b.type IN ('RECEIVE','SALES_RETURN','CONSIGN_RETURN','ADJUSTMENT') THEN b.quantity
    WHEN b.type IN ('SHIP','PURCHASE_RETURN','CONSIGN_OUT','BUYOUT','DEFECT') THEN -b.quantity
    ELSE 0
  END), 0))
FROM "Product" p
LEFT JOIN "InventoryBalance" b ON b."productId" = p.id
GROUP BY p.sku;
`;

function loadErpWarehouse() {
  const remote =
    `U=$(docker exec ${ERP_DB_CONTAINER} printenv POSTGRES_USER) && ` +
    `docker exec -i ${ERP_DB_CONTAINER} psql -U "$U" -d ${ERP_DB_NAME} -At -v ON_ERROR_STOP=1`;
  const r = spawnSync("ssh", ["-o", "ConnectTimeout=20", SSH_HOST, remote], {
    input: WAREHOUSE_SQL,
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`讀取 ERP 失敗（exit ${r.status}）：${r.stderr.slice(0, 300)}`);
  const map = new Map();
  for (const line of r.stdout.split("\n").filter(Boolean)) {
    const row = JSON.parse(line);
    map.set(row.sku, Number(row.warehouse));
  }
  if (map.size === 0) throw new Error("ERP 沒有回傳任何商品，停止（避免把庫存全部清成 0）");
  return map;
}

// ---------------------------------------------------------------------------
// Medusa
// ---------------------------------------------------------------------------
const key = readFileSync(KEY_FILE, "utf8").trim();
if (!key.startsWith("sk_")) throw new Error(`${KEY_FILE} 的內容不是 sk_ 開頭的 Secret API Key`);
const AUTH = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;

async function api(method, path, body) {
  const res = await fetch(`${MEDUSA_URL}${path}`, {
    method,
    headers: { Authorization: AUTH, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 300) }; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
  return json;
}

async function listAll(path, key) {
  const out = [];
  for (let offset = 0; ; ) {
    const sep = path.includes("?") ? "&" : "?";
    const page = await api("GET", `${path}${sep}limit=100&offset=${offset}`);
    out.push(...page[key]);
    offset += page[key].length;
    if (page[key].length === 0 || offset >= page.count) return out;
  }
}

async function main() {
  log(`${APPLY ? "【寫入模式】" : "【試跑，不寫入】"} Medusa: ${MEDUSA_URL}　ERP: ${SSH_HOST}/${ERP_DB_CONTAINER}\n`);

  const erp = loadErpWarehouse();
  const locations = (await api("GET", "/admin/stock-locations?limit=50")).stock_locations;
  const location = locations.find((l) => l.name === LOCATION_NAME);
  if (!location) throw new Error(`找不到庫存地點「${LOCATION_NAME}」`);

  const items = await listAll(
    "/admin/inventory-items?fields=id,sku,title,location_levels.location_id,location_levels.stocked_quantity,location_levels.reserved_quantity",
    "inventory_items"
  );

  const changes = [];
  const notInErp = [];
  const noLevel = [];
  for (const item of items) {
    if (!item.sku) continue;
    const level = (item.location_levels || []).find((l) => l.location_id === location.id);
    if (!level) { noLevel.push(item.sku); continue; }
    if (!erp.has(item.sku)) { notInErp.push(item.sku); continue; }
    const reserved = Number(level.reserved_quantity || 0);
    const target = Math.max(erp.get(item.sku), 0) + reserved;
    const current = Number(level.stocked_quantity || 0);
    if (target !== current) {
      changes.push({ id: item.id, sku: item.sku, title: item.title, from: current - reserved, to: target - reserved, stocked: target });
    }
  }

  changes.sort((a, b) => a.sku.localeCompare(b.sku));
  log(`ERP 商品 ${erp.size} 個；Medusa 庫存項目 ${items.length} 個`);
  log(`要調整可賣數量：${changes.length} 個（調高 ${changes.filter((c) => c.to > c.from).length}、調低 ${changes.filter((c) => c.to < c.from).length}）`);
  for (const c of changes) log(`  ${c.sku.padEnd(16)} ${String(c.from).padStart(4)} → ${String(c.to).padEnd(4)} ${c.title ?? ""}`);
  if (notInErp.length) log(`\nERP 找不到、不動（${notInErp.length}）：${notInErp.join(", ")}`);
  if (noLevel.length) log(`\n沒有「${LOCATION_NAME}」庫存紀錄、不動（${noLevel.length}）：${noLevel.join(", ")}`);

  if (!APPLY) { log("\n試跑結束。確認無誤後加 --apply 寫入。"); return; }

  let failed = 0;
  for (const c of changes) {
    try {
      await api("POST", `/admin/inventory-items/${c.id}/location-levels/${location.id}`, { stocked_quantity: c.stocked });
    } catch (e) {
      failed++;
      log(`  ✗ ${c.sku}：${e.message}`);
    }
  }
  log(`\n寫入完成：成功 ${changes.length - failed}、失敗 ${failed}`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
