import { defineRouteConfig } from "@medusajs/admin-sdk"
import {
  CheckCircleSolid,
  CircleDottedLine,
  CircleHalfSolid,
  CogSixTooth,
  Minus,
} from "@medusajs/icons"
import {
  Alert,
  Badge,
  Button,
  clx,
  Container,
  Heading,
  IconButton,
  Input,
  Label,
  ProgressAccordion,
  Select,
  Switch,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useState } from "react"

import { sdk } from "../../../lib/sdk"

/**
 * Neverland 設定頁。
 *
 * 這一頁刻意**完全依照後端回傳的 schema 動態渲染**，沒有任何針對綠界寫死的欄位。
 * 之後要新增設定（運費、發票、通知信…）只要改後端的 settings-schema.ts，
 * 這個檔案不用動。
 *
 * 2026-08-18：改成可折疊（沿用 Medusa 官方的 ProgressAccordion，不是自己刻的
 * UI），預設全部收合——設定群組會隨時間持續增加（目前綠界金流／物流／通知信
 * 三組，之後可能還有運費規則、電子發票…），全部展開會變得很難掃視。收合狀態
 * 下每組標題旁邊會顯示一個小圖示，代表這組設定「有沒有已經填好的必填欄位」，
 * 不用展開就能大概知道哪些還沒設定。
 */

type SettingFieldType = "text" | "password" | "select" | "switch" | "url"

interface SettingField {
  key: string
  label: string
  type: SettingFieldType
  description?: string
  placeholder?: string
  options?: Array<{ value: string; label: string }>
  required?: boolean
  defaultValue?: string
}

interface ResolvedValue {
  value: string
  source: "database" | "env" | "default" | "empty"
}

interface SettingGroup {
  key: string
  label: string
  description?: string
  fields: SettingField[]
  channels?: Array<{ switchKey: string; fields: string[] }>
  values: Record<string, ResolvedValue>
}

const QUERY_KEY = ["neverland-settings"]
const ERP_STOCK_SYNC_KEY = ["erp-stock-sync"]

interface ErpStockSyncRun {
  status: "running" | "completed" | "failed"
  adjustment_count: number
  failed_reason?: string | null
  completed_at?: string | null
}

const SOURCE_LABEL: Record<ResolvedValue["source"], string> = {
  database: "已儲存",
  env: "來自環境變數",
  default: "預設",
  empty: "未設定",
}

/**
 * 收合狀態下用來提示「這組設定大概填得如何」的狀態：
 * - completed：所有必填欄位都有值（不分來源是資料庫還是環境變數）；
 *   有 channels 的群組則是所有 switch 為 "true" 的通道欄位都填好
 * - in-progress：部分必填欄位有值（有 channels 時只看開啟的通道）
 * - not-started：完全沒有必填欄位、或必填欄位都是空的；有 channels 時沒有開啟通道也算
 */
function computeGroupStatus(group: SettingGroup): "completed" | "in-progress" | "not-started" {
  const isFilled = (key: string) => Boolean((group.values[key]?.value ?? "").trim())

  if (group.channels) {
    const enabledChannels = group.channels.filter(
      (channel) => group.values[channel.switchKey]?.value === "true"
    )

    if (enabledChannels.length === 0) {
      return "not-started"
    }
    if (enabledChannels.every((channel) => channel.fields.every(isFilled))) {
      return "completed"
    }
    return enabledChannels.some((channel) => channel.fields.some(isFilled))
      ? "in-progress"
      : "not-started"
  }

  const required = group.fields.filter((f) => f.required)
  if (required.length === 0) {
    return "not-started"
  }

  const filledCount = required.filter((f) => isFilled(f.key)).length

  if (filledCount === 0) {
    return "not-started"
  }
  if (filledCount === required.length) {
    return "completed"
  }
  return "in-progress"
}

type GroupStatus = ReturnType<typeof computeGroupStatus>

