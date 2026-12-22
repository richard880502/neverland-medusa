"use client"

/** 讓 Plasmic 裡的 banner 改畫成直式照片。分成獨立檔案是因為 context 只能在瀏覽器端元件提供。 */
import type { ComponentRenderData } from "@plasmicapp/loader-nextjs"
import { HeroPanelContext } from "../../../../components/plasmic/HeroPanel"
import PlasmicClientRoot from "../../../../components/plasmic/PlasmicClientRoot"

export default function HeroPanelRoot({
  prefetchedData,
  componentName,
}: {
  prefetchedData: ComponentRenderData
  componentName: string
}) {
  return (
    <HeroPanelContext.Provider value={true}>
      <PlasmicClientRoot
        prefetchedData={prefetchedData}
        componentName={componentName}
      />
    </HeroPanelContext.Provider>
  )
}
