/**
 * 付款通知遺失時的補救排程。
 *
 * 訂單只在綠界的伺服器端回呼抵達時才成立；那條線斷了，回呼就永久遺失，
 * 客人付了錢、我們卻沒有訂單。Medusa 在客人重選付款方式時會刪掉舊的
 * payment session，所以送出去的 MerchantTradeNo 必須留在自己的表格裡，
 * 排程才問得到綠界「這筆到底付了沒有」。
 */

import type {
  Logger,
  MedusaContainer,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { notifyStaff } from "../lib/notify-staff"
import { describeError } from "../lib/describe-error"
import { ECPAY_PAYMENT_ATTEMPTS } from "../modules/ecpay-payment-attempts"
import type EcpayPaymentAttemptsModuleService from "../modules/ecpay-payment-attempts/service"
import {
  nextCheckAt,
  retryCheckAt,
} from "../modules/ecpay-payment-attempts/lib/check-schedule"
import {
  isAsyncPaymentMethod,
  type EcpayPaymentMethod,
} from "../modules/ecpay-payment/lib/ecpay-aio"
import { parseExpireDate } from "../modules/ecpay-payment/lib/expire-date"
import { loadEcpayQueryOptions } from "../modules/ecpay-payment/lib/load-query-options"
import {
  queryTradeInfo,
  type QueryTradeInfoOptions,
} from "../modules/ecpay-payment/lib/query-trade-info"
import { getOrderIdForSessionWorkflow } from "../workflows/ecpay/get-order-id-for-session"
import { settleEcpayPayment } from "../workflows/ecpay/settle-payment"

const MAX_BATCH = 20

type Attempt = {
  id: string
  merchant_trade_no: string
  session_id: string
  amount: number
  payment_method: string
  status: "open" | "settled" | "closed" | "attention"
  checks: number
  failures: number
  created_at: Date
  next_check_at: Date | null
}

type SessionRow = {
  id: string
  data?: {
    merchantTradeNo?: string
    ecpay_merchant_trade_no?: string
    ecpay_payment_info?: { expire_date?: string }
  }
  payment?: { captured_at: Date | null } | null
}

type Outcome = "settled" | "open" | "closed" | "attention"

type Ctx = {
  container: MedusaContainer
  logger: Logger
  service: EcpayPaymentAttemptsModuleService
  options: QueryTradeInfoOptions
  now: Date
}

/** 已付款但我們補不了訂單：交給人工，不再自己重試 */
async function markAttention(
  ctx: Ctx,
  attempt: Attempt,
  reason: string,
  detail?: string,
  failures = attempt.failures
): Promise<Outcome> {
  await ctx.service.updateEcpayPaymentAttempts({
    id: attempt.id,
    status: "attention",
    failures,
    last_error: detail ?? reason,
    next_check_at: null,
    last_checked_at: ctx.now,
  })
  ctx.logger.error(
    `[ecpay-reconcile] ${attempt.merchant_trade_no} 待人工處理：${reason}${
      detail ? `（${detail}）` : ""
    }`
  )
  await notifyStaff(ctx.container, {
    key: `ecpay-payment-attention:${attempt.merchant_trade_no}`,
    triggerType: "ecpay.payment_without_order",
    resourceId: attempt.merchant_trade_no,
    resourceType: "payment",
    title: "客人已付款，但沒有成立訂單",
    description: `綠界編號 ${attempt.merchant_trade_no}，金額 NT$${attempt.amount}。${reason}。請到綠界後台核對，再聯絡客人補單或退款。`,
  })
  return "attention"
}

function expireDateOf(session: SessionRow | undefined): Date | null {
  const value = session?.data?.ecpay_payment_info?.expire_date
  return typeof value === "string" ? parseExpireDate(value) : null
}

async function reconcileOne(
  ctx: Ctx,
  attempt: Attempt
): Promise<Outcome> {
  const { data } = await ctx.container
    .resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "payment_session",
      fields: ["id", "status", "data", "payment.id", "payment.captured_at"],
      filters: { id: attempt.session_id },
    })

  const session = data[0] as SessionRow | undefined
  const { result } = await getOrderIdForSessionWorkflow(ctx.container).run({
    input: { sessionId: attempt.session_id },
  })

  const current =
    !!session &&
    (session.data?.merchantTradeNo === attempt.merchant_trade_no ||
      session.data?.ecpay_merchant_trade_no === attempt.merchant_trade_no)

  // 訂單與收款都已經在，只是通知沒送到：不必再問綠界
  if (current && result.orderId && session?.payment?.captured_at) {
    await ctx.service.updateEcpayPaymentAttempts({
      id: attempt.id,
      status: "settled",
      next_check_at: null,
      last_checked_at: ctx.now,
    })
    return "settled"
  }

  const answer = await queryTradeInfo(attempt.merchant_trade_no, ctx.options)

  // 查詢失敗不代表沒付款，這裡絕對不能把 attempt 關掉
  if (!answer.ok) {
    await ctx.service.updateEcpayPaymentAttempts({
      id: attempt.id,
      last_error: answer.reason,
      next_check_at: retryCheckAt({ createdAt: attempt.created_at, now: ctx.now }),
      last_checked_at: ctx.now,
    })
    return "open"
  }

  if (answer.tradeStatus !== "1") {
    const next = nextCheckAt({
      createdAt: attempt.created_at,
      now: ctx.now,
      isAsync: isAsyncPaymentMethod(
        attempt.payment_method as EcpayPaymentMethod
      ),
      expiresAt: expireDateOf(session),
    })

    await ctx.service.updateEcpayPaymentAttempts({
      id: attempt.id,
      checks: attempt.checks + 1,
      status: next ? "open" : "closed",
      next_check_at: next,
      last_checked_at: ctx.now,
    })
    return next ? "open" : "closed"
  }

  const raw = answer.raw

  if (Number(raw.TradeAmt) !== attempt.amount) {
    return markAttention(ctx, attempt, "綠界金額與訂單不同")
  }

  // 客人重選過付款方式，購物車可能已經變了：自動補單風險太高，留給人工
  if (!current) {
    return markAttention(ctx, attempt, "付款後購物車已重新選擇付款方式")
  }

  try {
    const settled = await settleEcpayPayment(ctx.container, {
      sessionId: attempt.session_id,
      merchantTradeNo: attempt.merchant_trade_no,
      ecpayTradeNo: raw.TradeNo,
      amount: attempt.amount,
      rtnCode: "1",
      rtnMsg: "主動查詢確認已付款",
      paidAt: raw.PaymentDate,
      paymentType: raw.PaymentType,
    })

    await ctx.service.updateEcpayPaymentAttempts({
      id: attempt.id,
      status: "settled",
      next_check_at: null,
      last_checked_at: ctx.now,
    })
    ctx.logger.warn(
      `[ecpay-reconcile] ${attempt.merchant_trade_no} 遺失付款通知，已補成立訂單 ${settled.orderId}`
    )
    return "settled"
  } catch (error) {
    const failures = attempt.failures + 1
    // 連續三次補不起來就不是暫態問題，再重試只是浪費，改通知人工
    if (failures >= 3) {
      return markAttention(
        ctx,
        attempt,
        "訂單無法自動成立",
        describeError(error),
        failures
      )
    }

    await ctx.service.updateEcpayPaymentAttempts({
      id: attempt.id,
      failures,
      last_error: describeError(error),
      next_check_at: retryCheckAt({ createdAt: attempt.created_at, now: ctx.now }),
      last_checked_at: ctx.now,
    })
    return "open"
  }
}

