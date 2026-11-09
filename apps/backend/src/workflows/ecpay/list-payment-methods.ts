import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  ECPAY_ATM_EXPIRE_DAYS,
  ECPAY_BARCODE_EXPIRE_DAYS,
  ECPAY_PAYMENT_METHODS,
  normalizePaymentMethod,
} from "../../modules/ecpay-payment/lib/ecpay-aio"
import { NEVERLAND_SETTINGS } from "../../modules/neverland-settings"
import type NeverlandSettingsModuleService from "../../modules/neverland-settings/service"

export type EcpayPaymentMethodView = {
  /** 建立 payment session 時要放進 data.payment_method 的值 */
  value: string
  label: string
  description: string
  /** true 代表先取號、之後才繳費，訂單不會當下成立 */
  is_async: boolean
  /** 繳費期限（天）。信用卡沒有這個概念，是 null。 */
  expire_days: number | null
}

/** 讀後台設定裡的天數，讀不到或不合法就用綠界預設值 */
function resolveDays(
  raw: unknown,
  envValue: string | undefined,
  range: { min: number; max: number; default: number }
): number {
  const source = typeof raw === "string" && raw !== "" ? raw : envValue
  const parsed = Number(source)

  if (!Number.isFinite(parsed) || parsed <= 0) {
    return range.default
  }

  return Math.min(Math.max(Math.round(parsed), range.min), range.max)
}

/**
 * 列出目前開放的綠界付款方式，給前台渲染結帳選項。
 *
 * 清單本身是程式碼裡的白名單（lib/ecpay-aio.ts），後台設定只能**縮小**它 ——
 * 沒開通的付款方式就算寫進設定也不會憑空出現，避免前台顯示了一個
 * 綠界那端其實會拒絕的選項。
 */
const listPaymentMethodsStep = createStep(
  "list-payment-methods",
  async (_input: Record<string, never>, { container }) => {
    let stored: Record<string, unknown> = {}

    try {
      const settings =
        container.resolve<NeverlandSettingsModuleService>(NEVERLAND_SETTINGS)
      stored = await settings.getGroup("ecpay")
    } catch (error) {
      // 讀不到設定不該讓結帳頁掛掉，退回「全部開放」即可，但要留紀錄
      const logger = container.resolve<Logger>(ContainerRegistrationKeys.LOGGER)
      logger.warn(
        `[ecpay] 讀取付款方式設定失敗，改用預設白名單：${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    const rawEnabled =
      (typeof stored.enabled_payment_methods === "string" &&
        stored.enabled_payment_methods) ||
      process.env.ECPAY_ENABLED_PAYMENT_METHODS ||
      ""

    const enabled = rawEnabled
      .split(",")
      .map((entry) => normalizePaymentMethod(entry))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))

    const atmDays = resolveDays(
      stored.atm_expire_days,
      process.env.ECPAY_ATM_EXPIRE_DAYS,
      ECPAY_ATM_EXPIRE_DAYS
    )
    const barcodeDays = resolveDays(
      stored.barcode_expire_days,
      process.env.ECPAY_BARCODE_EXPIRE_DAYS,
      ECPAY_BARCODE_EXPIRE_DAYS
    )

    const methods: EcpayPaymentMethodView[] = ECPAY_PAYMENT_METHODS.filter(
      (method) => enabled.length === 0 || enabled.includes(method.value)
    ).map((method) => ({
      value: method.value,
      label: method.label,
      description: method.description,
      is_async: method.async,
      expire_days:
        method.value === "ATM"
          ? atmDays
          : method.value === "BARCODE"
            ? barcodeDays
            : null,
    }))

    return new StepResponse(methods)
  }
)

export const listEcpayPaymentMethodsWorkflow = createWorkflow(
  "list-ecpay-payment-methods",
  () => {
    const result = listPaymentMethodsStep({})
    return new WorkflowResponse(result)
  }
)
