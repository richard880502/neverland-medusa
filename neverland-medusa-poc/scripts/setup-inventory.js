/**
 * 開啟真的有在追蹤數量的商品/款式的庫存管理，把 WooCommerce 現有的真實庫存
 * 數字搬進 Medusa。
 *
 * 背景：2026-08-18 查證發現 Medusa 現在對所有搬遷過來的 158 個真實 variant
 * 全部是 manage_inventory=false，可以無限超賣。但直接查 WooCommerce 自己的
 * 資料（見 data/wc-stock-export-2026-08-18.json，用 wp-load.php 直接查
 * postmeta，不是猜的）發現 WooCommerce 本身也不是「每個商品都在管庫存」——
 * 206 筆商品/款式裡（可購買的 172 筆，排掉多選項商品自己的父層 post）：
 *   - 110 筆 _manage_stock=yes，帶著真實數量 → 這次要開 manage_inventory
 *     並把真實數字寫進 Medusa（台灣倉）
 *   - 14 筆 _manage_stock=no 但 _stock_status=outofstock（店務人員手動標
 *     缺貨,沒有在追蹤數量) → 也要開 manage_inventory,但庫存設 0,等同
 *     Medusa 裡「目前不可購買」
 *   - 其餘 48 筆 _manage_stock=no 且 instock → **維持現狀**，不開
 *     manage_inventory。這是忠實照搬 WooCommerce 現在的行為，不是遺漏——
 *     WooCommerce 自己就沒有幫這些商品設數量上限，硬幫它們生一個假數字
 *     等於是發明資料,不是遷移資料。
 *
 * 這是忠實搬遷，不是無差別加庫存上限。
 *
 * 已知缺口：wc-stock-export 裡有 13 筆（4 個《Shao》商品的款式 + 1 筆
 * AUTO-DRAFT 髒資料)在 Medusa 端找不到對應的 variant——這些商品當初的
 * migrate-products.js 沒有搬過來，是產品目錄完整度的缺口，不是這支腳本
 * 的問題，這裡只會印出警告，不會嘗試補救（那是另一輪工作)。
 *
 * Medusa Admin API 的三步驟（實測 2.18.0 confirmed,不是照文件猜的）：
 *   1. PATCH .../variants/{id}                              { manage_inventory: true }
 *   2. POST /admin/inventory-items                          { sku }
 *   3. POST .../variants/{id}/inventory-items                { inventory_item_id, required_quantity: 1 }
 *      ⚠️ required_quantity 是必填，漏了會後端 400——這個欄位不在官方
 *      route 原始碼看起來像「選填」的樣子，但 zod validator 實際要求它。
 *   4. POST /admin/inventory-items/{id}/location-levels      { location_id, stocked_quantity }
 * 少做第 3 步只會讓 variant.manage_inventory=true 但 inventory_items 是空
 * 陣列——結帳時完全不會擋，等於白做。已用真實購物車測試驗證過整條路徑
 * （庫存 0 → insufficient_inventory；庫存 1 → 買 1 件成功、買第 2 件擋下)。
 *
 * 冪等：重跑會偵測已存在的 inventory item（用 SKU 查)並跳過建立，只在
 * 數量不同時更新 location level。
 *
 * 用法：node scripts/setup-inventory.js
 */

const fs = require('fs');
const path = require('path');

const MEDUSA_URL = process.env.MEDUSA_URL || 'http://localhost:9000';
const AUTOMATION_EMAIL = process.env.MEDUSA_ADMIN_EMAIL || 'automation@neverland-migration.local';
const AUTOMATION_PASSWORD = process.env.MEDUSA_ADMIN_PASSWORD || 'MigrationBot!2026';
const TAIWAN_LOCATION_NAME = 'Taiwan Warehouse';

const WC_STOCK_EXPORT = require('./data/wc-stock-export-2026-08-18.json');

let token = null;

