import { ModuleProvider, Modules } from "@medusajs/framework/utils"

import NeverlandNotificationProviderService from "./service"

export default ModuleProvider(Modules.NOTIFICATION, {
  services: [NeverlandNotificationProviderService],
})
