#!/usr/bin/env node
/**
 * setup-outlying-island-shipping.mjs
 *
 * 外島（連江、澎湖、金門、綠島、蘭嶼）郵局宅配運費 NT$220、不適用滿額免運，
 * 對齊正式站 WooCommerce 的「台灣外島」運送區域（以郵遞區號比對）。
 *
 *   node setup-outlying-island-shipping.mjs           # 試跑：只印出計畫，不寫入
 *   node setup-outlying-island-shipping.mjs --apply   # 真的寫入
 *
 * 做法（原因見 apps/backend/src/lib/outlying-island.ts）：Medusa admin API 的
 * 運送選項「價格規則」只接受 item_total，不能用郵遞區號定價，所以改成
 * 兩個郵局宅配選項＋運送選項規則 is_outlying_island：
 *   1. 既有「郵局宅配」（NT$80，滿 2000 免運）加規則 is_outlying_island ne true
 *      → 外島地址看不到、也選不了。
 *   2. 新增「郵局宅配（外島）」NT$220（沒有免運價格），規則 is_outlying_island eq true
 *      → 只有外島地址看得到。其餘設定（服務區域、運送設定檔、provider、
 *      enabled_in_store／is_return 規則）照抄既有「郵局宅配」。
 * 超商取貨選項不動。context 欄位由後端 workflows/hooks/shipping-options-context.ts
 * 依收件地址郵遞區號填入，所以後端程式要先部署，這支腳本再 --apply。
 *
 * 冪等：已經有規則／已經有外島選項就跳過；外島選項若金額或規則不對會修正。
 *
 * 寫入權限：Medusa Secret API Key，放在 MEDUSA_SECRET_KEY_FILE（預設
 * ~/.neverland-medusa-staging-key），以 HTTP Basic 送出；金鑰不會印出。
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";

const APPLY = process.argv.includes("--apply");

const MEDUSA_URL = (process.env.MEDUSA_URL || "https://medusa.neverland-shop.com").replace(/\/$/, "");
const KEY_FILE = process.env.MEDUSA_SECRET_KEY_FILE || `${homedir()}/.neverland-medusa-staging-key`;
const CURRENCY = process.env.MEDUSA_CURRENCY || "twd";

const MAINLAND_NAME = "郵局宅配";
const ISLAND_NAME = "郵局宅配（外島）";
const ISLAND_AMOUNT = 220;
const RULE_ATTRIBUTE = "is_outlying_island";

const key = readFileSync(KEY_FILE, "utf8").trim();
const AUTH = "Basic " + Buffer.from(`${key}:`).toString("base64");

async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`${MEDUSA_URL}${path}`, {
    method,
    headers: { Authorization: AUTH, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status} ${json.message || json.raw || ""}`);
  }
  return json;
}

const FIELDS = [
  "id", "name", "price_type", "provider_id", "shipping_profile_id", "service_zone_id",
  "metadata", "data", "*rules", "*type", "*prices", "*prices.price_rules",
].join(",");

const log = (...a) => console.log(...a);

async function main() {
  log(`${APPLY ? "【寫入模式】" : "【試跑】"} ${MEDUSA_URL}`);

  const { shipping_options: options } = await api(`/admin/shipping-options?limit=100&fields=${encodeURIComponent(FIELDS)}`);
  const mainland = options.filter((o) => o.name === MAINLAND_NAME);
  if (mainland.length !== 1) {
    throw new Error(`預期剛好 1 個「${MAINLAND_NAME}」選項，實際 ${mainland.length} 個，請人工確認`);
  }
  const base = mainland[0];
  const island = options.find((o) => o.name === ISLAND_NAME);

  const actions = [];

  // 1. 本島郵局宅配：外島地址不可用
  const hasMainlandRule = (base.rules || []).some(
    (r) => r.attribute === RULE_ATTRIBUTE && r.operator === "ne" && r.value === "true"
  );
  if (hasMainlandRule) {
    log(`- 「${MAINLAND_NAME}」(${base.id}) 已有規則 ${RULE_ATTRIBUTE} ne true，略過`);
  } else {
    const keep = (base.rules || [])
      .filter((r) => r.attribute !== RULE_ATTRIBUTE)
      .map((r) => ({ id: r.id, attribute: r.attribute, operator: r.operator, value: r.value }));
    const body = { rules: [...keep, { attribute: RULE_ATTRIBUTE, operator: "ne", value: "true" }] };
    actions.push({
      label: `更新「${MAINLAND_NAME}」(${base.id})：新增規則 ${RULE_ATTRIBUTE} ne true（保留既有 ${keep.length} 條規則與全部價格）`,
      run: () => api(`/admin/shipping-options/${base.id}`, { method: "POST", body }),
    });
  }

  // 2. 外島郵局宅配
  const islandRules = [
    ...(base.rules || [])
      .filter((r) => r.attribute !== RULE_ATTRIBUTE)
      .map((r) => ({ attribute: r.attribute, operator: r.operator, value: r.value })),
    { attribute: RULE_ATTRIBUTE, operator: "eq", value: "true" },
  ];
  if (!island) {
    const body = {
      name: ISLAND_NAME,
      price_type: base.price_type,
      provider_id: base.provider_id,
      service_zone_id: base.service_zone_id,
      shipping_profile_id: base.shipping_profile_id,
      type: { label: ISLAND_NAME, description: `${ISLAND_NAME} NT$${ISLAND_AMOUNT}`, code: base.type?.code || "standard" },
      prices: [{ currency_code: CURRENCY, amount: ISLAND_AMOUNT }],
      rules: islandRules,
      ...(base.data ? { data: base.data } : {}),
    };
    actions.push({
      label: `新增「${ISLAND_NAME}」：${ISLAND_AMOUNT} ${CURRENCY.toUpperCase()}（無免運價格）、服務區域 ${base.service_zone_id}、規則 ${islandRules.map((r) => `${r.attribute} ${r.operator} ${r.value}`).join("、")}`,
      run: () => api(`/admin/shipping-options`, { method: "POST", body }),
    });
  } else {
    log(`- 「${ISLAND_NAME}」已存在 (${island.id})，檢查金額與規則`);
    const prices = island.prices || [];
    const priceOk =
      prices.length === 1 &&
      prices[0].currency_code === CURRENCY &&
      Number(prices[0].amount) === ISLAND_AMOUNT &&
      (prices[0].rules_count ?? 0) === 0;
    const ruleOk = (island.rules || []).some(
      (r) => r.attribute === RULE_ATTRIBUTE && r.operator === "eq" && r.value === "true"
    );
    if (!priceOk) {
      const body = {
        prices: [
          ...prices.map((p) => ({ id: p.id, currency_code: p.currency_code, amount: ISLAND_AMOUNT })).slice(0, 1),
        ],
      };
      if (!body.prices.length) body.prices = [{ currency_code: CURRENCY, amount: ISLAND_AMOUNT }];
      // 多餘的價格（例如誤加的免運價）不會被這個呼叫移除，請人工處理
      actions.push({
        label: `修正「${ISLAND_NAME}」金額為 ${ISLAND_AMOUNT}${prices.length > 1 ? "（⚠ 目前有多筆價格，需人工刪除多餘的）" : ""}`,
        run: () => api(`/admin/shipping-options/${island.id}`, { method: "POST", body }),
      });
    }
    if (!ruleOk) {
      const keep = (island.rules || [])
        .filter((r) => r.attribute !== RULE_ATTRIBUTE)
        .map((r) => ({ id: r.id, attribute: r.attribute, operator: r.operator, value: r.value }));
      const body = { rules: [...keep, { attribute: RULE_ATTRIBUTE, operator: "eq", value: "true" }] };
      actions.push({
        label: `修正「${ISLAND_NAME}」規則：${RULE_ATTRIBUTE} eq true`,
        run: () => api(`/admin/shipping-options/${island.id}`, { method: "POST", body }),
      });
    }
    if (priceOk && ruleOk) log(`- 「${ISLAND_NAME}」金額與規則皆正確，略過`);
  }

  log("\n計畫：");
  if (!actions.length) log("  （無需變更）");
  actions.forEach((a, i) => log(`  ${i + 1}. ${a.label}`));

  if (!APPLY) {
    log("\n試跑結束，沒有寫入任何資料。要寫入請加 --apply。");
    return;
  }
  for (const a of actions) {
    await a.run();
    log(`✓ ${a.label}`);
  }
  log("\n完成。請用澎湖（880）與台北（100）地址的購物車各測一次（見 PR 說明）。");
}

main().catch((e) => {
  console.error("失敗：", e.message);
  process.exit(1);
});
