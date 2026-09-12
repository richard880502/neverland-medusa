/**
 * 顧客詳情頁的「修復 Email 驗證狀態」按鈕。
 *
 * 只在真的可能需要時才出現：已註冊會員（has_account）、但 metadata 裡
 * 沒有 email_verified_at。這個狀態理論上不該長期存在——正常流程一驗證
 * 完就會立刻寫入——只有在 confirm-customer-email-verification 那個
 * workflow「Medusa 已標記已驗證、但後續步驟沒跑完」時才會卡在這裡（見
 * workflows/steps/repair-customer-email-verification.ts 的完整說明，
 * 2026-09-09 部署空窗期就真的發生過一次）。
 *
 * 點下去**不會重新觸發 Email 驗證**（Medusa 不允許對已驗證的帳號重來），
 * 只是補做「假設驗證已經成功」之後該做的事：寫入 email_verified_at、
 * 把同 email 底下的訪客訂單過戶過來、刪除多餘的訪客顧客紀錄。冪等，
 * 可以放心重複按。
 */

import { useState } from "react"
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Alert, Button, Text } from "@medusajs/ui"
import { useQueryClient } from "@tanstack/react-query"
import type { AdminCustomer, DetailWidgetProps } from "@medusajs/types"

import { sdk } from "../lib/sdk"

const CustomerRepairEmailVerificationWidget = ({
  data: customer,
}: DetailWidgetProps<AdminCustomer>) => {
  const queryClient = useQueryClient()
  const [isRepairing, setIsRepairing] = useState(false)
  const [result, setResult] = useState<{
    reattached_order_count: number
    removed_guest_customer_count: number
  } | null>(null)

  const isVerified = Boolean((customer.metadata as Record<string, unknown> | null)?.email_verified_at)

  if (!customer.has_account || isVerified) {
    return null
  }

  const handleRepair = async () => {
    setIsRepairing(true)
    try {
      const response = await sdk.client.fetch<{
        reattached_order_count: number
        removed_guest_customer_count: number
      }>(`/admin/customers/${customer.id}/repair-email-verification`, {
        method: "POST",
      })
      setResult(response)
      await queryClient.invalidateQueries({ queryKey: ["customers"] })
    } finally {
      setIsRepairing(false)
    }
  }

  return (
    <Alert variant="warning" className="mb-4">
      <Text size="small" weight="plus">
        這個會員帳號沒有 Email 已驗證的紀錄
      </Text>
      <Text size="small" className="mt-1">
        如果這個人已經完成過 Email 驗證信的確認、但系統紀錄沒有跟上（例如
        點了驗證信卻沒看到訪客訂單過戶過來，重寄驗證信也一直報錯），可以
        用下方按鈕手動補上——這不會重新寄驗證信或重新驗證，只是補做
        「驗證已通過」之後該做的事：標記已驗證、把同 email 的訪客訂單過戶
        過來、清掉多餘的訪客顧客紀錄。如果這個人根本還沒驗證過信箱，
        請先確認他有沒有收到驗證信，不要直接按這個按鈕。
      </Text>
      <Button
        size="small"
        variant="secondary"
        className="mt-2"
        isLoading={isRepairing}
        onClick={handleRepair}
      >
        手動修復 Email 驗證狀態
      </Button>
      {result && (
        <Text size="small" className="mt-2">
          完成：過戶了 {result.reattached_order_count} 筆訂單，清除了{" "}
          {result.removed_guest_customer_count} 筆訪客顧客紀錄。
        </Text>
      )}
    </Alert>
  )
}

export const config = defineWidgetConfig({
  zone: "customer.details.before",
})

export default CustomerRepairEmailVerificationWidget
