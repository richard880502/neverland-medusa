"use client"

import { trackBeginCheckout, TrackItem } from "@lib/tracking/events"
import { useEffect, useRef } from "react"

/** 開啟結帳頁時送 begin_checkout / InitiateCheckout；換步驟不會重送。 */
export default function TrackBeginCheckout({
  items,
  value,
  analyticsValue,
}: {
  items: TrackItem[]
  value: number
  analyticsValue: number
}) {
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    trackBeginCheckout(items, value, analyticsValue)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}
