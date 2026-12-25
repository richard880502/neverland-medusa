import type { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  ProductStatus,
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
 * 把這位會員最愛裡「已經下架或被刪除」的商品拿掉，回傳拿掉幾筆。
 *
 * 下架的商品平常會留著（重新上架就會回到清單），但會員看不到、也拿不掉它們。
 * 所以只在收藏滿了、要再加新商品的時候才清，免得看不到的東西佔住名額。
 */
async function removeUnavailableProducts(
  container: MedusaContainer,
  customerId: string
): Promise<number> {
  const wishlist =
    container.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
  const savedIds = await wishlist.listProductIds(customerId)
  if (savedIds.length === 0) {
    return 0
  }

  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "product",
    fields: ["id"],
    filters: { id: savedIds, status: ProductStatus.PUBLISHED },
    pagination: { take: savedIds.length },
  })
  const published = new Set(data.map((product) => product.id))

  return wishlist.removeProducts(
    customerId,
    savedIds.filter((id) => !published.has(id))
  )
}

/**
 * 把一件商品加進會員的最愛（docs/wishlist.md）。只有上架中的商品可以收藏。
 * 已經收藏過、收藏滿了都不算錯誤，用回傳值告訴呼叫端。
 *
 * 收藏滿了會先清掉已下架的商品再試一次。清掉的不會在失敗時補回來：
 * 它們本來就不會顯示，補回來沒有意義。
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

    if (data[0]?.status !== ProductStatus.PUBLISHED) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        "找不到這件商品，可能已經下架。"
      )
    }

    const wishlist =
      container.resolve<NeverlandWishlistModuleService>(NEVERLAND_WISHLIST)
    let result: AddWishlistProductResult = await wishlist.addProduct(
      input.customerId,
      input.productId
    )
    if (result === "limit_reached") {
      const freed = await removeUnavailableProducts(container, input.customerId)
      if (freed > 0) {
        result = await wishlist.addProduct(input.customerId, input.productId)
      }
    }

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
