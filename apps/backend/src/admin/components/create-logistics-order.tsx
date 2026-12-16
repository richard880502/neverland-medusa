/**
 * 訂單詳情頁的「建立物流單」區塊。
 *
 * 自動建單失敗（最常見是主機連不到綠界）時，管理員需要看得到失敗原因，
 * 也要能自己補建，所以後端的 can_create/reason/attempt 直接攤開顯示。
 */

import { useState } from "react"
import { Button, StatusBadge, Text, toast, usePrompt } from "@medusajs/ui"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { sdk } from "../lib/sdk"
import {
  attemptBadge,
  attemptHint,
  type LogisticsAttempt,
} from "../lib/logistics-attempt-display"
import { formatEmailTime } from "../lib/order-emails-display"

type LogisticsAttemptResponse = {
  can_create: boolean
  reason: string | null
  attempt: LogisticsAttempt | null
}

type CreateLogisticsResponse = {
  status: "created" | "failed" | "rejected" | "skipped"
  message: string
}

export const CreateLogisticsOrder = ({
  orderId,
  onCreated,
}: {
  orderId: string
  onCreated: () => Promise<unknown>
}) => {
  const queryClient = useQueryClient()
  const prompt = usePrompt()
  const [isCreating, setIsCreating] = useState(false)

  const { data, isLoading, isError } = useQuery({
    queryKey: ["order-logistics-attempt", orderId],
    queryFn: () =>
      sdk.client.fetch<LogisticsAttemptResponse>(
        `/admin/orders/${orderId}/logistics`
      ),
    retry: false,
    refetchOnWindowFocus: false,
  })

  const attempt = data?.attempt ?? null
  const canCreate = data?.can_create ?? false
  const reason = data?.reason ?? null

  const handleCreate = async () => {
    // 建單會在綠界真的開一張寄件單，先確認再送出去
    const confirmed = await prompt({
      title: "建立綠界物流單？",
      description:
        "會用這張訂單的收件門市和金額，向綠界建立寄件單。已經建好的不會重複建立。",
      confirmText: "建立",
      cancelText: "返回",
      variant: "confirmation",
    })

    if (!confirmed) {
      return
    }

    setIsCreating(true)
    try {
      const { status, message } =
        await sdk.client.fetch<CreateLogisticsResponse>(
          `/admin/orders/${orderId}/logistics`,
          { method: "POST" }
        )

      if (status === "created") {
        toast.success(message)
      } else {
        toast.error(message)
      }
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "建立失敗，請稍後再試"
      )
    } finally {
      setIsCreating(false)
      await queryClient.invalidateQueries({
        queryKey: ["order-logistics-attempt", orderId],
      })
      await onCreated()
    }
  }

  if (isLoading) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        載入中…
      </Text>
    )
  }

  if (isError) {
    return (
      <Text size="small" className="text-ui-fg-error">
        讀取失敗，請重新整理頁面
      </Text>
    )
  }

  if (!attempt && !canCreate) {
    return (
      <Text size="small" className="text-ui-fg-subtle">
        {reason ?? "此訂單目前沒有超商取貨物流單。"}
      </Text>
    )
  }

  const badge = attempt ? attemptBadge(attempt.status) : null
  // 沒有按鈕時別叫管理員去按；pending 例外，排程會自己接著試
  const showHint = canCreate || attempt?.status === "pending"
  const hint = attempt && showHint ? attemptHint(attempt) : ""

  return (
    <div className="flex flex-col gap-y-2">
      {attempt && badge ? (
        <>
          <div className="flex items-center justify-between">
            <Text size="small" className="text-ui-fg-subtle">
              物流單
            </Text>
            <StatusBadge color={badge.color}>{badge.label}</StatusBadge>
          </div>

          {attempt.last_error && (
            <Text size="small" className="text-ui-fg-error">
              {attempt.last_error}
            </Text>
          )}

          {hint && (
            <Text size="small" className="text-ui-fg-subtle">
              {hint}
            </Text>
          )}

          {attempt.last_attempt_at && (
            <Text size="small" className="text-ui-fg-subtle">
              {`已嘗試 ${attempt.attempts} 次・最後一次 ${formatEmailTime(
                attempt.last_attempt_at
              )}`}
            </Text>
          )}

          {/* reason 和 last_error 常常是同一句，重複顯示只是雜訊 */}
          {reason && reason !== attempt.last_error && (
            <Text size="small" className="text-ui-fg-subtle">
              {reason}
            </Text>
          )}
        </>
      ) : (
        <Text size="small" className="text-ui-fg-subtle">
          還沒有建立物流單。
        </Text>
      )}

      {canCreate && (
        <Button
          size="small"
          variant="secondary"
          className="self-start"
          isLoading={isCreating}
          onClick={handleCreate}
        >
          建立物流單
        </Button>
      )}
    </div>
  )
}
