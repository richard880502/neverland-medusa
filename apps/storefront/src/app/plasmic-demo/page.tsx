import { notFound } from "next/navigation"
import { PLASMIC } from "../../lib/plasmic/plasmic-init"
import PlasmicClientRoot from "../../components/plasmic/PlasmicClientRoot"

export default async function PlasmicDemoPage() {
  const plasmicData = await PLASMIC.maybeFetchComponentData("/")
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
