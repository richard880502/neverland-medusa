"use client"

import { PlasmicCanvasHost, registerComponent } from "@plasmicapp/host"
import { PLASMIC_REGISTRY } from "../../lib/plasmic/registry"

for (const { component, meta } of PLASMIC_REGISTRY) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  registerComponent(component, meta as any)
}

// PlasmicCanvasHost only trusts Plasmic's cloud Studio by default. When a
// self-hosted Studio is set, trust it as well and keep the cloud one working.
const SELF_HOSTED_STUDIO = process.env.NEXT_PUBLIC_PLASMIC_SELFHOST_ORIGIN
const STUDIO_TRUST = SELF_HOSTED_STUDIO
  ? {
      allowedStudioOrigins: ["https://studio.plasmic.app", SELF_HOSTED_STUDIO],
      allowedStudioStaticBaseUrl: "https://studio-static.plasmic.app",
    }
  : {}

export default function PlasmicHost() {
  return <PlasmicCanvasHost {...STUDIO_TRUST} />
}
