"use client"

import ResponsiveImage from "@modules/common/components/responsive-image"
import { useEffect, useState, type KeyboardEvent, type MouseEvent } from "react"

import { ZOOM_SCALE } from "./constants"

type ZoomableImageProps = {
  url: string
  alt: string
  onOpen: () => void
}

/**
 * 商品頁大圖：電腦滑鼠移上去就在框內放大原圖，點一下開全螢幕；手機點一下開全螢幕
 */
export default function ZoomableImage({ url, alt, onOpen }: ZoomableImageProps) {
  const [canHover, setCanHover] = useState(false)
  const [zooming, setZooming] = useState(false)
  const [originRequested, setOriginRequested] = useState(false)
  const [origin, setOrigin] = useState({ x: 50, y: 50 })

  useEffect(() => {
    const media = window.matchMedia("(hover: hover) and (pointer: fine)")
    const updateCanHover = () => setCanHover(media.matches)

    updateCanHover()
    media.addEventListener("change", updateCanHover)

    return () => media.removeEventListener("change", updateCanHover)
  }, [])

  useEffect(() => {
    // 換圖時收起放大
    setZooming(false)
    setOriginRequested(false)
  }, [url])

  const handleEnter = () => {
    if (!canHover) return
    setOriginRequested(true)
    setZooming(true)
  }

  const handleMove = (event: MouseEvent<HTMLDivElement>) => {
    if (!canHover) return
    const rect = event.currentTarget.getBoundingClientRect()
    setOrigin({
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    })
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      onOpen()
    }
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="放大檢視圖片"
      className="absolute inset-0 cursor-zoom-in"
      onMouseEnter={handleEnter}
      onMouseMove={handleMove}
      onMouseLeave={() => setZooming(false)}
      onClick={onOpen}
      onKeyDown={handleKeyDown}
    >
      <ResponsiveImage
        src={url}
        alt={alt}
        sizes="(max-width: 1023px) 100vw, 468px"
        loading="eager"
        fetchPriority="high"
        draggable={false}
        className="absolute inset-0 h-full w-full object-contain"
      />
      {originRequested && (
        // 放大用原圖（最清楚），第一次移上去才載入
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt=""
          aria-hidden="true"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full bg-white object-contain transition-opacity duration-200"
          style={{
            opacity: zooming ? 1 : 0,
            transform: `scale(${ZOOM_SCALE})`,
            transformOrigin: `${origin.x}% ${origin.y}%`,
          }}
        />
      )}
    </div>
  )
}
