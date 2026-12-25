import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  addWishlistProductStep,
  type ChangeWishlistStepInput,
} from "./steps/change-wishlist"

/** 會員把一件商品加進我的最愛（docs/wishlist.md） */
export const addWishlistProductWorkflow = createWorkflow(
  "add-wishlist-product",
  (input: ChangeWishlistStepInput) => {
    const result = addWishlistProductStep(input)
    return new WorkflowResponse(result)
  }
)
