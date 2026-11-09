"use client"

import { PlasmicCanvasHost, registerComponent } from "@plasmicapp/host"
import MedusaProductGrid from "../../components/plasmic/MedusaProductGrid"

registerComponent(MedusaProductGrid, {
  name: "MedusaProductGrid",
  displayName: "Medusa Product Grid",
  importPath: "../../components/plasmic/MedusaProductGrid",
  props: {
    categoryHandle: {
      type: "string",
      defaultValue: "neverland",
      description: "Medusa product category handle to pull products from",
    },
    limit: {
      type: "number",
      defaultValue: 12,
    },
  },
})

export default function PlasmicHost() {
  return <PlasmicCanvasHost />
}
