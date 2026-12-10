#!/usr/bin/env node
/**
 * sync-products-from-wc.mjs
 *
 * 把正式站 WooCommerce 的商品變動同步到 Medusa（staging → 之後升為正式站）。
 * 與 migrate-products.js 不同：那支只「建立沒搬過的商品」，這支是給切換前
 * 反覆執行的「差異同步」，而且預設只試跑。
 *
 *   node sync-products-from-wc.mjs                 # 試跑：只印出計畫，不寫入
 *   node sync-products-from-wc.mjs --apply         # 真的寫入
 *   node sync-products-from-wc.mjs --only=create,retire   # 只做部分動作
 *
 * 動作（--only 可選）：
 *   create  正式站上架、Medusa 沒有的商品 → 建立（圖片下載後經 /admin/uploads
 *           傳到 Medusa 的 S3/RustFS，不再熱連結 WordPress uploads）
 *   link    Medusa 裡手動建立（沒有 metadata.wc_post_id）、標題與規格都和正式站
 *           一致的商品 → 補上 wc_post_id 等對應資料
 *   rebuild 手動建立但規格與正式站不同、且列在 REBUILD_WC_IDS 的商品 → 刪除後
 *           照正式站重建
 *   retire  正式站已移到垃圾桶／草稿的商品 → Medusa 改成 draft（不刪除，可復原）
 *   content 標題、商品說明 HTML 與正式站不同 → 以正式站為準更新
 *   variants 已對應的商品：正式站有、Medusa 沒有的規格 → 新增（價格、庫存照正式站）；
 *           每個規格補上 metadata.wc_variation_id（Merchant Center／廣告追蹤用
 *           gla_<WooCommerce 編號> 對應正式站的商品紀錄）。Medusa 多出來的規格只警告不刪。
 *   stock   依正式站庫存設定 Medusa 庫存（切換當天停止接單後才跑 --apply）
 *
 * 規格比對不用 SKU：staging 的 SKU 已改成真實貨號（N2026xx），正式站沒有填
 * SKU，所以改用「正規化後的選項值集合」比對（例如 {海軍藍, S}）。
 *
 * 來源讀取：透過 SSH 在主機上 docker exec 正式站 MariaDB，只執行 SELECT。
 * 密碼在遠端由 WordPress 容器的環境變數取得，不會出現在本機輸出。
 *
 * 寫入權限：Medusa Secret API Key，放在 MEDUSA_SECRET_KEY_FILE（預設
 * ~/.neverland-medusa-staging-key），以 HTTP Basic 送出。
 */

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const onlyArg = args.find((a) => a.startsWith("--only="));
const ALL_ACTIONS = ["create", "link", "rebuild", "retire", "content", "variants", "stock"];
// stock 只在明確指定時才跑：切換前正式站還在接單，庫存同步過去馬上就會過時。
const ACTIONS = new Set(
  onlyArg ? onlyArg.slice(7).split(",") : ALL_ACTIONS.filter((a) => a !== "stock")
);
for (const a of ACTIONS) if (!ALL_ACTIONS.includes(a)) throw new Error(`未知動作：${a}`);

const MEDUSA_URL = (process.env.MEDUSA_URL || "https://medusa.neverland-shop.com").replace(/\/$/, "");
const KEY_FILE = process.env.MEDUSA_SECRET_KEY_FILE || `${homedir()}/.neverland-medusa-staging-key`;
const CURRENCY = process.env.MEDUSA_CURRENCY || "twd";
const LOCATION_NAME = process.env.MEDUSA_STOCK_LOCATION || "Taiwan Warehouse";

const SSH_HOST = process.env.WC_SSH_HOST || "VPS";
const WP_CONTAINER = process.env.WC_WP_CONTAINER || "wordpress-vfmnu8vp5h2y4ziw2jo4c4yz";
const DB_CONTAINER = process.env.WC_DB_CONTAINER || "7ugemmxgqfdelimc4qoe7uk5";
const DB_NAME = process.env.WC_DB_NAME || "neverland_shop";
const DB_USER = process.env.WC_DB_USER || "neverland";
const PREFIX = process.env.WP_DB_PREFIX || "ee_";
const MEDIA_BASE = (process.env.WC_MEDIA_BASE || "https://neverland-shop.com/wp-content/uploads").replace(/\/$/, "");

// 2026-12-09 使用者決定：staging 9 月刪掉的售完舊品維持刪除，不要因為正式站
// 還掛著（售完）就重建。
const EXCLUDE_WC_IDS = new Set(
  (process.env.EXCLUDE_WC_IDS || "117,971,1111,1837,1843,2257").split(",").filter(Boolean)
);
// 2026-12-09 使用者決定：Knight LS TEE 的 staging 版本是白色測試資料，照正式站重建。
const REBUILD_WC_IDS = new Set((process.env.REBUILD_WC_IDS || "2801").split(",").filter(Boolean));