/** 小狀態圖示，複刻 ProgressAccordion 內建的 ProgressIndicator（那個沒有對外匯出）。 */
function GroupStatusIcon({ status, isOpen }: { status: GroupStatus; isOpen: boolean }) {
  const Icon =
    status === "completed"
      ? CheckCircleSolid
      : status === "in-progress"
        ? CircleHalfSolid
        : CircleDottedLine

  return (
    <span
      className={clx(
        "text-ui-fg-muted flex h-12 w-12 items-center justify-center",
        isOpen && "text-ui-fg-interactive"
      )}
    >
      <Icon />
    </span>
  )
}

const NeverlandSettingsPage = () => {
  const queryClient = useQueryClient()

  const { data, isLoading, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => sdk.client.fetch<{ groups: SettingGroup[] }>("/admin/neverland-settings"),
  })
  const { data: stockSyncData } = useQuery({
    queryKey: ERP_STOCK_SYNC_KEY,
    queryFn: () => sdk.client.fetch<{ run: ErpStockSyncRun | null }>("/admin/erp-sync/stock"),
  })

  // 每個群組一份草稿狀態，避免一個群組的編輯影響另一個群組
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({})

  // 哪些群組目前是展開的——預設全部收合（見檔案開頭說明）。
  const [openGroups, setOpenGroups] = useState<string[]>([])

  // 資料載入後（或重新整理後）用伺服器的值重設草稿
  useEffect(() => {
    if (!data?.groups) return

    const next: Record<string, Record<string, string>> = {}
    for (const group of data.groups) {
      next[group.key] = Object.fromEntries(
        group.fields.map((f) => [f.key, group.values[f.key]?.value ?? ""])
      )
    }
    setDrafts(next)
  }, [data])

  const mutation = useMutation({
    mutationFn: (payload: { group: string; values: Record<string, string> }) =>
      sdk.client.fetch("/admin/neverland-settings", { method: "POST", body: payload }),
    onSuccess: (_res, variables) => {
      const group = data?.groups.find((g) => g.key === variables.group)
      toast.success(`${group?.label ?? variables.group} 已儲存`, {
        description: "設定立即生效，不需要重新啟動伺服器。",
      })
      queryClient.invalidateQueries({ queryKey: QUERY_KEY })
    },
    onError: (err: unknown) => {
      toast.error("儲存失敗", {
        description: err instanceof Error ? err.message : "請查看伺服器日誌",
      })
    },
  })

  // ERP 整合與新訂單管理員通知各有自己的測試按鈕，先不做成通用 schema 欄位——
  // 等真的有第三個群組需要時再抽象化。
  const testErpConnection = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ ok: boolean; reason?: string }>(
        "/admin/erp-sync/test-connection",
        { method: "POST" }
      ),
    onSuccess: (result) => {
      if (result.ok) {
        toast.success("連線成功", { description: "ERP 整合的網址與金鑰都正確。" })
      } else {
        toast.error("連線失敗", { description: result.reason ?? "未知錯誤" })
      }
    },
    onError: (err: unknown) => {
      toast.error("測試連線失敗", {
        description: err instanceof Error ? err.message : "請查看伺服器日誌",
      })
    },
  })

  const testDiscord = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ ok: boolean; reason?: string }>(
        "/admin/neverland-settings/admin-order-alert/test-discord",
        { method: "POST" }
      ),
    onSuccess: (result) => {
      if (result.ok) {
        toast.success("已送出測試訊息", {
          description: "請到 Discord 頻道確認有收到。",
        })
      } else {
        toast.error("測試訊息沒有送出", {
          description: result.reason ?? "未知錯誤",
        })
      }
    },
    onError: (err: unknown) => {
      toast.error("測試訊息沒有送出", {
        description: err instanceof Error ? err.message : "請查看伺服器日誌",
      })
    },
  })

  const syncErpStock = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ result: { status: string; adjustments: unknown[]; reason?: string } }>(
        "/admin/erp-sync/stock",
        { method: "POST" }
      ),
    onSuccess: ({ result }) => {
      toast.success("ERP 庫存同步完成", {
        description: `已調整 ${result.adjustments.length} 個規格。`,
      })
      queryClient.invalidateQueries({ queryKey: ERP_STOCK_SYNC_KEY })
    },
    onError: (err: unknown) => {
      toast.error("ERP 庫存同步失敗", {
        description: err instanceof Error ? err.message : "請查看伺服器日誌",
      })
      queryClient.invalidateQueries({ queryKey: ERP_STOCK_SYNC_KEY })
    },
  })

  const setField = (groupKey: string, fieldKey: string, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [groupKey]: { ...(prev[groupKey] ?? {}), [fieldKey]: value },
    }))
  }

  const toggleGroup = (groupKey: string) => {
    setOpenGroups((prev) =>
      prev.includes(groupKey) ? prev.filter((k) => k !== groupKey) : [...prev, groupKey]
    )
  }

  if (isLoading) {
    return (
      <Container className="p-6">
        <Text>載入設定中…</Text>
      </Container>
    )
  }

  if (error) {
    return (
      <Container className="p-6">
        <Alert variant="error">
          無法載入設定：{error instanceof Error ? error.message : "未知錯誤"}
        </Alert>
      </Container>
    )
  }

  return (
    <Container className="divide-y p-0">
      <div className="px-6 py-4">
        <Heading>Neverland 設定</Heading>
        <Text size="small" className="text-ui-fg-subtle">
          商店的金流、物流、通知與系統整合設定。
        </Text>
      </div>

      <ProgressAccordion
        type="multiple"
        value={openGroups}
        onValueChange={setOpenGroups}
      >
        {data?.groups.map((group) => {
          const draft = drafts[group.key] ?? {}

          // 只有真的改過才啟用儲存按鈕，避免使用者以為沒存到而重複點擊
          const isDirty = group.fields.some(
            (f) => (draft[f.key] ?? "") !== (group.values[f.key]?.value ?? "")
          )

          const missingRequired = group.fields
            .filter((f) => f.required && !(draft[f.key] ?? "").trim())
            .map((f) => f.label)

          const isOpen = openGroups.includes(group.key)

          return (
            <ProgressAccordion.Item key={group.key} value={group.key}>
              {/*
                不用 ProgressAccordion.Header：它內建的展開/收合按鈕是固定的
                Plus 圖示轉 45 度變成類似「x」的視覺效果，不是「收合時顯示
                減號」這種常見的 +/− 慣例，而這正是這裡想要的效果。改成自己
                排版的 header，展開狀態直接由這個元件自己的 openGroups 狀態
                決定該顯示 Plus 還是 Minus，不需要碰 Radix 的內部狀態。
              */}
              <div className="h3-core text-ui-fg-base group flex w-full flex-1 items-center gap-4 px-6">
                <GroupStatusIcon status={computeGroupStatus(group)} isOpen={isOpen} />
                <div className="flex-1 py-4">
                  <Heading level="h2">{group.label}</Heading>
                  {group.description && (
                    <Text className="text-ui-fg-subtle mt-1" size="small">
                      {group.description}
                    </Text>
                  )}
                </div>
                <IconButton
                  type="button"
                  variant="transparent"
                  className="ml-auto"
                  aria-expanded={isOpen}
                  aria-label={isOpen ? `收合${group.label}` : `展開${group.label}`}
                  onClick={() => toggleGroup(group.key)}
                >
                  {/* 固定顯示減號，不管展開／收合——使用者要求的樣式，不隨狀態切換成 + */}
                  <Minus />
                </IconButton>
              </div>

              <ProgressAccordion.Content>
                <div className="flex flex-col gap-y-5 pb-5">
                  {group.fields.map((field) => {
                    const source = group.values[field.key]?.source ?? "empty"
                    const value = draft[field.key] ?? ""
                    const inputId = `${group.key}-${field.key}`

                    return (
                      <div key={field.key} className="flex flex-col gap-y-2">
                        <div className="flex items-center gap-x-2">
                          <Label htmlFor={inputId} size="small" weight="plus">
                            {field.label}
                            {field.required && <span className="text-ui-fg-error"> *</span>}
                          </Label>
                          <Badge size="2xsmall" color={source === "database" ? "green" : "grey"}>
                            {SOURCE_LABEL[source]}
                          </Badge>
                        </div>

                        {field.type === "select" ? (
                          <Select
                            value={value}
                            onValueChange={(v) => setField(group.key, field.key, v)}
                          >
                            <Select.Trigger id={inputId}>
                              <Select.Value placeholder="請選擇…" />
                            </Select.Trigger>
                            <Select.Content>
                              {(field.options ?? []).map((opt) => (
                                <Select.Item key={opt.value} value={opt.value}>
                                  {opt.label}
                                </Select.Item>
                              ))}
                            </Select.Content>
                          </Select>
                        ) : field.type === "switch" ? (
                          <Switch
                            id={inputId}
                            checked={value === "true"}
                            onCheckedChange={(checked) =>
                              setField(group.key, field.key, checked ? "true" : "false")
                            }
                          />
                        ) : (
                          <Input
                            id={inputId}
                            type={field.type === "password" ? "password" : "text"}
                            value={value}
                            placeholder={field.placeholder}
                            onChange={(e) => setField(group.key, field.key, e.target.value)}
                          />
                        )}

                        {field.description && (
                          <Text className="text-ui-fg-subtle" size="small">
                            {field.description}
                          </Text>
                        )}
                      </div>
                    )
                  })}
                </div>

                <div className="flex items-center justify-between gap-x-4 border-t pb-4 pt-4">
                  <div>
                    <Text className="text-ui-fg-subtle" size="small">
                      清空欄位並儲存，即可還原成環境變數的預設值。
                    </Text>
                    {group.key === "erp" && stockSyncData?.run && (
                      <Text className="text-ui-fg-subtle mt-1" size="small">
                        最近庫存同步：{stockSyncData.run.status === "completed" ? "成功" : stockSyncData.run.status === "failed" ? "失敗" : "執行中"}
                        {stockSyncData.run.completed_at ? ` · ${new Date(stockSyncData.run.completed_at).toLocaleString("zh-TW")}` : ""}
                        {stockSyncData.run.status === "completed" ? ` · 調整 ${stockSyncData.run.adjustment_count} 個規格` : ""}
                        {stockSyncData.run.failed_reason ? ` · ${stockSyncData.run.failed_reason}` : ""}
                      </Text>
                    )}
                  </div>
                  <div className="flex items-center gap-x-3">
                    {missingRequired.length > 0 && (
                      <Text className="text-ui-fg-error" size="small">
                        必填未完成：{missingRequired.join("、")}
                      </Text>
                    )}
                    {group.key === "erp" && (
                      <>
                        <Button
                          variant="secondary"
                          disabled={isDirty || syncErpStock.isPending}
                          isLoading={syncErpStock.isPending}
                          onClick={() => syncErpStock.mutate()}
                        >
                          立即同步庫存
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={isDirty || testErpConnection.isPending}
                          isLoading={testErpConnection.isPending}
                          onClick={() => testErpConnection.mutate()}
                        >
                          測試連線
                        </Button>
                      </>
                    )}
                    {group.key === "admin_order_alert" && (
                      <Button
                        variant="secondary"
                        disabled={isDirty || testDiscord.isPending}
                        isLoading={testDiscord.isPending}
                        onClick={() => testDiscord.mutate()}
                      >
                        傳送 Discord 測試訊息
                      </Button>
                    )}
                    <Button
                      variant="primary"
                      disabled={!isDirty || mutation.isPending}
                      isLoading={mutation.isPending && mutation.variables?.group === group.key}
                      onClick={() => mutation.mutate({ group: group.key, values: draft })}
                    >
                      儲存
                    </Button>
                  </div>
                </div>
              </ProgressAccordion.Content>
            </ProgressAccordion.Item>
          )
        })}
      </ProgressAccordion>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Neverland 設定",
  icon: CogSixTooth,
})

export default NeverlandSettingsPage
