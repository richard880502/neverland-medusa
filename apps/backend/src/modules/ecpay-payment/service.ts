/**
 * 綠界 ECPay 的 Medusa v2 Payment Module Provider。
 *
 * ## 為什麼這個 provider 長得跟 Stripe 那類不一樣
 *
 * Medusa 的 payment provider 介面預設想像的是「API 型」金流：建立 intent →
 * 拿 client secret → 前端用 SDK 確認。綠界 AIO 不是這樣，它是**瀏覽器表單導轉**：
 *
 *   1. initiatePayment() 產生一組帶 CheckMacValue 的表單參數（不發任何請求）
 *   2. 前台（WordPress 外掛）把參數 render 成自動送出的 <form>，瀏覽器跳到綠界
 *   3. 客人在綠界付款頁完成付款
 *   4. 綠界從**伺服器端**回呼我們的 ReturnURL（這是付款結果的唯一權威來源）
 *   5. 我們的回呼路由驗簽後觸發 processPaymentWorkflow → Medusa 自動把購物車轉成訂單
 *
 * 所以 authorizePayment() 這裡**不會**去問綠界「付了沒」，它只回報目前狀態；
 * 真正把 session 標記為已授權的是步驟 5 的 webhook 流程。這是刻意的：
 * 若讓瀏覽器導回時才算數，客人付完款關掉分頁就會變成「錢收了但沒訂單」。
 *
 * ## 目前範圍
 * 支援信用卡、ATM 虛擬帳號、超商代碼、超商條碼四種付款方式。付款方式由前台
 * 在建立 payment session 時用 `data.payment_method` 指定（見 initiatePayment）。
 *
 * ATM／超商代碼／超商條碼是**非同步付款**，綠界會送兩次回呼：先取號（客人
 * 拿到虛擬帳號／代碼／條碼、尚未付錢），之後客人真的去繳費才送付款完成。
 * 取號成功當下就會提早建立訂單（狀態顯示待付款，讓後台看得到進度），真正
 * 付款完成才會把訂單標記為已付款——分流邏輯見 lib/ecpay-aio.ts 的
 * parseCallback 與 api/ecpay/callback/route.ts，狀態判斷見 authorizePayment()。
 *
 * 只有信用卡走真正的退款 API（見 refundPayment()）——ATM／超商代碼／超商
 * 條碼是消費者臨櫃/轉帳付現，綠界沒有線上退款 API，仍需人工在綠界後台退款，
 * 之後在訂單詳情頁按「確認已於綠界手動退款」才能讓 Medusa 的「Cancel
 * order」完成（見 workflows/steps/confirm-ecpay-manual-refund.ts）。完整
 * 缺口清單見 neverland-medusa-poc/docs/PRODUCTION_READINESS.md。
 */

