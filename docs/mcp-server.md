# Remote MCP server (AI agent access)

The Medusa backend exposes a Remote MCP server so AI agents (ChatGPT, Codex,
or any MCP-compatible client) can query and manage products/orders under the
identity of a logged-in Medusa Admin user, instead of sharing a Secret API
Key. See issue #1 for the full original requirements.

## Connecting a client

Point an MCP client at:

```text
https://<medusa-domain>/mcp
```

Discovery documents (used by MCP clients to find the OAuth server and
required scopes):

```text
https://<medusa-domain>/.well-known/oauth-protected-resource
https://<medusa-domain>/.well-known/oauth-authorization-server
```

`MEDUSA_BACKEND_URL` in the backend's environment must be set to the
public backend URL — the OAuth audience and every discovery document are
computed from this value once, not from the request's `Host` header. If it's
wrong or missing, client connections fail with an audience mismatch.

The connect flow:

1. Client calls `/oauth/register` (public, unauthenticated — the client
   self-reports its name).
2. Client redirects the user to `/oauth/authorize` with PKCE (S256).
3. The Medusa Admin user logs in (if not already) and sees a consent screen
   (`src/admin/routes/mcp-authorize/[requestId]`) listing the requested
   scopes in Chinese, and approves or denies.
4. Client exchanges the authorization code at `/oauth/token` for an access
   token + refresh token.

The admin can see and revoke their own connections under
**Settings → AI 助手** (`src/admin/routes/settings/mcp`). The page lists each
connection (client, permissions, status, last used) and shows install steps
for the clients that can currently connect: Claude and ChatGPT. There is no
one-click "Add to ..." button because we are not a listed connector in either
directory, and scopes cannot be changed after connecting (revoke and connect
again). The per-client steps and their source documents live in
`client-guides.ts`.

### Clients that cannot connect yet

`/oauth/register` only accepts `https` redirect URIs. Claude Code, Codex,
Cursor (desktop) and VS Code sign in through a loopback callback
(`http://localhost` or `http://127.0.0.1`), so their registration is rejected.
Supporting them means allowing loopback redirect URIs (RFC 8252) in
`register-mcp-client.ts` and matching them with any port in
`create-mcp-authorization-request.ts`. That loosens an authorization check, so
decide it deliberately before adding their steps to the admin page.

## Scopes

First-time connect grants **read-only** scopes by default. Every write scope
requires the user to explicitly check it on the consent screen — this
includes the high-risk scopes the issue calls out (`products:publish`,
`orders:refund`, `orders:cancel`).

```text
Read (default):      products:read, orders:read, inventory:read
Product write:       products:create, products:update, products:batch,
                      products:publish, prices:write, inventory:write,
                      media:write
Order write:         orders:update, orders:fulfill, orders:cancel,
                      orders:refund
```

Defined in `src/modules/neverland-mcp/lib/scopes.ts`, which also maps every
tool to the scope(s) it requires (`TOOL_SCOPES`) — this mapping is checked
once, centrally, before any tool handler runs.

## Tools

All tool handlers go through Medusa's existing Workflows/Modules — none of
them run raw SQL or bypass business logic.

**Product read** (`products:read`): `search_products`, `get_product`,
`get_product_variants`, `get_product_prices`, `get_product_inventory`,
`list_product_collections`, `list_product_categories`, `list_sales_channels`

**Product batch** (two-phase preview/commit, see below): `prepare_product_batch`,
`commit_product_batch`

**Product write**: `publish_products` (`products:publish`),
`update_product_prices` (`prices:write`), `update_inventory_levels`
(`inventory:write`), `attach_product_media` (`media:write`)

**Order read** (`orders:read`): `search_orders`, `get_order`,
`get_order_items`, `get_order_payment_status`, `get_order_fulfillment_status`,
`get_order_customer`, `list_recent_orders`, `list_unfulfilled_orders`,
`list_cancelled_orders`, `list_refunded_orders`

**Order write**: `update_order_metadata` (`orders:update`),
`create_fulfillment` / `create_shipment` (`orders:fulfill`), `cancel_order`
(`orders:cancel`), `create_refund` (`orders:refund`)

## Batch product workflow

Agents never publish products directly from a batch. The flow is always:

```text
prepare_product_batch   (products:read — validates only, no writes)
        ↓
      preview (create/update/publish counts, per-item diffs, errors)
        ↓
   user confirms
        ↓
commit_product_batch    (products:batch — writes via Medusa workflows)
```

- Max 100 items per batch (`MAX_BATCH_SIZE` in
  `src/modules/neverland-mcp/lib/batch-validation.ts`).
- `commit_product_batch` and every other write tool take a `batch_id`
  (idempotency key). Resending the same `batch_id` with the same input
  returns the original result instead of repeating the operation — this is
  what stops an agent retry from creating duplicate products.
- Every batch/write operation is recorded in `McpBatchOperation` /
  `McpOrderOperation` (connection id, user id, input hash, counts, timing) so
  any write can be traced back to which client, which Medusa user, and when.

## Product media (SSRF-protected download)

`attach_product_media` downloads the given image URLs, validates them, and
re-uploads the bytes into the store's own MinIO/S3 (via
`uploadFilesWorkflow`) — it never stores or re-exposes the caller's original
URL. Agents and their callers never see MinIO credentials.

Safety rules (`src/modules/neverland-mcp/lib/ssrf-safe-fetch.ts`):

- Only `http`/`https`, no embedded credentials.
- Both the initial URL and every redirect hop are validated — including a
  literal-IP check, because Node skips DNS resolution (and therefore the
  SSRF guard's DNS hook) entirely when a URL's hostname is already an IP
  literal like `http://169.254.169.254/...`.
- Resolved addresses are classified with `ipaddr.js` and only `unicast`
  (public) addresses are allowed — this single rule rejects loopback,
  link-local (which includes the AWS/GCP/Azure/DigitalOcean cloud metadata
  range), private/RFC1918, carrier-grade NAT, and IPv4-mapped IPv6.
- File type is detected from magic bytes, not the remote server's
  `Content-Type` header. Only PNG/JPEG/WebP/GIF are accepted — SVG is
  rejected because it can embed `<script>`.
- 10 MB per image, 20 images per call, 10s fetch timeout, max 5 redirects.
- All-or-nothing: if any URL in the call fails validation/download, nothing
  is uploaded and the product is not updated.

## Security

- `/mcp` and every `/oauth/*` endpoint are rate-limited (Redis fixed window,
  `src/modules/neverland-mcp/lib/rate-limit.ts`).
- Refresh tokens are stored as a SHA-256 hash (`mcp_refresh_token.token_hash`)
  — the plaintext token is only ever returned once, in the token response.
- No OAuth/MCP code path logs a token, refresh token, or authorization code.
- User identity comes from the OAuth token → `McpConnection` lookup,
  server-side — tool handlers never trust a caller-supplied user id.

## Local development

Copy the `S3_*` and `MEDUSA_BACKEND_URL` values from `.env.template`. For
local MCP testing, `MEDUSA_BACKEND_URL` needs to be a URL your MCP client can
actually reach (e.g. an `ngrok`/tunnel URL), since OAuth redirect and token
exchange both go through it.