const log = (...a) => console.log(...a);
const plan = { create: [], link: [], rebuild: [], retire: [], content: [], variants: [], stock: [], warn: [] };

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
    maxBuffer: 100 * 1024 * 1024,
  });
  if (r.status !== 0) throw new Error(`讀取 WooCommerce 失敗（exit ${r.status}）：${r.stderr.slice(0, 300)}`);
  return r.stdout.split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

const meta = (k, id = "p.ID") =>
  `(SELECT meta_value FROM ee_postmeta WHERE post_id=${id} AND meta_key='${k}' LIMIT 1)`;

function loadWooCommerce() {
  const products = wcQuery(`
    SELECT JSON_OBJECT('id', p.ID, 'status', p.post_status, 'title', p.post_title, 'slug', p.post_name,
      'content', p.post_content, 'excerpt', p.post_excerpt, 'menu_order', p.menu_order,
      'price', ${meta("_price")}, 'regular', ${meta("_regular_price")}, 'sale', ${meta("_sale_price")},
      'manage_stock', ${meta("_manage_stock")}, 'stock', ${meta("_stock")}, 'stock_status', ${meta("_stock_status")},
      'thumb', ${meta("_thumbnail_id")}, 'gallery', ${meta("_product_image_gallery")},
      'categories', (SELECT COALESCE(JSON_ARRAYAGG(t.name), JSON_ARRAY()) FROM ee_term_relationships tr
        JOIN ee_term_taxonomy tt ON tt.term_taxonomy_id=tr.term_taxonomy_id JOIN ee_terms t ON t.term_id=tt.term_id
        WHERE tr.object_id=p.ID AND tt.taxonomy='product_cat'))
    FROM ee_posts p WHERE p.post_type='product' AND p.post_status IN ('publish','draft','pending','private','trash')
    ORDER BY p.ID;`);
  const variations = wcQuery(`
    SELECT JSON_OBJECT('id', p.ID, 'parent', p.post_parent, 'order', p.menu_order,
      'price', ${meta("_price")}, 'regular', ${meta("_regular_price")}, 'sale', ${meta("_sale_price")},
      'manage_stock', ${meta("_manage_stock")}, 'stock', ${meta("_stock")}, 'stock_status', ${meta("_stock_status")},
      'attrs', (SELECT COALESCE(JSON_OBJECTAGG(meta_key, meta_value), JSON_OBJECT()) FROM ee_postmeta
        WHERE post_id=p.ID AND meta_key LIKE 'attribute\\_%'))
    FROM ee_posts p WHERE p.post_type='product_variation' AND p.post_status='publish' ORDER BY p.post_parent, p.menu_order, p.ID;`);
  const files = wcQuery(`
    SELECT JSON_OBJECT('id', post_id, 'file', meta_value) FROM ee_postmeta WHERE meta_key='_wp_attached_file';`);
  const paTerms = wcQuery(`
    SELECT JSON_OBJECT('tax', tt.taxonomy, 'slug', t.slug, 'name', t.name) FROM ee_terms t
    JOIN ee_term_taxonomy tt ON tt.term_id=t.term_id WHERE tt.taxonomy LIKE 'pa\\_%';`);
  const attrLabels = wcQuery(`
    SELECT JSON_OBJECT('name', attribute_name, 'label', attribute_label) FROM ee_woocommerce_attribute_taxonomies;`);

  const fileById = new Map(files.map((f) => [String(f.id), f.file]));
  const termName = {};
  for (const t of paTerms) (termName[t.tax] ??= {})[t.slug] = t.name;
  const labelOf = Object.fromEntries(attrLabels.map((a) => [`pa_${a.name}`, a.label]));
  const varsByParent = new Map();
  for (const v of variations) {
    if (!varsByParent.has(v.parent)) varsByParent.set(v.parent, []);
    varsByParent.get(v.parent).push(v);
  }
  const built = products.map((p) => buildWcProduct(p, varsByParent.get(p.id) || [], fileById, termName, labelOf));
  // 正式站分類頁「預設排序」＝ menu_order 再依標題；前台用 metadata.wc_menu_order 照這個順序排
  const ranked = built.filter((p) => p.status === "publish")
    .sort((a, b) => a.menuOrder - b.menuOrder || a.title.localeCompare(b.title));
  ranked.forEach((p, i) => { p.menuRank = i; });
  return built;
}

const SIZE_RE = /^(XXS|XS|S|M|L|XL|XXL|XXXL|\dXL|F)$/i;
// 只把尺寸統一成半形大寫（Ｍ、m → M）；其他選項值是客人看得到的文字
// （例如「黑套裝（上下身不同尺寸請留下備註）」），保留正式站原樣不做 NFKC。
function normValue(v) {
  const s = String(v).trim().replace(/\s*[*＊]+\s*$/, "").trim();
  const k = s.normalize("NFKC");
  return SIZE_RE.test(k) ? k.toUpperCase() : s;
}
// 比對用：大小寫與全形半形都不分
const matchKey = (values) =>
  [...values].map((v) => normValue(v).normalize("NFKC").toUpperCase()).sort().join("|");

