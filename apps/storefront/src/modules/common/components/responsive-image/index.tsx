"use client"

import { imageSrcSet, VARIANT_FALLBACK_ATTRIBUTE } from "@lib/util/image-variants"
import { useCallback, useState, type CSSProperties } from "react"

type ResponsiveImageProps = {
  src: string
  alt: string
  sizes: string
  className?: string
  style?: CSSProperties
  loading?: "lazy" | "eager"
  fetchPriority?: "high" | "low" | "auto"
  draggable?: boolean
}

/**
 * 有縮圖就列出各寬度讓瀏覽器依版面挑一張；縮圖還沒產生就改用原圖
 */
export default function ResponsiveImage({
  src,
  alt,
  sizes,
  className,
  style,
  loading = "lazy",
  fetchPriority,
  draggable,
}: ResponsiveImageProps) {
  // 記下「縮圖載入失敗」的是哪張圖；換圖後自然就會重新試縮圖
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const srcSet = failedSrc === src ? undefined : imageSrcSet(src)

  // 伺服器輸出的圖片可能在 React 接手前就載入失敗：那時 onError 不會觸發，
  // 由 layout 的 VARIANT_FALLBACK_SCRIPT 先換回原圖，這裡掛上時再同步狀態
  const checkFailedBeforeHydration = useCallback(
    (image: HTMLImageElement | null) => {
      if (
        image?.hasAttribute(VARIANT_FALLBACK_ATTRIBUTE) &&
        (!image.hasAttribute("srcset") ||
          (image.complete && image.naturalWidth === 0))
      ) {
        setFailedSrc(src)
      }
    },
    [src]
  )

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={checkFailedBeforeHydration}
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      className={className}
      style={style}
      loading={loading}
      fetchPriority={fetchPriority}
      decoding="async"
      draggable={draggable}
      onError={srcSet ? () => setFailedSrc(src) : undefined}
      {...{ [VARIANT_FALLBACK_ATTRIBUTE]: srcSet ? "" : undefined }}
    />
  )
}
