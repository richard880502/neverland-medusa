import type { IPromotionModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_COUPON_WALLET } from "../../modules/neverland-coupon-wallet"
import type NeverlandCouponWalletModuleService from "../../modules/neverland-coupon-wallet/service"
import { isPromotionCurrentlyClaimable } from "../../modules/neverland-coupon-wallet/lib/promotion-validity"
import {
  classifyWalletEntry,
  type WalletTab,
} from "../../modules/neverland-coupon-wallet/lib/wallet-classification"

export type ListCouponWalletInput = {
  customerId: string
}

export type CouponWalletEntryView = {
  id: string
  code: string
  description: string | null
  claimed_at: string
  used_at: string | null
  order_id: string | null
}

export type CouponWalletResult = Record<WalletTab, CouponWalletEntryView[]>

/**
 * 查會員的優惠券錢包並分成三個分頁——有效性是即時查（見
 * lib/promotion-validity.ts 開頭的說明，不快取 status/limit/used/到期日
 * 這些會變動的欄位），一次批次查用到的 promotion，不是一筆一筆查。
 */
export const listCouponWalletStep = createStep(
  "list-coupon-wallet",
  async (input: ListCouponWalletInput, { container }) => {
    const walletService = container.resolve<NeverlandCouponWalletModuleService>(
      NEVERLAND_COUPON_WALLET
    )
    const entries = (await walletService.listByCustomer(input.customerId)) as Array<{
      id: string
      promotion_id: string
      code: string
      description: string | null
      claimed_at: Date | string
      used_at: Date | string | null
      order_id: string | null
    }>

    const result: CouponWalletResult = { available: [], used: [], expired: [] }

    if (entries.length === 0) {
      return new StepResponse(result)
    }

    const promotionModuleService = container.resolve<IPromotionModuleService>(Modules.PROMOTION)
    const uniquePromotionIds = Array.from(
      new Set(entries.map((entry) => entry.promotion_id))
    )
    const promotions = await promotionModuleService.listPromotions(
      { id: uniquePromotionIds },
      { relations: ["campaign"] }
    )
    const validityByPromotionId = new Map<string, boolean>()
    for (const promotion of promotions) {
      validityByPromotionId.set(
        promotion.id,
        isPromotionCurrentlyClaimable({
          status: promotion.status as "draft" | "active" | "inactive",
          limit: promotion.limit,
          used: promotion.used,
          campaignEndsAt: promotion.campaign?.ends_at ?? null,
        })
      )
    }

    for (const entry of entries) {
      // 促銷碼被刪除（找不到對應紀錄）一律視為失效，不是可用。
      const isValid = validityByPromotionId.get(entry.promotion_id) ?? false
      const tab = classifyWalletEntry({ used_at: entry.used_at }, isValid)

      result[tab].push({
        id: entry.id,
        code: entry.code,
        description: entry.description,
        claimed_at:
          entry.claimed_at instanceof Date
            ? entry.claimed_at.toISOString()
            : entry.claimed_at,
        used_at:
          entry.used_at instanceof Date
            ? entry.used_at.toISOString()
            : entry.used_at,
        order_id: entry.order_id,
      })
    }

    return new StepResponse(result)
  }
)
