import type { IPromotionModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_COUPON_WALLET } from "../../modules/neverland-coupon-wallet"
import type NeverlandCouponWalletModuleService from "../../modules/neverland-coupon-wallet/service"
import { describePromotionForDisplay } from "../../modules/neverland-coupon-wallet/lib/describe-promotion"
import { describePromotionInvalidReason } from "../../modules/neverland-coupon-wallet/lib/promotion-validity"

export type IssueCouponSource = "self_claim" | "admin_issued"

export type IssueCouponToCustomerStepInput = {
  customerId: string
  promotionId: string
  source: IssueCouponSource
  issuedBy?: string
}

/**
 * 「發一張優惠券給某個顧客」的核心邏輯——會員自助領取、後台手動發券兩條
 * 路徑都呼叫這裡，未來如果要做生日自動發券，排程也是直接呼叫這個 step，
 * 不用另外重寫一次驗證/去重邏輯。
 *
 * 用 `createStep`（不是普通函式）是刻意的：這樣才能被未來的排程 workflow
 * 直接組合進去，不用重新包一層。
 */
export const issueCouponToCustomerStep = createStep(
  "issue-coupon-to-customer",
  async (input: IssueCouponToCustomerStepInput, { container }) => {
    const promotionModuleService = container.resolve<IPromotionModuleService>(Modules.PROMOTION)
    const promotions = await promotionModuleService.listPromotions(
      { id: [input.promotionId] },
      { relations: ["campaign", "application_method"] }
    )
    const promotion = promotions[0]

    if (!promotion) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "查無此優惠券。")
    }

    const invalidReason = describePromotionInvalidReason({
      status: promotion.status as "draft" | "active" | "inactive",
      limit: promotion.limit,
      used: promotion.used,
      campaignEndsAt: promotion.campaign?.ends_at ?? null,
    })

    if (invalidReason) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, invalidReason)
    }

    const walletService = container.resolve<NeverlandCouponWalletModuleService>(
      NEVERLAND_COUPON_WALLET
    )

    const existing = await walletService.findByCustomerAndPromotion(
      input.customerId,
      input.promotionId
    )

    if (existing) {
      throw new MedusaError(
        MedusaError.Types.DUPLICATE_ERROR,
        "您已經領取過這張優惠券。"
      )
    }

    const entry = await walletService.issueWalletEntry({
      customerId: input.customerId,
      promotionId: input.promotionId,
      code: (promotion.code ?? "").toUpperCase(),
      description: describePromotionForDisplay(promotion.application_method),
      source: input.source,
      issuedBy: input.issuedBy ?? null,
    })

    return new StepResponse(entry)
  }
)
