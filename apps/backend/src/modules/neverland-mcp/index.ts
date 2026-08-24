import { Module } from "@medusajs/framework/utils"

import NeverlandMcpModuleService from "./service"

export const NEVERLAND_MCP = "neverland_mcp"

export default Module(NEVERLAND_MCP, {
  service: NeverlandMcpModuleService,
})
