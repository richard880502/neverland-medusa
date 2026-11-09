"use client"

import {
  PlasmicComponent,
  PlasmicRootProvider,
  ComponentRenderData,
} from "@plasmicapp/loader-nextjs"
import { PLASMIC } from "../../lib/plasmic/plasmic-init"

export default function PlasmicClientRoot({
  prefetchedData,
  componentName,
}: {
  prefetchedData: ComponentRenderData
  componentName: string
}) {
  return (
    <PlasmicRootProvider loader={PLASMIC} prefetchedData={prefetchedData}>
      <PlasmicComponent component={componentName} />
    </PlasmicRootProvider>
  )
}
