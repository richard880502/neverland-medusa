"use client"

import { useCallback, useEffect, useState } from "react"

/** 輪播的共用狀態：目前第幾張、切換、自動播放。首頁 banner 和登入頁照片共用。 */
export function useCarousel(count: number, autoplaySeconds: number) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)

  const goTo = useCallback(
    (next: number) => {
      if (count) setIndex(((next % count) + count) % count)
    },
    [count]
  )

  useEffect(() => {
    if (paused || count < 2 || !autoplaySeconds) return

    // 使用者在系統設定關掉動態效果時，不自動換張
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const timer = setTimeout(() => goTo(index + 1), autoplaySeconds * 1000)
    return () => clearTimeout(timer)
  }, [index, paused, count, autoplaySeconds, goTo])

  return { index, goTo, setPaused }
}
