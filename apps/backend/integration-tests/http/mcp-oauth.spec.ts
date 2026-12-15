import { createHash, randomBytes } from "node:crypto"

import {
  createAdmin,
  httpSuite,
  registerCustomer,
  seedStore,
  type Headers,
  type StoreFixture,
} from "../helpers/store"

const REDIRECT_URI = "https://client.example/callback"

type Connection = {
  accessToken: string
  refreshToken: string
  clientId: string
}

httpSuite(({ api, getContainer }) => {
  let fixture: StoreFixture
  let admin: { userId: string; headers: Headers }

  beforeAll(async () => {
    fixture = await seedStore(getContainer())
    admin = await createAdmin(api, getContainer())
  })

  const anyStatus = { validateStatus: () => true, maxRedirects: 0 }

  const form = (url: string, params: Record<string, string>) =>
    api.post(url, new URLSearchParams(params).toString(), {
      ...anyStatus,
      headers: { "content-type": "application/x-www-form-urlencoded" },
    })

  const register = async (redirectUris: string[] = [REDIRECT_URI]) =>
    api.post(
      "/oauth/register",
      { redirect_uris: redirectUris, client_name: "Test" },
      anyStatus
    )

  const authorize = (clientId: string, params: Record<string, string> = {}) =>
    api.get("/oauth/authorize", {
      ...anyStatus,
      params: {
        response_type: "code",
        client_id: clientId,
        redirect_uri: REDIRECT_URI,
        code_challenge: "challenge",
        code_challenge_method: "S256",
        state: "xyz",
        ...params,
      },
    })

  /** 走到管理員按下同意，拿到一次性的授權碼 */
  const obtainCode = async (scopes: string[]) => {
    const clientId: string = (await register()).data.client_id
    const verifier = randomBytes(32).toString("base64url")
    const redirect = await authorize(clientId, {
      scope: scopes.join(" "),
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    })
    expect(redirect.status).toBe(302)

    const requestId = redirect.headers.location.split("/").pop()
    const { data } = await api.post(
      `/admin/mcp/authorize-requests/${requestId}/approve`,
      { granted_scopes: scopes },
      { headers: admin.headers }
    )
    const url = new URL(data.redirect_uri)
    expect(url.searchParams.get("state")).toBe("xyz")

    return {
      grant_type: "authorization_code",
      code: url.searchParams.get("code")!,
      redirect_uri: REDIRECT_URI,
      code_verifier: verifier,
      client_id: clientId,
    }
  }

  const connect = async (scopes: string[]): Promise<Connection> => {
    const grant = await obtainCode(scopes)
    const { data } = await form("/oauth/token", grant)

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      clientId: grant.client_id,
    }
  }

  const callMcp = async (
    token: string | undefined,
    method: string,
    params: Record<string, unknown> = {}
  ): Promise<{ status: number; result: any }> => {
    const response = await api.post(
      "/mcp",
      { jsonrpc: "2.0", id: 1, method, params },
      {
        ...anyStatus,
        headers: {
          accept: "application/json, text/event-stream",
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      }
    )
    // 回應可能是 JSON，也可能是事件串流
    const body =
      typeof response.data === "string"
        ? JSON.parse(/^data: (.*)$/m.exec(response.data)?.[1] ?? "{}")
        : response.data

    return { status: response.status, result: body.result }
  }

  const refresh = ({ refreshToken, clientId }: Connection) =>
    form("/oauth/token", {
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
    })

  it("沒有權杖或權杖不對就拒絕", async () => {
    expect((await callMcp(undefined, "tools/list")).status).toBe(401)
    expect((await callMcp("made-up", "tools/list")).status).toBe(401)
  })

  it("公開的連線說明文件讀得到", async () => {
    const server = await api.get("/.well-known/oauth-authorization-server")
    expect(server.data.issuer).toBe(process.env.MEDUSA_BACKEND_URL)
    const resource = await api.get("/.well-known/oauth-protected-resource")
    expect(resource.data.resource).toBe(`${process.env.MEDUSA_BACKEND_URL}/mcp`)
  })

  it("管理員同意後可以列出工具並查商品", async () => {
    const { accessToken } = await connect(["products:read"])

    const list = await callMcp(accessToken, "tools/list")
    expect(list.result.tools.map((tool: { name: string }) => tool.name)).toContain(
      "search_products"
    )

    const search = await callMcp(accessToken, "tools/call", {
      name: "search_products",
      arguments: { q: "測試" },
    })
    expect(search.result.isError).toBeFalsy()
    expect(JSON.stringify(search.result)).toContain("測試上衣")
  })

  it.each(["search_orders", "update_product_prices", "cancel_order"])(
    "只給讀商品的權限，不能用 %s",
    async (name) => {
      const { accessToken } = await connect(["products:read"])
      const { result } = await callMcp(accessToken, "tools/call", {
        name,
        arguments: {},
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result)).toMatch(/scope|權限/i)
    }
  )

  it("驗證碼不對換不到權杖", async () => {
    const grant = await obtainCode(["products:read"])
    const response = await form("/oauth/token", {
      ...grant,
      code_verifier: "wrong-verifier",
    })
    expect(response.status).toBe(400)
    expect(response.data).toEqual({ error: "invalid_grant" })
  })

  it("授權碼只能用一次", async () => {
    const grant = await obtainCode(["products:read"])
    expect((await form("/oauth/token", grant)).status).toBe(200)
    expect((await form("/oauth/token", grant)).status).toBe(400)
  })

  it("沒登記過的導回網址、不安全的驗證方式都拒絕", async () => {
    const clientId = (await register()).data.client_id
    const otherUri = await authorize(clientId, {
      redirect_uri: "https://evil.example/callback",
    })
    expect(otherUri.status).toBe(400)
    expect(otherUri.data.error).toBe("invalid_request")
    const plain = await authorize(clientId, { code_challenge_method: "plain" })
    expect(plain.status).toBe(400)
  })

  it.each([[[]], [["http://client.example/cb"]], [["not-a-url"]]])(
    "不能用 %j 當導回網址註冊",
    async (uris) => {
      const response = await register(uris)
      expect(response.status).toBe(400)
      expect(response.data.error).toBe("invalid_client_metadata")
    }
  )

  it("換新權杖後，舊的換發權杖作廢", async () => {
    const connection = await connect(["products:read"])
    const renewed = await refresh(connection)
    expect(renewed.status).toBe(200)
    expect((await callMcp(renewed.data.access_token, "tools/list")).status).toBe(
      200
    )
    // 用戶端要看到標準的 error 欄位，才知道該請使用者重新授權
    const reused = await refresh(connection)
    expect(reused.status).toBe(400)
    expect(reused.data).toEqual({ error: "invalid_grant" })
  })

  it("用戶端撤銷權杖後不能再用", async () => {
    const { accessToken } = await connect(["products:read"])
    await form("/oauth/revoke", { token: accessToken })
    expect((await callMcp(accessToken, "tools/list")).status).toBe(401)
  })

  it("管理員撤銷連線後，兩種權杖都不能再用", async () => {
    const connection = await connect(["products:read"])
    const { data } = await api.get("/admin/mcp/connections", {
      headers: admin.headers,
    })
    await api.post(
      `/admin/mcp/connections/${data.connections[0].id}/revoke`,
      {},
      { headers: admin.headers }
    )
    expect((await callMcp(connection.accessToken, "tools/list")).status).toBe(
      401
    )
    expect((await refresh(connection)).status).toBe(400)
  })

  it("只有管理員能按同意", async () => {
    const clientId = (await register()).data.client_id
    const requestId = (await authorize(clientId)).headers.location
      .split("/")
      .pop()
    const member = await registerCustomer(api, fixture, "member@example.com")

    for (const headers of [{}, member.headers]) {
      const response = await api.post(
        `/admin/mcp/authorize-requests/${requestId}/approve`,
        { granted_scopes: ["products:read"] },
        { ...anyStatus, headers }
      )
      expect(response.status).toBe(401)
    }
  })
})
