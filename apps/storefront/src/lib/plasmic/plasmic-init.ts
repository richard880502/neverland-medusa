import { initPlasmicLoader } from "@plasmicapp/loader-nextjs/react-server-conditional"
import { PLASMIC_REGISTRY } from "./registry"

export const PLASMIC = initPlasmicLoader({
  projects: [
    {
      id: "3naPFvPPYNpLvCxWeDiKMB",
      token:
        "XOpRYt9rnTOavbR26BONPk9aA6Kyy5tw7EuIP5Lse17x8vtROWbmyqdGaKWcyUCvimSkmHQnrlQ3Wgk4cw",
    },
  ],
  preview: false,
})

for (const { component, meta } of PLASMIC_REGISTRY) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  PLASMIC.registerComponent(component, meta as any)
}
