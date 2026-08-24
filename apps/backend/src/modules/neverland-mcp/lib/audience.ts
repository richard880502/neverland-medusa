/**
 * OAuth 的 resource / audience 值，全程只從這裡算一次。
 *
 * neverland-erp（另一個專案，同一類 MCP+OAuth 整合）目前線上還連不上，
 * 最可疑的根因是它在 /authorize、/token、/mcp 三個階段各自用
 * request 帶的 host/protocol 重算 audience——部署平台的邊緣節點在不同
 * 呼叫間給的 host 不一致時，兩邊字串比對就悄悄不吻合，401 但沒有任何
 * log。這裡刻意不留這個口子：MCP_AUDIENCE 是 import 時就算好的常數，
 * discovery 文件、發 token、驗證 token 三處全部 import 這同一個值，
 * 沒有任何地方用 req.headers.host 重算。
 *
 * MEDUSA_BACKEND_URL 是這個專案既有的「後端對外基準網址」慣例
 * （medusa-config.ts、send-admin-password-reset-email.ts 都在用），
 * 不另開新的環境變數。
 */
export const MCP_AUDIENCE = `${process.env.MEDUSA_BACKEND_URL ?? ""}/mcp`

export const MCP_ISSUER = process.env.MEDUSA_BACKEND_URL ?? ""
