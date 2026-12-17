/**
 * 商品描述用的圖片節點：在既有 Image 之上多一個 `href` 屬性。
 *
 * 背景：舊 WordPress 外匯進來的描述常常是「<a> 包 <img>」（例如連到 IG），
 * 但 TipTap 的 Image 是 block node、掛不上 Link mark，直接開編輯器再存檔會
 * 把外層的 <a> 悄悄吞掉。這裡改成：
 * - 解析：<a> 裡「只包一張 <img>」時，整包吃成一個 image 節點（href 存在
 *   節點屬性上），優先度 100 贏過 Link mark 預設的 50；其他情況（例如文字
 *   連結、<a> 裡還有別的元素或文字）交回給 Link mark 處理。
 * - 輸出：有 href 就包一層 <a target="_blank">，沒有就還是純 <img>。
 *
 * name 維持 "image"，所以 `setImage` 等既有指令都不用改。
 */

import { mergeAttributes } from "@tiptap/core"
import Image from "@tiptap/extension-image"

export const LinkedImage = Image.extend({
  name: "image",

  addAttributes() {
    return {
      ...this.parent?.(),
      href: {
        default: null,
        // href 屬於外層的 <a>，不可以渲染到 <img> 上
        renderHTML: () => ({}),
        // 一律由下面 <a href> 的規則負責解析，這裡不要自己吃
        parseHTML: () => null,
      },
    }
  },

  parseHTML() {
    return [
      ...(this.parent?.() ?? []),
      {
        // 優先度 100 > Link mark 的 50，確保「只包一張圖」的連結被吃成圖片
        priority: 100,
        tag: "a[href]",
        getAttrs: (node) => {
          const element = node as Element
          const children = Array.from(element.children)

          // 只認「<a> 裡只包一張 <img src>」；純空白的文字節點忽略掉
          if (children.length !== 1) {
            return false
          }
          const img = children[0]
          if (img.tagName !== "IMG" || !img.getAttribute("src")) {
            return false
          }
          for (const child of Array.from(element.childNodes)) {
            if (child.nodeType === 3 && child.textContent?.trim() !== "") {
              return false
            }
          }

          return {
            src: img.getAttribute("src"),
            alt: img.getAttribute("alt"),
            title: img.getAttribute("title"),
            width: img.getAttribute("width"),
            height: img.getAttribute("height"),
            href: element.getAttribute("href"),
          }
        },
      },
    ]
  },

  renderHTML({ node, HTMLAttributes }) {
    const imgAttrs = mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)

    if (node.attrs.href) {
      return [
        "a",
        {
          href: node.attrs.href,
          target: "_blank",
          rel: "noopener noreferrer",
        },
        ["img", imgAttrs],
      ]
    }

    return ["img", imgAttrs]
  },
})
