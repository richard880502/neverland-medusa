import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_COUPON_WALLET } from "../../modules/neverland-coupon-wallet"
import type NeverlandCouponWalletModuleService from "../../modules/neverland-coupon-wallet/service"

export type MarkCouponWalletUsedInput = {
  customerId: string
  codes: string[]
  orderId: string
}

/**
 * 訂單成立後，把這個顧客錢包裡對應的優惠券標記成已使用。找不到對應的
 * 未使用紀錄就靜默略過（訂單用的促銷碼客人不是從錢包領的，或者已經被
 * 標記過)——不是錯誤，不用讓 order.placed 這條路徑因為這個而失敗。
 */
export const markCouponWalletUsedStep = createStep(
  "mark-coupon-wallet-used",
  async (input: MarkCouponWalletUsedInput, { container }) => {
    const walletService = container.resolve<NeverlandCouponWalletModuleService>(
      NEVERLAND_COUPON_WALLET
    )
    const now = new Date()
    const markedIds: string[] = []

    for (const code of input.codes) {
      const entry = await walletService.findUnusedByCustomerAndCode(
        input.customerId,
        code
      )
      if (!entry) {
        continue
      }
      await walletService.markUsed(entry.id as string, {
        orderId: input.orderId,
        usedAt: now,
      })
      markedIds.push(entry.id as string)
    }

    return new StepResponse({ markedIds })
  }
)
