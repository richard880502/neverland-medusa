"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type TouchEvent,
} from "react"
import { createPortal } from "react-dom"

import { ZOOM_SCALE } from "./constants"

type LightboxImage = { id: string; url: string }

type ImageLightboxProps = {
  images: LightboxImage[]
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
}

// 手指左右滑超過這個距離才換張
const SWIPE_MIN_PX = 50

/**
 * 全螢幕看原圖：點圖放大／縮回，放大後可拖曳；左右鍵、左右滑或箭頭換張，Esc 關閉
 */
export default function ImageLightbox({ images, index, onIndexChange, onClose }: ImageLightboxProps) {
  // width 放大後圖片寬度（px），x、y 是點的位置（0–1）
  // 放大狀態記著是哪一張：換張後就不算放大，不用另外重設
  const [zoomState, setZoom] = useState<{
    index: number
    width: number
    x: number
    y: number
  } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const touchStartX = useRef<number | null>(null)

  const count = images.length
  const zoom = zoomState?.index === index ? zoomState : null
  const image = images[index] ?? images[0]

  const go = useCallback(
    (step: number) => {
      if (count < 2) return
      onIndexChange((index + step + count) % count)
    },
    [count, index, onIndexChange]
  )

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    closeRef.current?.focus()

    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose()
      } else if (event.key === "ArrowLeft") {
        go(-1)
      } else if (event.key === "ArrowRight") {
        go(1)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [go, onClose])

  useLayoutEffect(() => {
    if (!zoom || !scrollRef.current) return

    const box = scrollRef.current
    const photo = box.querySelector("img")
    if (!photo) return

    // 放大後把點的位置捲到畫面中間
    box.scrollLeft = zoom.x * photo.offsetWidth - box.clientWidth / 2
    box.scrollTop = zoom.y * photo.offsetHeight - box.clientHeight / 2
  }, [zoom])

  const toggleZoom = (event: MouseEvent<HTMLImageElement>) => {
    if (zoom) {
      setZoom(null)
      return
    }

    const rect = event.currentTarget.getBoundingClientRect()
    setZoom({
      index,
      width: rect.width * ZOOM_SCALE,
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    })
  }

  const handleTouchStart = (event: TouchEvent<HTMLDivElement>) => {
    touchStartX.current = zoom ? null : event.touches[0]?.clientX ?? null
  }

  const handleTouchEnd = (event: TouchEvent<HTMLDivElement>) => {
    const start = touchStartX.current
    touchStartX.current = null
    if (start === null) return

    const dx = (event.changedTouches[0]?.clientX ?? start) - start
    if (Math.abs(dx) >= SWIPE_MIN_PX) {
      go(dx < 0 ? 1 : -1)
    }
  }

  if (!image) return null

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="商品圖片"
      className="fixed inset-0 z-[1000] bg-white"
    >
      <div
        ref={scrollRef}
        className={
          zoom
            ? "h-full w-full overflow-auto"
            : "flex h-full w-full items-center justify-center p-4 small:p-10"
        }
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={image.id}
          src={image.url}
          alt={`Product image ${index + 1}`}
          draggable={false}
          onClick={toggleZoom}
          className={
            zoom
              ? "block max-w-none cursor-zoom-out"
              : "max-h-full max-w-full cursor-zoom-in object-contain"
          }
          style={zoom ? { width: zoom.width } : undefined}
        />
      </div>

      {count > 1 && (
        <p className="absolute left-3 top-3 bg-white/80 px-2 py-1 text-sm text-[#202020]">{index + 1} / {count}</p>
      )}

      <button
        ref={closeRef}
        type="button"
        onClick={onClose}
        aria-label="關閉"
        className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center bg-white text-2xl leading-none text-[#202020]"
      >
        ×
      </button>

      {count > 1 && (
        <>
          <button
            type="button"
            aria-label="上一張"
            onClick={() => go(-1)}
            className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/80 text-3xl leading-none text-[#202020]"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="下一張"
            onClick={() => go(1)}
            className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center bg-white/80 text-3xl leading-none text-[#202020]"
          >
            ›
          </button>
        </>
      )}
    </div>,
    document.body
  )
}
