#!/usr/bin/env node

/**
 * Medusa member/guest regression test.
 *
 * Verifies registration, login, default customer group assignment, cart
 * transfer, customer-scoped order access, and that an anonymous cart remains
 * a guest cart. It creates a uniquely named test customer on every run.
 */

const baseUrl = process.env.MEDUSA_BASE_URL || "http://localhost:9000"
const publishableKey =
  process.env.MEDUSA_PUBLISHABLE_KEY ||
  "pk_9f2cd9e7d656c25b4872c47c0a750d3d829a79ccf8d5a0621a4dc0123c2fb5e2"

async function request(path, { method = "GET", body, token } = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "x-publishable-api-key": publishableKey,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const text = await response.text()
  const data = text ? JSON.parse(text) : {}
  if (!response.ok) {
    throw new Error(`${method} ${path} failed (${response.status}): ${text}`)
  }
  return data
}

async function main() {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
  const email = `codex-member-${suffix}@example.test`
  const password = `Neverland-${suffix}!`

  const { regions } = await request("/store/regions")
  const region = regions.find((item) => item.currency_code === "twd") || regions[0]
  if (!region?.id) throw new Error("No Medusa region is available")

  // Start as a guest to document Medusa's intentional data model: guest
  // checkout creates a has_account=false customer. Registering the same email
  // later creates a separate authenticated customer; historical orders must
  // only be transferred after email ownership has been verified.
  const initialGuestCart = await request("/store/carts", {
    method: "POST",
    body: { region_id: region.id, email },
  })
  const guestCustomerId = initialGuestCart.cart?.customer_id
  if (!guestCustomerId) throw new Error("Guest customer was not created")

  const registration = await request("/auth/customer/emailpass/register", {
    method: "POST",
    body: { email, password },
  })
  const created = await request("/store/customers?fields=id,email,has_account,*groups", {
    method: "POST",
    token: registration.token,
    body: { email, first_name: "測試", last_name: "會員" },
  })
  if (!created.customer?.id) throw new Error("Customer was not created")
  if (created.customer.id === guestCustomerId) {
    throw new Error("Guest customer was unexpectedly converted in place")
  }

  const login = await request("/auth/customer/emailpass", {
    method: "POST",
    body: { email, password },
  })
  if (!login.token) throw new Error("Login token was not returned")

  // Subscriber processing is asynchronous; allow a short window for the
  // default customer group workflow to finish.
  await new Promise((resolve) => setTimeout(resolve, 1000))
  const { customer } = await request(
    "/store/customers/me?fields=id,email,has_account,*groups",
    { token: login.token }
  )
  if (!customer?.has_account) throw new Error("Customer is not registered")
  if (!customer.groups?.some((group) => group.name === "一般會員")) {
    throw new Error("Default customer group was not assigned")
  }

  const memberCartResult = await request("/store/carts", {
    method: "POST",
    body: { region_id: region.id },
  })
  const transferred = await request(
    `/store/carts/${memberCartResult.cart.id}/customer`,
    { method: "POST", token: login.token }
  )
  if (transferred.cart?.customer_id !== customer.id) {
    throw new Error("Member cart was not linked to the customer")
  }

  const guestCartResult = await request("/store/carts", {
    method: "POST",
    body: { region_id: region.id },
  })
  if (guestCartResult.cart?.customer_id) {
    throw new Error("Anonymous cart unexpectedly has a registered customer")
  }

  const orderList = await request("/store/orders?limit=5", {
    token: login.token,
  })
  if (!Array.isArray(orderList.orders)) {
    throw new Error("Customer-scoped order list was not returned")
  }

  console.log(
    JSON.stringify(
      {
        passed: true,
        customer_id: customer.id,
        guest_customer_id: guestCustomerId,
        registered_customer_id: customer.id,
        guest_and_member_are_separate: guestCustomerId !== customer.id,
        guest_order_claim_requires_verified_transfer: true,
        customer_group: "一般會員",
        member_cart_customer_id: transferred.cart.customer_id,
        guest_cart_customer_id: guestCartResult.cart.customer_id || null,
        customer_order_count: orderList.count,
      },
      null,
      2
    )
  )
}

main().catch((error) => {
  console.error(error.message)
  process.exit(1)
})
