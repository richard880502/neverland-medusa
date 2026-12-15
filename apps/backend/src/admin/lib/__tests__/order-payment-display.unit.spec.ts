import {
  BANK_TRANSFER_PROVIDER_ID,
  COD_PROVIDER_ID,
  ECPAY_PROVIDER_ID,
  TEST_PROVIDER_ID,
  describeAllocation,
  describePayment,
  formatTwd,
} from "../order-payment-display"

describe("describePayment", () => {
  it("綠界信用卡付款顯示信用卡而且可以自動退款", () => {
    const result = describePayment({
      provider_id: ECPAY_PROVIDER_ID,
      data: { ecpay_payment_type: "Credit_CreditCard" },
    })

    expect(result.label).toBe("信用卡")
    expect(result.refundSupport).toBe("auto")
    expect(result.note).toBeNull()
  })

  it("ATM 前綴顯示 ATM 虛擬帳號而且需要人工退款", () => {
    const result = describePayment({
      provider_id: ECPAY_PROVIDER_ID,
      data: { ecpay_payment_type: "ATM_BOT" },
    })

    expect(result.label).toBe("ATM 虛擬帳號")
    expect(result.refundSupport).toBe("manual")
    expect(result.note).toBeNull()
  })

  it("CVS 前綴顯示超商代碼", () => {
    expect(
      describePayment({
        provider_id: ECPAY_PROVIDER_ID,
        data: { ecpay_payment_type: "CVS_FAMILY" },
      }).label
    ).toBe("超商代碼")
  })

  it("BARCODE 前綴顯示超商條碼", () => {
    expect(
      describePayment({
        provider_id: ECPAY_PROVIDER_ID,
        data: { ecpay_payment_type: "BARCODE_BARCODE" },
      }).label
    ).toBe("超商條碼")
  })

  it("無法辨識的綠界付款方式直接顯示原始字串，不會壞掉", () => {
    const result = describePayment({
      provider_id: ECPAY_PROVIDER_ID,
      data: { ecpay_payment_type: "SOMETHING_ELSE" },
    })

    expect(result.label).toBe("SOMETHING_ELSE")
    expect(result.refundSupport).toBe("manual")
    expect(result.note).toBeNull()
  })

  it("貨到付款就算 data 是空物件也顯示貨到付款，不會變成空白", () => {
    const result = describePayment({
      provider_id: COD_PROVIDER_ID,
      data: {},
    })

    expect(result.label).toBe("貨到付款")
    expect(result.refundSupport).toBe("manual")
    expect(result.note).toBeNull()
  })

  it("銀行轉帳已經確認收款時顯示已確認收款", () => {
    const result = describePayment({
      provider_id: BANK_TRANSFER_PROVIDER_ID,
      captured_at: "2024-05-01T08:30:00.000Z",
    })

    expect(result.label).toBe("銀行轉帳")
    expect(result.refundSupport).toBe("manual")
    expect(result.note).toBe("已確認收款")
  })

  it("銀行轉帳用 Date 物件也算已經確認收款", () => {
    const result = describePayment({
      provider_id: BANK_TRANSFER_PROVIDER_ID,
      captured_at: new Date("2024-05-01T08:30:00.000Z"),
    })

    expect(result.note).toBe("已確認收款")
  })

  it("銀行轉帳還沒有確認收款時顯示尚未確認收款", () => {
    const result = describePayment({
      provider_id: BANK_TRANSFER_PROVIDER_ID,
      captured_at: null,
    })

    expect(result.note).toBe("尚未確認收款")
  })

  it("綠界付款還沒有付款結果時不顯示退款徽章", () => {
    const result = describePayment({
      provider_id: ECPAY_PROVIDER_ID,
      data: {},
    })

    expect(result.label).toBe("綠界線上付款")
    expect(result.refundSupport).toBeNull()
    expect(result.note).toBe("尚未收到付款結果")
  })

  it("測試付款不顯示退款徽章也沒有註解", () => {
    const result = describePayment({
      provider_id: TEST_PROVIDER_ID,
    })

    expect(result.label).toBe("測試付款")
    expect(result.refundSupport).toBeNull()
    expect(result.note).toBeNull()
  })

  it("未知的付款方式顯示 provider_id 而且需要人工退款", () => {
    const result = describePayment({
      provider_id: "pp_someother_someother",
    })

    expect(result.label).toBe("pp_someother_someother")
    expect(result.refundSupport).toBe("manual")
    expect(result.note).toBeNull()
  })

  it("provider_id 缺少時顯示未知，不會顯示空白", () => {
    const result = describePayment({})

    expect(result.label).toBe("未知")
    expect(result.refundSupport).toBe("manual")
    expect(result.note).toBeNull()
  })
})

describe("formatTwd", () => {
  it("把金額格式化成帶千分位的台幣", () => {
    expect(formatTwd(2380)).toBe("NT$2,380")
  })

  it("零圓顯示 NT$0", () => {
    expect(formatTwd(0)).toBe("NT$0")
  })

  it("四捨五入到整數再顯示", () => {
    expect(formatTwd(1234.6)).toBe("NT$1,235")
  })
})

describe("describeAllocation", () => {
  it("尚未撥款時顯示尚未撥款", () => {
    expect(
      describeAllocation({
        state: "pending",
        amount: 2380,
        chargeFee: 20,
        allocateDate: null,
        allocateAmount: null,
      })
    ).toBe("尚未撥款")
  })

  it("已經撥款時顯示撥款日期與金額", () => {
    expect(
      describeAllocation({
        state: "allocated",
        amount: 2380,
        chargeFee: 20,
        allocateDate: "2024-05-20",
        allocateAmount: 2380,
      })
    ).toBe("已於 2024-05-20 撥款 NT$2,380")
  })

  it("已經撥款但沒有金額時只顯示日期", () => {
    expect(
      describeAllocation({
        state: "allocated",
        amount: 2380,
        chargeFee: 20,
        allocateDate: "2024-05-20",
        allocateAmount: null,
      })
    ).toBe("已於 2024-05-20 撥款")
  })

  it("物流單沒有設定代收時提醒店長這是問題", () => {
    expect(
      describeAllocation({
        state: "none",
        amount: 2380,
        chargeFee: null,
        allocateDate: null,
        allocateAmount: null,
      })
    ).toBe("綠界物流單沒有設定代收")
  })
})
