#!/usr/bin/env node
/**
 * migrate-members-from-wc.mjs
 *
 * 把正式站 WooCommerce 的會員（WordPress 角色 customer）搬到 Medusa，取代只搬
 * PMPro 資料、而且建出來的顧客無法重設密碼的舊腳本 migrate-members.js。
 * 預設只試跑；可以反覆執行（以 Email 對應，已搬過的不會重複建立）。
 *
 *   node migrate-members-from-wc.mjs                  # 試跑：只印出計畫，不寫入
 *   node migrate-members-from-wc.mjs --apply          # 真的寫入（不寄信）
 *   node migrate-members-from-wc.mjs --apply --send-reset   # 另外寄「設定新密碼」信
 *   node migrate-members-from-wc.mjs --limit=1        # 只處理前 N 位（測試用）
 *   node migrate-members-from-wc.mjs --skip-ids=54,55 # 不搬這些 WordPress 使用者 ID（例如機器人註冊）
 *   node migrate-members-from-wc.mjs --activity       # 列出每位會員的訂單數與最後活動日，方便判斷要不要搬
 *
 * 每位會員做的事：
 *   1. POST /admin/legacy-members（本專案後台路由）：建立 has_account=true 的顧客＋
 *      emailpass 登入身分（隨機密碼）並連起來，加入「一般會員」群組。舊密碼不搬
 *      （WordPress 與 Medusa 雜湊不同），會員用「忘記密碼」或 --send-reset 的信
 *      設定新密碼。已經在新站註冊過的會員不重建，只補連結與群組。
 *   2. metadata 記錄舊站資料：wc_user_id、wp_user_login、wp_registered_at、
 *      PMPro 等級／狀態／起訖日、migrated_from=woocommerce。
 *   3. 舊站有帳單／收件地址、而 Medusa 顧客還沒有地址時，新增地址
 *      （縣市統一成新站下拉選單的寫法，例如「台中」→「臺中市」）。
 *
 * 同 Email 的訪客紀錄（has_account=false，例如以前的訪客訂單）不動，訪客訂單之後
 * 由 Email 驗證流程歸戶（PRODUCTION_MIGRATION_GUIDE 9.3）。
 * 管理員、商店經理等非 customer 角色不搬。
 *
 * 來源讀取：透過 SSH 在主機上 docker exec 正式站 MariaDB，只執行 SELECT。
 * 寫入權限：Medusa Secret API Key，放在 MEDUSA_SECRET_KEY_FILE（預設
 * ~/.neverland-medusa-staging-key），以 HTTP Basic 送出。
 * 輸出的 Email 一律遮罩，避免個資留在終端機紀錄。
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const SEND_RESET = args.includes("--send-reset");
const LIMIT = Number(args.find((a) => a.startsWith("--limit="))?.slice(8) || 0);
const SKIP_IDS = new Set(
  (args.find((a) => a.startsWith("--skip-ids="))?.slice(11) || "").split(",").map((x) => x.trim()).filter(Boolean)
);
const SHOW_ACTIVITY = args.includes("--activity");
if (SEND_RESET && !APPLY) throw new Error("--send-reset 要搭配 --apply");

const MEDUSA_URL = (process.env.MEDUSA_URL || "https://medusa.neverland-shop.com").replace(/\/$/, "");
const KEY_FILE = process.env.MEDUSA_SECRET_KEY_FILE || `${homedir()}/.neverland-medusa-staging-key`;

const SSH_HOST = process.env.WC_SSH_HOST || "VPS";
const WP_CONTAINER = process.env.WC_WP_CONTAINER || "wordpress-vfmnu8vp5h2y4ziw2jo4c4yz";
const DB_CONTAINER = process.env.WC_DB_CONTAINER || "7ugemmxgqfdelimc4qoe7uk5";
const DB_NAME = process.env.WC_DB_NAME || "neverland_shop";
const DB_USER = process.env.WC_DB_USER || "neverland";
const PREFIX = process.env.WP_DB_PREFIX || "ee_";

const log = (...a) => console.log(...a);

/** a***@gmail.com：留第一個字與網域 */
const mask = (email) => {
  const [name, domain] = String(email).split("@");
  return `${name.slice(0, 1)}***@${domain ?? "?"}`;
};

// ---------------------------------------------------------------------------
// 新站縣市寫法（apps/storefront/src/lib/util/taiwan-address.ts 的下拉選單）
// ---------------------------------------------------------------------------
const here = dirname(fileURLToPath(import.meta.url));
const TAIWAN_ADDRESS_TS = resolve(here, "../../apps/storefront/src/lib/util/taiwan-address.ts");
const COUNTIES = existsSync(TAIWAN_ADDRESS_TS)
  ? [...readFileSync(TAIWAN_ADDRESS_TS, "utf8").matchAll(/^\s{2}([一-鿿]{2,4}[市縣]):/gm)].map((m) => m[1])
  : [];

