"use client"

import { HttpTypes } from "@medusajs/types"
import { createContext, ReactNode, useContext } from "react"

// 商品頁積木共用的商品資料。正式網站由商品頁（伺服器）塞進來；
// Plasmic Studio 畫布裡則由「商品資料」積木用預覽商品 handle 抓。
export type ProductData = {
  product: HttpTypes.StoreProduct | null
  region: HttpTypes.StoreRegion | null
  countryCode: string
}

const ProductContext = createContext<ProductData | null>(null)

export function ProductDataProvider({
  value,
  children,
}: {
  value: ProductData
  children: ReactNode
}) {
  return (
    <ProductContext.Provider value={value}>{children}</ProductContext.Provider>
  )
}

/** 沒有外層「商品資料」時回傳空資料，積木自己決定要不要顯示提示 */
export function useProductData(): ProductData {
  return (
    useContext(ProductContext) ?? { product: null, region: null, countryCode: "tw" }
  )
}

/** 是否已經在某個「商品資料」裡面（真的商品頁或 Studio 的預覽外框） */
export function useHasProductContext() {
  return useContext(ProductContext) !== null
}
