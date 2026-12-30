/**
 * 「未結帳購物車」後台頁面：哪些商品被放進購物車卻沒結帳。
 * 只能查看，不寄信、不改購物車。
 * 資料與規則見 api/admin/abandoned-carts/route.ts、lib/abandoned-carts.ts、
 * docs/abandoned-carts.md。期間、多久沒動才算這些數字都由 API 回傳，這裡不寫死。
 */

import { useState } from "react"
import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ShoppingCart } from "@medusajs/icons"
import {
  Alert,
  Badge,
  Button,
  Container,
  Heading,
  Table,
  Text,
} from "@medusajs/ui"
import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router-dom"

import { sdk } from "../../lib/sdk"

type Stage = "cart" | "address" | "shipping" | "payment"

type AbandonedCartsResponse = {
  period_days: number
  idle_minutes: number
  currency_code: string
  periods: number[]
  scan_limit_reached: boolean
  summary: {
    carts: number
    quantity: number
    amount: number
    member_carts: number
    guest_carts: number
    by_stage: Record<Stage, number>
  }
  products: {
    product_id: string
    title: string
    thumbnail: string | null
    carts: number
    quantity: number
    amount: number
    variants: { variant_id: string; title: string; quantity: number }[]
  }[]
  carts: {
    id: string
    last_activity_at: string
    is_member: boolean
    email: string | null
    stage: Stage
    quantity: number
    amount: number
    lines: { title: string; variant_title: string | null; quantity: number }[]
  }[]
}

const STAGE_LABELS: Record<Stage, string> = {
  cart: "只放進購物車",
  address: "填了收件資料",
  shipping: "選了運送方式",
  payment: "到了付款這一步",
}

const STAGE_ORDER: Stage[] = ["cart", "address", "shipping", "payment"]

function formatAmount(amount: number, currencyCode: string): string {
  const currency = currencyCode || "TWD"

  try {
    return new Intl.NumberFormat("zh-TW", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amount)
  } catch {
    return `${amount} ${currency.toUpperCase()}`
  }
}

