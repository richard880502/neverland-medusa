/**
 * 管理員確認「這筆訂單的非信用卡付款，已經自己在綠界商家後台手動退款了」。
 *
 * 背景：ATM／超商代碼／超商條碼是消費者臨櫃/轉帳付現，綠界完全沒有線上
 * 退款 API（見 ecpay-payment/service.ts 的 refundPayment()），Medusa 的
 * 「Cancel order」在這種付款方式上會一直失敗——因為 cancelOrderWorkflow
 * 內建的退款步驟一定會呼叫 refundPayment()，而它會明確報錯而不是悄悄回傳
 * 成功（否則 Medusa 會記錄「已退款」，但實際上沒有任何 API 真的把錢退給
 * 客人，這比讓訂單卡住危險得多）。
 *
 * 這一步就是那個安全的例外窗口：管理員自己在綠界後台把錢退了之後，回來
 * Medusa 按這個「確認已手動退款」的動作，把確認時間寫進該筆付款的
 * `data.ecpay_manual_refund_confirmed_at`。refundPayment() 只有看到這個
 * 欄位才會放行——退款動作本身仍然是人工做的，只是「取消訂單」跟「錢真的
 * 退了」這兩件事還是綁在一起，不會因為卡住就讓管理員被迫繞過安全檢查。
 *
 * 只處理「非信用卡、已請款、還沒取消、還沒被標記確認」的付款，其餘
 * （信用卡、還沒請款、已經確認過）都跳過不動——冪等，重複按這個按鈕
 * 不會有副作用。
 */

import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import type { IPaymentModuleService, RemoteQueryFunction, UpdatePaymentDTO } from "@medusajs/framework/types"

export type ConfirmEcpayManualRefundInput = {
  orderId: string
}

export type ConfirmEcpayManualRefundResult = {
  confirmed_count: number
}

type PaymentCandidate = {
  id: string
  provider_id: string
  captured_at: string | null
  canceled_at: string | null
  data: Record<string, unknown> | null
}

export const confirmEcpayManualRefundStep = createStep(
  "confirm-ecpay-manual-refund",
  async (input: ConfirmEcpayManualRefundInput, { container }) => {
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const { data: orders } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "payment_collections.payments.id",
        "payment_collections.payments.provider_id",
        "payment_collections.payments.captured_at",
        "payment_collections.payments.canceled_at",
        "payment_collections.payments.data",
      ],
      filters: { id: input.orderId },
    })

    const order = orders[0] as
      | { payment_collections?: Array<{ payments?: PaymentCandidate[] }> }
      | undefined

    const payments =
      order?.payment_collections?.flatMap((pc) => pc.payments ?? []) ?? []

    const paymentModuleService = container.resolve<IPaymentModuleService>(Modules.PAYMENT)
    let confirmedCount = 0

    for (const payment of payments) {
      const paymentType = String(payment.data?.ecpay_payment_type ?? "")

      if (paymentType.startsWith("Credit")) {
        continue // 信用卡走真正的退款 API，不需要（也不該）這個手動確認
      }
      if (!payment.captured_at || payment.canceled_at) {
        continue // 還沒請款、或已經取消的付款，跟「需要退款」無關
      }
      if (payment.data?.ecpay_manual_refund_confirmed_at) {
        continue // 已經確認過，冪等跳過
      }

      // `UpdatePaymentDTO` 的型別定義只開放 `id`（@medusajs/types 疏漏——
      // 底層的 payment-module.js 直接把整包 data 轉呼叫 MikroORM 的
      // update()，`data` 這個 jsonb 欄位實際上收得進去，只是型別沒開放，
      // 跟 assign-order-code.ts 處理 custom_display_id 的情況一樣，
      // 用 `as` 補一個型別斷言，不是繞過真正的資料驗證。
      await paymentModuleService.updatePayment({
        id: payment.id,
        data: {
          ...payment.data,
          ecpay_manual_refund_confirmed_at: new Date().toISOString(),
        },
      } as UpdatePaymentDTO)
      confirmedCount += 1
    }

    // 沒有補償：這是管理員明確的手動確認動作，不是系統自動判斷，回滾只會
    // 讓「已經真的手動退款」這件事又變成沒有紀錄，比保留確認時間更危險。
    return new StepResponse({ confirmed_count: confirmedCount })
  }
)
