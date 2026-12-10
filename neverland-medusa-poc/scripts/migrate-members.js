#!/usr/bin/env node
/**
 * migrate-members.js
 *
 * ⚠️ 已被 migrate-members-from-wc.mjs 取代（2026-12-10）：這支只搬 PMPro 會籍、
 * 建出來的顧客沒有登入身分，會員無法重設密碼。正式搬遷請用新腳本。
 *
 * Phase 3 / Task I — 會員資料遷移 (PMPro -> Medusa Customer metadata)
 *
 * SCOPE: this is a DATA migration only. It reads Paid Memberships Pro
 * membership rows (all statuses) from the local WordPress MySQL database
 * and upserts corresponding Medusa Customer records with the membership
 * info stashed in `metadata`. It does NOT touch WordPress auth, does NOT
 * build a login flow, and does NOT modify anything on the WordPress side
 * (read-only SELECTs against MySQL only).
 *
 * Source of truth for which WP users get migrated: only WP users that
 * have at least one row in `ee_pmpro_memberships_users` (i.e. are/were
 * an actual PMPro member) are migrated as Medusa Customers here. See the
 * "DECISION" comment near MEMBER_ROWS_QUERY below for the reasoning.
 *
 * Idempotent: safe to re-run. Existing Medusa customers are looked up by
 * email first (GET /admin/customers?email=...) and updated in place
 * instead of being duplicated.
 *
 * Usage:
 *   MEDUSA_ADMIN_EMAIL='...' MEDUSA_ADMIN_PASSWORD='...' node migrate-members.js
 * Requires: Node v25+ (top-level await, native fetch), Docker running the
 * `neverland-poc-db-1` MySQL container, and the local Medusa instance at
 * http://localhost:9000.
 */

import { execFileSync } from "node:child_process";

const MEDUSA_BASE_URL = process.env.MEDUSA_BASE_URL || "http://localhost:9000";
const AUTOMATION_EMAIL = process.env.MEDUSA_ADMIN_EMAIL || "";
const AUTOMATION_PASSWORD = process.env.MEDUSA_ADMIN_PASSWORD || "";

const MYSQL_CONTAINER = "neverland-poc-db-1";
const MYSQL_USER = "neverland";
const MYSQL_PASSWORD = "neverland_local_pw";
const MYSQL_DB = "neverland";

// ---------------------------------------------------------------------------
// Step 0: small helper to run a SQL query against the dockerized MySQL and
// get back TSV rows (no header, tab-separated), decoded as utf8mb4 so the
// Chinese membership level name comes back correctly instead of mangled
// "????" (a plain-CLI charset-display issue, not a real data problem).
// ---------------------------------------------------------------------------
function mysqlQuery(sql) {
  const out = execFileSync(
    "docker",
    [
      "exec",
      MYSQL_CONTAINER,
      "mysql",
      "--default-character-set=utf8mb4",
      `-u${MYSQL_USER}`,
      `-p${MYSQL_PASSWORD}`,
      MYSQL_DB,
      "-N", // skip column header
      "-e",
      sql,
    ],
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  );
  return out
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => line.split("\t"));
}

// ---------------------------------------------------------------------------
// Step 1: read PMPro membership rows joined with level names + WP user info.
//
// DECISION on scope of "who is a member":
//   ee_pmpro_memberships_users has ALL PMPro membership rows regardless of
//   status (active / cancelled / expired / etc) - we query ALL of them, not
//   just currently-active ones, so lapsed/cancelled members are captured
//   too (a business may still want to see "former member" in Medusa).
//
//   Separately, ee_users has 6 WordPress users total, but only users who
//   have a PMPro row are migrated as Medusa Customers by this script. Plain
//   WordPress admin accounts (site/plugin/theme administrators) and any
//   WooCommerce-only customer who never held a PMPro membership are
//   intentionally NOT created here - this task is specifically "PMPro ->
//   Medusa Customer metadata", and creating Customer records for people who
//   were never members would misrepresent them as members. A future,
//   separate customer-import task (e.g. from WooCommerce order history)
//   would be the right place to bring in non-member customers - flagged in
//   the final report rather than silently done here.
// ---------------------------------------------------------------------------
const MEMBER_ROWS_QUERY = `
  SELECT
    mu.user_id,
    mu.status,
    mu.startdate,
    mu.enddate,
    ml.name,
    u.user_email,
    u.display_name,
    u.user_registered
  FROM ee_pmpro_memberships_users mu
  LEFT JOIN ee_pmpro_membership_levels ml ON mu.membership_id = ml.id
  LEFT JOIN ee_users u ON mu.user_id = u.ID
  ORDER BY mu.id;
`;

const rows = mysqlQuery(MEMBER_ROWS_QUERY).map((cols) => {
  const [user_id, status, startdate, enddate, level_name, user_email, display_name, user_registered] = cols;
  return {
    wp_user_id: user_id,
    status,
    startdate,
    enddate: enddate === "NULL" || enddate === "0000-00-00 00:00:00" ? null : enddate,
    level_name,
    user_email,
    display_name,
    user_registered,
  };
});

