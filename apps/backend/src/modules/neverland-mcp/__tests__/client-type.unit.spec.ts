import { inferMcpClientType } from "../lib/client-type"

describe("inferMcpClientType", () => {
  it("完全符合 chatgpt 時歸類為 chatgpt", () => {
    expect(inferMcpClientType("ChatGPT")).toBe("chatgpt")
  })

  it("大小寫混合也能比對到", () => {
    expect(inferMcpClientType("ChatGpT Connector")).toBe("chatgpt")
  })

  it("包在更長的自報名稱裡也能比對到", () => {
    expect(inferMcpClientType("ChatGPT Connector v2")).toBe("chatgpt")
    expect(inferMcpClientType("OpenAI Codex CLI")).toBe("codex")
  })

  it("包含 openai 但沒有 codex／chatgpt 時歸類為 chatgpt", () => {
    expect(inferMcpClientType("OpenAI App")).toBe("chatgpt")
  })

  it("完全符合 codex 時歸類為 codex", () => {
    expect(inferMcpClientType("codex-cli")).toBe("codex")
  })

  it("認不出來的名稱歸類為 generic_mcp，不會壞掉", () => {
    expect(inferMcpClientType("My Custom Tool")).toBe("generic_mcp")
  })

  it("空字串歸類為 generic_mcp", () => {
    expect(inferMcpClientType("")).toBe("generic_mcp")
  })

  it("辨識 Claude", () => {
    expect(inferMcpClientType("Claude")).toBe("claude")
    expect(inferMcpClientType("claude.ai connector")).toBe("claude")
  })
})
