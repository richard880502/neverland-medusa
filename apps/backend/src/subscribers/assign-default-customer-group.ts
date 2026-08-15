import type {
  SubscriberArgs,
  SubscriberConfig,
} from "@medusajs/framework"
import { assignDefaultCustomerGroupWorkflow } from "../workflows/customers/assign-default-customer-group"

export default async function assignDefaultCustomerGroupHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await assignDefaultCustomerGroupWorkflow(container).run({
    input: {
      customerId: data.id,
      groupName: process.env.DEFAULT_CUSTOMER_GROUP_NAME || "一般會員",
    },
  })
}

export const config: SubscriberConfig = {
  // New accounts emit customer.created. Existing guest customers that are
  // upgraded to registered accounts emit customer.updated.
  event: ["customer.created", "customer.updated"],
}