import {
  AbstractPaymentProvider,
  BigNumber,
  PaymentActions,
  PaymentSessionStatus,
  MedusaError,
} from "@medusajs/framework/utils"
import type { Logger } from "@medusajs/framework/types"
import type {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"

import {
  buildCheckoutParams,
  ECPAY_AIO_ENDPOINTS,
  ECPAY_PAYMENT_METHODS,
  generateMerchantTradeNo,
  isAsyncPaymentMethod,
  normalizePaymentMethod,
  parseCallback,
  type EcpayEnvironment,
  type EcpayOptions,
  type EcpayPaymentMethod,
} from "./lib/ecpay-aio"
import { doAction } from "./lib/do-action"
import { resolvePaymentSessionStatus } from "./lib/payment-session-data"
import { resolveReturnUrls } from "./lib/return-urls"
import {
  getEcpayRuntimeConfig,
  type EcpayRuntimeConfig,
} from "./lib/runtime-config"

export interface EcpayProviderOptions {
  merchantId: string
  hashKey: string
  hashIv: string
  environment?: EcpayEnvironment
  returnUrl: string
  orderResultUrl?: string
  clientBackUrl?: string
  /** 取號通知網址（PaymentInfoURL）；沒設定就沿用 returnUrl */
  paymentInfoUrl?: string
  /** 環境變數一律是字串，轉型在 resolveOptions 做 */
  atmExpireDays?: string
  cvsExpireMinutes?: string
  barcodeExpireDays?: string
}

type InjectedDependencies = {
  logger: Logger
}

class EcpayPaymentProviderService extends AbstractPaymentProvider<EcpayProviderOptions> {
  static identifier = "ecpay"

  protected readonly logger_: Logger
  protected readonly options_: EcpayProviderOptions

  constructor(container: InjectedDependencies, options: EcpayProviderOptions) {
    super(container, options)
    this.logger_ = container.logger
    this.options_ = options
  }

  /**
   * Medusa 在載入 provider 時呼叫。
   *
   * 刻意**不在這裡因為缺少設定而 throw**：設定現在可以只存在資料庫（由後台的
   * 「Neverland 設定」頁編輯），啟動時環境變數是空的完全合理。若在此 throw，
   * 使用者會陷入「要進後台設定，但少了環境變數就啟動不了後台」的死結。
   *
   * 真正的必填檢查移到 initiatePayment()，那時才是真的需要設定的時機，
   * 而且能給出指向後台設定頁的明確訊息。
   */
  static validateOptions(options: EcpayProviderOptions): void {
    const returnUrl = options?.returnUrl

    if (
      returnUrl &&
      (returnUrl.includes("localhost") || returnUrl.includes("127.0.0.1"))
    ) {
      // 這是最常見的串接失敗原因，而且症狀是「完全沒有回呼、訂單永遠停在 pending」，
      // 很難聯想到根因，所以在啟動時就明確警告。
      // 不 throw，因為本機開發用模擬回呼測試是合理的情境。
      console.warn(
        "[ecpay] ECPAY_RETURN_URL 指向 localhost -- 綠界的伺服器連不到，" +
          "真實付款不會有回呼。本機測試請用 cloudflared/ngrok 等隧道工具取得公開網址。"
      )
    }
  }

  /**
   * 取得目前生效的綠界設定。
   *
   * 為什麼不直接用建構時傳入的 options：provider 只在伺服器啟動時建構一次，
   * 若只讀建構時的值，店務人員在後台改完設定會「看起來存好了但完全沒作用」，
   * 直到有人去重啟伺服器 -- 這是很難自行察覺的陷阱。
   *
   * 為什麼不自己去查資料庫：payment provider 在 Medusa 裡是**模組隔離**的，
   * 它的 Awilix cradle 只有 payment 模組自己的註冊項，解析 `neverland_settings`
   * 會失敗（實測錯誤 `Could not resolve 'neverland_settings'`），即使該模組
   * 確實註冊在 app 層 container 也一樣。
   *
   * 所以改成：由 app scope 的 HTTP middleware 把設定推進一個行程內共享的快取
   * （src/api/middlewares.ts + lib/runtime-config.ts），這裡只負責讀取並與
   * 建構時的環境變數合併。
   *
   * 優先順序：後台設定 > 環境變數。
   */
  private resolveOptions(): EcpayOptions {
    const fromEnv = {
      merchantId: this.options_.merchantId,
      hashKey: this.options_.hashKey,
      hashIv: this.options_.hashIv,
      environment: this.options_.environment ?? "stage",
      returnUrl: this.options_.returnUrl,
      orderResultUrl: this.options_.orderResultUrl,
      clientBackUrl: this.options_.clientBackUrl,
      paymentInfoUrl: this.options_.paymentInfoUrl,
      atmExpireDays: this.options_.atmExpireDays,
      cvsExpireMinutes: this.options_.cvsExpireMinutes,
      barcodeExpireDays: this.options_.barcodeExpireDays,
    }

    const stored = getEcpayRuntimeConfig() ?? {}

    const pick = (
      dbKey: keyof EcpayRuntimeConfig,
      envValue: string | undefined
    ): string | undefined => {
      const dbValue = stored[dbKey]
      if (typeof dbValue === "string" && dbValue !== "") {
        return dbValue
      }
      return envValue
    }

    const environment = pick("environment", fromEnv.environment)

    /** 天數/分鐘數設定在後台與環境變數都是字串；不是正整數就回 undefined 讓它用綠界預設 */
    const pickDays = (
      dbKey: "atm_expire_days" | "cvs_expire_minutes" | "barcode_expire_days",
      envValue: string | undefined
    ): number | undefined => {
      const raw = pick(dbKey, envValue)
      if (raw === undefined || raw === "") {
        return undefined
      }
      const parsed = Number(raw)
      return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined
    }

    const resolved: EcpayOptions = {
      merchantId: pick("merchant_id", fromEnv.merchantId) ?? "",
      hashKey: pick("hash_key", fromEnv.hashKey) ?? "",
      hashIv: pick("hash_iv", fromEnv.hashIv) ?? "",
      environment: environment === "production" ? "production" : "stage",
      returnUrl: pick("return_url", fromEnv.returnUrl) ?? "",
      orderResultUrl: pick("order_result_url", fromEnv.orderResultUrl),
      clientBackUrl: pick("client_back_url", fromEnv.clientBackUrl),
      paymentInfoUrl: pick("payment_info_url", fromEnv.paymentInfoUrl),
      atmExpireDays: pickDays("atm_expire_days", fromEnv.atmExpireDays),
      cvsExpireMinutes: pickDays("cvs_expire_minutes", fromEnv.cvsExpireMinutes),
      barcodeExpireDays: pickDays("barcode_expire_days", fromEnv.barcodeExpireDays),
    }

    return resolved
  }

  /**
   * 決定這次結帳要用哪一種綠界付款方式。
   *
   * 來源是前台建立 payment session 時帶的 `data.payment_method`
   * （Medusa 會把 Store API 的 `data` 原樣傳進 initiatePayment）。
   * 沒帶就維持既有行為（信用卡）；帶了不認得的值則明確報錯，
   * 因為靜默退回信用卡會變成「客人選 ATM 卻被導去刷卡頁」的無聲錯誤。
   */
  private resolvePaymentMethod(data: Record<string, unknown> | undefined): EcpayPaymentMethod {
    const raw = data?.payment_method ?? data?.ecpay_payment_method

    if (raw === undefined || raw === null || raw === "") {
      return "Credit"
    }

    const method = normalizePaymentMethod(raw)

    if (!method) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `不支援的綠界付款方式：${String(raw)}。` +
          `可用值：${ECPAY_PAYMENT_METHODS.map((m) => m.value).join(" / ")}`
      )
    }

    return method
  }

  /**
   * 在真正要用設定時檢查必填欄位，並給出指向後台設定頁的訊息。
   * （啟動時不檢查的原因見 validateOptions 的說明。）
   */
  private assertConfigured(options: EcpayOptions): void {
    const missing = (["merchantId", "hashKey", "hashIv", "returnUrl"] as const).filter(
      (key) => !options[key]
    )

    if (missing.length) {
      throw new MedusaError(
        MedusaError.Types.INVALID_ARGUMENT,
        `綠界設定不完整，缺少：${missing.join(", ")}。` +
          "請到 Medusa 後台的「Neverland 設定」頁面填寫，或設定對應的 ECPAY_* 環境變數。"
      )
    }
  }

  /**
   * 產生綠界付款表單參數。**不會發任何 HTTP 請求** —— 綠界 AIO 是由消費者的
   * 瀏覽器把表單 POST 過去的，伺服器端只負責算出正確的參數與檢查碼。
   *
   * 回傳的 `data` 會被存進 payment session，前台再讀出來 render 成表單。
   */
  async initiatePayment(input: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const baseOptions = this.resolveOptions()

    // 前台可在 session data 帶自己的 order_result_url / client_back_url
    // （限白名單來源，見 lib/return-urls.ts），沒帶或不合格就用設定值。
    const returnUrls = resolveReturnUrls(
      input.data as Record<string, unknown> | undefined,
      {
        orderResultUrl: baseOptions.orderResultUrl,
        clientBackUrl: baseOptions.clientBackUrl,
      }
    )
    const options: EcpayOptions = {
      ...baseOptions,
      orderResultUrl: returnUrls.orderResultUrl,
      clientBackUrl: returnUrls.clientBackUrl,
    }
    this.assertConfigured(options)

    const merchantTradeNo = generateMerchantTradeNo()

    // 綠界只收整數新台幣。Medusa 的 amount 是 BigNumberInput，先轉成數字。
    const amount = Math.round(Number(input.amount))

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `ECPay 金額無效：${String(input.amount)}（必須是大於 0 的整數新台幣）`
      )
    }

    if (input.currency_code?.toLowerCase() !== "twd") {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `ECPay 只支援新台幣，收到 ${input.currency_code}`
      )
    }

    // Medusa 是**先建立 payment session、再呼叫 provider**，並把 session id 同時
    // 放進 input.data.session_id 與 context.idempotency_key
    // （見 @medusajs/payment payment-module.js createPaymentSession 第 152-160 行）。
    // 所以這裡拿得到 session id，可以直接塞進 CustomField1，回呼時原樣帶回來對應。
    const sessionId =
      (input.data?.session_id as string | undefined) ??
      (input.context?.idempotency_key as string | undefined)

    if (!sessionId) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "ECPay：初始化付款時取不到 Medusa payment session id，回呼將無法對應訂單。" +
          "這代表 Medusa 的 payment module 行為與預期不符，請檢查版本。"
      )
    }

    const paymentMethod = this.resolvePaymentMethod(
      input.data as Record<string, unknown> | undefined
    )

    const params = buildCheckoutParams(options, {
      merchantTradeNo,
      totalAmount: amount,
      itemName: "Neverland 訂單",
      tradeDesc: "Neverland Online Store",
      medusaSessionId: sessionId,
      paymentMethod,
    })

    this.logger_.info(
      `[ecpay] 建立付款：${merchantTradeNo} NT$${amount}` +
        `（session ${sessionId}，付款方式 ${paymentMethod}）`
    )

    return {
      id: merchantTradeNo,
      status: "pending" as PaymentSessionStatus,
      // 這個 data 會被存進 payment session，前台透過 Store API 讀出來後
      // render 成自動送出的表單。params 已含算好的 CheckMacValue。
      data: {
        merchantTradeNo,
        amount,
        action_url: ECPAY_AIO_ENDPOINTS[options.environment],
        params,
        // 存回 data 有兩個作用：
        //   1. 購物車金額變動時 updatePayment 會拿舊 data 重算，付款方式才不會被吃掉
        //   2. 前台結帳完成頁要靠它知道該不該顯示繳費資訊
        payment_method: paymentMethod,
        is_async: isAsyncPaymentMethod(paymentMethod),
        ...returnUrls.accepted,
      },
    }
  }

  /**
   * 這裡刻意**不去查綠界**，只回報目前 session 的狀態。
   *
   * 原因：綠界的付款結果權威來源是伺服器端回呼（ReturnURL），不是這個方法。
   * 真正把 session 標成 authorized 的是回呼路由觸發的 processPaymentWorkflow。
   * 若在這裡樂觀地回 authorized，會變成「還沒付款就成立訂單」。
   *
   * `pending_authorization`：ATM／CVS／BARCODE 已經取號（`data.ecpay_payment_info`
   * 已寫入)但客人還沒真的繳費。Medusa 核心把這個狀態視為「可處理」
   * （`@medusajs/core-flows` 的 validateCartPaymentsStep），讓購物車提早完成、
   * 建立訂單（但不建立 Payment 記錄），後台因此看得到「待付款」的訂單——
   * 這是刻意的，讓店務人員能追蹤進度，不用等真正付款才知道有這筆單。
   * 純信用卡（沒有 ecpay_payment_info、也還沒 paid）維持原本的 `pending`。
   */
  async authorizePayment(input: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const data = (input.data ?? {}) as Record<string, unknown>

    return {
      status: resolvePaymentSessionStatus(data) as PaymentSessionStatus,
      data,
    }
  }

  /**
   * 綠界信用卡預設就是「一次付清」，授權當下即已請款，
   * 沒有獨立的 capture 動作，所以這裡直接回報成功。
   *
   * （若之後改用「先授權後請款」模式，要改呼叫綠界的請款 API。）
   */
  async capturePayment(input: CapturePaymentInput): Promise<CapturePaymentOutput> {
    return { data: input.data ?? {} }
  }

  async getPaymentStatus(input: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const data = (input.data ?? {}) as Record<string, unknown>

    if (data.paid === true) {
      return { status: "captured" as PaymentSessionStatus, data }
    }
    if (data.failed === true) {
      return { status: "error" as PaymentSessionStatus, data }
    }
    return { status: "pending" as PaymentSessionStatus, data }
  }

  async retrievePayment(input: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    return { data: input.data ?? {} }
  }

  /**
   * 這個方法有兩種完全不同的呼叫情境，不能一概而論：
   *
   *   (a) 購物車金額變動 → 需要用新金額重算綠界參數與檢查碼
   *   (b) 回呼路由寫入付款結果（paid / 綠界訂單編號…）→ **絕對不能重算**，
   *       因為錢已經付了，重新產生一組新的 MerchantTradeNo 會讓稽核軌跡斷掉，
   *       而且此時的 input 也不含 session_id，重算必定失敗。
   *
   * 用 data 裡有沒有付款結果旗標來區分。
   */
  async updatePayment(input: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    const data = (input.data ?? {}) as Record<string, unknown>

    // 情境 (b)：已經有付款結果了，原樣保留，只回傳呼叫端給的資料
    if (data.paid !== undefined || data.failed !== undefined) {
      return { data }
    }

    // 情境 (c)：ATM／條碼已經取號，客人手上已經有虛擬帳號或繳費條碼。
    // 金額沒變就不要重算 —— 重算會產生新的 MerchantTradeNo，
    // 客人手上那組繳費資訊會變成沒人認得的孤兒（繳了錢卻對不到訂單）。
    if (data.ecpay_payment_info) {
      const nextAmount = Math.round(Number(input.amount))
      const currentAmount = Number(data.amount)

      if (!Number.isFinite(nextAmount) || nextAmount === currentAmount) {
        return { data }
      }
    }

    // 情境 (a)：還沒付款、金額有變動 → 重新產生參數
    return this.initiatePayment(input as unknown as InitiatePaymentInput)
  }

  async deletePayment(input: DeletePaymentInput): Promise<DeletePaymentOutput> {
    // 綠界沒有「刪除未付款交易」的 API；未付款的交易會自行過期，不需要通知綠界。
    return { data: input.data ?? {} }
  }

  async cancelPayment(input: CancelPaymentInput): Promise<CancelPaymentOutput> {
    // 同上：尚未付款的交易不需要（也無法）向綠界取消。
    // 已付款的取消 = 退款，屬於還沒實作的範圍（見 PRODUCTION_READINESS.md §B2）。
    return { data: input.data ?? {} }
  }

  /**
   * 呼叫綠界 DoAction（Action=R）執行真的退款。
   *
   * 只有信用卡走真正的退款 API：ATM／超商代碼／超商條碼是消費者臨櫃/轉帳
   * 付現，綠界完全沒有線上退款 API（見 ecpay skill 的「退款/作廢/取消決策
   * 樹」）。這幾種付款方式改成看 `data.ecpay_manual_refund_confirmed_at`
   * 這個逃生窗——管理員自己在綠界後台把錢退了之後，在 Medusa 後台按過
   * 「確認已手動退款」（見 workflows/steps/confirm-ecpay-manual-refund.ts）
   * 才會放行，讓 Medusa 的「Cancel order」能真正完成，而不是永遠卡住或是
   * 悄悄回報成功掩蓋「其實還沒真的退錢」的風險——退款動作本身仍然是人工
   * 做的，只是「取消訂單」跟「已確認錢真的退了」這兩件事還是綁在一起。
   *
   * 這個方法只會在「已請款」的付款上被呼叫（Medusa 的 cancelOrderWorkflow
   * 對未請款的付款走的是 cancelPaymentStep，不會到這裡）。但「Medusa 這邊
   * 記成已請款」跟「綠界那邊真的已經關帳」是兩回事——這個 provider 的信用卡
   * 在 Medusa 是「授權當下即已請款」（見 capturePayment 的說明，沒有另外
   * 呼叫綠界的 Action=C），但綠界本身是**每日批次關帳**，同一天剛完成的
   * 交易在綠界端通常還沒真的關帳，這時候呼叫 Action=R 會被拒絕。下面的
   * 邏輯會先試 Action=R，失敗就自動改試 Action=N（放棄／取消未關帳的
   * 授權）——細節見下方 Action=R 呼叫之後的說明。
   */
  async refundPayment(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const data = (input.data ?? {}) as Record<string, unknown>
    const paymentType = String(data.ecpay_payment_type ?? "")

    // Medusa 在這裡傳的是 refund.raw_amount（見 @medusajs/payment 的
    // refundPaymentFromProvider_()），是 BigNumber 的原始表示法（例如
    // `{value:"440", precision:20}` 這種物件），**不是**單純數字——跟
    // initiatePayment() 收到的 InitiatePaymentInput.amount 不同（那個實測
    // 過就是普通數字）。直接 `Number(input.amount)` 對這種物件會得到
    // `NaN`（因為 Number({...}) 沒有客製 valueOf 就是 NaN），2026-09-08
    // 在 staging 對信用卡訂單觸發真的退款時實測到「ECPay 退款金額無效」
    // 就是踩到這裡——必須先用 Medusa 自己的 BigNumber 包一層轉成真正的
    // 數字（它同時吃得下純數字/字串/原始物件三種形狀，見
    // @medusajs/framework/utils 的 BigNumber 類別）。
    const refundAmount = Math.round(new BigNumber(input.amount).numeric)

    if (!paymentType.startsWith("Credit")) {
      const manualRefundConfirmedAt = data.ecpay_manual_refund_confirmed_at

      if (typeof manualRefundConfirmedAt === "string" && manualRefundConfirmedAt) {
        this.logger_.info(
          `[ecpay] 非信用卡付款的退款已由管理員於 ${manualRefundConfirmedAt} 確認為` +
            `已在綠界後台手動處理，放行讓 Medusa 記錄這筆退款（不會呼叫任何 API，` +
            "因為錢已經退了）。"
        )

        return {
          data: {
            ...data,
            ecpay_refunded_amount: refundAmount,
            ecpay_refunded_at: new Date().toISOString(),
          },
        }
      }

      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `ECPay「${paymentType || "非信用卡"}」付款不支援線上退款 API，僅信用卡可自動退款。` +
          "請先至綠界商家後台手動退款，再到這筆訂單的詳情頁按「確認已於綠界手動退款」" +
          "（訂單詳情頁的提醒區塊），才能透過 Medusa 的「Cancel order」完成取消。"
      )
    }

    const ecpayTradeNo = data.ecpay_trade_no
    const merchantTradeNo = data.ecpay_merchant_trade_no

    if (typeof ecpayTradeNo !== "string" || !ecpayTradeNo || typeof merchantTradeNo !== "string" || !merchantTradeNo) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        "ECPay 退款失敗：找不到這筆付款的綠界交易編號（TradeNo），無法呼叫退款 API，請至綠界商家後台手動處理。"
      )
    }

    const options = this.resolveOptions()
    this.assertConfigured(options)

    if (options.environment !== "production") {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "ECPay 退款 API（DoAction）僅正式環境支援，測試環境無法呼叫。"
      )
    }

    if (!Number.isFinite(refundAmount) || refundAmount <= 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `ECPay 退款金額無效：${String(input.amount)}`
      )
    }

    const doActionOptions = {
      merchantId: options.merchantId,
      hashKey: options.hashKey,
      hashIv: options.hashIv,
    }

    const refundResult = await doAction(
      { merchantTradeNo, ecpayTradeNo, action: "R", totalAmount: refundAmount },
      doActionOptions
    )

    // Action=R（退刷）只對「已關帳」的交易有效（見 ecpay skill guides/01
    // 「🔍 DoAction 失敗？」第 2 點：「Action=R 要求交易已關帳（請款）」）。
    // 這個 provider 的信用卡在 Medusa 這邊「授權當下即已請款」（見
    // capturePayment 的說明），但那只是 Medusa 內部的記帳狀態，不代表綠界
    // 那邊真的已經完成關帳——綠界是**每日批次關帳**，同一天剛完成的交易
    // 通常還沒關帳。2026-09-08 用一筆剛付款幾分鐘的訂單實測退款，Action=R
    // 直接被拒絕（RtnCode=10000002／`error_amount_R`），印證了這一點。
    //
    // 官方文件（信用卡請款與退款/簡介）也明確指出：「若訂單狀態為已授權
    // 時，執行放棄交易(Action=N)」——所以 R 失敗時改試 N（放棄／取消這筆
    // 還沒關帳的授權），對客人來說結果完全等價（都是「這筆錢不會從卡片
    // 扣款」），只是走的是「還沒關帳」跟「已關帳」兩條不同分支。這裡永遠
    // 只會退整筆訂單金額（這個專案沒有部分取消/部分退款的功能），N 不支援
    // 部分金額也不影響這裡的用法。
    const isRefundSuccess = refundResult.ok && refundResult.rtnCode === "1"

    let finalResult = refundResult
    let actionUsed: "R" | "N" = "R"

    if (!isRefundSuccess) {
      this.logger_.info(
        `[ecpay] 退款（Action=R）失敗，可能是交易尚未關帳，改嘗試放棄交易（Action=N）：` +
          `訂單 ${merchantTradeNo}｜R 的結果：${
            refundResult.ok
              ? `RtnCode=${refundResult.rtnCode}／${refundResult.rtnMsg}`
              : refundResult.reason
          }`
      )

      finalResult = await doAction(
        { merchantTradeNo, ecpayTradeNo, action: "N", totalAmount: refundAmount },
        doActionOptions
      )
      actionUsed = "N"
    }

    if (!finalResult.ok) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `ECPay 退款失敗（訂單 ${merchantTradeNo}）：Action=R 與 Action=N 都無法呼叫成功，` +
          `最後錯誤：${finalResult.reason}`
      )
    }

    if (finalResult.rtnCode !== "1") {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `ECPay 退款失敗（訂單 ${merchantTradeNo}）：Action=${actionUsed} 回應 ` +
          `${finalResult.rtnMsg || "未知錯誤"}（RtnCode=${finalResult.rtnCode}）`
      )
    }

    this.logger_.info(
      `[ecpay] 退款成功：訂單 ${merchantTradeNo}（綠界交易 ${ecpayTradeNo}）NT$${refundAmount}` +
        `（使用 Action=${actionUsed}）`
    )

    return {
      data: {
        ...data,
        ecpay_refunded_amount: refundAmount,
        ecpay_refunded_at: new Date().toISOString(),
      },
    }
  }

  /**
   * 把綠界回呼轉譯成 Medusa 的 webhook action。
   *
   * 回傳 AUTHORIZED + session_id 之後，Medusa 的 processPaymentWorkflow 會自動
   * 把對應的購物車轉成訂單（見 @medusajs/core-flows 的 completeCartAfterPaymentStep），
   * 所以不需要前台再呼叫一次 complete cart。
   */
  async getWebhookActionAndData(
    payload: ProviderWebhookPayload["payload"]
  ): Promise<WebhookActionResult> {
    const raw = (payload.data ?? {}) as Record<string, string>

    // 用執行時解析的設定驗簽，否則後台換過金鑰之後，回呼會全部被判定偽造
    const options = this.resolveOptions()

    const parsed = parseCallback(raw, {
      hashKey: options.hashKey,
      hashIv: options.hashIv,
    })

    if (!parsed.valid) {
      this.logger_.error(`[ecpay] 回呼驗證失敗：${parsed.reason}（訂單 ${parsed.merchantTradeNo}）`)
      return { action: PaymentActions.NOT_SUPPORTED }
    }

    // CustomField1 帶回我們建單時塞入的 Medusa payment session id
    const sessionId = parsed.medusaSessionId

    if (!sessionId || !sessionId.startsWith("payses_")) {
      this.logger_.error(
        `[ecpay] 回呼缺少有效的 session id（CustomField1="${sessionId ?? ""}"），無法對應訂單。` +
          `綠界訂單編號 ${parsed.merchantTradeNo}`
      )
      return { action: PaymentActions.NOT_SUPPORTED }
    }

    // 取號通知：客人只是拿到虛擬帳號／條碼，還沒付錢。
    // 這裡回 NOT_SUPPORTED 讓 Medusa 不做任何狀態轉換，session 維持 pending；
    // 繳費資訊由我們自己的回呼路由寫進 session data（route.ts）。
    if (parsed.outcome === "payment_info") {
      this.logger_.info(
        `[ecpay] 取號成功（尚未付款）：session ${sessionId}｜` +
          `方式 ${parsed.paymentInfo?.method ?? "-"}｜RtnCode=${parsed.rtnCode}`
      )
      return { action: PaymentActions.NOT_SUPPORTED }
    }

    if (!parsed.paid) {
      this.logger_.warn(`[ecpay] 付款失敗：${parsed.reason}（session ${sessionId}）`)
      return { action: PaymentActions.FAILED, data: { session_id: sessionId, amount: parsed.amount } }
    }

    this.logger_.info(`[ecpay] 付款成功：session ${sessionId} NT$${parsed.amount}`)

    return {
      action: PaymentActions.AUTHORIZED,
      data: { session_id: sessionId, amount: parsed.amount },
    }
  }
}

export default EcpayPaymentProviderService
