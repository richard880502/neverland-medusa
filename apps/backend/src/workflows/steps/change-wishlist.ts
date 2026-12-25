import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_WISHLIST } from "../../modules/neverland-wishlist"
import type NeverlandWishlistModuleService from "../../modules/neverland-wishlist/service"
import type { AddWishlistProductResult } from "../../modules/neverland-wishlist/service"

export type ChangeWishlistStepInput = {
  customerId: string
  productId: string
}

/**
 * 把一件商品加進會員的最愛（docs/wishlist.md）。只有上架中的商品可以收藏。
 * 已經收藏過、收藏滿了都不算錯誤，用回傳值告訴呼叫端。
 */
export const addWishlistProductStep = createStep(
  "add-wishlist-product",
  async (input: ChangeWishlistStepInput, { container }) => {
    const query = container.resolve(ContainerRegistrationKeys.QUERY)
    const { data } = await query.graph({
      entity: "product",
      fields: ["id", "status"],
      filters: { id: input.productId },
    })

    if (data[0]?.status !== "published") {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "找不到這件商品，可能已經下架。"
      )
    }

    const wishlist =
      container.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
    const result: AddWishlistProductResult = await wishlist.addProduct(
      input.customerId,
      input.productId
    )

    // 只有真的新增了一筆，後面的步驟失敗時才需要拿掉
    return new StepResponse(result, result === "added" ? input : null)
  },
  async (added, { container }) => {
    if (!added) {
      return
    }

    const wishlist =
      container.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
    await wishlist.removeProduct(added.customerId, added.productId)
  }
)

/** 把一件商品從會員的最愛拿掉。本來就不在最愛裡也算成功。 */
export const removeWishlistProductStep = createStep(
  "remove-wishlist-product",
  async (input: ChangeWishlistStepInput, { container }) => {
    const wishlist =
      container.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
    await wishlist.removeProduct(input.customerId, input.productId)

    return new StepResponse(undefined)
  }
)
