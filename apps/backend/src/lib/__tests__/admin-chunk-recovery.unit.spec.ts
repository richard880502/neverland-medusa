import { runInNewContext } from "node:vm"

import {
  ADMIN_CHUNK_RECOVERY_SCRIPT,
  adminChunkRecoveryPlugin,
} from "../admin-chunk-recovery"

const CHUNK_ERROR =
  "Failed to fetch dynamically imported module: https://example.com/app/assets/product-detail.js"

type Clock = { now: number }

const createPage = (
  storage: Map<string, string>,
  clock: Clock,
  options: { storageBlocked?: boolean } = {}
) => {
  const handlers = new Map<string, (event: unknown) => void>()
  const location = { reload: jest.fn() }

  const window = {
    addEventListener: (name: string, handler: (event: unknown) => void) => {
      handlers.set(name, handler)
    },
    sessionStorage: options.storageBlocked
      ? {
          getItem: () => {
            throw new Error("SecurityError: sessionStorage is not available")
          },
          setItem: () => {
            throw new Error("SecurityError: sessionStorage is not available")
          },
        }
      : {
          getItem: (key: string) =>
            storage.has(key) ? (storage.get(key) as string) : null,
          setItem: (key: string, value: string) => {
            storage.set(key, value)
          },
        },
    location,
  }

  runInNewContext(ADMIN_CHUNK_RECOVERY_SCRIPT, {
    window,
    Date: { now: () => clock.now },
    Number,
    String,
  })

  const fail = (payload: unknown) => {
    const event = {
      payload,
      preventDefault: jest.fn(),
      stopImmediatePropagation: jest.fn(),
    }
    const handler = handlers.get("vite:preloadError")
    handler?.(event)
    return event
  }

  return { location, fail }
}

