import { notFound } from "next/navigation"
import { getPlasmicLayout } from "../../lib/plasmic/get-plasmic-layout"
import PlasmicClientRoot from "../../components/plasmic/PlasmicClientRoot"

export default async function PlasmicDemoPage() {
  const plasmicData = await getPlasmicLayout("/")
  if (!plasmicData) {
    notFound()
  }

  const pageMeta = plasmicData.entryCompMetas[0]

  return (
    <PlasmicClientRoot
      prefetchedData={plasmicData}
      componentName={pageMeta.displayName}
    />
  )
}
