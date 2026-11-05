import { Module } from "@medusajs/framework/utils"

import NeverlandPageContentModuleService from "./service"

export const NEVERLAND_PAGE_CONTENT = "neverland_page_content"

export default Module(NEVERLAND_PAGE_CONTENT, {
  service: NeverlandPageContentModuleService,
})
