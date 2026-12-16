import type {
  MedusaNextFunction,
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { ECPAY_PROVIDER_ID } from "../../modules/ecpay-payment/lib/provider-id"
import { ECPAY_PAYMENT_ATTEMPTS } from "../../modules/ecpay-payment-attempts"
import { firstCheckAt } from "../../modules/ecpay-payment-attempts/lib/check-schedule"
import type EcpayPaymentAttemptsModuleService from "../../modules/ecpay-payment-attempts/service"

type PaymentSessionRow = {
  id: string
  provider_id: string
  data: Record<string, unknown> | null
}

type PaymentCollectionRow = {
  id: string
  payment_sessions: PaymentSessionRow[] | null
}

type AttemptSeed = {
  merchant_trade_no: string
  session_id: string
  amount: number
  payment_method: string
}

/** 萬用 middleware 的 req.params 可能是空的，編號從原始網址取 */
const paymentCollectionIdFromUrl = (originalUrl: string): string | null => {
  const path = originalUrl.split("?")[0]
  const match = path.match(/payment-collections\/([^/?#]+)/)

  return match?.[1] ?? null
}

const collectSeeds = (collection: PaymentCollectionRow): AttemptSeed[] => {
  const seeds: AttemptSeed[] = []

  for (const session of collection.payment_sessions ?? []) {
    if (session.provider_id !== ECPAY_PROVIDER_ID) continue

    const data = session.data ?? {}
    const merchantTradeNo = data.merchantTradeNo
    if (typeof merchantTradeNo !== "string" || merchantTradeNo.length === 0) {
      continue
    }

    seeds.push({
      merchant_trade_no: merchantTradeNo,
      session_id: session.id,
      amount: Number(data.amount),
      payment_method:
        typeof data.payment_method === "string"
          ? data.payment_method
          : "Credit",
    })
  }

  return seeds
}

/**
 * 把送給綠界的 MerchantTradeNo 記下來，回呼遺失時才有東西可以查。
 *
 * 掛在建立付款 session 的 Medusa 核心路由上，包住 res.json：狀態碼小於 300
 * 時先寫入編號再送出原本的 body，客人不會帶著一個我們沒存過的編號去綠界。
 * 寫入失敗只記 log，不擋結帳；回應一定只送一次。
 */
export async function recordEcpayPaymentAttempt(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction
): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const collectionId = paymentCollectionIdFromUrl(req.originalUrl)

  if (!collectionId) {
    next()
    return
  }

  const originalJson = res.json.bind(res)

  res.json = ((body: unknown) => {
    if (res.statusCode >= 300) {
      return originalJson(body)
    }

    void (async () => {
      try {
        await recordAttempts(req, collectionId)
      } catch (error) {
        logger.error(
          `[ecpay] 記錄付款編號失敗 payment_collection_id=${collectionId}：${
            error instanceof Error ? error.message : String(error)
          }`
        )
      } finally {
        originalJson(body)
      }
    })()

    return res
  }) as typeof res.json

  next()
}

async function recordAttempts(req: MedusaRequest, collectionId: string) {
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const attempts =
    req.scope.resolve<EcpayPaymentAttemptsModuleService>(
      ECPAY_PAYMENT_ATTEMPTS
    )

  const { data } = await query.graph({
    entity: "payment_collection",
    fields: [
      "id",
      "payment_sessions.id",
      "payment_sessions.provider_id",
      "payment_sessions.data",
    ],
    filters: { id: collectionId },
  })

  const collection = (data as unknown as PaymentCollectionRow[])[0]
  if (!collection) return

  const seeds = collectSeeds(collection)
  if (seeds.length === 0) return

  const unique = seeds.filter(
    (seed, index) =>
      seeds.findIndex(
        (other) => other.merchant_trade_no === seed.merchant_trade_no
      ) === index
  )

  const stored = await attempts.listEcpayPaymentAttempts({
    merchant_trade_no: { $in: unique.map((seed) => seed.merchant_trade_no) },
  })
  const known = new Set(stored.map((attempt) => attempt.merchant_trade_no))

  const pending = unique.filter(
    (seed) => !known.has(seed.merchant_trade_no)
  )
  if (pending.length === 0) return

  const now = new Date()

  await attempts.createEcpayPaymentAttempts(
    pending.map((seed) => ({
      merchant_trade_no: seed.merchant_trade_no,
      session_id: seed.session_id,
      payment_collection_id: collectionId,
      amount: seed.amount,
      payment_method: seed.payment_method,
      next_check_at: firstCheckAt(now),
    }))
  )
}
