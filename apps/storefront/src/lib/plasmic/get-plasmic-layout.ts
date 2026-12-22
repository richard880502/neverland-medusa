import "server-only"
import path from "node:path"
import { cache } from "react"

import type { ComponentRenderData } from "@plasmicapp/loader-nextjs"

import { fileCopyStore } from "./file-copy-store"
import { withLastGoodCopy } from "./last-good-copy"
import {
  PLASMIC_COPY_DIR,
  PLASMIC_LAYOUTS,
  PLASMIC_OUTAGE_RULES,
  PLASMIC_PROJECT,
  type PlasmicLayoutName,
} from "./plasmic-config"
import { PLASMIC } from "./plasmic-init"

/** 整站的版面存成同一份，頁首和內頁才一定是同一個版本 */
type SiteLayouts = {
  version: string
  layouts: Partial<Record<PlasmicLayoutName, ComponentRenderData | null>>
  serverBundles: unknown
}

/**
 * Plasmic 套件在伺服器畫頁面時，從這個全域變數拿伺服器端的程式（套件內部的做法，沒有公開 API）。
 * 重啟後它是空的，要跟著存檔放回去，否則伺服器送出的頁面會缺版面，要等瀏覽器自己補畫。
 */
const plasmicGlobal = globalThis as { __PLASMIC_BUNDLES?: unknown }

async function loadSiteLayouts(): Promise<SiteLayouts> {
  // 同時要，套件只會發一次請求
  const loaded = await Promise.all(
    PLASMIC_LAYOUTS.map((name) => PLASMIC.maybeFetchComponentData(name))
  )

  return {
    version: loaded.find(Boolean)?.bundle.bundleKey ?? "",
    layouts: Object.fromEntries(
      PLASMIC_LAYOUTS.map((name, index) => [name, loaded[index]])
    ),
    serverBundles: plasmicGlobal.__PLASMIC_BUNDLES,
  }
}

const file = fileCopyStore<SiteLayouts>(
  path.join(process.cwd(), PLASMIC_COPY_DIR, `${PLASMIC_PROJECT.id}.json`)
)

const getSiteLayouts = cache(
  withLastGoodCopy<SiteLayouts>({
    load: loadSiteLayouts,
    versionOf: (site) => site.version,
    store: {
      async read() {
        const site = await file.read()
        plasmicGlobal.__PLASMIC_BUNDLES ??= site?.serverBundles
        return site
      },
      write: file.write,
    },
    rules: PLASMIC_OUTAGE_RULES,
    onFailure: (error, hasCopy) =>
      console.warn(
        `[plasmic] unavailable, using ${
          hasCopy ? "the last good copy" : "the built-in layouts"
        }: ${error instanceof Error ? error.message : error}`
      ),
  })
)

/**
 * 頁面要 Plasmic 的版面時一律用這個，不要直接呼叫 PLASMIC.maybeFetchComponentData：
 * 那個沒有逾時，Plasmic 連不上時會讓客人等 10 秒，或讓整頁變成 500。
 *
 * 回傳 null 時（Studio 裡沒有，或連不上又沒有存檔）請顯示程式內建的版面。
 */
export async function getPlasmicLayout(name: PlasmicLayoutName) {
  return (await getSiteLayouts())?.layouts[name] ?? null
}
