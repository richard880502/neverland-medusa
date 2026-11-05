/**
 * Puck 拖拉編輯器用來讀寫頁面版面 JSON 的後台 API。
 *
 * 驗證由框架自動處理 -- /admin 前綴統一套用 authenticate("user", [...])，
 * 比照 neverland-settings 的路由，這裡不需要、也不該自己加驗證邏輯。
 * 這是刻意的存取控管：Puck 編輯器本身（/editor）在 storefront 是公開路由，
 * 但「發佈」這個寫入動作一定要帶 Medusa 後台登入的 token 才能打這支 API。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"

import { NEVERLAND_PAGE_CONTENT } from "../../../../modules/neverland-page-content"
import type NeverlandPageContentModuleService from "../../../../modules/neverland-page-content/service"
import { upsertNeverlandPageContentWorkflow } from "../../../../workflows/neverland-page-content/upsert-page-content"

export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const service = req.scope.resolve<NeverlandPageContentModuleService>(
    NEVERLAND_PAGE_CONTENT
  )

  const data = await service.getBySlug(req.params.slug)

  res.json({ slug: req.params.slug, data })
}

export const PUT = async (
  req: MedusaRequest,
  res: MedusaResponse
): Promise<void> => {
  const body = (req.body ?? {}) as { data?: unknown }

  if (!body.data || typeof body.data !== "object" || Array.isArray(body.data)) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "data 必須是物件")
  }

  const { result } = await upsertNeverlandPageContentWorkflow(req.scope).run({
    input: {
      slug: req.params.slug,
      data: body.data as Record<string, unknown>,
    },
  })

  res.json({ slug: req.params.slug, data: result })
}
