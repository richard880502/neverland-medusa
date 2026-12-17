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
  prefetchedQueryData,
}: {
  prefetchedData: ComponentRenderData
  componentName: string
  prefetchedQueryData?: Record<string, unknown>
}) {
  return (
    <PlasmicRootProvider
      loader={PLASMIC}
      prefetchedData={prefetchedData}
      prefetchedQueryData={prefetchedQueryData}
    >
      <PlasmicComponent component={componentName} />
    </PlasmicRootProvider>
  )
}
