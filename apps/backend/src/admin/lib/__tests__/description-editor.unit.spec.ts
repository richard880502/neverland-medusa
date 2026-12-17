/**
 * 商品描述編輯器擴充清單的單元測試：
 * 1. 舊 WordPress 匯入的「<a> 包 <img>」必須保留（不然存檔會把連結吞掉）；
 * 2. 一般圖片與文字連結的行為不變；
 * 3. 重複存檔（round trip 兩次）結果要一致；
 * 4. 網址正規化的各種輸入（@IG帳號、補 https://、危險輸入回傳 null）。
 */

import { generateHTML, generateJSON } from "@tiptap/html"
import { descriptionEditorExtensions } from "../description-editor-extensions"
import { normalizeLinkUrl } from "../description-link-presets"

const extensions = descriptionEditorExtensions()

// 編輯器解析 HTML 需要 DOM。happy-dom 只有 ES module 版，而這裡的 jest 會把
// `import()` 轉成 require()，所以用 new Function 保留原生的動態 import
// （test:unit 本來就開了 --experimental-vm-modules）。
const importEsm = new Function("specifier", "return import(specifier)") as (
  specifier: string
) => Promise<{ Window: new () => { document: unknown; close?: () => void } }>

beforeAll(async () => {
  const { Window } = await importEsm("happy-dom")
  const window = new Window()
  Object.assign(globalThis, { window, document: window.document })
})

afterAll(() => {
  const g = globalThis as { window?: { close?: () => void } }
  g.window?.close?.()
  delete (globalThis as Record<string, unknown>).window
  delete (globalThis as Record<string, unknown>).document
})

const roundTrip = (html: string) =>
  generateHTML(generateJSON(html, extensions), extensions)

const LINKED_IMAGE =
  '<a href="https://www.instagram.com/neverland.studio_/"><img src="https://x/a.jpg" alt="a" width="826" height="1024"></a>'

describe("LinkedImage", () => {
  it("包著圖片的 Instagram 連結不會在存檔時被吞掉", () => {
    const html = roundTrip(LINKED_IMAGE)

    expect(html).toContain(
      'href="https://www.instagram.com/neverland.studio_/"'
    )
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('src="https://x/a.jpg"')

    // href 是包在外層的，<img> 自己不可以出現 href
    const imgTag = html.match(/<img[^>]*>/)?.[0] ?? ""
    expect(imgTag).not.toContain("href=")
  })

  it("被 <p> 包住的圖片連結也保留", () => {
    const html = roundTrip(`<p>${LINKED_IMAGE}</p>`)

    expect(html).toContain(
      'href="https://www.instagram.com/neverland.studio_/"'
    )
    expect(html).toContain('src="https://x/a.jpg"')
  })

  it("沒有連結的圖片不會被補上 <a>", () => {
    const html = roundTrip('<img src="https://x/b.jpg">')

    expect(html).toContain('src="https://x/b.jpg"')
    expect(html).not.toContain("<a")
  })

  it("文字連結還是走 Link mark，不會被吃成圖片", () => {
    const html = roundTrip('<p><a href="https://example.com">文字</a></p>')

    expect(html).toContain("<a")
    expect(html).toContain("文字")
    expect(html).not.toContain("<img")
  })

  it("存檔兩次（round trip 兩次）結果一致", () => {
    const once = roundTrip(LINKED_IMAGE)

    expect(roundTrip(once)).toBe(once)
  })
})

describe("normalizeLinkUrl", () => {
  it("@IG帳號補成 Instagram 個人頁面網址", () => {
    expect(normalizeLinkUrl("@shao.taipei")).toBe(
      "https://www.instagram.com/shao.taipei/"
    )
  })

  it("既有完整網址只去掉前後空白", () => {
    expect(normalizeLinkUrl(" https://a.com/x ")).toBe("https://a.com/x")
  })

  it("只寫網域時補上 https://", () => {
    expect(normalizeLinkUrl("instagram.com/abc")).toBe(
      "https://instagram.com/abc"
    )
  })

  it("危險或看不懂的輸入一律回傳 null", () => {
    expect(normalizeLinkUrl("javascript:alert(1)")).toBeNull()
    expect(normalizeLinkUrl("")).toBeNull()
    expect(normalizeLinkUrl("foo bar")).toBeNull()
  })
})
