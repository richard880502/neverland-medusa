import { MedusaError } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import {
  submitLogisticsOrder,
  type CreateEcpayLogisticsOrderInput,
} from "./lib/submit-logistics-order"

/**
 * 呼叫綠界 /Express/Create 建立 C2C 物流訂單，並把結果存進資料庫。
 *
 * 給 POST /admin/ecpay-logistics/orders 直接指定內容建單用；訂單要建物流單請用
 * createLogisticsForOrderWorkflow，它會防止重複並自動重試。
 *
 * **這個 step 沒有補償**：物流單一旦在綠界那邊建立就是既成事實，回滾成「沒有
 * 這張物流單」只會讓我們的資料與綠界不一致，反而更難處理。
 */
const createLogisticsOrderStep = createStep(
  "create-logistics-order",
  async (input: CreateEcpayLogisticsOrderInput, { container }) => {
    const outcome = await submitLogisticsOrder(container, input)

    if (outcome.status !== "created") {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        outcome.message
      )
    }

    return new StepResponse(outcome.result)
  }
)

export const createEcpayLogisticsOrderWorkflow = createWorkflow(
  "create-ecpay-logistics-order",
  (input: CreateEcpayLogisticsOrderInput) => {
    const result = createLogisticsOrderStep(input)
    return new WorkflowResponse(result)
  }
)
