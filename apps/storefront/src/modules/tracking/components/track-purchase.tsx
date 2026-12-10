"use client"

import { trackPurchase, PurchaseData } from "@lib/tracking/events"
import { useEffect } from "react"

/** 訂單確認頁：送 purchase / Purchase / Google Ads 轉換（同一張訂單只送一次） */
export default function TrackPurchase({ data }: { data: PurchaseData }) {
  useEffect(() => {
    trackPurchase(data)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.orderId])
  return null
}
