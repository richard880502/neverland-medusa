import { ALL_SCOPES } from "../../../modules/neverland-mcp/lib/scopes"
import { getMcpScopeLabel, MCP_SCOPE_LABELS } from "../mcp-scope-labels"

describe("getMcpScopeLabel", () => {
  it("每一個後端目錄裡真的存在的 scope 都有中文說明", () => {
    for (const scope of ALL_SCOPES) {
      expect(MCP_SCOPE_LABELS[scope]).toBeDefined()
      expect(getMcpScopeLabel(scope)).not.toBe(scope)
    }
  })

  it("找不到對照的 scope 直接回傳原始字串，不會壞掉", () => {
    expect(getMcpScopeLabel("unknown:scope")).toBe("unknown:scope")
  })
})
