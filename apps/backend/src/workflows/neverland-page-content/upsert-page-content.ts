import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { NEVERLAND_PAGE_CONTENT } from "../../modules/neverland-page-content"
import type NeverlandPageContentModuleService from "../../modules/neverland-page-content/service"

export type UpsertPageContentInput = {
  slug: string
  data: Record<string, unknown>
}

/**
 * 寫入放在 workflow step（不是直接在 API route 呼叫服務），理由同
 * neverland-settings 的 update-settings workflow：這個專案的 eslint 規則
 * 強制要求（@medusajs/no-service-mutations-in-api-route），也讓發佈失敗時
 * 能把版面還原成發佈前的樣子。
 */
const upsertPageContentStep = createStep(
  "upsert-page-content",
  async (input: UpsertPageContentInput, { container }) => {
    const service = container.resolve<NeverlandPageContentModuleService>(
      NEVERLAND_PAGE_CONTENT
    )

    const previous = await service.getBySlug(input.slug)

    const result = await service.upsert(input.slug, input.data)

    return new StepResponse<Record<string, unknown>, {
      slug: string
      previous: Record<string, unknown> | null
    }>(result, { slug: input.slug, previous })
  },
  async (compensateInput, { container }) => {
    if (!compensateInput) {
      return
    }

    const service = container.resolve<NeverlandPageContentModuleService>(
      NEVERLAND_PAGE_CONTENT
    )

    if (compensateInput.previous) {
      await service.upsert(compensateInput.slug, compensateInput.previous)
    }
  }
)

export const upsertNeverlandPageContentWorkflow = createWorkflow(
  "upsert-neverland-page-content",
  (input: UpsertPageContentInput) => {
    const result = upsertPageContentStep(input)
    return new WorkflowResponse(result)
  }
)
