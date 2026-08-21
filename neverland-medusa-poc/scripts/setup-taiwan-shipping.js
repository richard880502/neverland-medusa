/**
 * 建立台灣出貨設定（ECPay 串接的前置條件）
 *
 * 背景：2026-08-14 查證發現，用台灣 region 建立的購物車呼叫
 * GET /store/shipping-options?cart_id=... 回傳 **0 筆**。Medusa 裡只有
 * seed 出來的歐洲示範資料（European Warehouse delivery / Standard+Express
 * Shipping，定價 10 USD/EUR），完全沒有台灣的 fulfillment set，也沒有任何
 * TWD 定價的出貨選項。Phase 2 當初驗證結帳流程是用德國地址 + EUR region 測的，
 * 所以台灣這條路徑從來沒有被跑過。
 *
 * 沒有可用出貨選項 → 購物車無法進到付款步驟 → ECPay 根本測不了。
 * 這支腳本就是為了解掉這個阻斷點。
 *
 * ⚠️ 範圍限定：這是「讓 ECPay 測得起來」的最小可用設定，**不是**完整運費規則。
 * 正式站真實規則（本島郵局80/黑貓、外島220、港澳180、超商取貨60、滿2000免運、
 * 以及「店到店」shipping class 限制某些商品不能超商取貨）見
 * docs/PRODUCTION_READINESS.md §P2，那是獨立的一輪工作。
 * 這裡只建兩個宅配選項，足以驗證金流流程。
 *
 * 冪等：重跑會偵測既有資料並跳過，不會重複建立。
 *
 * 用法：node scripts/setup-taiwan-shipping.js
 */

const MEDUSA_URL = process.env.MEDUSA_URL || 'http://localhost:9000';
const AUTOMATION_EMAIL = process.env.MEDUSA_ADMIN_EMAIL || 'automation@neverland-migration.local';
const AUTOMATION_PASSWORD = process.env.MEDUSA_ADMIN_PASSWORD || 'MigrationBot!2026';

const TAIWAN_LOCATION_NAME = 'Taiwan Warehouse';
const TAIWAN_FULFILLMENT_SET_NAME = 'Taiwan delivery';
const TAIWAN_SERVICE_ZONE_NAME = '台灣本島';

// 最小可用的兩個宅配選項（金額對齊正式站本島宅配，方便之後比對）
const SHIPPING_OPTIONS = [
  { name: '郵局宅配', amount: 80 },
  { name: '黑貓宅配', amount: 150 },
];

let token = null;

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${MEDUSA_URL}${path}`, {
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
    throw new Error(`${method} ${path} → 非 JSON 回應 (${res.status}): ${text.slice(0, 300)}`);
  }

  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 500)}`);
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