export default async function reconcileEcpayPaymentsJob(
  container: MedusaContainer
): Promise<void> {
  const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
  const service = container.resolve<EcpayPaymentAttemptsModuleService>(
    ECPAY_PAYMENT_ATTEMPTS
  )
  const now = new Date()

  const due = await service.listEcpayPaymentAttempts(
    { status: "open", next_check_at: { $lte: now } },
    { order: { next_check_at: "ASC" }, take: MAX_BATCH }
  )

  if (due.length === 0) {
    return
  }

  const options = await loadEcpayQueryOptions(container)
  if (!options) {
    return
  }

  const ctx: Ctx = { container, logger, service, options, now }
  const counts = { settled: 0, open: 0, closed: 0, attention: 0 }

  for (const attempt of due) {
    try {
      counts[(await reconcileOne(ctx, attempt as Attempt))] += 1
    } catch (error) {
      const reason = describeError(error)
      logger.error(
        `[ecpay-reconcile] ${attempt.merchant_trade_no} 處理失敗：${reason}`
      )
      // 不排重試時間的話，下一輪又會立刻拿起同一筆再炸一次
      try {
        await ctx.service.updateEcpayPaymentAttempts({
          id: attempt.id,
          last_error: reason,
          next_check_at: retryCheckAt({ createdAt: attempt.created_at, now }),
          last_checked_at: now,
        })
      } catch (updateError) {
        logger.warn(
          `[ecpay-reconcile] ${attempt.merchant_trade_no} 更新重試時間失敗：${describeError(
            updateError
          )}`
        )
      }
    }
  }

  logger.info(
    `[ecpay-reconcile] 檢查 ${due.length} 筆：已付款 ${counts.settled}、仍未付款 ${counts.open}、停止追問 ${counts.closed}、待人工 ${counts.attention}`
  )
}

export const config = {
  name: "reconcile-ecpay-payments",
  schedule: "*/2 * * * *",
}
