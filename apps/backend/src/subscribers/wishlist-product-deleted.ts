/* 商品被刪除時，把所有會員對它的收藏一起刪掉。下架（還可能重新上架）的商品不在這裡處理，規則見 docs/wishlist.md。 */
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { NEVERLAND_WISHLIST } from "../modules/neverland-wishlist"
import type NeverlandWishlistModuleService from "../modules/neverland-wishlist/service"

export default async function wishlistProductDeletedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const wishlist =
    container.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
  const removed = await wishlist.removeAllForProduct(data.id)

  if (removed > 0) {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    logger.info(`[wishlist] 商品刪除，一併移除 ${removed} 筆最愛紀錄`)
  }
}

export const config: SubscriberConfig = {
  event: "product.deleted",
}
