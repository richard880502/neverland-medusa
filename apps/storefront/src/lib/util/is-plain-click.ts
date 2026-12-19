import type { MouseEvent } from "react"

/**
 * 一般的左鍵點擊（沒按 Cmd／Ctrl／Shift／Alt）。
 * 按著這些鍵時讓瀏覽器照常處理連結，例如開新分頁。
 */
export const isPlainClick = (e: MouseEvent) =>
  e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey
