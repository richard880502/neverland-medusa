import { getMcpClientTypeLabel } from "../mcp-client-type-labels"

describe("getMcpClientTypeLabel", () => {
  it("已知的 client_type 顯示中文標籤", () => {
    expect(getMcpClientTypeLabel("chatgpt")).toBe("ChatGPT")
    expect(getMcpClientTypeLabel("codex")).toBe("Codex")
    expect(getMcpClientTypeLabel("claude")).toBe("Claude")
    expect(getMcpClientTypeLabel("generic_mcp")).toBe("其他 MCP 用戶端")
  })

  it("null（欄位加進來之前的舊連線）顯示「其他 MCP 用戶端」，不會壞掉", () => {
    expect(getMcpClientTypeLabel(null)).toBe("其他 MCP 用戶端")
  })

  it("找不到對照的字串直接回傳原始值，不會壞掉", () => {
    expect(getMcpClientTypeLabel("unknown_type")).toBe("unknown_type")
  })
})
