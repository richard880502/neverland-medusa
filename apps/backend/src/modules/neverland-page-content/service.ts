import { MedusaService } from "@medusajs/framework/utils"

import NeverlandPageContent from "./models/page-content"

class NeverlandPageContentModuleService extends MedusaService({
  NeverlandPageContent,
}) {
  async getBySlug(slug: string): Promise<Record<string, unknown> | null> {
    const rows = await this.listNeverlandPageContents({ slug })
    const row = rows[0] as { data: Record<string, unknown> } | undefined
    return row?.data ?? null
  }

  async upsert(
    slug: string,
    data: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const existing = await this.listNeverlandPageContents({ slug })

    if (existing.length) {
      await this.updateNeverlandPageContents({
        selector: { slug },
        data: { data },
      })
    } else {
      await this.createNeverlandPageContents([{ slug, data }])
    }

    return data
  }
}

export default NeverlandPageContentModuleService