const AbandonedCartsPage = () => {
  const [days, setDays] = useState<number | null>(null)

  const { data, isLoading, isError } = useQuery<AbandonedCartsResponse>({
    queryKey: ["abandoned-carts", days],
    queryFn: () =>
      sdk.client.fetch<AbandonedCartsResponse>("/admin/abandoned-carts", {
        query: days === null ? {} : { days },
      }),
  })

  return (
    <div className="flex flex-col gap-y-3">
      <Container className="p-0">
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <div>
            <Heading level="h1">未結帳購物車</Heading>
            {data && (
              <Text size="small" className="text-ui-fg-subtle">
                {`超過 ${data.idle_minutes} 分鐘沒有動作、還沒結帳的購物車。金額是商品金額，不含運費和折扣。只供查看，不會寄信給客人。`}
              </Text>
            )}
          </div>
          <div className="flex shrink-0 gap-x-2">
            {data &&
              data.periods.map((n) => (
                <Button
                  key={n}
                  size="small"
                  variant={n === data.period_days ? "primary" : "secondary"}
                  onClick={() => setDays(n)}
                >
                  {`近 ${n} 天`}
                </Button>
              ))}
          </div>
        </div>

        {isLoading && (
          <div className="px-6 pb-6">
            <Text>載入中…</Text>
          </div>
        )}

        {isError && (
          <div className="px-6 pb-4">
            <Alert variant="error">
              讀不到未結帳購物車的資料，請重新整理頁面。
            </Alert>
          </div>
        )}

        {data?.scan_limit_reached && (
          <div className="px-6 pb-4">
            <Alert variant="warning">
              購物車數量超過一次能讀取的上限，這份統計可能不完整，請通知工程處理。
            </Alert>
          </div>
        )}
      </Container>

      {data && (
        <Container className="p-0">
          <div className="px-6 py-4">
            <Heading level="h2">總覽</Heading>
          </div>

          <div className="grid grid-cols-2 gap-4 px-6 pb-6 md:grid-cols-4">
            <div>
              <Text size="small" className="text-ui-fg-subtle">
                購物車
              </Text>
              <Text size="xlarge" weight="plus">
                {`${data.summary.carts} 台`}
              </Text>
            </div>
            <div>
              <Text size="small" className="text-ui-fg-subtle">
                商品件數
              </Text>
              <Text size="xlarge" weight="plus">
                {`${data.summary.quantity} 件`}
              </Text>
            </div>
            <div>
              <Text size="small" className="text-ui-fg-subtle">
                商品金額
              </Text>
              <Text size="xlarge" weight="plus">
                {formatAmount(data.summary.amount, data.currency_code)}
              </Text>
            </div>
            <div>
              <Text size="small" className="text-ui-fg-subtle">
                會員／訪客
              </Text>
              <Text size="xlarge" weight="plus">
                {`${data.summary.member_carts}／${data.summary.guest_carts}`}
              </Text>
            </div>
          </div>

          <div className="px-6 pb-6">
            <Text size="small" weight="plus">
              停在哪一步
            </Text>
            <div className="flex flex-wrap gap-2 mt-2">
              {STAGE_ORDER.map((stage) => (
                <Badge key={stage} size="small">
                  {`${STAGE_LABELS[stage]} ${data.summary.by_stage[stage]} 台`}
                </Badge>
              ))}
            </div>
          </div>
        </Container>
      )}

      {data && (
        <Container className="p-0">
          <div className="px-6 py-4">
            <Heading level="h2">哪些商品被放著沒買</Heading>
          </div>

          {data.products.length === 0 ? (
            <div className="border-t px-6 py-8 text-center">
              <Text size="small" className="text-ui-fg-subtle">
                這段期間沒有未結帳的購物車。
              </Text>
            </div>
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.HeaderCell>商品</Table.HeaderCell>
                  <Table.HeaderCell>規格</Table.HeaderCell>
                  <Table.HeaderCell>購物車</Table.HeaderCell>
                  <Table.HeaderCell>件數</Table.HeaderCell>
                  <Table.HeaderCell>金額</Table.HeaderCell>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {data.products.map((product) => (
                  <Table.Row key={product.product_id}>
                    <Table.Cell>
                      {product.product_id.startsWith("deleted:") ? (
                        product.title
                      ) : (
                        <Link
                          to={`/products/${product.product_id}`}
                          className="text-ui-fg-interactive"
                        >
                          {product.title}
                        </Link>
                      )}
                    </Table.Cell>
                    <Table.Cell>
                      {product.variants
                        .map((v) => `${v.title || "—"} × ${v.quantity}`)
                        .join("、")}
                    </Table.Cell>
                    <Table.Cell>{`${product.carts} 台`}</Table.Cell>
                    <Table.Cell>{`${product.quantity} 件`}</Table.Cell>
                    <Table.Cell>
                      {formatAmount(product.amount, data.currency_code)}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
        </Container>
      )}

      {data && data.carts.length > 0 && (
        <Container className="p-0">
          <div className="flex items-center justify-between px-6 py-4">
            <Heading level="h2">購物車明細</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {`最近的 ${data.carts.length} 台`}
            </Text>
          </div>

          <Table>
            <Table.Header>
              <Table.Row>
                <Table.HeaderCell>最後動作</Table.HeaderCell>
                <Table.HeaderCell>顧客</Table.HeaderCell>
                <Table.HeaderCell className="whitespace-nowrap">
                  停在哪一步
                </Table.HeaderCell>
                <Table.HeaderCell>內容</Table.HeaderCell>
                <Table.HeaderCell>金額</Table.HeaderCell>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {data.carts.map((cart) => (
                <Table.Row key={cart.id}>
                  <Table.Cell className="whitespace-nowrap">
                    {new Date(cart.last_activity_at).toLocaleString("zh-TW", {
                      timeZone: "Asia/Taipei",
                    })}
                  </Table.Cell>
                  <Table.Cell>
                    {`${cart.is_member ? "會員" : "訪客"}${
                      cart.email ? `｜${cart.email}` : ""
                    }`}
                  </Table.Cell>
                  <Table.Cell className="whitespace-nowrap">
                    {STAGE_LABELS[cart.stage]}
                  </Table.Cell>
                  <Table.Cell>
                    {cart.lines
                      .map(
                        (l) =>
                          `${l.title}${
                            l.variant_title ? `（${l.variant_title}）` : ""
                          } × ${l.quantity}`
                      )
                      .join("、")}
                  </Table.Cell>
                  <Table.Cell>
                    {formatAmount(cart.amount, data.currency_code)}
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table>
        </Container>
      )}
    </div>
  )
}

export const config = defineRouteConfig({
  label: "未結帳購物車",
  icon: ShoppingCart,
  nested: "/orders",
})

export default AbandonedCartsPage
