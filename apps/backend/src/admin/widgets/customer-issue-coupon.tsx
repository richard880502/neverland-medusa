/**
 * 顧客詳情頁的「發送優惠券」小工具——輸入一個現有的促銷碼，直接發給這個
 * 顧客的錢包，不用顧客自己輸入代碼領取。跟會員自助領取（/store/
 * coupon-wallet/claim）共用同一套核心邏輯
 * （workflows/steps/issue-coupon-to-customer.ts），差別只在 source 欄位。
 */

import { useState } from "react"
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { Alert, Button, Input, Text } from "@medusajs/ui"
import { useQueryClient } from "@tanstack/react-query"
import type { AdminCustomer, DetailWidgetProps } from "@medusajs/types"

import { sdk } from "../lib/sdk"

const CustomerIssueCouponWidget = ({
  data: customer,
}: DetailWidgetProps<AdminCustomer>) => {
  const queryClient = useQueryClient()
  const [code, setCode] = useState("")
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [issuedCode, setIssuedCode] = useState<string | null>(null)

  const handleIssue = async () => {
    if (!code.trim()) {
      return
    }

    setIsSubmitting(true)
    setError(null)
    try {
      await sdk.client.fetch(`/admin/customers/${customer.id}/issue-coupon`, {
        method: "POST",
        body: { code: code.trim() },
      })
      setIssuedCode(code.trim().toUpperCase())
      setCode("")
      await queryClient.invalidateQueries({ queryKey: ["customers"] })
    } catch (err) {
      setError(err instanceof Error ? err.message : "發送失敗，請確認優惠碼是否正確。")
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Alert variant="info" className="mb-4">
      <Text size="small" weight="plus">
        發送優惠券給這位顧客
      </Text>
      <Text size="small" className="mt-1">
        輸入一個現有的促銷碼，會直接加進這位顧客的優惠券錢包，不用他自己
        輸入代碼領取。促銷碼要先在「行銷 → 促銷活動」建立好。
      </Text>
      <div className="mt-2 flex gap-2">
        <Input
          size="small"
          placeholder="促銷碼"
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
        <Button
          size="small"
          variant="secondary"
          isLoading={isSubmitting}
          onClick={handleIssue}
        >
          發送
        </Button>
      </div>
      {error && (
        <Text size="small" className="mt-2 text-ui-fg-error">
          {error}
        </Text>
      )}
      {issuedCode && (
        <Text size="small" className="mt-2">
          已發送優惠券「{issuedCode}」給這位顧客。
        </Text>
      )}
    </Alert>
  )
}

export const config = defineWidgetConfig({
  zone: "customer.details.before",
})

export default CustomerIssueCouponWidget
