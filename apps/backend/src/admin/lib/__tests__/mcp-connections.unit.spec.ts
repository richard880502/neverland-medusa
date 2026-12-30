import {
  countActiveMcpConnections,
  hasWriteScope,
  sortMcpConnections,
  type McpConnectionView,
} from "../mcp-connections"

const connection = (
  id: string,
  revokedAt: string | null = null
): McpConnectionView => ({
  id,
  client_name: id,
  client_type: null,
  scopes: [],
  last_used_at: null,
  revoked_at: revokedAt,
  created_at: "2026-01-01T00:00:00Z",
})

describe("hasWriteScope", () => {
  it("全部都是 :read 算唯讀", () => {
    expect(hasWriteScope(["products:read", "orders:read"])).toBe(false)
    expect(hasWriteScope([])).toBe(false)
  })

  it("有任何一個寫入 scope 就算可寫入", () => {
    expect(hasWriteScope(["products:read", "prices:write"])).toBe(true)
    expect(hasWriteScope(["orders:refund"])).toBe(true)
  })
})

describe("sortMcpConnections", () => {
  it("已撤銷的排最後，其他維持原順序，且不改到原陣列", () => {
    const input = [
      connection("a", "2026-02-01T00:00:00Z"),
      connection("b"),
      connection("c"),
    ]

    expect(sortMcpConnections(input).map((c) => c.id)).toEqual(["b", "c", "a"])
    expect(input[0].id).toBe("a")
  })
})

describe("countActiveMcpConnections", () => {
  it("只算沒被撤銷的", () => {
    expect(
      countActiveMcpConnections([
        connection("a", "2026-02-01T00:00:00Z"),
        connection("b"),
      ])
    ).toBe(1)
  })
})
