// Run: node apps/storefront/scripts/test-variant-prices.mjs
import assert from "node:assert/strict"
import { hasVaryingVariantPrices } from "../src/lib/util/variant-prices.ts"

const t = (name, actual, expected) => {
  assert.equal(actual, expected, name)
  console.log("ok  ", name)
}

const variant = (calculated_amount, original_amount = calculated_amount) => ({
  calculated_price: { calculated_amount, original_amount },
})

t("單一規格", hasVaryingVariantPrices({ variants: [variant(2380)] }), false)
t(
  "多規格同價",
  hasVaryingVariantPrices({ variants: [variant(1280), variant(1280), variant(1280)] }),
  false
)
t(
  "多規格不同價",
  hasVaryingVariantPrices({ variants: [variant(1280), variant(1480)] }),
  true
)
t(
  "同樣特價、同樣原價",
  hasVaryingVariantPrices({ variants: [variant(990, 1280), variant(990, 1280)] }),
  false
)
t(
  "售價相同但原價不同",
  hasVaryingVariantPrices({ variants: [variant(990, 1280), variant(990, 1480)] }),
  true
)
t(
  "沒有價錢的規格不算",
  hasVaryingVariantPrices({ variants: [variant(1280), {}, { calculated_price: null }] }),
  false
)
t("沒有規格", hasVaryingVariantPrices({ variants: [] }), false)
t("variants 是 null", hasVaryingVariantPrices({ variants: null }), false)
