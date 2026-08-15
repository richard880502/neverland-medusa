import { Module } from "@medusajs/framework/utils"

import NeverlandSettingsModuleService from "./service"

/**
 * 模組名稱同時是 container 的解析 key（透過 defineJoinerConfig 變成 serviceName）。
 *
 * 刻意不用 `Modules.SETTINGS` —— 那個名稱已被第一方的 @medusajs/settings
 * 模組佔用（它管的是後台版面/檢視設定，不是通用的應用程式設定），撞名會壞掉。
 */
export const NEVERLAND_SETTINGS = "neverland_settings"

export default Module(NEVERLAND_SETTINGS, {
  service: NeverlandSettingsModuleService,
})
