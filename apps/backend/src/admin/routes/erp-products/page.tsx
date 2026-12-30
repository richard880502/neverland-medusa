import { defineRouteConfig } from "@medusajs/admin-sdk"
import { ArchiveBox } from "@medusajs/icons"
import { Button, Checkbox, Container, Heading, Table, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { sdk } from "../../lib/sdk"

type Candidate = {
  id: string
  sku: string
  name: string
  size: string | null
  list_price: number | null
  warehouse: number
  erp_active: boolean
  status: "pending" | "linked" | "ignored"
  linked_list_price: number | null
  first_seen_at: string
}

const QUERY_KEY = ["erp-product-candidates"]

const ErpProductsPage = () => {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<string[]>([])
  const { data, isLoading, isError } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => sdk.client.fetch<{ candidates: Candidate[] }>("/admin/erp-product-candidates"),
  })
  const action = useMutation({
    mutationFn: (name: "ignore" | "create_drafts") =>
      sdk.client.fetch("/admin/erp-product-candidates", {
        method: "POST",
        body: { action: name, candidate_ids: selected },
      }),
    onSuccess: (_data, name) => {
      toast.success(name === "create_drafts" ? "商品草稿已建立" : "已略過選取商品")
      setSelected([])
      queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    },
    onError: (error: unknown) => toast.error("操作失敗", {
      description: error instanceof Error ? error.message : "請查看伺服器日誌",
    }),
  })
  const candidates = data?.candidates ?? []
  const toggle = (id: string) => setSelected((current) =>
    current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
  )

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between gap-x-4 px-6 py-4">
        <div>
          <Heading>ERP 新商品</Heading>
          <Text className="text-ui-fg-subtle" size="small">從 ERP 發現的貨號，以及建檔後的定價／停用提示。</Text>
        </div>
        <div className="flex gap-x-2">
          <Button size="small" variant="secondary" disabled={!selected.length || action.isPending} onClick={() => action.mutate("ignore")}>略過</Button>
          <Button size="small" disabled={!selected.length || action.isPending} isLoading={action.isPending} onClick={() => action.mutate("create_drafts")}>建立草稿</Button>
        </div>
      </div>
      {isLoading || isError || candidates.length === 0 ? (
        <div className="px-6 py-8 text-center">
          <Text size="small" className="text-ui-fg-subtle">
            {isLoading ? "載入中…" : isError ? "讀不到 ERP 新商品，請重新整理頁面。" : "目前沒有從 ERP 發現的新商品。"}
          </Text>
        </div>
      ) : (
        <Table>
          <Table.Header><Table.Row><Table.HeaderCell></Table.HeaderCell><Table.HeaderCell>品名</Table.HeaderCell><Table.HeaderCell>尺寸</Table.HeaderCell><Table.HeaderCell>SKU</Table.HeaderCell><Table.HeaderCell>定價</Table.HeaderCell><Table.HeaderCell>庫存</Table.HeaderCell><Table.HeaderCell>狀態／提示</Table.HeaderCell><Table.HeaderCell>登記日</Table.HeaderCell></Table.Row></Table.Header>
          <Table.Body>
            {candidates.map((candidate) => (
              <Table.Row key={candidate.id}>
                <Table.Cell><Checkbox aria-label={`選取 ${candidate.name}`} disabled={candidate.status !== "pending"} checked={selected.includes(candidate.id)} onCheckedChange={() => toggle(candidate.id)} /></Table.Cell>
                <Table.Cell>{candidate.name}</Table.Cell><Table.Cell>{candidate.size || "—"}</Table.Cell><Table.Cell>{candidate.sku}</Table.Cell>
                <Table.Cell>{candidate.list_price == null ? "—" : `NT$ ${candidate.list_price.toLocaleString("zh-TW")}`}</Table.Cell>
                <Table.Cell>{candidate.warehouse}</Table.Cell>
                <Table.Cell>{[
                  candidate.status === "pending" ? "待上架" : candidate.status === "linked" ? "已建立草稿" : "已略過",
                  !candidate.erp_active ? "ERP 已停用" : null,
                  candidate.status === "linked" && candidate.list_price !== candidate.linked_list_price ? "ERP 定價已變更" : null,
                ].filter(Boolean).join(" · ")}</Table.Cell>
                <Table.Cell>{new Date(candidate.first_seen_at).toLocaleDateString("zh-TW")}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
    </Container>
  )
}

export const config = defineRouteConfig({ label: "ERP 新商品", icon: ArchiveBox })
export default ErpProductsPage
