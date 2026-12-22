 // Run: node apps/storefront/scripts/test-media-url.mjs
import assert from "node:assert/strict"
import { currentMediaUrl, mediaUrl } from "../src/lib/util/media-url.ts"

const t = (name, actual, expected) => {
  assert.equal(actual, expected, name)
  console.log("ok  ", name)
}

t(
  "mediaUrl 保留子資料夾",
  mediaUrl("migrated/28/abc.jpg"),
  "https://media.neverland-shop.com/neverland-products/migrated/28/abc.jpg"
)

t(
  "舊網址轉成新網址",
  currentMediaUrl(
    "https://staging-media.neverland-shop.com/neverland-products-staging/a.jpg"
  ),
  "https://media.neverland-shop.com/neverland-products/a.jpg"
)

t(
  "舊網址保留子資料夾與查詢",
  currentMediaUrl(
    "https://staging-media.neverland-shop.com/neverland-products-staging/migrated/28/abc.jpg?v=2"
  ),
  "https://media.neverland-shop.com/neverland-products/migrated/28/abc.jpg?v=2"
)

t(
  "新網址不變",
  currentMediaUrl("https://media.neverland-shop.com/neverland-products/a.jpg"),
  "https://media.neverland-shop.com/neverland-products/a.jpg"
)

t(
  "測試站資料夾不變",
  currentMediaUrl(
    "https://staging-media.neverland-shop.com/neverland-products-test/x.jpg"
  ),
  "https://staging-media.neverland-shop.com/neverland-products-test/x.jpg"
)

t(
  "其他網站不變",
  currentMediaUrl("https://example.com/a.jpg"),
  "https://example.com/a.jpg"
)

t(
  "網址中間的舊網址不變",
  currentMediaUrl(
    "https://example.com/?u=https://staging-media.neverland-shop.com/neverland-products-staging/a.jpg"
  ),
  "https://example.com/?u=https://staging-media.neverland-shop.com/neverland-products-staging/a.jpg"
)
