/**
 * 替一張訂單建立綠界超商物流單，保證最多只建一張。
 *
 * 三個入口共用：付款完成／貨到付款下單（auto）、排程重試（retry）、後台訂單頁
 * 的「建立物流單」（admin）。
 *
 * 主機對外網路會時通時斷（2026-12-16 好幾次連不到綠界），原本建單失敗只留 log，
 * 訂單成立了卻沒有物流單。現在失敗會留下紀錄，由 jobs/retry-logistics-orders.ts
 * 接手。為什麼重送不會重複建單，見 models/logistics-attempt.ts。
 *
 * 建單失敗用回傳值表示、不丟例外：付款和訂單流程不該因為物流單而中斷。
 */

import type {
  IOrderModuleService,
  Logger,
  MedusaContainer,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { describeError } from "../../lib/describe-error"
import { notifyStaff } from "../../lib/notify-staff"
import { loadPreorderLineItemIds } from "../../lib/preorder"
import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import {
  CREATE_PENDING_TIMEOUT_MS,
  nextCreateAttemptAt,
  shouldAlertCreateFailure,
  type CreateFailureKind,
} from "../../modules/ecpay-logistics/lib/create-retry"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"
import { inspectOrderForLogistics } from "./lib/inspect-order"
import {
  newLogisticsTradeNo,
  submitLogisticsOrder,
} from "./lib/submit-logistics-order"

export type CreateLogisticsForOrderInput = {
  orderId: string
  trigger: "auto" | "retry" | "admin"
}

export type CreateLogisticsForOrderResult = {
  /** skipped：不需要建，或目前不該建 */
  status: "created" | "failed" | "rejected" | "skipped"
  /** 給後台直接顯示 */
  message: string
}

// 給店家看的說法，原始錯誤在 log
const FAILURE_TEXT: Record<CreateFailureKind, string> = {
  network: "連不到綠界，或沒有收到綠界的回覆。",
  rate_limited: "綠界暫時限制呼叫次數，要等 30 分鐘才能再試。",
}

// 一次最多兩個綠界請求，各 15 秒
const LOCK_WAIT_SECONDS = 40

const createLogisticsForOrderStep = createStep(
  "create-logistics-for-order",
  async (input: CreateLogisticsForOrderInput, { container }) => {
    const result = await container
      .resolve(Modules.LOCKING)
      .execute(
        `ecpay-logistics:${input.orderId}`,
        () => createForOrder(container, input),
        { timeout: LOCK_WAIT_SECONDS }
      )

    return new StepResponse(result)
  }
)

async function createForOrder(
  container: MedusaContainer,
  { orderId, trigger }: CreateLogisticsForOrderInput
): Promise<CreateLogisticsForOrderResult> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const service =
    container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

  const [existing] = await service.listEcpayLogisticsAttempts({
    order_id: orderId,
  })
  const inspection = await inspectOrderForLogistics(container, orderId, {
    // 有紀錄代表先前已經確認過付款，不然不會走到建單
    paymentConfirmed: trigger === "auto" || Boolean(existing),
  })

  const close = async (
    status: "created" | "rejected",
    lastError: string | null
  ) => {
    if (existing) {
      await service.updateEcpayLogisticsAttempts({
        id: existing.id,
        status,
        last_error: lastError,
        next_attempt_at: null,
      })
    }
  }

  if (inspection.state === "not_applicable") {
    return { status: "skipped", message: "這張訂單不是超商取貨。" }
  }

  if (inspection.state === "already_created") {
    await close("created", null)
    return { status: "skipped", message: "這張訂單已經有物流單了。" }
  }

  // 含預購的訂單要等貨到齊才寄，自動建單先跳過，店家到訂單頁按「建立物流單」（docs/preorder.md）
  if (
    trigger === "auto" &&
    !existing &&
    (await loadPreorderLineItemIds(container, orderId)).length > 0
  ) {
    await notifyStaff(container, {
      key: `preorder-logistics:${orderId}`,
      resourceId: orderId,
      resourceType: "order",
      title: "預購訂單：物流單待建立",
      description: `訂單 ${orderId} 含預購商品，沒有自動建立物流單。貨到齊後到訂單頁按「建立物流單」。`,
    })
    return {
      status: "skipped",
      message: "這張訂單有預購商品，貨到齊後請在訂單頁按「建立物流單」。",
    }
  }

  if (inspection.state === "blocked") {
    await close("rejected", inspection.reason)
    return { status: "skipped", message: `${inspection.reason}。` }
  }

  const now = new Date()
  const attempt =
    existing ??
    (await service.createEcpayLogisticsAttempts({
      order_id: orderId,
      merchant_trade_no: newLogisticsTradeNo(),
      retry_started_at: now,
    }))
  const retryStartedAt =
    trigger === "admin" ? now : new Date(attempt.retry_started_at)

  // 先記下來再送：送到一半主機重啟，排程會用同一個編號接著試
  await service.updateEcpayLogisticsAttempts({
    id: attempt.id,
    status: "pending",
    attempts: attempt.attempts + 1,
    retry_started_at: retryStartedAt,
    last_attempt_at: now,
    next_attempt_at: new Date(now.getTime() + CREATE_PENDING_TIMEOUT_MS),
  })

  const outcome =
    inspection.state === "invalid"
      ? { status: "rejected" as const, message: inspection.reason }
      : await submitLogisticsOrder(container, {
          ...inspection.input,
          merchantTradeNo: attempt.merchant_trade_no,
        })

  if (outcome.status === "created") {
    await service.updateEcpayLogisticsAttempts({
      id: attempt.id,
      status: "created",
      last_error: null,
      next_attempt_at: null,
    })
    return { status: "created", message: "物流單已建立。" }
  }

  const failedAt = new Date()
  const nextAttemptAt =
    outcome.status === "failed"
      ? nextCreateAttemptAt(outcome.kind, retryStartedAt, failedAt)
      : null

  await service.updateEcpayLogisticsAttempts({
    id: attempt.id,
    status: outcome.status,
    last_error:
      outcome.status === "failed" ? FAILURE_TEXT[outcome.kind] : outcome.message,
    next_attempt_at: nextAttemptAt,
  })

  logger.error(
    `[ecpay-logistics] 訂單物流單沒有建成：order=${orderId}｜來源=${trigger}｜` +
      `${nextAttemptAt ? "會自動重試" : "需人工處理"}｜原因=${outcome.message}`
  )

  // 管理員自己按的，畫面上已經看得到結果
  if (trigger !== "admin") {
    if (outcome.status === "rejected") {
      await alertStaff(container, orderId, {
        key: `logistics-rejected:${orderId}`,
        title: "有一張物流單建不起來，需要處理",
        detail: `${outcome.message}。排除問題後，到訂單頁按「建立物流單」。`,
      })
    } else if (shouldAlertCreateFailure(retryStartedAt, failedAt)) {
      await alertStaff(container, orderId, {
        key: `logistics-delayed:${orderId}`,
        title: "有一張物流單超過 30 分鐘還沒建成",
        detail: "連不到綠界，系統會繼續嘗試到滿 24 小時。可以到訂單頁查看或手動建立。",
      })
    }
  }

  return {
    status: outcome.status,
    message:
      outcome.status === "rejected"
        ? outcome.message
        : `${FAILURE_TEXT[outcome.kind]}系統稍後會自動再試。`,
  }
}

/** 同一個 key 只會提醒一次 */
async function alertStaff(
  container: MedusaContainer,
  orderId: string,
  alert: { key: string; title: string; detail: string }
): Promise<void> {
  let code: unknown
  try {
    const order = await container
      .resolve<IOrderModuleService>(Modules.ORDER)
      .retrieveOrder(orderId, { select: ["id", "display_id", "metadata"] })
    code = order.metadata?.order_code ?? order.display_id
  } catch (error) {
    container
      .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      .warn(`[ecpay-logistics] 推送後台提醒失敗：${describeError(error)}`)
    return
  }

  await notifyStaff(container, {
    key: alert.key,
    triggerType: "logistics.failed",
    resourceId: orderId,
    resourceType: "order",
    title: alert.title,
    description: `訂單 ${code}：${alert.detail}`,
  })
}

export const createLogisticsForOrderWorkflow = createWorkflow(
  "create-logistics-for-order",
  (input: CreateLogisticsForOrderInput) =>
    new WorkflowResponse(createLogisticsForOrderStep(input))
)
