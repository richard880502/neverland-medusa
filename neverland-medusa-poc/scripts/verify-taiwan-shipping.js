/**
 * 驗證台灣購物車真的拿得到出貨選項，且金額是 TWD。
 *
 * 這支腳本存在的理由：2026-08-14 稽核時發現台灣購物車的
 * GET /store/shipping-options 回傳 0 筆（見 setup-taiwan-shipping.js 的說明），
 * 而這個問題**在前台完全看不出來** —— 結帳頁只會顯示「沒有可用的出貨方式」，
 * 很容易被當成前端問題。所以用一支獨立腳本把它變成可重複執行的檢查。
 *
 * 這支腳本走的是 Store API（跟真實顧客同一條路徑），不是 Admin API，
 * 刻意如此：Admin 看得到不代表顧客拿得到（銷售渠道、enabled_in_store 規則、
 * 幣別定價任何一項沒設好都會讓顧客端變成 0 筆）。
 *
 * 用法：node scripts/verify-taiwan-shipping.js
 */

const MEDUSA_URL = process.env.MEDUSA_URL || 'http://localhost:9000';
const PUBLISHABLE_KEY =
  process.env.MEDUSA_PUBLISHABLE_KEY ||
  'pk_9f2cd9e7d656c25b4872c47c0a750d3d829a79ccf8d5a0621a4dc0123c2fb5e2';

const H = { 'Content-Type': 'application/json', 'x-publishable-api-key': PUBLISHABLE_KEY };

async function store(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${MEDUSA_URL}${path}`, {
    method,
    headers: H,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 400)}`);
  return json;
}

async function main() {
  // 1. 找台灣 region
  const { regions } = await store('/store/regions');
  const tw = regions.find((r) => r.currency_code === 'twd');
  if (!tw) throw new Error('找不到 TWD region');
  console.log(`region：${tw.name} (${tw.currency_code}) 涵蓋 ${tw.countries.map((c) => c.iso_2).join(',')}`);

  // 2. 拿一個真實商品的 variant
  const { products } = await store(`/store/products?limit=1&region_id=${tw.id}&fields=id,title,*variants`);
  const variant = products[0]?.variants?.[0];
  if (!variant) throw new Error('找不到任何商品 variant');
  console.log(`商品：${products[0].title} / variant ${variant.id}`);

  // 3. 建立購物車並加入商品（空購物車有時不會觸發出貨選項計算，所以要有商品）
  const { cart: created } = await store('/store/carts', {
    method: 'POST',
    body: { region_id: tw.id, email: 'shipping-check@neverland-poc.local' },
  });
  const { cart } = await store(`/store/carts/${created.id}/line-items`, {
    method: 'POST',
    body: { variant_id: variant.id, quantity: 1 },
  });
  console.log(`購物車：${cart.id}　小計：${cart.subtotal} ${cart.currency_code}`);

  // 4. 補上台灣收件地址（geo zone 是靠國別比對的，沒地址可能算不出來）
  await store(`/store/carts/${cart.id}`, {
    method: 'POST',
    body: {
      shipping_address: {
        first_name: '測試',
        last_name: '收件人',
        address_1: '信義路五段7號',
        city: '台北市',
        country_code: 'tw',
        postal_code: '110',
        phone: '0912345678',
      },
    },
  });

  // 5. 真正的檢查
  const { shipping_options: options } = await store(`/store/shipping-options?cart_id=${cart.id}`);

  console.log(`\n可用出貨選項：${options.length} 筆`);
  for (const o of options) {
    console.log(`  - ${o.name}　${o.amount} ${cart.currency_code}　(${o.id})`);
  }

  if (options.length === 0) {
    console.error('\n❌ 失敗：台灣購物車仍然拿不到任何出貨選項 —— 結帳無法進到付款步驟。');
    console.error('   先跑 node scripts/setup-taiwan-shipping.js');
    process.exit(1);
  }

  const nonTwd = options.filter((o) => o.amount == null);
  if (nonTwd.length) {
    console.error(`\n⚠️  有 ${nonTwd.length} 個選項沒有 TWD 定價，結帳時會失敗`);
    process.exit(1);
  }

  console.log('\n✅ 通過：台灣結帳可以進到付款步驟了。');
}

main().catch((e) => {
  console.error('\n❌ 失敗：', e.message);
  process.exit(1);
});