function price(...c) {
  for (const x of c) if (x !== null && x !== undefined && String(x).trim() !== "" && !isNaN(Number(x))) return Number(x);
  return null;
}

function buildWcProduct(p, vars, fileById, termName, labelOf) {
  const imageIds = [...new Set([p.thumb, ...String(p.gallery || "").split(",")].filter(Boolean).map(String))];
  const images = imageIds.map((id) => fileById.get(id)).filter(Boolean).map((f) => `${MEDIA_BASE}/${f}`);
  const productPrice = price(p.price, p.sale, p.regular);
  const variants = [];
  const optionOrder = [];
  const optionValues = new Map();
  for (const v of vars) {
    const values = {};
    for (const [k, raw] of Object.entries(v.attrs || {})) {
      if (raw === null || String(raw).trim() === "") continue;
      const key = k.replace(/^attribute_/, "");
      let label;
      let value;
      if (key.startsWith("pa_")) {
        label = labelOf[key] || key;
        value = normValue(termName[key]?.[raw] ?? raw);
      } else {
        try { label = decodeURIComponent(key); } catch { label = key; }
        value = normValue(raw);
      }
      values[label] = value;
      if (!optionValues.has(label)) { optionValues.set(label, new Set()); optionOrder.push(label); }
      optionValues.get(label).add(value);
    }
    variants.push({
      wcId: v.id,
      values,
      price: price(v.price, v.sale, v.regular) ?? productPrice,
      manageStock: v.manage_stock === "yes",
      stock: v.stock === null ? null : Number(v.stock),
      stockStatus: v.stock_status,
    });
  }
  // 尺寸放第一個選項，與正式站前台的顯示順序一致
  optionOrder.sort((a, b) => (/尺寸|size/i.test(b) ? 1 : 0) - (/尺寸|size/i.test(a) ? 1 : 0));
  if (variants.length === 0) {
    variants.push({
      wcId: p.id, values: {}, price: productPrice,
      manageStock: p.manage_stock === "yes",
      stock: p.stock === null ? null : Number(p.stock),
      stockStatus: p.stock_status,
    });
  }
  let slug = p.slug;
  try { slug = decodeURIComponent(p.slug); } catch {}
  return {
    id: String(p.id), status: p.status, title: p.title.trim(), slug,
    html: p.content || p.excerpt || "", categories: p.categories || [], images,
    excerpt: (p.excerpt || "").trim(), menuOrder: Number(p.menu_order) || 0, menuRank: null,
    options: optionOrder.map((l) => ({ title: l, values: [...optionValues.get(l)] })),
    variants,
  };
}

