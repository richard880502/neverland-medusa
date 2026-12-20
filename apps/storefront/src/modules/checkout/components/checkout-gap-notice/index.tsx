"use client"

import { CHECKOUT_GAP_STEP, type CheckoutGap } from "@lib/util/checkout-readiness"
import { usePathname, useRouter } from "next/navigation"

const GAP_TEXT: Record<CheckoutGap, { message: string; action: string }> = {
  recipient: {
    message: "還沒填收件資料（姓名、手機），填好才能送出訂單。",
    action: "去填寫",
  },
  delivery: {
    message: "還沒選運送方式，選好才能送出訂單。",
    action: "去選擇",
  },
}

/**
 * 顯示在「送出訂單」按鈕下方，說明還缺少哪些資料，並帶顧客回到該步驟。
 * 按鈕停用時點擊沒有反應，因此這則提示必須始終可見。
 */
const CheckoutGapNotice = ({
  gap,
  "data-testid": dataTestId,
}: {
  gap: CheckoutGap | null
  "data-testid"?: string
}) => {
  const router = useRouter()
  const pathname = usePathname()

  if (!gap) return null

  const { message, action } = GAP_TEXT[gap]

  return (
    <div
      className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-small-regular text-rose-500"
      role="status"
      data-testid={dataTestId}
    >
      <span>{message}</span>
      <button
        type="button"
        onClick={() => router.push(pathname + "?step=" + CHECKOUT_GAP_STEP[gap])}
        className="text-ui-fg-interactive underline hover:text-ui-fg-interactive-hover"
      >
        {action}
      </button>
    </div>
  )
}

export default CheckoutGapNotice
