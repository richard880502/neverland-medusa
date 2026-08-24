import { MCP_AUDIENCE, MCP_ISSUER } from "./audience"
import { ALL_SCOPES } from "./scopes"

/**
 * OAuth 2.1 discovery 文件的內容。故意抽成純函式，不是放在
 * `src/api/.well-known/**` 底下的檔案路由——Medusa 的正式 build
 * （`medusa build` 用 tsc 編譯 `src/api` 到 `.medusa/server/src/api`）
 * 會靜默漏掉檔名以 `.` 開頭的資料夾，`.well-known` 底下的 route.ts 在
 * `medusa develop` 本機開發模式下能動（那個模式是直接掃描原始檔案），
 * 但編譯後在正式環境會變成 404——這是實際部署到 Zeabur 之後才發現的，
 * 不是猜的。改成在 `middlewares.ts`（一個檔案，不會被目錄層級的編譯
 * 排除規則影響）用 GET middleware 直接回應，兩邊環境行為才會一致。
 */
export function getOauthProtectedResourceMetadata() {
  return {
    resource: MCP_AUDIENCE,
    authorization_servers: [MCP_ISSUER],
    scopes_supported: ALL_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "Neverland Medusa MCP",
  }
}

export function getOauthAuthorizationServerMetadata() {
  return {
    issuer: MCP_ISSUER,
    authorization_endpoint: `${MCP_ISSUER}/oauth/authorize`,
    token_endpoint: `${MCP_ISSUER}/oauth/token`,
    revocation_endpoint: `${MCP_ISSUER}/oauth/revoke`,
    registration_endpoint: `${MCP_ISSUER}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    scopes_supported: ALL_SCOPES,
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: false,
  }
}
