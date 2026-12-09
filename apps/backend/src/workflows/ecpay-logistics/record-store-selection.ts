import type { ICartModuleService } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"

import { ECPAY_LOGISTICS } from "../../modules/ecpay-logistics"
import {
  CART_METADATA_KEY,
  parseMapResult,
} from "../../modules/ecpay-logistics/lib/callbacks"
import type { StoreSelection } from "../../modules/ecpay-logistics/lib/callbacks"
import { checkMapNonce } from "../../modules/ecpay-logistics/lib/nonce"
import type EcpayLogisticsModuleService from "../../modules/ecpay-logistics/service"

export interface RecordStoreSelectionInput {
  /** 綠界 POST 過來的原始表單欄位 */
  payload: Record<string, unknown>
}

export interface RecordStoreSelectionResult {
  ok: boolean
  reason?: string
  cartId?: string
  selection?: StoreSelection
  /** 這組短碼當初記下的前台導回網址（找得到短碼時才有） */
  returnUrl?: string | null
}

interface CompensationData {
  nonce: string
  cartId: string
  previousMetadata: Record<string, unknown> | null
}

/**
 * 消費一次性短碼，並把門市資訊寫進 cart metadata。
 *
 * 兩件事放在同一個 step，是因為它們必須一起成立：短碼被標記已使用、但門市沒寫進
 * cart，消費者會回到結帳頁看到「未選擇門市」卻又無法用同一組短碼重試。
 * 失敗時的補償會把兩者都還原。
 *
 * 這裡刻意不驗簽 —— 官方 8795.md 的選店回傳參數表沒有列 CheckMacValue，
 * 所以真偽完全靠短碼（單次使用 + 30 分鐘有效期）。
 * TODO(待綠界確認)：確認選店回傳是否真的不帶 CheckMacValue；若其實有帶，
 * 這裡應改成先驗簽再處理。
 */
const recordStoreSelectionStep = createStep(
  "record-store-selection",
  async (input: RecordStoreSelectionInput, { container }) => {
    const parsed = parseMapResult(input.payload)

    if (!parsed.ok || !parsed.selection) {
      return new StepResponse<RecordStoreSelectionResult, CompensationData>({
        ok: false,
        reason: parsed.reason ?? "選店結果無法解析",
      })
    }

    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)

    const record = await service.retrieveMapNonce(parsed.extraData)
    const check = checkMapNonce(record)

    if (!check.usable || !record) {
      const reasons: Record<string, string> = {
        not_found: "找不到這組選店識別碼（可能不是我們發出的）",
        expired: "選店識別碼已過期，請重新選擇門市",
        consumed: "選店識別碼已使用過，請重新選擇門市",
      }

      return new StepResponse<RecordStoreSelectionResult, CompensationData>({
        ok: false,
        reason: check.usable ? "選店識別碼無效" : reasons[check.reason],
        // 過期或已使用的短碼仍帶得出導回網址，讓客人回到原本的前台重選
        returnUrl: record?.return_url ?? null,
      })
    }

    // 綠界回傳的子類型應與我們發出時一致；不一致代表流程被竄改或門市選錯家，
    // 以我們自己發出時記錄的值為準，並把差異記在結果裡讓呼叫端可以記錄。
    const subTypeMismatch =
      parsed.selection.logistics_sub_type &&
      parsed.selection.logistics_sub_type !== record.logistics_sub_type

    const selection: StoreSelection = {
      ...parsed.selection,
      logistics_sub_type:
        parsed.selection.logistics_sub_type || record.logistics_sub_type,
    }

    const cartModule = container.resolve<ICartModuleService>(Modules.CART)
    const cart = await cartModule.retrieveCart(record.cart_id, {
      select: ["id", "metadata"],
    })

    const previousMetadata = (cart.metadata ?? null) as Record<
      string,
      unknown
    > | null

    await cartModule.updateCarts(record.cart_id, {
      metadata: {
        ...(previousMetadata ?? {}),
        [CART_METADATA_KEY]: selection,
      },
    })

    await service.markMapNonceConsumed(record.nonce)

    const compensation: CompensationData = {
      nonce: record.nonce,
      cartId: record.cart_id,
      previousMetadata,
    }

    return new StepResponse<RecordStoreSelectionResult, CompensationData>(
      {
        ok: true,
        cartId: record.cart_id,
        selection,
        returnUrl: record.return_url ?? null,
        reason: subTypeMismatch
          ? `綠界回傳的物流子類型（${parsed.selection.logistics_sub_type}）與選店時（${record.logistics_sub_type}）不同`
          : undefined,
      },
      compensation
    )
  },
  async (compensation: CompensationData | undefined, { container }) => {
    if (!compensation) {
      return
    }

    const service =
      container.resolve<EcpayLogisticsModuleService>(ECPAY_LOGISTICS)
    const cartModule = container.resolve<ICartModuleService>(Modules.CART)

    await cartModule.updateCarts(compensation.cartId, {
      metadata: compensation.previousMetadata ?? {},
    })

    await service.updateEcpayLogisticsMapNonces({
      selector: { nonce: compensation.nonce },
      data: { consumed_at: null },
    })
  }
)

export const recordEcpayStoreSelectionWorkflow = createWorkflow(
  "record-ecpay-store-selection",
  (input: RecordStoreSelectionInput) => {
    const result = recordStoreSelectionStep(input)
    return new WorkflowResponse(result)
  }
)
