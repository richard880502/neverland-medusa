import StarterKit from "@tiptap/starter-kit"
import TextAlign from "@tiptap/extension-text-align"

import { LinkedImage } from "./linked-image"

/**
 * 商品描述編輯器用的擴充清單：後台 widget 與單元測試共用同一份，
 * 避免測試通過但實際編輯器行為不同的情況。
 */
export function descriptionEditorExtensions() {
  return [
    StarterKit,
    LinkedImage,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
  ]
}
