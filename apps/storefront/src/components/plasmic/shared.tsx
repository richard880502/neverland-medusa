"use client"

import type { CSSProperties, ReactNode } from "react"
import { useParams } from "next/navigation"
import localFont from "next/font/local"
import type { MedusaPlasmicProduct } from "@lib/plasmic/medusa-fetch"
import { legacyImageUrl } from "@lib/util/legacy-image-url"
import SaleBadge from "@modules/products/components/sale-badge"
import { PREORDER_LABEL } from "@lib/util/preorder"
import { PRODUCT_CARD_IMAGE_SIZES } from "@lib/util/image-variants"
import ResponsiveImage from "@modules/common/components/responsive-image"
import WishlistButton from "@modules/wishlist/components/wishlist-button"

// 字型檔放在 repo 裡，理由見 app/layout.tsx。
export const inter = localFont({
  src: "../../fonts/inter-latin-wght.woff2",
  weight: "100 900",
  style: "normal",
  display: "swap",
})

export const INK = "rgba(0, 0, 0, 0.81)"

/** Plasmic 的頁面根容器是多欄 grid；橫跨全部欄位才會滿版。 */
export const FULL_BLEED: CSSProperties = { gridColumn: "1 / -1", width: "100%" }

export type SectionStyleProps = {
  textColor?: string
  background?: string
  /** 內容最大寬度（px）；0 代表滿版 */
  maxWidth?: number
  /** 區塊上下留白（px） */
  paddingY?: number
}

export function Section({
  textColor = INK,
  background,
  maxWidth = 1120,
  paddingY = 56,
  children,
}: SectionStyleProps & { children: ReactNode }) {
  return (
    <section
      className={inter.className}
      style={{
        ...FULL_BLEED,
        color: textColor,
        background: background || undefined,
        paddingTop: paddingY,
        paddingBottom: paddingY,
        // 線內Style 優先於 className，對齊正式站的字體
        fontFamily: "Arial, sans-serif",
      }}
    >
      <div
        className="px-5 small:px-10 mx-auto box-border"
        style={{ maxWidth: maxWidth || undefined }}
      >
        {children}
      </div>
    </section>
  )
}

export function headingStyle(size = 28): CSSProperties {
  return {
    fontSize: `clamp(${Math.round(size * 0.72)}px, 4.2vw, ${size}px)`,
    fontWeight: 700,
    lineHeight: 1.15,
  }
}

export function useCountryPrefix() {
  const params = useParams()
  const cc = typeof params?.countryCode === "string" ? params.countryCode : "tw"
  return (href: string) =>
    !href || /^(https?:|mailto:|tel:|#)/.test(href) || href.startsWith(`/${cc}/`) || href === `/${cc}`
      ? href
      : `/${cc}${href.startsWith("/") ? "" : "/"}${href}`
}

export type CardStyleProps = {
  /** 圖片比例，例如 4/5、1/1、3/4 */
  imageAspect?: string
  titleSize?: number
  priceSize?: number
  boldTitle?: boolean
  boldPrice?: boolean
  showTag?: boolean
  tagLabel?: string
}

export function ProductCard({
  product,
  imageAspect = "4/5",
  titleSize = 15,
  priceSize = 13,
  boldTitle = false,
  boldPrice = false,
  showTag = false,
  tagLabel = "Latest",
}: CardStyleProps & { product: MedusaPlasmicProduct }) {
  const link = useCountryPrefix()
  return (
    // 愛心是按鈕，不能包在連結裡，所以跟連結並排、疊在圖片右上角
    <div className="group relative">
      <WishlistButton
        productId={product.id}
        trackItem={{
          id: product.trackId,
          name: product.title,
          price: product.priceNumber ?? 0,
          quantity: 1,
        }}
        className="absolute right-3 top-3 z-[2]"
      />
      <a href={link(`/products/${product.handle}`)} className="block">
        <div
          className="relative w-full overflow-hidden bg-white"
          style={{ aspectRatio: imageAspect.replace("/", " / ") }}
        >
          {/* 售完／特價標籤照正式站 OceanWP：售完黑底方塊，特價深紅圓標（售完時不顯示特價） */}
          {product.soldOut ? (
            <span
              className="absolute uppercase"
              style={{
                top: 20,
                left: 20,
                zIndex: 1,
                background: "rgba(0, 0, 0, 0.8)",
                color: "#ffffff",
                fontSize: 12,
                fontWeight: 300,
                lineHeight: "12px",
                padding: "8px 12px",
                fontFamily: "Arial, sans-serif",
              }}
            >
              OUT OF STOCK
            </span>
          ) : (
            <SaleBadge percent={product.salePercent} />
          )}
          {product.thumbnail ? (
            <ResponsiveImage
              src={legacyImageUrl(product.thumbnail)}
              alt={product.title}
              sizes={PRODUCT_CARD_IMAGE_SIZES}
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full bg-[#f5f5f4]" />
          )}
        </div>
        <div className="mt-4 pr-4">
          {showTag && (
            <p className="mb-1 flex items-center gap-x-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] opacity-70">
              <span className="inline-block w-[5px] h-[5px] bg-current" />
              {tagLabel}
            </p>
          )}
          <p
            className="leading-[1.45] group-hover:underline underline-offset-4"
            style={{ fontSize: titleSize, fontWeight: boldTitle ? 600 : 400 }}
          >
            {product.title}
          </p>
          <p
            className="mt-1 leading-[1.5]"
            style={{ fontSize: priceSize, fontWeight: boldPrice ? 700 : 400 }}
          >
            {product.originalPrice && (
              <span className="mr-2 line-through opacity-50 font-normal">
                {product.originalPrice}
              </span>
            )}
            {product.priceMax && !product.originalPrice
              ? `${product.price} – ${product.priceMax}`
              : product.price}
          </p>
          {product.preorder && (
            <p className="mt-1 text-[12px] leading-[1.5] opacity-70" data-testid="product-card-preorder">{PREORDER_LABEL}</p>
          )}
        </div>
      </a>
    </div>
  )
}

/** 手機固定 2 欄，桌機欄數由 Plasmic 設定 */
export function ProductGrid({
  columns = 4,
  gap = 16,
  rowGap,
  children,
}: {
  columns?: number
  gap?: number
  /** 行距（px）；未指定時沿用預設的 gap-y-12 */
  rowGap?: number
  children: ReactNode
}) {
  return (
    <ul
      className="grid grid-cols-2 small:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))] gap-y-12"
      style={
        {
          "--cols": columns,
          columnGap: gap,
          ...(rowGap ? { rowGap } : null),
        } as CSSProperties
      }
    >
      {children}
    </ul>
  )
}

export function ArrowButton({
  dir,
  onClick,
}: {
  dir: "left" | "right"
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={dir === "left" ? "上一個" : "下一個"}
      onClick={onClick}
      className="w-8 h-8 rounded-full border border-current/20 flex items-center justify-center text-[13px] hover:bg-black hover:text-white transition-colors"
      style={{ borderColor: "rgba(0,0,0,0.2)" }}
    >
      {dir === "left" ? "<" : ">"}
    </button>
  )
}
