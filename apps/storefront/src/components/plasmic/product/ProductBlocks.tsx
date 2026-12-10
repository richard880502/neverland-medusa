"use client"

import { HttpTypes } from "@medusajs/types"
import { usePlasmicQueryData } from "@plasmicapp/query"
import { ReactNode, Suspense } from "react"

import { fetchPreviewProduct } from "@lib/plasmic/product-fetch"
import { buildDescriptionHtml, buildIntroHtml } from "@lib/util/product-html"
import ImageGallery from "@modules/products/components/image-gallery"
import VariantImageGallery from "@modules/products/components/image-gallery/variant-image-gallery"
import SaleBadge from "@modules/products/components/sale-badge"
import { getSalePercent } from "@lib/util/sale-percent"
import ProductActions from "@modules/products/components/product-actions"
import ProductTabs from "@modules/products/components/product-tabs"
import ProductInfo, {
  ProductInfoStyleProps,
  ProductIntro,
  ProductMeta,
} from "@modules/products/templates/product-info"

import {
  ProductDataProvider,
  useHasProductContext,
  useProductData,
} from "./ProductContext"

// 商品頁積木（Plasmic code components）。加入購物車、價格、庫存邏輯都沿用
// modules/products 裡的元件，這裡只負責從 ProductContext 拿商品、給外觀設定。

const hintStyle = {
  padding: 16,
  border: "1px dashed #ccc",
  color: "#888",
  fontSize: 13,
} as const

function NeedsProduct({ name }: { name: string }) {
  return (
    <div style={hintStyle}>
      「{name}」要放在「商品資料」積木裡面才會顯示商品。
    </div>
  )
}

/* ---------- 商品資料（外框） ---------- */

export type ProductPageDataProps = {
  className?: string
  /** 只在 Studio 用：畫布上要預覽哪個商品（商品網址最後那段） */
  previewHandle?: string
  children?: ReactNode
}

function PreviewProduct({
  handle,
  className,
  children,
}: {
  handle: string
  className?: string
  children?: ReactNode
}) {
  const { data, error } = usePlasmicQueryData(`pdp-preview-${handle}`, () =>
    fetchPreviewProduct(handle)
  )
  if (error) {
    return <div style={hintStyle}>預覽商品載入失敗：{String(error.message)}</div>
  }
  if (!data) {
    return <div style={hintStyle}>預覽商品載入中…</div>
  }
  if (!data.product) {
    return <div style={hintStyle}>找不到商品「{handle}」，請確認預覽商品 handle。</div>
  }
  return (
    <ProductDataProvider
      value={{ product: data.product, region: data.region, countryCode: "tw" }}
    >
      <div className={className}>{children}</div>
    </ProductDataProvider>
  )
}

export function ProductPageData({
  className,
  previewHandle = "",
  children,
}: ProductPageDataProps) {
  const onRealPage = useHasProductContext()
  // 真的商品頁：商品由伺服器放進 context，直接畫內容
  if (onRealPage) {
    return <div className={className}>{children}</div>
  }
  if (!previewHandle) {
    return (
      <div className={className}>
        <div style={hintStyle}>
          請在右側設定「預覽商品 handle」（例如 neverland-motion-track），畫布上才看得到商品。
        </div>
        {children}
      </div>
    )
  }
  return (
    <PreviewProduct handle={previewHandle} className={className}>
      {children}
    </PreviewProduct>
  )
}

/* ---------- 圖片區 ---------- */

export function ProductGalleryBlock({ className }: { className?: string }) {
  const { product } = useProductData()
  if (!product) return <NeedsProduct name="商品圖片" />
  return (
    <div className={`relative ${className ?? ""}`}>
      <SaleBadge percent={getSalePercent(product)} />
      {/* 依 ?v_id= 切換規格圖片要讀網址參數，靜態頁需要 Suspense */}
      <Suspense fallback={<ImageGallery images={product.images ?? []} />}>
        <VariantImageGallery product={product} />
      </Suspense>
    </div>
  )
}

/* ---------- 標題、價格、短說明 ---------- */

export function ProductTitlePriceBlock({
  className,
  ...style
}: ProductInfoStyleProps & { className?: string }) {
  const { product } = useProductData()
  if (!product) return <NeedsProduct name="標題價格" />
  return (
    <div className={className}>
      <ProductInfo product={product} {...style} />
    </div>
  )
}

/* ---------- 規格按鈕＋加入購物車 ---------- */

export function ProductBuyBoxBlock({ className }: { className?: string }) {
  const { product, region } = useProductData()
  if (!product) return <NeedsProduct name="規格與加入購物車" />
  return (
    <div className={className}>
      <ProductActions
        product={product}
        region={(region ?? {}) as HttpTypes.StoreRegion}
      />
    </div>
  )
}

/* ---------- 貨號、分類 ---------- */

export function ProductMetaBlock({ className }: { className?: string }) {
  const { product } = useProductData()
  if (!product) return <NeedsProduct name="貨號分類" />
  return (
    <div className={className}>
      <ProductMeta product={product} />
    </div>
  )
}

/* ---------- 介紹文字（右欄） ---------- */

export function ProductIntroBlock({ className }: { className?: string }) {
  const { product } = useProductData()
  if (!product) return <NeedsProduct name="介紹文字" />
  return (
    <div className={className}>
      <ProductIntro
        html={buildIntroHtml(product.metadata?.description_html)}
        fallbackText={product.description}
      />
    </div>
  )
}

/* ---------- 描述／額外資訊分頁 ---------- */

export function ProductTabsBlock({ className }: { className?: string }) {
  const { product } = useProductData()
  if (!product) return <NeedsProduct name="描述分頁" />
  return (
    <div className={className}>
      <ProductTabs
        product={product}
        descriptionHtml={buildDescriptionHtml(product.metadata?.description_html)}
      />
    </div>
  )
}
