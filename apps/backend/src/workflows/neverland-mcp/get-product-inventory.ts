import type { RemoteQueryFunction } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

export type GetProductInventoryInput = {
  product_id: string
}

export type VariantInventory = {
  variant_id: string
  title: string
  sku: string | null
  locations: Array<{
    location_id: string
    stocked_quantity: number
    reserved_quantity: number
    available_quantity: number
  }>
}

const getProductInventoryStep = createStep(
  "get-product-inventory",
  async (input: GetProductInventoryInput, { container }) => {
    const query = container.resolve<RemoteQueryFunction>(ContainerRegistrationKeys.QUERY)

    const { data: variants } = await query.graph({
      entity: "variants",
      fields: [
        "id",
        "title",
        "sku",
        "inventory_items.inventory.location_levels.*",
      ],
      filters: { product_id: input.product_id },
    })

    const result: VariantInventory[] = variants.map((variant) => {
      const locations = (variant.inventory_items ?? [])
        .filter((item) => item != null)
        .flatMap(
          (item) =>
            (item.inventory?.location_levels ?? [])
              .filter((level) => level != null)
              .map((level) => ({
                location_id: level.location_id,
                stocked_quantity: Number(level.stocked_quantity),
                reserved_quantity: Number(level.reserved_quantity),
                available_quantity:
                  Number(level.stocked_quantity) -
                  Number(level.reserved_quantity),
              }))
        )

      return {
        variant_id: variant.id,
        title: variant.title,
        sku: variant.sku ?? null,
        locations,
      }
    })

    return new StepResponse(result)
  }
)

export const getProductInventoryWorkflow = createWorkflow(
  "get-product-inventory",
  (input: GetProductInventoryInput) => {
    const result = getProductInventoryStep(input)
    return new WorkflowResponse(result)
  }
)
