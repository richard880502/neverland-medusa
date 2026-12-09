import type { IPromotionModuleService } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * 代碼 → promotion id。查無此碼要能明確回應「查無此優惠碼」，跟
 * issue-coupon-to-customer.ts 內部「這張券無法使用」是兩種不同的錯誤
 * 情境，故意分開成獨立的 step，讓會員自助領取（claim-coupon.ts）跟後台
 * 發券（admin-issue-coupon.ts，用代碼比用內部 id 對管理員更好操作)
 * 共用同一個查詢邏輯，不要各自寫一次。
 */
export const resolvePromotionIdByCodeStep = createStep(
  "resolve-promotion-id-by-code",
  async (input: { code: string }, { container }) => {
    const promotionModuleService = container.resolve<IPromotionModuleService>(Modules.PROMOTION)
    const promotions = await promotionModuleService.listPromotions({
      code: [input.code.toUpperCase()],
    })
    const promotion = promotions[0]

    if (!promotion) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "查無此優惠碼。")
    }

    return new StepResponse(promotion.id)
  }
)
