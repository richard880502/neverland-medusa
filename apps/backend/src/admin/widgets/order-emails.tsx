/**
 * 訂單詳情頁的「通知信」區塊：資料來自 Medusa 的 notification 表，列出這
 * 筆訂單寄過哪些信、寄到哪個地址、最後一次嘗試是什麼時候（系統自動重試
 * 會更新 updated_at），客服不用查資料庫就知道信有沒有寄出去。
 *
 * 「重寄」按鈕是為管理員手動補信用的：對已成功的信會先跳出確認，避免
 * 連發兩封信；寄送中的信不給按。按完一律重新抓清單，讓狀態跟後端一致。
 */

import { useState } from "react"
import { defineWidgetConfig } from "@medusajs/admin-sdk"
import {
  Button,
  Container,
  Heading,
  StatusBadge,
  Text,
  toast,
  usePrompt,
} from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { AdminOrder, DetailWidgetProps } from "@medusajs/types"

import { sdk } from "../lib/sdk"
import {
  emailBadge,
  emailHint,
  emailTitle,
  formatEmailTime,
  type OrderEmail,
} from "../lib/order-emails-display"

const OrderEmailsWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const queryClient = useQueryClient()
  const prompt = usePrompt()
  const [sendingId, setSendingId] = useState<string | null>(null)

  const { data, isLoading, isError } = useQuery({
    queryKey: ["order-emails", order.id],
    queryFn: () =>
      sdk.client.fetch<{ emails: OrderEmail[] }>(
        `/admin/orders/${order.id}/emails`
      ),
    retry: false,
    refetchOnWindowFocus: false,
  })

  const emails = data?.emails ?? []

  const handleResend = async (email: OrderEmail) => {
    // 已經寄成功的信，重寄等於再發一封給客人，先確認再送出去
    if (email.status === "success") {
      const confirmed = await prompt({
        title: "再寄一次？",
        description: `客人會再收到一封${emailTitle(email)}。`,
        confirmText: "重寄",
        cancelText: "取消",
        variant: "confirmation",
      })

      if (!confirmed) {
        return
      }
    }

    setSendingId(email.id)
    try {
      const { status } = await sdk.client.fetch<{ status: string }>(
        `/admin/orders/${order.id}/emails/${email.id}/resend`,
        { method: "POST" }
      )

      if (status === "success") {
        toast.success("已重新寄出")
      } else {
        toast.error("還是寄不出去，系統稍後會自動再試")
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重寄失敗，請稍後再試")
    } finally {
      setSendingId(null)
      await queryClient.invalidateQueries({
        queryKey: ["order-emails", order.id],
      })
    }
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading level="h2">通知信</Heading>
      </div>

      <div className="px-6 py-4 flex flex-col gap-y-4">
        {isLoading ? (
          <Text size="small" className="text-ui-fg-subtle">
            載入中…
          </Text>
        ) : isError ? (
          <Text size="small" className="text-ui-fg-error">
            讀取失敗，請重新整理頁面
          </Text>
        ) : emails.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            還沒有寄信紀錄。這個功能上線前寄出的信不會列在這裡。
          </Text>
        ) : (
          emails.map((email) => {
            const badge = emailBadge(email.status, email.delivery)
            const hint = emailHint(email)

            return (
              <div key={email.id} className="flex flex-col gap-y-2">
                <div className="flex items-center justify-between">
                  <Text size="small" weight="plus">
                    {emailTitle(email)}
                  </Text>
                  <StatusBadge color={badge.color}>{badge.label}</StatusBadge>
                </div>

                <Text size="small" className="text-ui-fg-subtle">
                  {`${email.to}・${formatEmailTime(email.updated_at)}`}
                </Text>

                {hint && (
                  <Text size="small" className="text-ui-fg-subtle">
                    {hint}
                  </Text>
                )}

                <Button
                  size="small"
                  variant="secondary"
                  className="self-start"
                  isLoading={sendingId === email.id}
                  disabled={Boolean(sendingId) || email.status === "pending"}
                  onClick={() => handleResend(email)}
                >
                  重寄
                </Button>
              </div>
            )
          })
        )}
      </div>
    </Container>
  )
}

export const config = defineWidgetConfig({
  zone: "order.details.side.after",
})

export default OrderEmailsWidget
