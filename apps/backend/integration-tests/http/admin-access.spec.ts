import { readdirSync, readFileSync } from "node:fs"
import { join, relative, sep } from "node:path"

import {
  createAdmin,
  httpSuite,
  registerCustomer,
  seedStore,
  type Headers,
  type StoreFixture,
} from "../helpers/store"

// 直接掃資料夾，之後新增後台路由會自動納入檢查
const API_ROOT = join(process.cwd(), "src/api")
const routes = readdirSync(join(API_ROOT, "admin"), {
  recursive: true,
  encoding: "utf8",
})
  .filter((file) => file.endsWith("route.ts"))
  .flatMap((file) => {
    const path = join(API_ROOT, "admin", file)
    const url = `/${relative(API_ROOT, path).split(sep).slice(0, -1).join("/")}`
    const methods = readFileSync(path, "utf8").matchAll(
      /export const (GET|POST|PUT|PATCH|DELETE)\b/g
    )

    return [...methods].map(
      ([, method]) => [method, url.replace(/\[\w+\]/g, "test-id")] as const
    )
  })

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let admin: { userId: string; headers: Headers }
  let member: { customerId: string; headers: Headers }

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
    member = await registerCustomer(api, fixture, "member@example.com")
  })

  const statusOf = async (method: string, url: string, headers: Headers) => {
    const response = await api.request({
      method,
      url,
      headers,
      data: method === "GET" ? undefined : {},
      validateStatus: () => true,
    })

    return response.status
  }

  it("掃得到我們自己的後台路由", () => {
    expect(routes.length).toBeGreaterThanOrEqual(20)
  })

  it.each(routes)("%s %s 只有管理員能用", async (method, url) => {
    expect(await statusOf(method, url, {})).toBe(401)
    expect(await statusOf(method, url, member.headers)).toBe(401)
  })

  it.each([
    "/admin/neverland-settings",
    "/admin/orders/cancellation-requests",
    "/admin/abandoned-carts",
    "/admin/mcp/connections",
    "/admin/erp-product-candidates",
    "/admin/products/test-id/wishlist-count",
  ])("管理員打得開 %s", async (url) => {
    expect(await statusOf("GET", url, admin.headers)).toBe(200)
  })

  it("Neverland 設定存得進去，也讀得回來", async () => {
    const config = { headers: admin.headers }
    const readGroup = async () =>
      (
        await api.get("/admin/neverland-settings", config)
      ).data.groups.find((group: any) => group.key === "bank_transfer")

    const field: string = (await readGroup()).fields[0].key
    await api.post(
      "/admin/neverland-settings",
      { group: "bank_transfer", values: { [field]: "測試值" } },
      config
    )
    expect((await readGroup()).values[field]).toEqual({
      value: "測試值",
      source: "database",
    })
  })

  it("後台登入閒置 24 小時才登出，使用中會自動延長，登出後失效", async () => {
    const signIn = await api.post("/auth/session", {}, { headers: admin.headers })
    const sessionCookie = (response: any): string =>
      (response.headers["set-cookie"] ?? []).find((cookie: string) =>
        cookie.startsWith("connect.sid=")
      ) ?? ""
    const cookie = sessionCookie(signIn).split(";")[0]
    expect(cookie).toContain("connect.sid=")

    const expires = /expires=([^;]+)/i.exec(sessionCookie(signIn))?.[1] ?? ""
    const hours = (new Date(expires).getTime() - Date.now()) / 3_600_000
    expect(hours).toBeGreaterThan(23)
    expect(hours).toBeLessThanOrEqual(24)

    const me = await api.get("/admin/users/me", { headers: { cookie } })
    expect(me.data.user.id).toBe(admin.userId)
    // 每次使用都重新發 cookie，才會從最後一次使用開始算 24 小時
    expect(sessionCookie(me)).toContain("connect.sid=")

    await api.delete("/auth/session", { headers: { cookie } })
    expect(await statusOf("GET", "/admin/users/me", { cookie })).toBe(401)
  })
})
