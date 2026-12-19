import { useSyncExternalStore } from "react"

// 浮動搜尋視窗的開關。頁首（Plasmic 的 Site Header 或備用的 Nav）和視窗本身
// 不在同一棵 React 樹裡，所以用模組層級的小狀態，不用 Context。

let isOpen = false
let mountedCount = 0
const listeners = new Set<() => void>()

const emit = () => listeners.forEach((listener) => listener())

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const openSearch = () => {
  if (isOpen) return
  isOpen = true
  emit()
}

export const closeSearch = () => {
  if (!isOpen) return
  isOpen = false
  emit()
}

/** 視窗目前是否打開 */
export const useSearchOpen = () =>
  useSyncExternalStore(
    subscribe,
    () => isOpen,
    () => false
  )

/**
 * 視窗掛上頁面時呼叫，回傳卸下時要呼叫的函式。
 * 頁面上沒有視窗時，搜尋按鈕照舊連到 /search 頁。
 */
export const registerSearchOverlay = () => {
  mountedCount += 1
  return () => {
    mountedCount -= 1
    if (mountedCount === 0) closeSearch()
  }
}

export const isSearchOverlayMounted = () => mountedCount > 0
