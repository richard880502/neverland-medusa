"use client"

import { useEffect, useState } from "react"
import { Puck, type Data } from "@puckeditor/core"

import { puckConfig, PUCK_STORAGE_KEY } from "@lib/puck/config"

const DEFAULT_DATA: Data = {
  content: [
    {
      type: "Hero",
      props: {
        id: "hero-1",
        title: "NEVERLAND",
        subtitle: "",
        buttonLabel: "Shop Now",
        buttonHref: "/store",
      },
    },
    {
      type: "CategoryRail",
      props: { id: "rail-1", heading: "TOP", categoryHandle: "top" },
    },
  ],
  root: { props: {} },
}

/**
 * Drag-and-drop editor for the homepage, evaluation prototype only.
 *
 * No backend persistence yet (deliberate, see PR discussion) - layouts save
 * to this browser's localStorage only, so they don't survive a different
 * device/browser or a cleared cache. Open http://<host>/editor to try it.
 */
export default function EditorPage() {
  const [data, setData] = useState<Data | null>(null)

  useEffect(() => {
    const saved = window.localStorage.getItem(PUCK_STORAGE_KEY)
    setData(saved ? JSON.parse(saved) : DEFAULT_DATA)
  }, [])

  if (!data) {
    return null
  }

  return (
    <div className="h-screen">
      <Puck
        config={puckConfig}
        data={data}
        onPublish={(newData) => {
          window.localStorage.setItem(
            PUCK_STORAGE_KEY,
            JSON.stringify(newData)
          )
          alert("Saved to this browser only (no backend yet).")
        }}
      />
    </div>
  )
}