/** 「台中」「台中市」「臺中」→「臺中市」；對不上就原樣保留 */
export function normalizeCounty(value) {
  const s = String(value || "").trim().replaceAll("台", "臺");
  if (!s) return "";
  if (COUNTIES.includes(s)) return s;
  const hit = COUNTIES.find((c) => c.startsWith(s));
  return hit || String(value).trim();
}

// ---------------------------------------------------------------------------
// WooCommerce（唯讀）
// ---------------------------------------------------------------------------
function wcQuery(sql) {
  const remote =
    `PW=$(docker exec ${WP_CONTAINER} printenv WORDPRESS_DB_PASSWORD) && ` +
    `docker exec -i -e MYSQL_PWD="$PW" ${DB_CONTAINER} mariadb -u${DB_USER} ${DB_NAME} ` +
    `-N -r --default-character-set=utf8mb4`;
  const r = spawnSync("ssh", ["-o", "ConnectTimeout=20", SSH_HOST, remote], {
    input: sql.replaceAll("ee_", PREFIX),
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`讀取 WooCommerce 失敗（exit ${r.status}）：${r.stderr.slice(0, 300)}`);
  return r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

const META_KEYS = [
  "first_name", "last_name",
  ...["first_name", "last_name", "phone", "country", "state", "city", "postcode", "address_1", "address_2"]
    .flatMap((k) => [`billing_${k}`, `shipping_${k}`]),
];

function loadMembers() {
  const rows = wcQuery(`
    SELECT JSON_OBJECT('id', u.ID, 'email', u.user_email, 'login', u.user_login,
      'registered', DATE_FORMAT(u.user_registered, '%Y-%m-%dT%H:%i:%sZ'),
      'caps', (SELECT meta_value FROM ee_usermeta WHERE user_id=u.ID AND meta_key='ee_capabilities' LIMIT 1),
      'meta', (SELECT COALESCE(JSON_OBJECTAGG(meta_key, meta_value), JSON_OBJECT()) FROM ee_usermeta
        WHERE user_id=u.ID AND meta_key IN (${META_KEYS.map((k) => `'${k}'`).join(",")})),
      'pmpro', (SELECT COALESCE(JSON_ARRAYAGG(JSON_OBJECT('level', l.name, 'status', mu.status,
          'start', mu.startdate, 'end', mu.enddate, 'id', mu.id)), JSON_ARRAY())
        FROM ee_pmpro_memberships_users mu LEFT JOIN ee_pmpro_membership_levels l ON l.id=mu.membership_id
        WHERE mu.user_id=u.ID),
      'orders', (SELECT COUNT(*) FROM ee_wc_orders o WHERE o.type='shop_order'
        AND (o.customer_id=u.ID OR LOWER(o.billing_email)=LOWER(u.user_email))),
      'paid_orders', (SELECT COUNT(*) FROM ee_wc_orders o WHERE o.type='shop_order'
        AND o.status IN ('wc-completed','wc-processing')
        AND (o.customer_id=u.ID OR LOWER(o.billing_email)=LOWER(u.user_email))),
      'last_active', (SELECT FROM_UNIXTIME(meta_value, '%Y-%m-%d') FROM ee_usermeta
        WHERE user_id=u.ID AND meta_key='wc_last_active' LIMIT 1))
    FROM ee_users u ORDER BY u.ID;`);
  return rows.map((r) => ({ ...r, isCustomer: /"customer"/.test(r.caps || "") }));
}

const nonEmpty = (v) => (v === null || v === undefined ? "" : String(v).trim());

/** 取目前有效（active 優先、再看最新）的 PMPro 會籍 */
function currentMembership(rows) {
  const list = [...(rows || [])].sort((a, b) => (b.id ?? 0) - (a.id ?? 0));
  return list.find((r) => r.status === "active") || list[0] || null;
}

function addressFrom(meta, kind) {
  const g = (k) => nonEmpty(meta[`${kind}_${k}`]);
  const address_1 = g("address_1");
  if (!address_1) return null;
  const country = (g("country") || "TW").toLowerCase();
  return {
    first_name: g("first_name") || null,
    last_name: g("last_name") || null,
    phone: g("phone") || null,
    address_1,
    address_2: g("address_2") || null,
    city: g("city") || null,
    province: country === "tw" ? normalizeCounty(g("state")) || null : g("state") || null,
    postal_code: g("postcode") || null,
    country_code: country,
  };
}

const sameAddress = (a, b) =>
  ["address_1", "address_2", "city", "province", "postal_code", "country_code"].every(
    (k) => nonEmpty(a?.[k]) === nonEmpty(b?.[k])
  );

function buildMember(row) {
  const meta = row.meta || {};
  const email = nonEmpty(row.email).toLowerCase();
  const membership = currentMembership(row.pmpro);
  const billing = addressFrom(meta, "billing");
  const shipping = addressFrom(meta, "shipping");
  const addresses = [];
  if (shipping) addresses.push({ ...shipping, is_default_shipping: true, is_default_billing: !billing || sameAddress(billing, shipping) });
  if (billing && !(shipping && sameAddress(billing, shipping))) {
    addresses.push({ ...billing, is_default_shipping: !shipping, is_default_billing: true });
  }
  return {
    wcId: row.id,
    email,
    activity: { registered: String(row.registered).slice(0, 10), orders: row.orders, paid: row.paid_orders, lastActive: row.last_active },
    first_name: nonEmpty(meta.first_name) || nonEmpty(meta.billing_first_name) || null,
    last_name: nonEmpty(meta.last_name) || nonEmpty(meta.billing_last_name) || null,
    phone: nonEmpty(meta.billing_phone) || nonEmpty(meta.shipping_phone) || null,
    metadata: {
      migrated_from: "woocommerce",
      wc_user_id: row.id,
      wp_user_login: row.login,
      wp_registered_at: row.registered,
      ...(membership && {
        pmpro_level: membership.level,
        pmpro_status: membership.status,
        pmpro_startdate: membership.start,
        pmpro_enddate: membership.end && !String(membership.end).startsWith("0000") ? membership.end : null,
      }),
    },
    addresses,
  };
}

// ---------------------------------------------------------------------------
// Medusa Admin API
// ---------------------------------------------------------------------------
let AUTH = null;
function loadKey() {
  if (!existsSync(KEY_FILE)) throw new Error(`找不到 Medusa Secret API Key 檔案：${KEY_FILE}`);
  const key = readFileSync(KEY_FILE, "utf8").trim();
  if (!key.startsWith("sk_")) throw new Error(`${KEY_FILE} 的內容不是 sk_ 開頭的 Secret API Key`);
  AUTH = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

async function api(method, path, body) {
  const res = await fetch(`${MEDUSA_URL}${path}`, {
    method,
    headers: { Authorization: AUTH, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 300) }; }
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 300)}`);
  return json;
}

async function listAll(path, key) {
  const out = [];
  for (let offset = 0; ; ) {
    const sep = path.includes("?") ? "&" : "?";
    const page = await api("GET", `${path}${sep}limit=100&offset=${offset}`);
    out.push(...page[key]);
    offset += page[key].length;
    if (offset >= page.count || page[key].length === 0) return out;
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------
loadKey();
log(`${APPLY ? "【寫入】" : "【試跑，不寫入】"} Medusa: ${MEDUSA_URL}${SEND_RESET ? "　＋寄設定新密碼信" : ""}`);
if (!COUNTIES.length) log("⚠️ 讀不到 taiwan-address.ts，縣市不會統一寫法");

log("\n讀取正式站 WordPress 會員（唯讀）…");
const rows = loadMembers();
const skipped = rows.filter((r) => !r.isCustomer);
let members = rows.filter((r) => r.isCustomer).map(buildMember);
log(`  ${rows.length} 個帳號：會員（customer）${members.length}、其他角色 ${skipped.length}（不搬）`);

const seen = new Map();
const invalid = [];
for (const m of members) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) invalid.push(m);
  else if (seen.has(m.email)) invalid.push({ ...m, duplicateOf: seen.get(m.email) });
  else seen.set(m.email, m.wcId);
}
members = members.filter((m) => !invalid.includes(m) && !invalid.some((i) => i.wcId === m.wcId));
for (const m of invalid) log(`  ⚠️ 略過 #${m.wcId} ${mask(m.email)}：${m.duplicateOf ? `Email 與 #${m.duplicateOf} 重複` : "Email 格式不對"}`);
const skippedById = members.filter((m) => SKIP_IDS.has(String(m.wcId)));
members = members.filter((m) => !SKIP_IDS.has(String(m.wcId)));
if (skippedById.length) log(`  依 --skip-ids 不搬 ${skippedById.length} 位：${skippedById.map((m) => `#${m.wcId}`).join(", ")}`);
if (LIMIT > 0) members = members.slice(0, LIMIT);

if (SHOW_ACTIVITY) {
  log("\n== 會員活動（訂單數／付款完成數／註冊日／最後活動日）");
  for (const m of members) {
    const a = m.activity;
    log(`  #${m.wcId} ${mask(m.email)}：訂單 ${a.orders}／付款 ${a.paid}　註冊 ${a.registered}　最後活動 ${a.lastActive ?? "-"}`);
  }
}

log("讀取 Medusa 顧客…");
const customers = await listAll("/admin/customers?fields=id,email,has_account,metadata,*addresses,*groups", "customers");
const registeredByEmail = new Map(
  customers.filter((c) => c.has_account).map((c) => [String(c.email).toLowerCase(), c])
);
const guestEmails = new Set(customers.filter((c) => !c.has_account).map((c) => String(c.email).toLowerCase()));
log(`  ${customers.length} 位顧客（有帳號 ${registeredByEmail.size}）`);

const plan = members.map((m) => {
  const existing = registeredByEmail.get(m.email);
  return {
    m,
    existing,
    action: !existing ? "create" : existing.metadata?.wc_user_id ? "migrated" : "link",
    addAddresses: m.addresses.length > 0 && !(existing?.addresses?.length > 0),
    needsMetadata: !existing || existing.metadata?.wc_user_id !== m.wcId,
    sendReset: SEND_RESET && !existing?.metadata?.password_setup_sent_at,
    hasGuestRecord: guestEmails.has(m.email),
  };
});

const count = (fn) => plan.filter(fn).length;
log(`\n== 計畫（${plan.length} 位會員）`);
log(`  新建會員帳號：${count((p) => p.action === "create")}`);
log(`  已在新站註冊、補連結與舊站資料：${count((p) => p.action === "link")}`);
log(`  之前已搬過：${count((p) => p.action === "migrated")}`);
log(`  新增地址：${count((p) => p.addAddresses)}`);
log(`  同 Email 另有訪客紀錄（保留不動）：${count((p) => p.hasGuestRecord)}`);
if (SEND_RESET) log(`  寄設定新密碼信：${count((p) => p.sendReset)}`);
for (const p of plan.filter((p) => p.action !== "migrated" || p.addAddresses)) {
  log(`  - #${p.m.wcId} ${mask(p.m.email)}：${p.action}${p.addAddresses ? `＋地址 ${p.m.addresses.length}` : ""}${p.m.metadata.pmpro_level ? `（${p.m.metadata.pmpro_level}／${p.m.metadata.pmpro_status}）` : ""}`);
}

if (!APPLY) {
  log("\n試跑結束，沒有寫入任何資料。確認無誤後加 --apply。");
  process.exit(0);
}

const result = { ok: 0, failed: [] };
const migratedAt = new Date().toISOString();
for (const p of plan) {
  const { m } = p;
  try {
    const res = await api("POST", "/admin/legacy-members", {
      email: m.email,
      first_name: m.first_name,
      last_name: m.last_name,
      phone: m.phone,
      metadata: { ...m.metadata, migrated_at: migratedAt },
      send_reset: p.sendReset,
    });
    const customerId = res.customer_id;

    // 已存在的會員：合併舊站資料到 metadata（不覆寫姓名電話）
    if (!res.created_customer && (p.needsMetadata || res.reset_sent)) {
      const { customer } = await api("GET", `/admin/customers/${customerId}?fields=id,metadata`);
      await api("POST", `/admin/customers/${customerId}`, {
        metadata: {
          ...(customer.metadata || {}),
          ...(p.needsMetadata ? { ...m.metadata, migrated_at: migratedAt } : {}),
          ...(res.reset_sent ? { password_setup_sent_at: new Date().toISOString() } : {}),
        },
      });
    } else if (res.reset_sent) {
      const { customer } = await api("GET", `/admin/customers/${customerId}?fields=id,metadata`);
      await api("POST", `/admin/customers/${customerId}`, {
        metadata: { ...(customer.metadata || {}), password_setup_sent_at: new Date().toISOString() },
      });
    }

    if (p.addAddresses) {
      for (const address of m.addresses) {
        await api("POST", `/admin/customers/${customerId}/addresses`, address);
      }
    }
    result.ok += 1;
    log(`  ✓ #${m.wcId} ${mask(m.email)} → ${customerId}${res.created_customer ? "（新建）" : ""}${res.reset_sent ? "（已寄信）" : ""}`);
  } catch (error) {
    result.failed.push({ wcId: m.wcId, email: mask(m.email), error: String(error.message || error) });
    log(`  ✗ #${m.wcId} ${mask(m.email)}：${error.message || error}`);
  }
}

log(`\n完成：成功 ${result.ok}、失敗 ${result.failed.length}`);
if (result.failed.length) process.exit(1);
