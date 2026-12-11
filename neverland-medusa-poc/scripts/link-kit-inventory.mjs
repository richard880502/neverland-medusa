#!/usr/bin/env node
/**
 * link-kit-inventory.mjs
 *
 * 把「Motion Track」套裝規格（1 個規格＝1 件外套＋1 條長褲）改連到外套與長褲的
 * 庫存項目（inventory item），讓 Medusa 用 min(外套, 長褲) 算出套裝的可賣數量，
 * 成立訂單時同時保留兩件。
 *
 * 現況：每個套裝規格都連到自己的庫存項目（WC-3163…WC-3168，庫存 0），
 * 所以套裝買不下去。這支腳本把每個套裝規格改連到外套、長褲的庫存項目
 * （required_quantity 各 1），並解除、刪除多餘的舊庫存項目。
 *
 *   node link-kit-inventory.mjs            # 試跑：只印出計畫，不寫入
 *   node link-kit-inventory.mjs --apply    # 真的寫入
 *
 * 規則：
 *   - 套裝規格 SKU → 組件庫存項目 SKU 的對應寫死在 KITS。
 *   - 商品只查一次（q=Motion Track），再依 variant.sku 找規格；庫存項目則每個
 *     SKU 各查一次（套裝自有項目＋所有組件 SKU）。
 *   - 「已設定好」＝該規格的 inventory_items 剛好是兩個組件項目、且
 *     required_quantity 都是 1，這種直接略過。
 *   - 找不到規格、找不到組件庫存項目、或 variant.manage_inventory 是 false，
 *     印出來並算失敗，繼續處理下一組。
 *   - 解除之後，只有「套裝自己的 WC-… 項目」且 reserved_quantity＝0、
 *     stocked_quantity＝0 才刪除；其他一律保留並說明原因。
 *
 * 寫入權限：Medusa Secret API Key，放在 MEDUSA_SECRET_KEY_FILE（預設
 * ~/.neverland-medusa-staging-key）。
 */
import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const APPLY = process.argv.slice(2).includes("--apply");

const MEDUSA_URL = (process.env.MEDUSA_URL || "https://medusa.neverland-shop.com").replace(/\/$/, "");
const KEY_FILE = process.env.MEDUSA_SECRET_KEY_FILE || `${homedir()}/.neverland-medusa-staging-key`;

// 套裝規格 SKU → 組件（外套、長褲）的庫存項目 SKU
const KITS = {
  "WC-3163": { label: "黑套裝 S", parts: ["N202618B-S", "N202618PB-S"] },
  "WC-3164": { label: "黑套裝 M", parts: ["N202618B-M", "N202618PB-M"] },
  "WC-3165": { label: "黑套裝 L", parts: ["N202618B-L", "N202618PB-L"] },
  "WC-3166": { label: "紅套裝 L", parts: ["N202618R-L", "N202618PR-L"] },
  "WC-3167": { label: "紅套裝 M", parts: ["N202618R-M", "N202618PR-M"] },
  "WC-3168": { label: "紅套裝 S", parts: ["N202618R-S", "N202618PR-S"] },
};

