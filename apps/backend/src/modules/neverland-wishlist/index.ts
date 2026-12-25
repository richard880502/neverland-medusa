import { Module } from "@medusajs/framework/utils"

import NeverlandWishlistModuleService from "./service"

/**
 * 會員的「我的最愛」——記哪位會員收藏了哪件商品。Medusa 沒有內建這個功能。
 * 商品的名稱、價錢、庫存一律即時查 Product 模組，這個模組只存「誰收藏了
 * 哪件」。規則見 docs/wishlist.md。
 */
export const NEVERLAND_WISHLIST = "neverland_wishlist"

export default Module(NEVERLAND_WISHLIST, {
  service: NeverlandWishlistModuleService,
})
