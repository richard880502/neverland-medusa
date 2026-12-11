import { MedusaService } from "@medusajs/framework/utils"

import ErpOrderSync from "./models/erp-order-sync"
import ErpStockSyncRun from "./models/erp-stock-sync-run"
import ErpOrderCancellation from "./models/erp-order-cancellation"
import ErpProductCandidate from "./models/erp-product-candidate"

class NeverlandErpSyncModuleService extends MedusaService({
  ErpOrderSync,
  ErpStockSyncRun,
  ErpOrderCancellation,
  ErpProductCandidate,
}) {}

export default NeverlandErpSyncModuleService
