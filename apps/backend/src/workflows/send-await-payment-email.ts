/**
 * 「請完成付款」信——訂單因為非同步付款方式（ATM／CVS／BARCODE）提早建立
 * 時寄送，見 subscribers/order-placed.ts 依 payment_status 分流的判斷。
 *
 * 跟 send-order-confirmation.ts 是同一種「查訂單 -> 送信」結構，多一步查
 * 這筆訂單對應的 ECPay payment session，把 `data.ecpay_payment_info`
 * （虛擬帳號／繳費代碼／條碼＋繳費期限）撈出來給信件範本顯示。
 *
 * 兩段查詢刻意分開（先查 order_payment_collection 拿 payment_collection_id，
 * 再用 Payment 模組的 service 直接查 payment session），不是圖方便——
 * `query.graph()` 混合巢狀點名兩張底層表各自才有的欄位在這個專案已經踩過
 * 至少一次地雷（見 get-order-by-merchant-trade-no.ts 檔頭的完整說明），
 * 這裡不重蹈覆轍。
 */

import type { IPaymentModuleService, RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { useQueryGraphStep } from "@medusajs/medusa/core-flows"

import { buildTrackOrderLink } from "../lib/customer-links"
import { ECPAY_PROVIDER_ID } from "../modules/ecpay-payment/lib/provider-id"
import { sendNotificationStep } from "./steps/send-notification"

type WorkflowInput = {
  id: string
}

type EcpayPaymentInfoForEmail = {
  method: string
  bank_code?: string
  v_account?: string
  payment_no?: string
  barcode_1?: string
  barcode_2?: string
  barcode_3?: string
  expire_date?: string
}

const getEcpayPaymentInfoForOrderStep = createStep(
  "get-ecpay-payment-info-for-order",
  async (input: { orderId: string }, { container }) => {
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)
    const paymentModule = container.resolve<IPaymentModuleService>(Modules.PAYMENT)

    const { data: orderPaymentCollections } = await query.graph({
      entity: "order_payment_collection",
      fields: ["payment_collection_id"],
      filters: { order_id: input.orderId },
    })

    const paymentCollectionId = orderPaymentCollections[0]?.payment_collection_id

    if (!paymentCollectionId) {
      return new StepResponse<EcpayPaymentInfoForEmail | null>(null)
    }

    const sessions = await paymentModule.listPaymentSessions({
      payment_collection_id: paymentCollectionId,
      provider_id: ECPAY_PROVIDER_ID,
    })

    const sessionWithInfo = sessions.find(
      (session) => (session.data as Record<string, unknown> | undefined)?.ecpay_payment_info
    )

    const info = sessionWithInfo?.data?.ecpay_payment_info as
      | EcpayPaymentInfoForEmail
      | undefined

    return new StepResponse<EcpayPaymentInfoForEmail | null>(info ?? null)
  }
)

export const sendAwaitPaymentEmailWorkflow = createWorkflow(
  "send-await-payment-email",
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
        "customer.*",
      ],
      filters: { id },
      options: {
        throwIfKeyNotFound: true,
      },
    })

    const paymentInfo = getEcpayPaymentInfoForOrderStep({ orderId: id })

    const emailKey = transform({ id }, (data) => `await-payment:${data.id}`)

    const trackOrderUrl = transform({ orders }, ({ orders: [order] }) =>
      order.email
        ? buildTrackOrderLink(
            String(order.metadata?.order_code ?? order.display_id),
            order.email
          )
        : ""
    )

    const notification = when(
      { orders, paymentInfo },
      (data) => !!data.orders[0].email && !!data.paymentInfo
    ).then(() => {
      return sendNotificationStep([
        {
          to: orders[0].email!,
          channel: "email",
          template: "await-payment",
          idempotency_key: emailKey,
          resource_id: orders[0].id,
          resource_type: "order",
          data: {
            order: orders[0],
            paymentInfo,
            trackOrderUrl,
          },
        },
      ])
    })

    return new WorkflowResponse({
      notification,
    })
  }
)
