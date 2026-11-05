/**
 * 公開、唯讀的頁面版面 JSON 讀取 API，給 storefront 首頁與 Puck 編輯器
 * 讀取目前已發佈的版面。刻意不放 PUT/POST -- 寫入只能走 /admin 那支
 * （需要後台登入），這支路由不處理任何寫入。
 */

import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

import { NEVERLAND_PAGE_CONTENT } from "../../../../modules/neverland-page-content"
import type NeverlandPageContentModuleService from "../../../../modules/neverland-page-content/service"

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
