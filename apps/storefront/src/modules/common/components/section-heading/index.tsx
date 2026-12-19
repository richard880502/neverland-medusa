import React from "react"

import { clx } from "@modules/common/components/ui"

type SectionHeadingProps = {
  children: React.ReactNode
  /** 只用來加間距（例如 mb-4），字的大小粗細不要在外面改 */
  className?: string
}

/**
 * 頁面裡每一段的小標題（會員總覽的「最近訂單」、訂單詳情的「運送資訊」等）。
 * 大小粗細只在這裡定義，同一頁的小標題才會一樣大。
 * 不用 ui 的 Heading：它會依 h2 強制套用較大的字級。
 */
const SectionHeading = ({ children, className }: SectionHeadingProps) => {
  return (
    <h2 className={clx("text-large-semi text-ink", className)}>{children}</h2>
  )
}

export default SectionHeading
