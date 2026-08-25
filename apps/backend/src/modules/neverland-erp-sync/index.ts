import { Module } from "@medusajs/framework/utils"

import NeverlandErpSyncModuleService from "./service"

export const NEVERLAND_ERP_SYNC = "neverland_erp_sync"

export default Module(NEVERLAND_ERP_SYNC, {
  service: NeverlandErpSyncModuleService,
})
