#!/usr/bin/env node
/** Ensures the Neverland staging store supports TWD and has a Taiwan region. */
const MEDUSA_URL = process.env.MEDUSA_URL || "http://localhost:9000"
const email = process.env.MEDUSA_ADMIN_EMAIL
const password = process.env.MEDUSA_ADMIN_PASSWORD

if (!email || !password) throw new Error("MEDUSA_ADMIN_EMAIL and MEDUSA_ADMIN_PASSWORD are required")

const login = await fetch(`${MEDUSA_URL}/auth/user/emailpass`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
})
if (!login.ok) throw new Error(`Medusa admin login failed (${login.status})`)
const { token } = await login.json()

async function api(method, path, body) {
  const response = await fetch(`${MEDUSA_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  const payload = text ? JSON.parse(text) : {}
  if (!response.ok) throw new Error(`${method} ${path} failed (${response.status}): ${text.slice(0, 300)}`)
  return payload
}

const { stores } = await api("GET", "/admin/stores?limit=1")
const store = stores[0]
if (!store) throw new Error("No Medusa store exists")

if (!store.supported_currencies.some((currency) => currency.currency_code === "twd")) {
  await api("POST", `/admin/stores/${store.id}`, {
    supported_currencies: [
      ...store.supported_currencies.map((currency) => ({ currency_code: currency.currency_code, is_default: currency.is_default })),
      { currency_code: "twd", is_default: false },
    ],
  })
  console.log("Added TWD to the Medusa store.")
} else {
  console.log("TWD is already enabled on the Medusa store.")
}

const { regions } = await api("GET", "/admin/regions?currency_code=twd&limit=10")
if (regions.length) {
  console.log(`Taiwan TWD region already exists: ${regions[0].id}`)
} else {
  const { region } = await api("POST", "/admin/regions", {
    name: "Taiwan",
    currency_code: "twd",
    countries: ["tw"],
    automatic_taxes: false,
    payment_providers: ["pp_system_default"],
  })
  console.log(`Created Taiwan TWD region: ${region.id}`)
}
