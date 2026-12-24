type PricedVariant = {
  calculated_price?: {
    calculated_amount?: number | null
    original_amount?: number | null
  } | null
}

/**
 * 各規格的價錢是否不一樣。
 *
 * 商品頁有兩個地方顯示價錢：標題下面（整件商品的價錢或價格範圍）和選好規格後
 * 「有庫存」上面（那個規格的價錢）。全部規格同價時兩行會是同一個數字，所以只在
 * 價錢真的不同時才顯示第二行。原價（特價前）不同也算不同。
 */
export const hasVaryingVariantPrices = (product: {
  variants?: PricedVariant[] | null
}): boolean => {
  const prices = new Set(
    (product.variants ?? [])
      .filter((v) => typeof v.calculated_price?.calculated_amount === "number")
      .map(
        (v) =>
          `${v.calculated_price!.calculated_amount}|${
            v.calculated_price!.original_amount ?? ""
          }`
      )
  )
  return prices.size > 1
}
