"use client"

import { CSSProperties, ReactNode } from "react"

// 商品頁版面：桌機左右兩欄（左圖右文），手機上下排；下面一區放描述、相關商品。
// 欄寬、間距在 Studio 調，裡面的積木可以自由拖拉、插入自己的區塊。
export type ProductPageLayoutProps = {
  className?: string
  gallery?: ReactNode
  summary?: ReactNode
  below?: ReactNode
  maxWidth?: number
  galleryWidth?: number
  summaryWidth?: number
  paddingTop?: number
  paddingBottom?: number
  belowGap?: number
}

export default function ProductPageLayout({
  className,
  gallery,
  summary,
  below,
  maxWidth = 1040,
  galleryWidth = 468,
  summaryWidth = 416,
  paddingTop = 50,
  paddingBottom = 80,
  belowGap = 60,
}: ProductPageLayoutProps) {
  const vars = {
    "--pp-max": `${maxWidth}px`,
    "--pp-gallery": `${galleryWidth}px`,
    "--pp-summary": `${summaryWidth}px`,
    paddingTop,
    paddingBottom,
  } as CSSProperties

  // Plasmic 的 class（含 max-width:100% 等預設）只放外層，
  // 內容寬度與置中放內層，免得被 Plasmic 的樣式蓋掉
  return (
    <div className={`w-full ${className ?? ""}`}>
      <div
        className="mx-auto w-full max-w-[var(--pp-max)] px-5 small:px-0"
        style={vars}
      >
        <div
          className="flex flex-col gap-y-6 small:flex-row small:items-start small:justify-between small:gap-y-0"
          data-testid="product-container"
        >
          <div className="w-full small:w-[var(--pp-gallery)] flex flex-col">
            {gallery}
          </div>
          <div className="w-full small:w-[var(--pp-summary)] flex flex-col">
            {summary}
          </div>
        </div>
        <div
          className="flex flex-col"
          style={{ marginTop: belowGap, gap: belowGap }}
        >
          {below}
        </div>
      </div>
    </div>
  )
}
