"use client"

import { PlasmicCanvasHost, registerComponent } from "@plasmicapp/host"
import {
  PLASMIC_STUDIO_ORIGINS,
  PLASMIC_STUDIO_STATIC_BASE_URL,
} from "../../lib/plasmic/plasmic-config"
import { PLASMIC_REGISTRY } from "../../lib/plasmic/registry"

for (const { component, meta } of PLASMIC_REGISTRY) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  registerComponent(component, meta as any)
}

export default function PlasmicHost() {
  return (
    <PlasmicCanvasHost
      allowedStudioOrigins={PLASMIC_STUDIO_ORIGINS}
      allowedStudioStaticBaseUrl={PLASMIC_STUDIO_STATIC_BASE_URL}
    />
  )
}
