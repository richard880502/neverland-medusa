/**
 * 各家 AI 助手加入遠端 MCP server 的步驟。介面改版時只改這個檔案。
 *
 * 只列「現在真的連得上」的用戶端：/oauth/register 只接受 https 的
 * redirect_uri（見 workflows/neverland-mcp/register-mcp-client.ts）。
 * Claude Code、Codex、Cursor、VS Code 用的是本機 http://localhost 或
 * http://127.0.0.1 回呼，註冊那一步就會被拒絕，所以不放步驟給人照做。
 *
 * 沒有「一鍵加入」按鈕：那是上架到各家目錄的連接器才有的，我們沒有上架。
 */

export interface McpGuideStep {
  text: string
  /** 這一步要貼上的值；畫面會附複製按鈕。 */
  copy?: "mcpUrl" | "serverName"
}

export interface McpClientGuide {
  id: string
  label: string
  steps: McpGuideStep[]
  note: string
}

export const MCP_SERVER_NAME = "neverland"

export const MCP_CLIENT_GUIDES: McpClientGuide[] = [
  {
    id: "claude",
    label: "Claude",
    // https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
    steps: [
      { text: "開啟 claude.ai/customize/connectors（網頁版或桌面版）" },
      { text: "按「+ Add」，選「Add custom connector」" },
      { text: "貼上這個網址後繼續", copy: "mcpUrl" },
      { text: "「Sign-in method」選 OAuth，按「Add」" },
      { text: "按「Connect」開始登入" },
    ],
    note: "Team／Enterprise 方案要由 Owner 先到 Organization settings → Connectors 新增，成員再自己按「Connect」。免費方案只能加一個自訂連接器。",
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    // https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt
    steps: [
      { text: "在 ChatGPT 網頁版開啟「Plugins」" },
      { text: "按「+」，選「Add custom MCP server」" },
      { text: "名稱填這個", copy: "serverName" },
      { text: "「Connection」的 Server URL 貼上這個網址", copy: "mcpUrl" },
      { text: "驗證方式選 OAuth" },
      {
        text: "看完風險提示，勾選「I understand and want to continue」，按「Create as a plugin」",
      },
      { text: "安裝剛建立的 plugin，依畫面指示登入" },
    ],
    note: "依 OpenAI 說明中心，自訂 MCP 目前只開放 Business、Enterprise／Edu 方案的網頁版。",
  },
]
