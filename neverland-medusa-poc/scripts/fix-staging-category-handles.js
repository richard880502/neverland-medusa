#!/usr/bin/env node

/**
 * Keep category URLs to one path segment. WordPress's reusable
 * /category/{handle}/ route deliberately accepts a single segment, while the
 * old WooCommerce category name "Select/選品品牌" produced a slash in its
 * automatic Medusa handle.
 */

const baseUrl = process.env.MEDUSA_URL;
const email = process.env.MEDUSA_ADMIN_EMAIL;
const password = process.env.MEDUSA_ADMIN_PASSWORD;

if (!baseUrl || !email || !password) {
  throw new Error("This script must be run through the staging Medusa runner")
}

const auth = await fetch(`${baseUrl}/auth/user/emailpass`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email, password }),
});
if (!auth.ok) throw new Error(`Admin authentication failed (${auth.status})`)
const { token } = await auth.json();

const response = await fetch(`${baseUrl}/admin/product-categories?limit=100`, {
  headers: { Authorization: `Bearer ${token}` },
});
if (!response.ok) throw new Error(`Unable to list categories (${response.status})`)
const { product_categories: categories } = await response.json();
const target = categories.find((category) => category.name === "Select/選品品牌");
if (!target) throw new Error("Select/選品品牌 category is missing")

if (target.handle !== "select") {
  const updated = await fetch(`${baseUrl}/admin/product-categories/${target.id}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ handle: "select" }),
  });
  if (!updated.ok) throw new Error(`Unable to update category handle (${updated.status})`)
}

// This legacy menu branch currently has no published WooCommerce products,
// so it was not created by the product-driven importer. Keep the category so
// future Medusa products can be assigned to it without rebuilding the menu.
if (!categories.some((category) => category.handle === "shao-outerwears")) {
  const created = await fetch(`${baseUrl}/admin/product-categories`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ name: "Shao-Outerwears", handle: "shao-outerwears", is_active: true }),
  });
  if (!created.ok) throw new Error(`Unable to create Shao-Outerwears category (${created.status})`)
}

console.log("Category route handles verified for Select and Shao-Outerwears")
