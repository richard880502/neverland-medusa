/**
 * DELETE /store/customers/me/wishlist/:product_id 回傳 `{ product_ids, limit }`；
 * 商品本來就不在最愛裡也算成功；需要登入（/store/customers/me 底下由 Medusa 統一驗證）。
 */

import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_WISHLIST } from "../../../../../../modules/neverland-wishlist"
import type NeverlandWishlistModuleService from "../../../../../../modules/neverland-wishlist/service"
import { WISHLIST_MAX_ITEMS } from "../../../../../../modules/neverland-wishlist/lib/limits"
import { removeWishlistProductWorkflow } from "../../../../../../workflows/remove-wishlist-product"

export const DELETE = async (
  req: MedusaStoreRequest,
  res: MedusaResponse
): Promise<void> => {
  const customerId = req.auth_context?.actor_id

  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "請先登入會員帳號才能使用我的最愛。"
    )
  }

  const productId = req.params.product_id
  const wishlist =
    req.scope.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)

  await removeWishlistProductWorkflow(req.scope).run({
    input: { customerId, productId },
  })

  res.json({
    product_ids: await wishlist.listProductIds(customerId),
    limit: WISHLIST_MAX_ITEMS,
  })
}
