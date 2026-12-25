/* 會員帳號被刪除時，把他的最愛紀錄一起刪掉，不留下沒有主人的資料。 */
import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { NEVERLAND_WISHLIST } from "../modules/neverland-wishlist"
import type NeverlandWishlistModuleService from "../modules/neverland-wishlist/service"

export default async function wishlistCustomerDeletedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const wishlist =
    container.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
  const removed = await wishlist.removeAllForCustomer(data.id)

  if (removed > 0) {
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
    logger.info(`[wishlist] 會員帳號刪除，一併移除 ${removed} 筆最愛紀錄`)
  }
}

export const config: SubscriberConfig = {
  event: "customer.deleted",
}
