/**
 * GET 回傳 `{ product_ids, limit }`，POST body：
 * `{ "product_id": "prod_..." }` 回傳 `{ result, product_ids, limit }`。
 *
 * 需要登入：/store/customers/me 底下的路徑由 Medusa 統一驗證會員身分。
 * 規則見 docs/wishlist.md。
 */

import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_WISHLIST } from "../../../../../modules/neverland-wishlist"
import type NeverlandWishlistModuleService from "../../../../../modules/neverland-wishlist/service"
import { WISHLIST_MAX_ITEMS } from "../../../../../modules/neverland-wishlist/lib/limits"
import { addWishlistProductWorkflow } from "../../../../../workflows/add-wishlist-product"

const requireCustomerId = (req: MedusaStoreRequest<unknown>): string => {
  const customerId = req.auth_context?.actor_id

  if (!customerId) {
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "請先登入會員帳號才能使用我的最愛。"
    )
  }

  return customerId
}

export const GET = async (
  req: MedusaStoreRequest<unknown>,
  res: MedusaResponse
): Promise<void> => {
  const customerId = requireCustomerId(req)
  const wishlist =
    req.scope.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)

  res.json({
    product_ids: await wishlist.listProductIds(customerId),
    limit: WISHLIST_MAX_ITEMS,
  })
}

export const POST = async (
  req: MedusaStoreRequest<{ product_id?: unknown }>,
  res: MedusaResponse
): Promise<void> => {
  const customerId = requireCustomerId(req)
  const rawProductId = req.body?.product_id

  if (
    typeof rawProductId !== "string" ||
    rawProductId.trim().length === 0 ||
    rawProductId.trim().length > 100
  ) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "請指定要收藏的商品。"
    )
  }

  const productId = rawProductId.trim()
  const wishlist =
    req.scope.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)

  // 只有上架中的商品可以收藏，檢查在 workflow 的步驟裡
  const { result } = await addWishlistProductWorkflow(req.scope).run({
    input: { customerId, productId },
  })

  // 前台靠 result 顯示提示，不用解析錯誤訊息
  res.json({
    result,
    product_ids: await wishlist.listProductIds(customerId),
    limit: WISHLIST_MAX_ITEMS,
  })
}