// For the report: total WP users, and PMPro row count broken down by status.
const totalWpUsers = Number(mysqlQuery("SELECT COUNT(*) FROM ee_users;")[0][0]);
const statusBreakdownRows = mysqlQuery(
  "SELECT status, COUNT(*) FROM ee_pmpro_memberships_users GROUP BY status;"
);
const statusBreakdown = Object.fromEntries(statusBreakdownRows.map(([s, c]) => [s, Number(c)]));

console.log("=== Source data summary ===");
console.log(`WordPress users (ee_users) total: ${totalWpUsers}`);
console.log(`PMPro membership rows (ee_pmpro_memberships_users) total: ${rows.length}`);
console.log(`PMPro rows by status:`, statusBreakdown);
console.log(`WP users that are PMPro members (will be migrated): ${rows.length}`);
console.log("");

// ---------------------------------------------------------------------------
// Step 2: split display_name into first/last name "reasonably" (not perfect).
// ---------------------------------------------------------------------------
function splitName(displayName, fallbackEmail) {
  const name = (displayName || "").trim();
  if (!name) {
    return { first_name: fallbackEmail, last_name: "" };
  }
  if (name.includes(" ")) {
    const [first, ...rest] = name.split(" ");
    return { first_name: first, last_name: rest.join(" ") };
  }
  // No space - could be a single CJK name (e.g. "李舒婷") or a bare
  // username/email-local-part. Good-enough heuristic: for short CJK-looking
  // strings (<=4 chars, no ascii), treat first char as surname (common
  // convention), rest as given name. Otherwise just put whole string in
  // first_name and leave last_name blank.
  const isLikelyCjk = /^[一-鿿]+$/.test(name);
  if (isLikelyCjk && name.length <= 4) {
    return { first_name: name.slice(1) || name, last_name: name.slice(0, 1) };
  }
  return { first_name: name, last_name: "" };
}

// ---------------------------------------------------------------------------
// Step 3: authenticate against Medusa admin API.
// ---------------------------------------------------------------------------
async function getAuthToken() {
  if (!AUTOMATION_EMAIL || !AUTOMATION_PASSWORD) {
    throw new Error(
      "Set MEDUSA_ADMIN_EMAIL and MEDUSA_ADMIN_PASSWORD before running this migration"
    );
  }
  const res = await fetch(`${MEDUSA_BASE_URL}/auth/user/emailpass`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: AUTOMATION_EMAIL, password: AUTOMATION_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Auth failed: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.token;
}

async function findCustomerByEmail(token, email) {
  const url = `${MEDUSA_BASE_URL}/admin/customers?email=${encodeURIComponent(email)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Lookup failed for ${email}: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.customers && data.customers.length > 0 ? data.customers[0] : null;
}

async function createCustomer(token, payload) {
  const res = await fetch(`${MEDUSA_BASE_URL}/admin/customers`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Create failed for ${payload.email}: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.customer;
}

async function updateCustomer(token, id, payload) {
  const res = await fetch(`${MEDUSA_BASE_URL}/admin/customers/${id}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Update failed for id ${id}: ${res.status} ${await res.text()}`);
  }
  const data = await res.json();
  return data.customer;
}

// ---------------------------------------------------------------------------
// Step 4: run the migration.
// ---------------------------------------------------------------------------
const token = await getAuthToken();
console.log("Authenticated with Medusa admin API.\n");

let created = 0;
let updated = 0;
const results = [];

for (const row of rows) {
  const { first_name, last_name } = splitName(row.display_name, row.user_email);

  const metadata = {
    pmpro_level: row.level_name,
    pmpro_status: row.status,
    pmpro_joined_at: row.startdate,
    pmpro_expired_at: row.enddate, // null if still active / no end date
    wp_user_id: row.wp_user_id,
    wp_user_registered: row.user_registered,
    migration_source: "pmpro_migration_task_i",
  };

  const payload = {
    email: row.user_email,
    first_name,
    last_name,
    metadata,
  };

  const existing = await findCustomerByEmail(token, row.user_email);
  if (existing) {
    const customer = await updateCustomer(token, existing.id, payload);
    updated += 1;
    results.push({ action: "updated", email: row.user_email, id: customer.id });
    console.log(`[updated] ${row.user_email} (wp_user_id=${row.wp_user_id}, status=${row.status}) -> ${customer.id}`);
  } else {
    const customer = await createCustomer(token, payload);
    created += 1;
    results.push({ action: "created", email: row.user_email, id: customer.id });
    console.log(`[created] ${row.user_email} (wp_user_id=${row.wp_user_id}, status=${row.status}) -> ${customer.id}`);
  }
}

console.log("\n=== Migration summary ===");
console.log(`Created: ${created}`);
console.log(`Updated: ${updated}`);
console.log(`Total PMPro members processed: ${rows.length}`);
console.log(JSON.stringify(results, null, 2));
