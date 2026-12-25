/*
 * GET /admin/products/:id/wishlist-count 回傳 `{ product_id, count }`，給商品頁的「我的最愛」小工具用（admin/widgets/product-wishlist-count.tsx）；
 * /admin 底下由 Medusa 統一驗證管理員身分。
 */
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { NEVERLAND_WISHLIST } from "../../../../../modules/neverland-wishlist"
import type NeverlandWishlistModuleService from "../../../../../modules/neverland-wishlist/service"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const wishlist =
    req.scope.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
  const productId = req.params.id
  res.json({
    product_id: productId,
    count: await wishlist.countByProduct(productId),
  })
}