const log = (...a) => console.log(...a);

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
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}：${text.slice(0, 400)}`);
  // DELETE 的回傳可能是 JSON，也可能不是，解析失敗就只留原文
  try { return text ? JSON.parse(text) : {}; } catch { return { raw: text.slice(0, 300) }; }
}

function findVariant(products, sku) {
  for (const product of products) {
    const variant = (product.variants || []).find((v) => v.sku === sku);
    if (variant) return { product, variant };
  }
  return null;
}

async function findInventoryItem(sku) {
  const page = await api(
    "GET",
    `/admin/inventory-items?sku=${encodeURIComponent(sku)}&fields=id,sku,reserved_quantity,stocked_quantity`
  );
  return (page.inventory_items || []).find((i) => i.sku === sku) || null;
}

async function getInventoryItemById(id) {
  const res = await api(
    "GET",
    `/admin/inventory-items/${encodeURIComponent(id)}?fields=id,sku,reserved_quantity,stocked_quantity`
  );
  return res.inventory_item || null;
}

async function main() {
  log(`${APPLY ? "【寫入模式】" : "【試跑，不寫入】"} Medusa: ${MEDUSA_URL}\n`);

  const products = (
    await api("GET", "/admin/products?q=Motion%20Track&limit=50&fields=id,title,*variants,*variants.inventory_items")
  ).products || [];

  // 會用到的 SKU：套裝自有項目＋所有組件項目，每個各查一次
  const skus = [...new Set(Object.entries(KITS).flatMap(([setSku, kit]) => [setSku, ...kit.parts]))];
  const items = new Map();
  for (const sku of skus) items.set(sku, await findInventoryItem(sku));

  // 依庫存項目 id 建索引，解除時才抓得到真正的 sku、保留量、庫存
  const itemsById = new Map(
    [...items.values()].filter(Boolean).map((item) => [item.id, item])
  );

  let skipped = 0;
  let failed = 0;
  const plans = [];

  for (const [setSku, kit] of Object.entries(KITS)) {
    const found = findVariant(products, setSku);
    if (!found) { failed++; log(`✗ ${setSku}：找不到規格`); continue; }
    const { product, variant } = found;
    if (!variant.manage_inventory) { failed++; log(`✗ ${setSku}：manage_inventory 是 false，不處理`); continue; }

    const parts = [];
    let missing = null;
    for (const sku of kit.parts) {
      const item = items.get(sku);
      if (!item) { missing = sku; break; }
      parts.push(item);
    }
    if (missing) { failed++; log(`✗ ${setSku}：找不到庫存項目 ${missing}`); continue; }

    const links = variant.inventory_items || [];
    const want = parts.map((p) => p.id);
    const isDone =
      links.length === want.length &&
      links.every((l) => want.includes(l.inventory_item_id) && Number(l.required_quantity) === 1);
    if (isDone) { skipped++; log(`${setSku} ${kit.label}：已設定好，略過`); continue; }

    const toLink = parts.filter((p) => !links.some((l) => l.inventory_item_id === p.id));
    const toUnlink = links.filter((l) => !want.includes(l.inventory_item_id));
    const drops = [];
    for (const l of toUnlink) {
      const item =
        itemsById.get(l.inventory_item_id) || (await getInventoryItemById(l.inventory_item_id));
      drops.push(item || { id: l.inventory_item_id, sku: l.inventory_item_id });
    }
    const dropPart = drops.length ? `；解除 ${drops.map((d) => d.sku).join("、")}` : "";
    log(`${setSku} ${kit.label}：連結 ${toLink.map((p) => p.sku).join("、")}${dropPart}`);

    plans.push({ setSku, kit, product, variant, toLink, toUnlink, drops });
  }

  if (!APPLY) {
    log("\n試跑結束，沒有寫入。加上 --apply 才會寫入。");
    if (failed) process.exitCode = 1;
    return;
  }

  let ok = 0;
  for (const plan of plans) {
    try {
      const base = `/admin/products/${plan.product.id}/variants/${plan.variant.id}/inventory-items`;

      // a. 補上還沒連結的組件項目（required_quantity 1）
      for (const p of plan.toLink) {
        await api("POST", base, { inventory_item_id: p.id, required_quantity: 1 });
      }

      // b. 解除不屬於兩個組件的庫存項目
      for (const l of plan.toUnlink) {
        await api("DELETE", `${base}/${l.inventory_item_id}`);
      }

      // c. 剛解除的項目：只有套裝自有項目且保留量、庫存都是 0 才刪除
      for (const d of plan.drops) {
        const reserved = Number(d.reserved_quantity || 0);
        const stocked = Number(d.stocked_quantity || 0);
        if (d.sku === plan.setSku && reserved === 0 && stocked === 0) {
          await api("DELETE", `/admin/inventory-items/${d.id}`);
        } else if (d.sku !== plan.setSku) {
          log(`  保留 ${d.sku}：不是套裝自有項目，不刪除`);
        } else {
          log(`  保留 ${d.sku}：還有保留量 ${reserved}、庫存 ${stocked}，不刪除`);
        }
      }

      ok++;
      log(`✓ ${plan.setSku}`);
    } catch (e) {
      failed++;
      log(`✗ ${plan.setSku}：${e.message}`);
    }
  }

  log(`\n完成：成功 ${ok}、略過 ${skipped}、失敗 ${failed}`);
  if (failed) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
