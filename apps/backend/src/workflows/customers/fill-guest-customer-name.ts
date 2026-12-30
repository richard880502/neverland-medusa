import type {
  ICustomerModuleService,
  RemoteQueryFunction,
} from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  resolveGuestNameFill,
  type GuestNameAddressLike,
  type GuestNameCustomerLike,
} from "./lib/guest-customer-name"

export type FillGuestCustomerNameInput = {
  orderId: string
}

export type FillGuestCustomerNameResult = {
  filled: boolean
  customerId?: string
}

type OrderForGuestName = {
  customer?: (GuestNameCustomerLike & { id: string }) | null
  shipping_address?: GuestNameAddressLike | null
}

/**
 * 訪客訂單成立後，把收件人姓名補進顧客資料，後台訂單列表才看得到名字。
 * 要不要補的規則在 lib/guest-customer-name.ts。
 */
const fillGuestCustomerNameStep = createStep(
  "fill-guest-customer-name",
  async (input: FillGuestCustomerNameInput, { container }) => {
    const query = container.resolve<RemoteQueryFunction>(
      ContainerRegistrationKeys.QUERY
    )
    const customerModule = container.resolve<ICustomerModuleService>(
      Modules.CUSTOMER
    )

    const { data: orders } = await query.graph({
      entity: "order",
      fields: [
        "id",
        "customer.id",
        "customer.has_account",
        "customer.first_name",
        "customer.last_name",
        "shipping_address.first_name",
        "shipping_address.last_name",
      ],
      filters: { id: input.orderId },
    })

    const order = orders[0] as OrderForGuestName | undefined
    const customer = order?.customer
    const fill = resolveGuestNameFill(customer, order?.shipping_address)

    if (!customer || !fill) {
      return new StepResponse<FillGuestCustomerNameResult>({ filled: false })
    }

    await customerModule.updateCustomers(customer.id, fill)

    return new StepResponse<FillGuestCustomerNameResult>({
      filled: true,
      customerId: customer.id,
    })
  },
  async (result, { container }) => {
    if (!result?.filled || !result.customerId) {
      return
    }

    const customerModule = container.resolve<ICustomerModuleService>(
      Modules.CUSTOMER
    )

    // 只有原本姓名都是空的才會補，所以復原就是清回空白
    await customerModule.updateCustomers(result.customerId, {
      first_name: null,
      last_name: null,
    })
  }
)

export const fillGuestCustomerNameWorkflow = createWorkflow(
  "fill-guest-customer-name",
  (input: FillGuestCustomerNameInput) => {
    const result = fillGuestCustomerNameStep(input)
    return new WorkflowResponse(result)
  }
)
