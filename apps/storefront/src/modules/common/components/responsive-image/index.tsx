"use client"

import { imageSrcSet } from "@lib/util/image-variants"
import { useEffect, useRef, useState, type CSSProperties } from "react"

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
export default function ResponsiveImage({ src, alt, sizes, className, style, loading = "lazy", fetchPriority, draggable }: ResponsiveImageProps) {
  const imageRef = useRef<HTMLImageElement>(null)
  const [useOriginal, setUseOriginal] = useState(false)

  // 換圖時重新試縮圖
  useEffect(() => {
    setUseOriginal(false)
  }, [src])

  // 伺服器輸出的圖片可能在 React 接手前就載入失敗，那時 onError 不會觸發，所以掛上後再檢查一次
  useEffect(() => {
    if (imageRef.current?.complete && imageRef.current.naturalWidth === 0) {
      setUseOriginal(true)
    }
  }, [src])

  const srcSet = useOriginal ? undefined : imageSrcSet(src)

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={imageRef}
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
      onError={srcSet ? () => setUseOriginal(true) : undefined}
    />
  )
}