async function api(pathname, { method = 'GET', body } = {}) {
  const res = await fetch(`${MEDUSA_URL}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(`${method} ${pathname} → 非 JSON 回應 (${res.status}): ${text.slice(0, 300)}`);
  }

  if (!res.ok) {
    throw new Error(`${method} ${pathname} → ${res.status}: ${JSON.stringify(json).slice(0, 500)}`);
  }
  return json;
}

async function authenticate() {
  const res = await fetch(`${MEDUSA_URL}/auth/user/emailpass`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: AUTOMATION_EMAIL, password: AUTOMATION_PASSWORD }),
  });
  if (!res.ok) throw new Error(`登入失敗 ${res.status}：確認自動化帳號存在且密碼正確`);
  token = (await res.json()).token;
}

/**
 * 把 wc-stock-export 的每一列決定成「要不要開庫存追蹤、目標數量是多少」。
 * 回傳 null 表示這一列維持現狀（WooCommerce 自己也沒在管數量)。
 */
function resolveTargetQuantity(row) {
  if (row.manage_stock === 'yes') {
    return Math.max(0, row.stock ?? 0);
  }
  if (row.stock_status === 'outofstock') {
    return 0;
  }
  return null;
}

async function main() {
  await authenticate();
  console.log('✅ 已登入 Medusa Admin API\n');

  const { stock_locations: locations } = await api(
    '/admin/stock-locations?limit=50&fields=id,name'
  );
  const taiwanLocation = locations.find((l) => l.name === TAIWAN_LOCATION_NAME);
  if (!taiwanLocation) {
    throw new Error(
      `找不到「${TAIWAN_LOCATION_NAME}」stock location，請先跑 scripts/setup-taiwan-shipping.js`
    );
  }
  console.log(`✅ 台灣倉：${taiwanLocation.name} (${taiwanLocation.id})\n`);

  const { products } = await api('/admin/products?limit=200&fields=id,title,*variants');
  const variantBySku = new Map();
  for (const product of products) {
    for (const variant of product.variants ?? []) {
      if (variant.sku) {
        variantBySku.set(variant.sku, { productId: product.id, variant, productTitle: product.title });
      }
    }
  }

  let created = 0;
  let updated = 0;
  let skippedNoTarget = 0;
  let notFound = [];

  for (const row of WC_STOCK_EXPORT) {
    const targetQuantity = resolveTargetQuantity(row);
    if (targetQuantity === null) {
      skippedNoTarget++;
      continue;
    }

    const match = variantBySku.get(row.sku);
    if (!match) {
      notFound.push(row.sku);
      continue;
    }
    const { productId, variant, productTitle } = match;
    const label = `${productTitle} / ${variant.title} (${row.sku})`;

    // --- 1. manage_inventory ---
    if (!variant.manage_inventory) {
      await api(`/admin/products/${productId}/variants/${variant.id}`, {
        method: 'POST',
        body: { manage_inventory: true },
      });
    }

    // --- 2. inventory item（用 SKU 查，冪等) ---
    let inventoryItemId;
    const { inventory_items: existingItems } = await api(
      `/admin/inventory-items?sku=${encodeURIComponent(row.sku)}`
    );
    if (existingItems.length > 0) {
      inventoryItemId = existingItems[0].id;
    } else {
      const { inventory_item } = await api('/admin/inventory-items', {
        method: 'POST',
        body: { sku: row.sku },
      });
      inventoryItemId = inventory_item.id;
    }

    // --- 3. 連結 variant ↔ inventory item ---
    // 實測過：對已經連結過的 variant/inventory item 再打一次，Medusa 直接
    // 回 200（視為 no-op),不會報錯——不需要額外的「已存在就跳過」判斷。
    await api(`/admin/products/${productId}/variants/${variant.id}/inventory-items`, {
      method: 'POST',
      body: { inventory_item_id: inventoryItemId, required_quantity: 1 },
    });

    // --- 4. location level（先查現有數量，不同才更新，避免重跑洗掉手動調整) ---
    const { inventory_item: currentItem } = await api(
      `/admin/inventory-items/${inventoryItemId}?fields=id,*location_levels`
    );
    const existingLevel = (currentItem.location_levels ?? []).find(
      (l) => l.location_id === taiwanLocation.id
    );

    if (!existingLevel) {
      await api(`/admin/inventory-items/${inventoryItemId}/location-levels`, {
        method: 'POST',
        body: { location_id: taiwanLocation.id, stocked_quantity: targetQuantity },
      });
      console.log(`✅ 建立：${label} → 庫存 ${targetQuantity}`);
      created++;
    } else if (existingLevel.stocked_quantity !== targetQuantity) {
      await api(`/admin/inventory-items/${inventoryItemId}/location-levels/${taiwanLocation.id}`, {
        method: 'POST',
        body: { stocked_quantity: targetQuantity },
      });
      console.log(`✅ 更新：${label} → 庫存 ${existingLevel.stocked_quantity} → ${targetQuantity}`);
      updated++;
    } else {
      console.log(`↩️  已是最新：${label}（庫存 ${targetQuantity}）`);
    }
  }

  console.log(`\n完成。建立 ${created} 筆、更新 ${updated} 筆、維持現狀（WC 本來就沒追蹤數量）${skippedNoTarget} 筆。`);
  if (notFound.length > 0) {
    console.log(
      `\n⚠️  ${notFound.length} 筆 WooCommerce 有追蹤庫存的商品，在 Medusa 端找不到對應的 variant（SKU 對不上）：`
    );
    console.log('   ' + notFound.join(', '));
    console.log('   這是產品目錄搬遷的缺口，不是這支腳本能處理的，需要另外檢查 migrate-products.js 的搬遷紀錄。');
  }
}

main().catch((e) => {
  console.error('\n❌ 失敗：', e.message);
  process.exit(1);
});
