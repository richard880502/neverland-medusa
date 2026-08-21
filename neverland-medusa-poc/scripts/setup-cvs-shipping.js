/**
 * 建立超商取貨（7-ELEVEN／全家）出貨選項。
 *
 * 背景：2026-08-18 使用者提供正式站截圖確認——超商取貨在原站是**貨運方式**，
 * 跟郵局宅配並列在同一組選項裡（不是付款方式,別跟 ECPay AIO 金流自己的
 * 「CVS 超商代碼付款」搞混,那是完全不同的兩件事，見
 * docs/PRODUCTION_READINESS.md B3 段落的說明)。真正建物流單、選店的邏輯
 * 都已經在 `ecpay-logistics` 模組做好，這支腳本只負責讓客人在結帳頁「選得到」
 * 這兩個選項。
 *
 * 加進既有的台灣 service zone（setup-taiwan-shipping.js 建的那個），不是
 * 另外開一個新 zone —— 沿用同一個 shipping profile 跟 manual_manual
 * fulfillment provider（物流的實際執行是我們自己的 ecpay-logistics workflow
 * 負責呼叫綠界，跟 Medusa 這裡的 fulfillment provider 無關，這裡選
 * manual_manual 只是「店家自己確認出貨」的記帳方式，其他既有選項也是這樣）。
 *
 * ⚠️ 範圍刻意排除「滿 NT$2,000 免運」——這是 P2（運費規則重建）已經追蹤的
 * 獨立待辦，現有的郵局宅配也還沒套用這個門檻。
 *
 * 2026-08-19 更正：這裡曾經寫「Medusa 促銷規則 UI 原生沒有訂單金額門檻，
 * 需要額外邏輯」——這句話只查了 Promotion 模組的 rule-attributes-map.js
 * （客戶群組/地區/國家/銷售渠道/商品相關/出貨類型,確實沒有金額門檻),
 * 但漏查了另一套機制：出貨選項的價格本身可以掛 `item_total` 條件規則
 * （`AdminCreateShippingOptionPriceWithCurrency.rules`,見
 * `@medusajs/medusa/dist/api/admin/shipping-options/validators.js`）——
 * 對同一個 currency 建兩筆價格,一筆是原價,一筆金額 0 但帶
 * `{attribute:'item_total', operator:'gte', value:2000}`,Medusa 自己的
 * 價格選擇引擎就會依購物車小計自動切換,不用寫任何 workflow。已經用真實
 * 購物車測過（NT$380 的購物車拿到原價、NT$1,140 的購物車拿到 0),兩邊都
 * 正確。純後台/腳本設定就能做完,不是這裡先前寫的「需要額外邏輯」。P2
 * 處理郵局宅配跟這兩個超商選項時，照這個模式加第二筆價格即可。
 *
 * 冪等：重跑會偵測既有的同名選項並跳過。
 *
 * 用法：node scripts/setup-cvs-shipping.js
 */

const MEDUSA_URL = process.env.MEDUSA_URL || 'http://localhost:9000';
const AUTOMATION_EMAIL = process.env.MEDUSA_ADMIN_EMAIL || 'automation@neverland-migration.local';
const AUTOMATION_PASSWORD = process.env.MEDUSA_ADMIN_PASSWORD || 'MigrationBot!2026';

const TAIWAN_SERVICE_ZONE_NAME = '台灣本島';

// 名稱、金額都照抄正式站截圖 —— 「綠界物流 超商取貨 7-ELEVEN(滿兩千免運)」
// 這串文字本身沿用原站命名習慣，但免運門檻本身刻意不實作（見檔案開頭說明），
// 名稱裡保留「(滿兩千免運)」只是延續原站的顯示慣例，不代表這支腳本真的算了門檻。
const CVS_SHIPPING_OPTIONS = [
  { name: '綠界物流 超商取貨 7-ELEVEN(滿兩千免運)', amount: 60, logisticsSubType: 'UNIMARTC2C' },
  { name: '綠界物流 超商取貨 全家便利店(滿兩千免運)', amount: 60, logisticsSubType: 'FAMIC2C' },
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

  const { stock_locations: locations } = await api(
    '/admin/stock-locations?limit=50&fields=id,name,*fulfillment_sets,*fulfillment_sets.service_zones'
  );

  let serviceZone = null;
  for (const location of locations) {
    for (const set of location.fulfillment_sets ?? []) {
      const zone = (set.service_zones ?? []).find((z) => z.name === TAIWAN_SERVICE_ZONE_NAME);
      if (zone) serviceZone = zone;
    }
  }

  if (!serviceZone) {
    throw new Error(
      `找不到「${TAIWAN_SERVICE_ZONE_NAME}」service zone，請先跑 scripts/setup-taiwan-shipping.js`
    );
  }
  console.log(`✅ 台灣 service zone：${serviceZone.name} (${serviceZone.id})\n`);

  const { shipping_profiles: profiles } = await api('/admin/shipping-profiles?limit=10');
  const profile = profiles[0];

  const { shipping_options: existingOptions } = await api(
    `/admin/shipping-options?limit=100&fields=id,name,service_zone_id`
  );

  for (const opt of CVS_SHIPPING_OPTIONS) {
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
          { attribute: 'enabled_in_store', value: 'true', operator: 'eq' },
          { attribute: 'is_return', value: 'false', operator: 'eq' },
        ],
        // logistics_sub_type 不是 Medusa 官方欄位，塞進 metadata 純粹方便之後
        // WordPress 端／建物流單時查「這個出貨選項對應綠界哪個 LogisticsSubType」，
        // 不影響 Medusa 自己的出貨邏輯。
        metadata: { ecpay_logistics_sub_type: opt.logisticsSubType },
      },
    });
    console.log(`✅ 建立出貨選項：${opt.name} NT$${opt.amount} (${shipping_option.id})`);
  }

  console.log('\n完成。用以下指令確認台灣購物車現在拿得到這兩個新選項：');
  console.log('  node scripts/verify-taiwan-shipping.js');
}

main().catch((e) => {
  console.error('\n❌ 失敗：', e.message);
  process.exit(1);
});
