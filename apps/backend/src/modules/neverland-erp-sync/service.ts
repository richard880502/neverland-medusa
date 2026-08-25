import { MedusaService } from "@medusajs/framework/utils"

import ErpOrderSync from "./models/erp-order-sync"

class NeverlandErpSyncModuleService extends MedusaService({
  ErpOrderSync,
}) {}

export default NeverlandErpSyncModuleService
