/**
 * 猜連線是從哪種 AI client 來的，純粹給後台顯示/稽核用，不影響任何授權
 * 判斷。之所以只能靠猜：ChatGPT／Codex 都沒有可靠的第三方深連結機制
 * （已查證：ChatGPT 只能手動貼網址；Codex 有官方 CLI 但一樣是使用者自己
 * 執行指令），所以後台的「連結 ChatGPT／Codex」按鈕從頭到尾不會呼叫
 * 後端，真正的 OAuth 流程是 AI client 自己稍後呼叫 /oauth/register／
 * /oauth/authorize 才開始的——沒有任何管道把「使用者點了哪個按鈕」這個
 * 意圖傳進來。唯一能在伺服器端觀察到的訊號，只有 AI client 自己在 DCR
 * 註冊時回報的 client_name（自由文字，client 自己填的），所以這裡用
 * 關鍵字比對猜，猜不中就歸類成 generic_mcp，不會讓畫面壞掉。
 */
export type McpClientType = "chatgpt" | "codex" | "generic_mcp"

export function inferMcpClientType(clientName: string): McpClientType {
  const lower = clientName.toLowerCase()

  // "codex" 要先判斷："openai" 太寬泛，"OpenAI Codex CLI" 這種名稱兩個
  // 關鍵字都符合，先判斷比較具體的 "codex" 才不會誤判成 chatgpt。
  if (lower.includes("codex")) {
    return "codex"
  }

  if (lower.includes("chatgpt") || lower.includes("openai")) {
    return "chatgpt"
  }

  return "generic_mcp"
}