async function main() {
  await authenticate();
  console.log('✅ 已登入 Medusa Admin API\n');

  // --- 1. 台灣 stock location ---
  const { stock_locations: locations } = await api(
    '/admin/stock-locations?limit=50&fields=id,name,*fulfillment_sets,*fulfillment_sets.service_zones'
  );

  let location = locations.find((l) => l.name === TAIWAN_LOCATION_NAME);
  if (location) {
    console.log(`↩️  stock location 已存在：${location.name} (${location.id})`);
  } else {
    ({ stock_location: location } = await api('/admin/stock-locations', {
      method: 'POST',
      body: {
        name: TAIWAN_LOCATION_NAME,
        address: { address_1: '台北市', city: '台北市', country_code: 'tw', postal_code: '100' },
      },
    }));
    console.log(`✅ 建立 stock location：${location.name} (${location.id})`);
  }

  // --- 2. 綁定 manual 出貨供應商到這個 location ---
  //     沒有綁定的話，之後建立的 shipping option 會被視為無可用出貨方式。
  await api(`/admin/stock-locations/${location.id}/fulfillment-providers`, {
    method: 'POST',
    body: { add: ['manual_manual'] },
  }).then(
    () => console.log('✅ 已綁定 manual_manual 出貨供應商'),
    (e) => console.log(`↩️  出貨供應商綁定略過（可能已存在）：${String(e).slice(0, 120)}`)
  );

  // --- 3. 銷售渠道連結 ---
  const { sales_channels: channels } = await api('/admin/sales-channels?limit=10');
  const defaultChannel = channels[0];
  await api(`/admin/stock-locations/${location.id}/sales-channels`, {
    method: 'POST',
    body: { add: [defaultChannel.id] },
  }).then(
    () => console.log(`✅ 已連結銷售渠道：${defaultChannel.name}`),
    (e) => console.log(`↩️  銷售渠道連結略過：${String(e).slice(0, 120)}`)
  );

  // --- 4. fulfillment set + 台灣 service zone ---
  const refreshed = await api(
    `/admin/stock-locations/${location.id}?fields=id,name,*fulfillment_sets,*fulfillment_sets.service_zones,*fulfillment_sets.service_zones.geo_zones`
  );
  let fulfillmentSet = (refreshed.stock_location.fulfillment_sets || []).find(
    (f) => f.name === TAIWAN_FULFILLMENT_SET_NAME
  );

  // 注意：POST .../fulfillment-sets 與 POST .../service-zones 的回應都**不含**
  // 巢狀的 fulfillment_sets / service_zones 欄位（實測 2.18.0 只回傳 stock_location
  // 本身的基本欄位），所以建立後一律重查一次 stock location 才拿得到新物件。
  const locationWithSets = async () =>
    (
      await api(
        `/admin/stock-locations/${location.id}?fields=id,name,*fulfillment_sets,*fulfillment_sets.service_zones,*fulfillment_sets.service_zones.geo_zones`
      )
    ).stock_location;

  if (fulfillmentSet) {
    console.log(`↩️  fulfillment set 已存在：${fulfillmentSet.name} (${fulfillmentSet.id})`);
  } else {
    await api(`/admin/stock-locations/${location.id}/fulfillment-sets`, {
      method: 'POST',
      body: { name: TAIWAN_FULFILLMENT_SET_NAME, type: 'shipping' },
    });
    const fresh = await locationWithSets();
    fulfillmentSet = (fresh.fulfillment_sets || []).find((f) => f.name === TAIWAN_FULFILLMENT_SET_NAME);
    if (!fulfillmentSet) throw new Error('建立 fulfillment set 後重查不到，請檢查 Medusa 日誌');
    console.log(`✅ 建立 fulfillment set：${fulfillmentSet.name} (${fulfillmentSet.id})`);
  }

  let serviceZone = (fulfillmentSet.service_zones || []).find((z) => z.name === TAIWAN_SERVICE_ZONE_NAME);
  if (serviceZone) {
    console.log(`↩️  service zone 已存在：${serviceZone.name} (${serviceZone.id})`);
  } else {
    await api(`/admin/fulfillment-sets/${fulfillmentSet.id}/service-zones`, {
      method: 'POST',
      body: {
        name: TAIWAN_SERVICE_ZONE_NAME,
        geo_zones: [{ type: 'country', country_code: 'tw' }],
      },
    });
    const fresh = await locationWithSets();
    const freshSet = (fresh.fulfillment_sets || []).find((f) => f.id === fulfillmentSet.id);
    serviceZone = (freshSet?.service_zones || []).find((z) => z.name === TAIWAN_SERVICE_ZONE_NAME);
    if (!serviceZone) throw new Error('建立 service zone 後重查不到，請檢查 Medusa 日誌');
    console.log(`✅ 建立 service zone：${serviceZone.name}（涵蓋 tw）(${serviceZone.id})`);
  }

  // --- 5. 出貨選項 ---
  const { shipping_profiles: profiles } = await api('/admin/shipping-profiles?limit=10');
  const profile = profiles[0];

  const { shipping_options: existingOptions } = await api(
    '/admin/shipping-options?limit=100&fields=id,name,service_zone_id'
  );

  for (const opt of SHIPPING_OPTIONS) {
    const already = existingOptions.find(
      (o) => o.name === opt.name && o.service_zone_id === serviceZone.id
    );
    if (already) {
      console.log(`↩️  出貨選項已存在：${opt.name} (${already.id})`);
      continue;
    }

    const { shipping_option } = await api('/admin/shipping-options', {
      method: 'POST',
      body: {
        name: opt.name,
        service_zone_id: serviceZone.id,
        shipping_profile_id: profile.id,
        provider_id: 'manual_manual',
        price_type: 'flat',
        type: { label: opt.name, description: opt.name, code: 'standard' },
        prices: [{ currency_code: 'twd', amount: opt.amount }],
        rules: [
          // 讓選項在結帳時可見（Medusa 預設 enabled_in_store 為 false）
          { attribute: 'enabled_in_store', value: 'true', operator: 'eq' },
          { attribute: 'is_return', value: 'false', operator: 'eq' },
        ],
      },
    });
    console.log(`✅ 建立出貨選項：${opt.name} NT$${opt.amount} (${shipping_option.id})`);
  }

  console.log('\n完成。用以下指令驗證台灣購物車現在拿得到出貨選項：');
  console.log('  node scripts/verify-taiwan-shipping.js');
}

main().catch((e) => {
  console.error('\n❌ 失敗：', e.message);
  process.exit(1);
});
