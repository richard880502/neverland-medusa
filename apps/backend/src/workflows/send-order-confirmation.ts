/**
 * 訂單成立後寄送確認信。由 subscribers/order-placed.ts 監聽 `order.placed`
 * 事件觸發。
 *
 * fields 全部是頂層欄位或用 `.* ` 萬用字元取整個關聯——**不要**把 items 底下
 * 的個別欄位（product_title／quantity／unit_price…）拆開列，那是已經實測
 * 驗證過的地雷：`query.graph()` 混合點名 OrderItem 與 OrderLineItem 兩張底層
 * 表各自才有的欄位時，會回傳沒有正確合併過的資料（quantity 變 undefined、
 * total 少算商品金額）。詳見
 * workflows/ecpay/get-order-by-merchant-trade-no.ts 檔案開頭的完整說明與
 * 已實測過的驗證記錄——這裡沿用同一個安全的欄位列法。
 */

import { buildTrackOrderLink } from "../lib/customer-links"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"

import { isCodOrder } from "../modules/cod-payment/lib/is-cod-order"
import { isBankTransferOrder } from "../modules/bank-transfer-payment/lib/is-bank-transfer-order"
import {
  getBankTransferInfo,
  type BankTransferInfo,
} from "../modules/bank-transfer-payment/lib/get-bank-transfer-info"
import { BANK_TRANSFER_ORDER_NOTICE } from "../modules/bank-transfer-payment/lib/constants"
import { sendNotificationStep } from "./steps/send-notification"
import type { Logger } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { describeError } from "../lib/describe-error"
import { loadPreorderLineItemIds } from "../lib/preorder"

// 貨到付款（pp_cod_cod）訂單的信要寫「取貨付款」，不是付款說明
const detectCodOrderStep = createStep(
  "detect-cod-order-for-confirmation",
  async (input: { id: string }, { container }) =>
    new StepResponse(await isCodOrder(container, input.id))
)

// 銀行轉帳訂單的信要附匯款資訊（戶名／銀行／帳號）與等待收款的說明；
// 不是銀行轉帳就回 null
const loadBankTransferStep = createStep(
  "load-bank-transfer",
  async (input: { id: string }, { container }) => {
    if (!(await isBankTransferOrder(container, input.id))) {
      return new StepResponse<
        (BankTransferInfo & { notice: string }) | null
      >(null)
    }
    const info = await getBankTransferInfo(container)
    return new StepResponse({ ...info, notice: BANK_TRANSFER_ORDER_NOTICE })
  }
)

// 信裡標出預購品項；查不到就當沒有預購，確認信照寄
const loadPreorderItemIdsStep = createStep(
  "load-preorder-item-ids",
  async (input: { id: string }, { container }) => {
    try {
      return new StepResponse(
        await loadPreorderLineItemIds(container, input.id)
      )
    } catch (error) {
      container
        .resolve<Logger>(ContainerRegistrationKeys.LOGGER)
        .warn(
          `[order-confirmation] 查不到預購品項，信裡不標示：order=${input.id}｜${describeError(error)}`
        )
      return new StepResponse<string[]>([])
    }
  }
)

type WorkflowInput = {
  id: string
}

export const sendOrderConfirmationWorkflow = createWorkflow(
  "send-order-confirmation",
  ({ id }: WorkflowInput) => {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: [
        "id",
        "display_id",
        "metadata",
        "email",
        "currency_code",
        "total",
        "subtotal",
        "discount_total",
        "shipping_total",
        "tax_total",
        "items.*",
        "shipping_address.*",
        "shipping_methods.*",
        "customer.*",
      ],
      filters: { id },
      options: {
        throwIfKeyNotFound: true,
      },
    })

    const isCashOnDelivery = detectCodOrderStep({ id })
    const bankTransfer = loadBankTransferStep({ id })
    const preorderItemIds = loadPreorderItemIdsStep({ id })

    // 訪客訂單查詢頁（[medusa_order_status]，2026-09-08 新增）的網址組合邏輯
    // 集中在這裡，不要直接寫在下面 sendNotificationStep 呼叫裡——跟
    // send-password-reset-email.ts 建 resetUrl 同一個慣例，字串組合要包在
    // transform() 裡面。訂單編號用 metadata.order_code，跟前台/信件其他
    // 地方一致，沒有的話（理論上不會發生，order.placed 觸發前
    // assign-order-code 一定已經跑過）退回 display_id 避免連結完全空白。
    const emailData = transform({ orders }, (data) => {
      const order = data.orders[0]
      const orderCode =
        (order.metadata?.order_code as string | undefined) ??
        String(order.display_id)

      return {
        order,
        emailKey: `order-placed:${order.id}`,
        trackOrderUrl: order.email
          ? buildTrackOrderLink(orderCode, order.email)
          : "",
      }
    })

    const notification = when({ emailData }, (data) => !!data.emailData.order.email).then(
      () => {
        return sendNotificationStep([
          {
            to: emailData.order.email!,
            channel: "email",
            template: "order-placed",
            idempotency_key: emailData.emailKey,
            resource_id: emailData.order.id,
            resource_type: "order",
            data: {
              order: emailData.order,
              trackOrderUrl: emailData.trackOrderUrl,
              isCashOnDelivery,
              bankTransfer,
              preorderItemIds,
            },
          },
        ])
      }
    )

    return new WorkflowResponse({
      notification,
    })
  }
)
