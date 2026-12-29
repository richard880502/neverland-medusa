import { runInNewContext } from "node:vm"

import {
  ADMIN_DEFAULT_LANGUAGE_SCRIPT,
  adminDefaultLanguagePlugin,
} from "../admin-default-language"

type Browser = { storage: Map<string, string>; cookies: Map<string, string> }

const createBrowser = (language?: string): Browser => {
  const saved: [string, string][] = language ? [["lng", language]] : []
  return { storage: new Map(saved), cookies: new Map(saved) }
}

const openAdmin = (
  { storage, cookies }: Browser,
  options: { storageBlocked?: boolean } = {}
) => {
  runInNewContext(ADMIN_DEFAULT_LANGUAGE_SCRIPT, {
    window: {
      localStorage: {
        getItem: (key: string) => {
          if (options.storageBlocked) {
            throw new Error("SecurityError: localStorage is not available")
          }
          return storage.get(key) ?? null
        },
        setItem: (key: string, value: string) => {
          storage.set(key, value)
        },
      },
    },
    document: {
      set cookie(value: string) {
        const [name, content] = value.split(";")[0].split("=")
        cookies.set(name, content)
      },
    },
  })
}

const selectLanguage = ({ storage, cookies }: Browser, language: string) => {
  storage.set("lng", language)
  cookies.set("lng", language)
}

const savedLanguage = ({ storage, cookies }: Browser) => [
  cookies.get("lng"),
  storage.get("lng"),
]

describe("admin default language", () => {
  it.each([
    ["沒開過後台", undefined],
    ["以前開過、存著英文", "en"],
  ])("%s的瀏覽器會是繁體中文", (_case, language) => {
    const browser = createBrowser(language)

    openAdmin(browser)

    expect(savedLanguage(browser)).toEqual(["zhTW", "zhTW"])
  })

  it("切過一次之後，自己改成英文不會再被蓋掉", () => {
    const browser = createBrowser()
    openAdmin(browser)

    selectLanguage(browser, "en")
    openAdmin(browser)

    expect(savedLanguage(browser)).toEqual(["en", "en"])
  })

  it("瀏覽器封鎖 localStorage 時不出錯，也不動語言", () => {
    const browser = createBrowser("en")

    expect(() => openAdmin(browser, { storageBlocked: true })).not.toThrow()

    expect(savedLanguage(browser)).toEqual(["en", "en"])
  })

  it("在後台程式之前載入，開發模式也有", () => {
    const plugin = adminDefaultLanguagePlugin()

    expect(plugin).not.toHaveProperty("apply")
    expect(plugin.transformIndexHtml()).toEqual([
      {
        tag: "script",
        injectTo: "head-prepend",
        children: ADMIN_DEFAULT_LANGUAGE_SCRIPT,
      },
    ])
  })
})
