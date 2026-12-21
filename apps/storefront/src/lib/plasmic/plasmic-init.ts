import { initPlasmicLoader } from "@plasmicapp/loader-nextjs/react-server-conditional"
import { PLASMIC_HOST, PLASMIC_PROJECT } from "./plasmic-config"
import { PLASMIC_REGISTRY } from "./registry"

export const PLASMIC = initPlasmicLoader({
  projects: [PLASMIC_PROJECT],
  host: PLASMIC_HOST,
  preview: false,
})

for (const { component, meta } of PLASMIC_REGISTRY) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  PLASMIC.registerComponent(component, meta as any)
}
