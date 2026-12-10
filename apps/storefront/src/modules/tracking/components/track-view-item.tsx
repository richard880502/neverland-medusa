"use client"

import { trackViewItem, TrackItem } from "@lib/tracking/events"
import { useEffect, useRef } from "react"

/** 商品頁載入時送 view_item / ViewContent（每次進頁一次） */
export default function TrackViewItem({ item }: { item: TrackItem }) {
  const sentFor = useRef<string | null>(null)
  useEffect(() => {
    if (sentFor.current === item.id) return
    sentFor.current = item.id
    trackViewItem(item)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id])
  return null
}
