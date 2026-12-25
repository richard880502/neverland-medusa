import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  removeWishlistProductStep,
  type ChangeWishlistStepInput,
} from "./steps/change-wishlist"

/** 會員把一件商品從我的最愛拿掉（docs/wishlist.md） */
export const removeWishlistProductWorkflow = createWorkflow(
  "remove-wishlist-product",
  (input: ChangeWishlistStepInput) => {
    removeWishlistProductStep(input)
    return new WorkflowResponse(undefined)
  }
)