// ---------------------------------------------------------------------------
// Medusa Admin API
// ---------------------------------------------------------------------------
let AUTH = null;
function loadKey() {
  if (!existsSync(KEY_FILE)) {
    throw new Error(`找不到 Medusa Secret API Key 檔案：${KEY_FILE}\n請在 Medusa 後台 Settings → Secret API Keys 建立一把，存進這個檔案（chmod 600）。`);
  }
  const key = readFileSync(KEY_FILE, "utf8").trim();
  if (!key.startsWith("sk_")) throw new Error(`${KEY_FILE} 的內容不是 sk_ 開頭的 Secret API Key`);
  AUTH = `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

async function api(method, path, body, { raw = false } = {}) {
  const res = await fetch(`${MEDUSA_URL}${path}`, {
    method,
    headers: { Authorization: AUTH, ...(raw ? {} : { "Content-Type": "application/json" }) },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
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
    if (offset >= page.count || page[key].length === 0) return out;
  }
}

const variantKey = (mv) => matchKey((mv.options || []).map((o) => o.value));
const wcVariantKey = (v) => matchKey(Object.values(v.values));

// ---------------------------------------------------------------------------
// 規劃
// ---------------------------------------------------------------------------
function htmlToText(html) {
  return (html || "")
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|h[1-6]|li)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\n{3,}/g, "\n\n").trim();
}
const squash = (s) => (s || "").replace(/\s+/g, " ").trim();
const normTitle = (s) => squash(s).normalize("NFKC").toUpperCase();

function makePlan(wc, medusa) {
  const byWcId = new Map();
  const manual = [];
  for (const m of medusa) {
    if (m.metadata?.wc_post_id) byWcId.set(String(m.metadata.wc_post_id), m);
    else manual.push(m);
  }
  for (const p of wc) {
    const m = byWcId.get(p.id);
    if (p.status !== "publish") {
      if (m && m.status === "published") plan.retire.push({ p, m });
      continue;
    }
    if (EXCLUDE_WC_IDS.has(p.id)) continue;
    if (!m) {
      const twin = manual.find((x) => normTitle(x.title) === normTitle(p.title));
      if (twin) {
        const same =
          matchKey(twin.variants.map(variantKey)) === matchKey(p.variants.map(wcVariantKey));
        if (same) plan.link.push({ p, m: twin });
        else if (REBUILD_WC_IDS.has(p.id)) plan.rebuild.push({ p, m: twin });
        else plan.warn.push(`「${p.title}」在 Medusa 有手動建立的同名商品但規格不同，未列入 REBUILD_WC_IDS，略過`);
      } else {
        plan.create.push({ p });
      }
      continue;
    }
    // 已對應的商品：內容與庫存
    const changes = {};
    if (squash(m.title) !== squash(p.title)) changes.title = p.title;
    if (squash(m.metadata?.description_html) !== squash(previewHtml(p.html))) changes.html = p.html;
    // 前台要把正式站舊網址 /product/<wp_slug>/ 轉到新商品頁，靠這個欄位對應
    if ((m.metadata?.wp_slug || "") !== p.slug) changes.slug = p.slug;
    // 商品頁標題下的短說明、分類頁預設排序
    // 比對純文字：之前從 Store API 寫進去的是包了 <p> 的 HTML，資料庫原文沒有
    if (squash(htmlToText(m.metadata?.short_description_html || "")) !== squash(htmlToText(p.excerpt))) changes.excerpt = p.excerpt;
    if (p.menuRank !== null && m.metadata?.wc_menu_order !== p.menuRank) changes.menuRank = p.menuRank;
    if (Object.keys(changes).length) plan.content.push({ p, m, changes });
    planVariants(p, m);
    planStock(p, m);
  }
  for (const { p, m } of plan.link) {
    planVariants(p, m);
    planStock(p, m);
  }
}

// 正式站規格 v 在 Medusa 商品 m 裡對應的規格。先認 WooCommerce 編號（metadata 或
// 搬家時的 SKU WC-<id>），因為正式站有選項值正規化後重複的規格（例如《Shao》牛仔褲
// 的 M 與 M*）；再用選項值比對；只有一個規格的商品直接對應。
function matchVariant(p, m, v) {
  const id = String(v.wcId);
  const byId = m.variants.find((mv) => String(mv.metadata?.wc_variation_id ?? "") === id || mv.sku === `WC-${id}`);
  if (byId) return byId;
  const claimed = new Set(
    p.variants.filter((o) => o !== v).flatMap((o) =>
      m.variants.filter((mv) => String(mv.metadata?.wc_variation_id ?? "") === String(o.wcId) || mv.sku === `WC-${o.wcId}`).map((mv) => mv.id))
  );
  const key = wcVariantKey(v);
  return (
    m.variants.find((mv) => !claimed.has(mv.id) && variantKey(mv) === key) ||
    (p.variants.length === 1 && m.variants.length === 1 ? m.variants[0] : null)
  );
}

// WooCommerce 選項名稱 → Medusa 商品選項（名稱比對；兩邊都只有一個選項時直接對應）
function medusaOptionFor(m, label) {
  const opts = m.options || [];
  const norm = (t) => squash(t).normalize("NFKC").toUpperCase();
  return opts.find((o) => norm(o.title) === norm(label)) || (opts.length === 1 ? opts[0] : null);
}

// 新規格名稱的選項順序跟同商品既有規格一樣（例如「白色 / L」是顏色在前）
function titleOrder(m) {
  const sample = m.variants.find((mv) => (mv.options || []).length > 1) || m.variants[0];
  const byValue = new Map((sample?.options || []).map((o) => [o.value, o.option_id]));
  const ids = (sample?.title || "").split(" / ").map((part) => byValue.get(part));
  const all = (m.options || []).map((o) => o.id);
  return ids.length === all.length && ids.every(Boolean) ? ids : all;
}

function planVariants(p, m) {
  const matched = new Set();
  for (const v of p.variants) {
    const mv = matchVariant(p, m, v);
    if (mv) {
      matched.add(mv.id);
      const changes = {};
      if (String(mv.metadata?.wc_variation_id ?? "") !== String(v.wcId)) changes.wcId = v.wcId;
      // 多規格商品的規格名稱完全沒提到自己的選項值（例如 Lava Ring 尺寸 9 叫「私訊客製尺寸」）
      // → 照選項值改名，購物車和訂單才看得出是哪個尺寸
      const values = (mv.options || []).map((o) => o.value);
      if (p.variants.length > 1 && values.length && !values.some((x) => mv.title.includes(x))) {
        const order = titleOrder(m);
        changes.title = order.map((id) => mv.options.find((o) => o.option_id === id)?.value).filter(Boolean).join(" / ");
      }
      if (Object.keys(changes).length) plan.variants.push({ kind: "update", p, m, mv, v, changes });
      continue;
    }
    // Medusa 沒有這個規格 → 新增
    const options = {};
    const missingValues = [];
    let unmapped = null;
    for (const [label, value] of Object.entries(v.values)) {
      const opt = medusaOptionFor(m, label);
      if (!opt) { unmapped = label; break; }
      const existing = (opt.values || []).find((x) => matchKey([x.value]) === matchKey([value]));
      options[opt.title] = existing ? existing.value : value;
      if (!existing) missingValues.push({ opt, value });
    }
    if (unmapped || Object.keys(options).length !== (m.options || []).length) {
      plan.warn.push(`規格：「${p.title}」的 ${JSON.stringify(v.values)} 選項對不上 Medusa 的選項（${(m.options || []).map((o) => o.title).join("、")}），略過`);
      continue;
    }
    const order = titleOrder(m);
    const byId = new Map((m.options || []).map((o) => [o.id, o.title]));
    const title = order.map((id) => options[byId.get(id)]).join(" / ");
    plan.variants.push({ kind: "add", p, m, v, options, missingValues, title });
  }
  for (const mv of m.variants) {
    if (!matched.has(mv.id)) plan.warn.push(`規格：「${m.title}」的 Medusa 規格「${mv.title}」在正式站沒有對應（不會刪除）`);
  }
}

// 新規格的 SKU：沿用同商品既有 SKU 的前綴（N202633-L → N202633），加上選項值
function newVariantSku(m, title, wcId, taken) {
  const sib = m.variants.find((mv) => mv.sku);
  let base = sib?.sku || "";
  for (const o of sib?.options || []) base = base.replace(new RegExp(`-${o.value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=-|$)`), "");
  let sku = base ? `${base}-${title.split(" / ").join("-")}` : `WC-${wcId}`;
  if (taken.has(sku)) sku = `${sku}-${wcId}`;
  taken.add(sku);
  return sku;
}

function targetQty(v) {
  if (v.manageStock) return Math.max(0, v.stock ?? 0);
  if (v.stockStatus === "outofstock") return 0;
  return null; // WooCommerce 也沒在管數量 → 不限量
}

function planStock(p, m) {
  for (const v of p.variants) {
    const mv = matchVariant(p, m, v);
    if (!mv) {
      plan.warn.push(`庫存：「${p.title}」的規格 ${JSON.stringify(v.values)} 在 Medusa 找不到對應`);
      continue;
    }
    const want = targetQty(v);
    const item = mv.inventory_items?.[0]?.inventory;
    const level = item?.location_levels?.find((l) => l.location_id === LOCATION_ID);
    const have = mv.manage_inventory ? (level?.stocked_quantity ?? null) : null;
    if (want === have && (want === null) === !mv.manage_inventory) continue;
    plan.stock.push({ p, m, mv, v, want, have, item, level });
  }
}

// ---------------------------------------------------------------------------
// 執行
// ---------------------------------------------------------------------------
let LOCATION_ID = null;
let SALES_CHANNEL_ID = null;
let SHIPPING_PROFILE_ID = null;
const categoryIdByName = new Map();

// ---------------------------------------------------------------------------
// 媒體搬家：正式站要拿掉 WordPress，所以商品圖與「說明裡的圖」都不能再指向
// wp-content/uploads。每個檔案只上傳一次，對照表存在 data/wc-media-map.json
// （key = uploads 底下的相對路徑），重跑時沿用，不會重複上傳。
// ---------------------------------------------------------------------------
const MEDIA_MAP_FILE = process.env.MEDIA_MAP_FILE || fileURLToPath(new URL("./data/wc-media-map.json", import.meta.url));
const mediaMap = existsSync(MEDIA_MAP_FILE) ? JSON.parse(readFileSync(MEDIA_MAP_FILE, "utf8")) : {};
const WP_UPLOAD_RE =
  /https?:\/\/(?:www\.)?(?:neverland-shop\.com|staging\.neverland-shop\.com|neverland-move-[a-z0-9-]+\.zeabur\.app)\/wp-content\/uploads\/([^"'\s)<>]+)/g;

const uploadsPath = (url) => {
  WP_UPLOAD_RE.lastIndex = 0;
  const m = WP_UPLOAD_RE.exec(url);
  return m ? decodeURIComponent(m[1]) : null;
};

async function rehostUrl(url) {
  const rel = uploadsPath(url);
  if (rel && mediaMap[rel]) return mediaMap[rel];
  const src = rel ? `${MEDIA_BASE}/${rel.split("/").map(encodeURIComponent).join("/")}` : url;
  const res = await fetch(src);
  if (!res.ok) throw new Error(`下載圖片失敗 ${res.status}: ${src}`);
  const fd = new FormData();
  fd.append("files", await res.blob(), basename(rel || new URL(url).pathname));
  const { files } = await api("POST", "/admin/uploads", fd, { raw: true });
  if (rel) {
    mediaMap[rel] = files[0].url;
    writeFileSync(MEDIA_MAP_FILE, JSON.stringify(mediaMap, null, 1));
  }
  return files[0].url;
}

async function uploadImages(urls) {
  const out = [];
  for (const url of urls) out.push(await rehostUrl(url));
  return out;
}

// srcset/sizes 列的是 WordPress 自動產生的各種縮圖尺寸，搬家後全部失效，直接拿掉
const stripSrcset = (html) => (html || "").replace(/\s(?:srcset|sizes)="[^"]*"/g, "");
const htmlUploadPaths = (html) => [...new Set([...stripSrcset(html).matchAll(WP_UPLOAD_RE)].map((m) => decodeURIComponent(m[1])))];

// 試跑用：只套用已經上傳過的對照，不上傳
function previewHtml(html) {
  return stripSrcset(html).replace(WP_UPLOAD_RE, (u, rel) => mediaMap[decodeURIComponent(rel)] || u);
}

async function rehostHtml(html) {
  for (const rel of htmlUploadPaths(html)) if (!mediaMap[rel]) await rehostUrl(`${MEDIA_BASE}/${rel}`);
  return previewHtml(html);
}

async function ensureCategory(name) {
  if (categoryIdByName.has(name)) return categoryIdByName.get(name);
  const { product_category } = await api("POST", "/admin/product-categories", { name, is_active: true });
  categoryIdByName.set(name, product_category.id);
  log(`    建立分類「${name}」`);
  return product_category.id;
}

async function createFromWc(p) {
  const urls = await uploadImages(p.images);
  const categories = [];
  for (const c of p.categories) categories.push({ id: await ensureCategory(c) });
  const options = p.options.length ? p.options : [{ title: "Default option", values: ["Default variant"] }];
  const variants = p.variants.map((v) => {
    const opts = p.options.length ? v.values : { "Default option": "Default variant" };
    // 規格名稱照選項順序（尺寸在前），不依 WooCommerce meta 的隨機順序
    const titleParts = p.options.length ? p.options.map((o) => opts[o.title]).filter(Boolean) : [];
    return {
      title: titleParts.join(" / ") || p.title,
      sku: `WC-${v.wcId}`,
      options: opts,
      prices: [{ currency_code: CURRENCY, amount: v.price ?? 0 }],
      manage_inventory: targetQty(v) !== null,
      metadata: { wc_variation_id: v.wcId },
    };
  });
  const { product } = await api("POST", "/admin/products", {
    title: p.title,
    description: htmlToText(p.html) || null,
    status: "published",
    shipping_profile_id: SHIPPING_PROFILE_ID,
    sales_channels: [{ id: SALES_CHANNEL_ID }],
    categories,
    thumbnail: urls[0],
    images: urls.map((url) => ({ url })),
    metadata: {
      wc_post_id: Number(p.id), wp_slug: p.slug, source: "woocommerce-sync", description_html: await rehostHtml(p.html),
      short_description_html: p.excerpt, ...(p.menuRank !== null ? { wc_menu_order: p.menuRank } : {}),
    },
    options,
    variants,
  });
  return product;
}

async function applyStock(s) {
  const { m, mv, want, item, level } = s;
  if (want === null) {
    if (mv.manage_inventory) await api("POST", `/admin/products/${m.id}/variants/${mv.id}`, { manage_inventory: false });
    return;
  }
  if (!mv.manage_inventory) await api("POST", `/admin/products/${m.id}/variants/${mv.id}`, { manage_inventory: true });
  let itemId = item?.id;
  if (!itemId) {
    const fresh = await api("GET", `/admin/products/${m.id}/variants/${mv.id}?fields=*inventory_items`);
    itemId = fresh.variant.inventory_items?.[0]?.inventory_item_id;
  }
  if (!itemId) {
    const { inventory_item } = await api("POST", "/admin/inventory-items", { sku: mv.sku || `WC-${s.v.wcId}` });
    itemId = inventory_item.id;
    await api("POST", `/admin/products/${m.id}/variants/${mv.id}/inventory-items`, {
      inventory_item_id: itemId, required_quantity: 1,
    });
  }
  if (level) {
    await api("POST", `/admin/inventory-items/${itemId}/location-levels/${LOCATION_ID}`, { stocked_quantity: want });
  } else {
    await api("POST", `/admin/inventory-items/${itemId}/location-levels`, { location_id: LOCATION_ID, stocked_quantity: want });
  }
}

const PRODUCT_FIELDS =
  "id,title,handle,status,metadata,*options,*options.values,*variants,*variants.options,*variants.inventory_items," +
  "*variants.inventory_items.inventory,*variants.inventory_items.inventory.location_levels";

async function fetchMedusaProduct(id) {
  return (await api("GET", `/admin/products/${id}?fields=${PRODUCT_FIELDS}`)).product;
}

async function main() {
  loadKey();
  log(`${APPLY ? "【寫入模式】" : "【試跑，不寫入】"} Medusa: ${MEDUSA_URL}　動作: ${[...ACTIONS].join(", ")}\n`);

  log("讀取正式站 WooCommerce（唯讀）…");
  const wc = loadWooCommerce();
  log(`  ${wc.filter((p) => p.status === "publish").length} 件上架商品（含其他狀態共 ${wc.length} 件）`);

  log("讀取 Medusa…");
  const medusa = await listAll(`/admin/products?fields=${PRODUCT_FIELDS}`, "products");
  const locations = await listAll("/admin/stock-locations?fields=id,name", "stock_locations");
  LOCATION_ID = locations.find((l) => l.name === LOCATION_NAME)?.id;
  if (!LOCATION_ID) throw new Error(`找不到庫存地點「${LOCATION_NAME}」`);
  const channels = await listAll("/admin/sales-channels?fields=id,name", "sales_channels");
  SALES_CHANNEL_ID = (channels.find((c) => c.name === "Default Sales Channel") || channels[0]).id;
  const profiles = await listAll("/admin/shipping-profiles?fields=id,name,type", "shipping_profiles");
  SHIPPING_PROFILE_ID = (profiles.find((p) => p.type === "default") || profiles[0]).id;
  for (const c of await listAll("/admin/product-categories?fields=id,name", "product_categories")) {
    categoryIdByName.set(c.name, c.id);
  }
  log(`  ${medusa.length} 件商品；庫存地點 ${LOCATION_NAME}；通路 ${channels.length} 個\n`);

  makePlan(wc, medusa);

  const show = (action, items, fmt) => {
    if (!ACTIONS.has(action)) return;
    log(`== ${action}（${items.length}）`);
    for (const it of items) log(`  - ${fmt(it)}`);
  };
  show("create", plan.create, ({ p }) => {
    const missing = p.categories.filter((c) => !categoryIdByName.has(c));
    return `[${p.id}] ${p.title}｜${p.variants.length} 個規格｜${p.images.length} 張圖｜分類 ${p.categories.join("/")}` +
      (missing.length ? `（會新建分類：${missing.join("、")}）` : "");
  });
  show("link", plan.link, ({ p, m }) => `[${p.id}] ${p.title} → ${m.handle}`);
  show("rebuild", plan.rebuild, ({ p, m }) =>
    `[${p.id}] ${p.title}：刪除 ${m.handle}（${m.variants.map((v) => v.title).join("、")}）後照正式站重建 ${p.variants.length} 個規格`);
  show("retire", plan.retire, ({ p, m }) => `[${p.id}] ${p.title}（正式站 ${p.status}）→ ${m.handle} 改成 draft`);
  show("content", plan.content, ({ p, changes }) =>
    `[${p.id}] ${p.title}：${[changes.title !== undefined && "標題", changes.html !== undefined && "說明", changes.slug !== undefined && "舊網址代稱", changes.excerpt !== undefined && "短說明", changes.menuRank !== undefined && "排序"].filter(Boolean).join("＋")}`);
  show("variants", plan.variants, (it) =>
    it.kind === "add"
      ? `[${it.p.id}] ${it.p.title}：新增規格「${it.title}」NT$${it.v.price}，庫存 ${targetQty(it.v) ?? "不限量"}（wc ${it.v.wcId}）` +
        (it.missingValues.length ? `，補選項值 ${it.missingValues.map((x) => `${x.opt.title}=${x.value}`).join("、")}` : "")
      : `[${it.p.id}] ${it.p.title} / ${it.mv.title}：` +
        [it.changes.wcId !== undefined && `wc_variation_id=${it.changes.wcId}`, it.changes.title !== undefined && `改名「${it.changes.title}」`].filter(Boolean).join("、"));
  show("stock", plan.stock, ({ p, mv, want, have }) =>
    `${p.title} / ${mv.title}：${have ?? "不限量"} → ${want ?? "不限量"}`);
  {
    const need = new Set();
    const add = (rel) => rel && !mediaMap[rel] && need.add(rel);
    if (ACTIONS.has("create")) for (const { p } of plan.create) { p.images.forEach((u) => add(uploadsPath(u))); htmlUploadPaths(p.html).forEach(add); }
    if (ACTIONS.has("rebuild")) for (const { p } of plan.rebuild) { p.images.forEach((u) => add(uploadsPath(u))); htmlUploadPaths(p.html).forEach(add); }
    if (ACTIONS.has("link")) for (const { p } of plan.link) htmlUploadPaths(p.html).forEach(add);
    if (ACTIONS.has("content")) for (const { changes } of plan.content) if (changes.html !== undefined) htmlUploadPaths(changes.html).forEach(add);
    log(`== 媒體：要從 WordPress 搬到 Medusa 儲存的新檔案 ${need.size} 個（已搬過 ${Object.keys(mediaMap).length} 個）`);
  }
  if (plan.warn.length) {
    log(`== 警告（${plan.warn.length}）`);
    for (const w of plan.warn) log(`  ! ${w}`);
  }

  if (!APPLY) {
    log("\n試跑結束，沒有寫入任何資料。確認無誤後加 --apply。");
    return;
  }

  const failed = [];
  const run = async (label, fn) => {
    try { await fn(); log(`  ✓ ${label}`); } catch (e) { failed.push(label); log(`  ✗ ${label}：${e.message}`); }
  };
  log("\n開始寫入…");
  const created = [];
  if (ACTIONS.has("retire"))
    for (const { p, m } of plan.retire) await run(`retire ${p.title}`, () => api("POST", `/admin/products/${m.id}`, { status: "draft" }));
  if (ACTIONS.has("rebuild"))
    for (const { p, m } of plan.rebuild)
      await run(`rebuild ${p.title}`, async () => {
        await api("DELETE", `/admin/products/${m.id}`);
        created.push({ p, product: await createFromWc(p) });
      });
  if (ACTIONS.has("create"))
    for (const { p } of plan.create) await run(`create ${p.title}`, async () => created.push({ p, product: await createFromWc(p) }));
  if (ACTIONS.has("link"))
    for (const { p, m } of plan.link)
      await run(`link ${p.title}`, async () =>
        api("POST", `/admin/products/${m.id}`, {
          metadata: { ...(m.metadata || {}), wc_post_id: Number(p.id), wp_slug: p.slug, source: "woocommerce-sync", description_html: await rehostHtml(p.html) },
        }));
  if (ACTIONS.has("content"))
    for (const { p, m, changes } of plan.content)
      await run(`content ${p.title}`, async () =>
        api("POST", `/admin/products/${m.id}`, {
          ...(changes.title !== undefined ? { title: changes.title } : {}),
          ...(changes.html !== undefined ? { description: htmlToText(changes.html) || null } : {}),
          metadata: {
            ...(m.metadata || {}),
            ...(changes.html !== undefined ? { description_html: await rehostHtml(changes.html) } : {}),
            ...(changes.slug !== undefined ? { wp_slug: changes.slug } : {}),
            ...(changes.excerpt !== undefined ? { short_description_html: changes.excerpt } : {}),
            ...(changes.menuRank !== undefined ? { wc_menu_order: changes.menuRank } : {}),
          },
        }));
  if (ACTIONS.has("variants")) {
    const taken = new Set(medusa.flatMap((x) => x.variants.map((mv) => mv.sku)).filter(Boolean));
    const grown = new Map();
    for (const it of plan.variants.filter((x) => x.kind === "update"))
      await run(`variant ${it.p.title} / ${it.mv.title}`, () =>
        api("POST", `/admin/products/${it.m.id}/variants/${it.mv.id}`, {
          ...(it.changes.title !== undefined ? { title: it.changes.title } : {}),
          metadata: { ...(it.mv.metadata || {}), wc_variation_id: Number(it.v.wcId) },
        }));
    for (const it of plan.variants.filter((x) => x.kind === "add"))
      await run(`add variant ${it.p.title} / ${it.title}`, async () => {
        for (const { opt, value } of it.missingValues) {
          const fresh = (await api("GET", `/admin/products/${it.m.id}/options/${opt.id}?fields=id,*values`)).product_option;
          const values = [...new Set([...(fresh.values || []).map((x) => x.value), value])];
          await api("POST", `/admin/products/${it.m.id}/options/${opt.id}`, { values });
        }
        await api("POST", `/admin/products/${it.m.id}/variants`, {
          title: it.title,
          sku: newVariantSku(it.m, it.title, it.v.wcId, taken),
          options: it.options,
          prices: [{ currency_code: CURRENCY, amount: it.v.price ?? 0 }],
          manage_inventory: targetQty(it.v) !== null,
          metadata: { wc_variation_id: Number(it.v.wcId) },
        });
        if (!grown.has(it.m.id)) grown.set(it.m.id, { p: it.p, wcIds: new Set() });
        grown.get(it.m.id).wcIds.add(String(it.v.wcId));
      });
    // 新增的規格套用正式站庫存設定（manage_inventory 的規格要建庫存地點的數量）
    // （只動新增的規格；既有規格的庫存照舊由 stock 動作在切換當天同步）
    for (const [id, { p, wcIds }] of grown) {
      const m = await fetchMedusaProduct(id);
      const before = plan.stock.length;
      planStock(p, m);
      const fresh = plan.stock.splice(before).filter((s) => wcIds.has(String(s.v.wcId)));
      for (const s of fresh) await run(`stock ${p.title} / ${s.mv.title} = ${s.want ?? "不限量"}`, () => applyStock(s));
    }
  }
  // 新建／重建的商品一律套用正式站庫存設定（不然 manage_inventory 的規格庫存是 0）
  for (const { p, product } of created) {
    const m = await fetchMedusaProduct(product.id);
    const before = plan.stock.length;
    planStock(p, m);
    for (const s of plan.stock.splice(before)) await run(`stock ${p.title} / ${s.mv.title} = ${s.want ?? "不限量"}`, () => applyStock(s));
  }
  if (ACTIONS.has("stock"))
    for (const s of plan.stock) await run(`stock ${s.p.title} / ${s.mv.title} = ${s.want ?? "不限量"}`, () => applyStock(s));

  if (created.length) {
    log("\n新建商品的 WordPress 舊網址對照（要加進 staging WP 的 neverland_medusa_legacy_product_handles）：");
    for (const { p, product } of created) log(`  ${p.slug} → ${product.handle}`);
  }
  log(`\n完成。失敗 ${failed.length} 項${failed.length ? "：\n  " + failed.join("\n  ") : ""}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
