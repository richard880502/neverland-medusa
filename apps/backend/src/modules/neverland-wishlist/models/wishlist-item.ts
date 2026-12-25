import { model } from "@medusajs/framework/utils"

/**
 * 一筆「某位會員收藏了某件商品」。這個模組唯一的資料表。
 *
 * 收藏的單位是商品，不是尺寸／顏色（規格）：規格被刪掉重建時編號會變，
 * 收藏到規格的話客人的最愛會跟著消失。
 *
 * 取消收藏是直接刪掉這一列（不是軟刪除），重複按愛心不會累積資料。
 */
const WishlistItem = model
  .define("wishlist_item", {
    id: model.id().primaryKey(),
    customer_id: model.text(),
    product_id: model.text(),
  })
  .indexes([
    // 同一位會員同一件商品只能有一筆
    { on: ["customer_id", "product_id"], unique: true },
    // 「我的最愛有哪些」
    { on: ["customer_id"] },
    // 「這件商品有幾個人收藏」
    { on: ["product_id"] },
  ])

export default WishlistItem
