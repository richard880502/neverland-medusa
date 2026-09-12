import { ModuleProvider, Modules } from "@medusajs/framework/utils"

import NeverlandAdminAlertProviderService from "./service"

export default ModuleProvider(Modules.NOTIFICATION, {
  services: [NeverlandAdminAlertProviderService],
})
