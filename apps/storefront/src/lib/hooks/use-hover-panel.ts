"use client"

/**
 * 頁首浮動視窗的開關：滑鼠移上去就開，移開一小段時間才關。
 * 固定後不會因滑鼠移開而關，只能由呼叫端 close()；適用於已點進視窗輸入框，
 * 或其他元件要求打開視窗的情況。
 * 觸控裝置沒有滑鼠，hover 不反應，避免點一下先跳出視窗、要第二下才換頁。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react"

/** 滑鼠移開後多久才關（毫秒）。留時間讓滑鼠越過按鈕和視窗之間的空隙。 */
export const HOVER_PANEL_CLOSE_DELAY_MS = 150

export type HoverPanel = {
  /** 視窗現在有沒有開 */
  open: boolean
  /** 有沒有固定住 */
  pinned: boolean
  /** 展開到包住「按鈕＋視窗」的那個元素上 */
  hoverProps: { onMouseEnter: () => void; onMouseLeave: () => void }
  /** 直接打開並固定（別的元件要求打開時用） */
  openPinned: () => void
  /** 已經開著的話就固定住；沒開就什麼都不做 */
  pin: () => void
  close: () => void
}

export function useHoverPanel(): HoverPanel {
  const [mode, setMode] = useState<"closed" | "hover" | "pinned">("closed")
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const cancelTimer = useCallback(() => {
    if (closeTimer.current !== null) {
      clearTimeout(closeTimer.current)
      closeTimer.current = null
    }
  }, [])

  const onMouseEnter = useCallback(() => {
    if (!window.matchMedia("(hover: hover)").matches) {
      return
    }
    cancelTimer()
    setMode((current) => (current === "closed" ? "hover" : current))
  }, [cancelTimer])

  const onMouseLeave = useCallback(() => {
    cancelTimer()
    closeTimer.current = setTimeout(() => {
      setMode((current) => (current === "hover" ? "closed" : current))
    }, HOVER_PANEL_CLOSE_DELAY_MS)
  }, [cancelTimer])

  const openPinned = useCallback(() => {
    cancelTimer()
    setMode("pinned")
  }, [cancelTimer])

  const pin = useCallback(() => {
    cancelTimer()
    setMode((current) => (current === "closed" ? current : "pinned"))
  }, [cancelTimer])

  const close = useCallback(() => {
    cancelTimer()
    setMode("closed")
  }, [cancelTimer])

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) {
        clearTimeout(closeTimer.current)
      }
    }
  }, [])

  const hoverProps = useMemo(
    () => ({ onMouseEnter, onMouseLeave }),
    [onMouseEnter, onMouseLeave]
  )

  return {
    open: mode !== "closed",
    pinned: mode === "pinned",
    hoverProps,
    openPinned,
    pin,
    close,
  }
}
