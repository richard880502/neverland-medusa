import type { ICustomerModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

export type AssignDefaultCustomerGroupInput = {
  customerId: string
  groupName?: string
}

const assignDefaultCustomerGroupStep = createStep(
  "assign-default-customer-group",
  async (input: AssignDefaultCustomerGroupInput, { container }) => {
    const customerModule = container.resolve<ICustomerModuleService>(Modules.CUSTOMER)
    const customer = await customerModule.retrieveCustomer(input.customerId, {
      relations: ["groups"],
    })

    // Guest checkout remains supported. A group is assigned only after an
    // auth identity has been linked and the customer has a real account.
    if (!customer.has_account) {
      return new StepResponse({ assigned: false })
    }

    const groupName = input.groupName || "一般會員"
    const [existingGroups] = await customerModule.listAndCountCustomerGroups({
      name: groupName,
    })
    const group =
      existingGroups[0] ||
      (await customerModule.createCustomerGroups({
        name: groupName,
        metadata: {
          managed_by: "neverland-medusa",
          role: "default-member",
        },
      }))

    if (customer.groups?.some((item) => item.id === group.id)) {
      return new StepResponse({ assigned: false, groupId: group.id })
    }

    await customerModule.addCustomerToGroup({
      customer_id: customer.id,
      customer_group_id: group.id,
    })

    return new StepResponse({ assigned: true, groupId: group.id })
  }
)

export const assignDefaultCustomerGroupWorkflow = createWorkflow(
  "assign-default-customer-group",
  (input: AssignDefaultCustomerGroupInput) => {
    const result = assignDefaultCustomerGroupStep(input)
    return new WorkflowResponse(result)
  }
)