describe("admin chunk recovery", () => {
  it.each([
    [
      "Chrome",
      "Failed to fetch dynamically imported module: https://example.com/app/assets/product-detail.js",
    ],
    [
      "Firefox",
      "error loading dynamically imported module: https://example.com/app/assets/product-detail.js",
    ],
    ["Safari", "Importing a module script failed."],
    ["回傳的是錯誤頁 HTML", "'text/html' is not a valid JavaScript MIME type."],
    ["CSS", "Unable to preload CSS for /app/assets/product-detail.css"],
  ])("%s 的載入失敗會重新載入一次", (_browser, message) => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const page = createPage(new Map<string, string>(), clock)

    const event = page.fail(new Error(message))

    expect(page.location.reload).toHaveBeenCalledTimes(1)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
  })

  it.each([["檔案載入失敗", CHUNK_ERROR], ["其他錯誤", "x is not a function"]])(
    "%s時擋下 Medusa 內建、沒有次數上限的重整",
    (_kind, message) => {
      const page = createPage(new Map<string, string>(), {
        now: 1_800_000_000_000,
      })

      const event = page.fail(new Error(message))

      expect(event.stopImmediatePropagation).toHaveBeenCalledTimes(1)
    }
  )

  it("持續斷線時 30 秒內不重整，把錯誤留著給使用者看", () => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const storage = new Map<string, string>()
    const first = createPage(storage, clock)

    first.fail(new Error(CHUNK_ERROR))
    expect(first.location.reload).toHaveBeenCalledTimes(1)

    clock.now += 5_000
    const second = createPage(storage, clock)
    const event = second.fail(new Error(CHUNK_ERROR))

    expect(second.location.reload).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it("同時好幾個檔案斷線只重整一次", () => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const page = createPage(new Map<string, string>(), clock)

    page.fail(
      new Error(
        "Failed to fetch dynamically imported module: https://example.com/app/assets/product-detail.js"
      )
    )
    page.fail(
      new Error(
        "Failed to fetch dynamically imported module: https://example.com/app/assets/product-list.js"
      )
    )

    expect(page.location.reload).toHaveBeenCalledTimes(1)
  })

  it("恢復後隔 30 秒又斷線會再重整一次", () => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const storage = new Map<string, string>()
    const first = createPage(storage, clock)

    first.fail(new Error(CHUNK_ERROR))

    clock.now += 30_000
    const second = createPage(storage, clock)
    const event = second.fail(new Error(CHUNK_ERROR))

    expect(second.location.reload).toHaveBeenCalledTimes(1)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
  })

  it("連線很慢又一直失敗：每次都隔 30 秒以上，第三次起不再重整", () => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const storage = new Map<string, string>()
    const first = createPage(storage, clock)

    first.fail(new Error(CHUNK_ERROR))
    expect(first.location.reload).toHaveBeenCalledTimes(1)

    clock.now += 32_000
    const second = createPage(storage, clock)
    second.fail(new Error(CHUNK_ERROR))
    expect(second.location.reload).toHaveBeenCalledTimes(1)

    clock.now += 32_000
    const third = createPage(storage, clock)
    const thirdEvent = third.fail(new Error(CHUNK_ERROR))
    expect(third.location.reload).not.toHaveBeenCalled()
    expect(thirdEvent.preventDefault).not.toHaveBeenCalled()

    clock.now += 32_000
    const fourth = createPage(storage, clock)
    const fourthEvent = fourth.fail(new Error(CHUNK_ERROR))
    expect(fourth.location.reload).not.toHaveBeenCalled()
    expect(fourthEvent.preventDefault).not.toHaveBeenCalled()
  })

  it("5 分鐘後再斷線可以再重整", () => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const storage = new Map<string, string>()
    const first = createPage(storage, clock)

    first.fail(new Error(CHUNK_ERROR))

    clock.now += 32_000
    const second = createPage(storage, clock)
    second.fail(new Error(CHUNK_ERROR))
    expect(second.location.reload).toHaveBeenCalledTimes(1)

    clock.now += 300_000
    const third = createPage(storage, clock)
    const event = third.fail(new Error(CHUNK_ERROR))

    expect(third.location.reload).toHaveBeenCalledTimes(1)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)
  })

  it("與載入無關的錯誤不重整也不寫 storage", () => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const storage = new Map<string, string>()
    const page = createPage(storage, clock)

    const event = page.fail(
      new Error("Cannot read properties of undefined (reading 'id')")
    )

    expect(page.location.reload).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(storage.size).toBe(0)
  })

  it("payload 不是 Error 也不會壞", () => {
    const clock: Clock = { now: 1_800_000_000_000 }

    const page = createPage(new Map<string, string>(), clock)
    const event = page.fail(CHUNK_ERROR)

    expect(page.location.reload).toHaveBeenCalledTimes(1)
    expect(event.preventDefault).toHaveBeenCalledTimes(1)

    const other = createPage(new Map<string, string>(), clock)
    const silent = other.fail(undefined)

    expect(other.location.reload).not.toHaveBeenCalled()
    expect(silent.preventDefault).not.toHaveBeenCalled()
  })

  it("瀏覽器封鎖 sessionStorage 時不重整，避免無限迴圈", () => {
    const clock: Clock = { now: 1_800_000_000_000 }
    const page = createPage(new Map<string, string>(), clock, {
      storageBlocked: true,
    })

    const event = page.fail(new Error(CHUNK_ERROR))

    expect(page.location.reload).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
  })

  it("storage 內容壞掉時不重整", () => {
    const clock: Clock = { now: 1_800_000_000_000 }

    const brokenStorage = new Map<string, string>([
      ["neverland-admin-chunk-reload-at", "not json"],
    ])
    const broken = createPage(brokenStorage, clock)

    const brokenEvent = broken.fail(new Error(CHUNK_ERROR))

    expect(broken.location.reload).not.toHaveBeenCalled()
    expect(brokenEvent.preventDefault).not.toHaveBeenCalled()

    const numericStorage = new Map<string, string>([
      ["neverland-admin-chunk-reload-at", "123"],
    ])
    const numeric = createPage(numericStorage, clock)

    const numericEvent = numeric.fail(new Error(CHUNK_ERROR))

    expect(numeric.location.reload).not.toHaveBeenCalled()
    expect(numericEvent.preventDefault).not.toHaveBeenCalled()
  })

  it("plugin 只在 head-prepend 注入一支 script", () => {
    const plugin = adminChunkRecoveryPlugin()

    expect(plugin.name).toBe("neverland-admin-chunk-recovery")
    expect(plugin.apply).toBe("build")

    const tags = plugin.transformIndexHtml()

    expect(tags).toHaveLength(1)
    expect(tags[0]).toEqual({
      tag: "script",
      injectTo: "head-prepend",
      children: ADMIN_CHUNK_RECOVERY_SCRIPT,
    })
  })
})
