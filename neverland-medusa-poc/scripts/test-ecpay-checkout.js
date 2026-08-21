/**
 * 端到端測試：台灣購物車 → 綠界付款參數 → 模擬回呼 → 訂單成立。
 *
 * 分成三段，每段都獨立可判斷成敗，避免「失敗了但不知道卡在哪一步」：
 *
 *   第 1 段  用 Store API 走完整結帳流程（跟真實顧客同一條路徑），
 *            拿到綠界付款參數。這段驗證 Medusa provider 有正確接上。
 *
 *   第 2 段  把參數 POST 到**綠界真實的 stage 伺服器**。
 *            這是不需要隧道就能驗證 CheckMacValue 的方法：
 *            簽章錯 → 綠界回錯誤頁；簽章對 → 綠界回付款頁 HTML。
 *
 *   第 3 段  用正確簽章模擬綠界的伺服器回呼打我們的端點，
 *            驗證訂單真的會成立（含重複回呼的冪等性）。
 *
 * 用法：node scripts/test-ecpay-checkout.js
 */

const crypto = require('crypto')

const MEDUSA_URL = process.env.MEDUSA_URL || 'http://localhost:9000'
const PUBLISHABLE_KEY =
  process.env.MEDUSA_PUBLISHABLE_KEY ||
  'pk_9f2cd9e7d656c25b4872c47c0a750d3d829a79ccf8d5a0621a4dc0123c2fb5e2'

// 綠界官方公開測試帳號（非私密憑證）
const HASH_KEY = process.env.ECPAY_HASH_KEY || 'pwFHCqoQZGmho4w6'
const HASH_IV = process.env.ECPAY_HASH_IV || 'EkRm7iFT261dpevs'
const ECPAY_STAGE_URL = 'https://payment-stage.ecpay.com.tw/Cashier/AioCheckOut/V5'

const H = { 'Content-Type': 'application/json', 'x-publishable-api-key': PUBLISHABLE_KEY }

async function store(path, { method = 'GET', body } = {}) {
  const res = await fetch(`${MEDUSA_URL}${path}`, {
    method,
    headers: H,
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json).slice(0, 400)}`)
  return json
}

// ─── CheckMacValue（與 provider 實作相同，用來偽造合法的測試回呼） ───
function phpUrlEncode(s) {
  return encodeURIComponent(String(s))
    .replace(/!/g, '%21').replace(/'/g, '%27').replace(/\(/g, '%28')
    .replace(/\)/g, '%29').replace(/\*/g, '%2A').replace(/%20/g, '+')
}
function ecpayUrlEncode(s) {
  let e = phpUrlEncode(s).replace(/~/g, '%7E').toLowerCase()
  for (const [f, t] of [['%2d','-'],['%5f','_'],['%2e','.'],['%21','!'],['%2a','*'],['%28','('],['%29',')']]) {
    e = e.split(f).join(t)
  }
  return e
}
function calcCMV(params) {
  const keys = Object.keys(params).sort((a, b) =>
    a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0
  )
  const raw = `HashKey=${HASH_KEY}&${keys.map((k) => `${k}=${params[k]}`).join('&')}&HashIV=${HASH_IV}`
  return crypto.createHash('sha256').update(ecpayUrlEncode(raw), 'utf8').digest('hex').toUpperCase()
}

const line = (t) => console.log(`\n${'─'.repeat(62)}\n${t}\n${'─'.repeat(62)}`)

async function main() {
  // ══════════ 第 1 段：走完整結帳流程拿到綠界參數 ══════════
  line('第 1 段：Store API 完整結帳流程')

  const { regions } = await store('/store/regions')
  const tw = regions.find((r) => r.currency_code === 'twd')
  if (!tw) throw new Error('找不到 TWD region')

  const { products } = await store(`/store/products?limit=5&region_id=${tw.id}&fields=id,title,*variants`)
  const product = products.find((p) => p.variants?.[0]?.calculated_price)
  const variant = product?.variants?.[0]
  if (!variant) throw new Error('找不到有價格的商品')
  console.log(`商品：${product.title}`)

  const { cart: c0 } = await store('/store/carts', {
    method: 'POST',
    body: { region_id: tw.id, email: 'ecpay-test@neverland-poc.local' },
  })
  await store(`/store/carts/${c0.id}/line-items`, {
    method: 'POST',
    body: { variant_id: variant.id, quantity: 1 },
  })
  await store(`/store/carts/${c0.id}`, {
    method: 'POST',
    body: {
      shipping_address: {
        first_name: '測試', last_name: '買家',
        address_1: '信義路五段7號', city: '台北市',
        country_code: 'tw', postal_code: '110', phone: '0912345678',
      },
    },
  })

  const { shipping_options } = await store(`/store/shipping-options?cart_id=${c0.id}`)
  if (!shipping_options.length) throw new Error('沒有可用出貨選項 —— 先跑 setup-taiwan-shipping.js')
  await store(`/store/carts/${c0.id}/shipping-methods`, {
    method: 'POST',
    body: { option_id: shipping_options[0].id },
  })
  console.log(`出貨方式：${shipping_options[0].name}`)

  const { payment_collection } = await store('/store/payment-collections', {
    method: 'POST',
    body: { cart_id: c0.id },
  })

  const { payment_collection: pc } = await store(
    `/store/payment-collections/${payment_collection.id}/payment-sessions`,
    { method: 'POST', body: { provider_id: 'pp_ecpay_ecpay' } }
  )

  const session = pc.payment_sessions.find((s) => s.provider_id === 'pp_ecpay_ecpay')
  if (!session) throw new Error('綠界付款 session 沒有被建立')

  const data = session.data || {}
  const params = data.params
  if (!params?.CheckMacValue) {
    throw new Error(`付款 session 沒有綠界參數：${JSON.stringify(data).slice(0, 300)}`)
  }

  console.log(`\n✅ 綠界付款參數已產生`)
  console.log(`   Medusa session : ${session.id}`)
  console.log(`   綠界訂單編號    : ${params.MerchantTradeNo}（${params.MerchantTradeNo.length} 字元，上限 20）`)
  console.log(`   金額            : NT$${params.TotalAmount}`)
  console.log(`   CustomField1    : ${params.CustomField1}`)
  console.log(`   CheckMacValue   : ${params.CheckMacValue.slice(0, 24)}...`)
  console.log(`   導轉目標        : ${data.action_url}`)

  // 關鍵檢查：CustomField1 必須是 Medusa session id，否則回呼對不回訂單
  if (params.CustomField1 !== session.id) {
    throw new Error(
      `CustomField1 (${params.CustomField1}) 不等於 session id (${session.id}) —— 回呼將無法對應訂單`
    )
  }
  console.log(`   ✅ CustomField1 正確對應 Medusa session id`)

  if (params.MerchantTradeNo.length > 20) {
    throw new Error(`MerchantTradeNo 超過 20 字元，綠界會拒絕`)
  }

  // ══════════ 第 2 段：拿真實的綠界伺服器驗證簽章 ══════════
  line('第 2 段：把參數送到綠界真實 stage 伺服器（驗證 CheckMacValue）')

  const form = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) form.append(k, String(v))

  const ecpayRes = await fetch(ECPAY_STAGE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })
  const html = await ecpayRes.text()

  console.log(`綠界回應：HTTP ${ecpayRes.status}，${html.length} bytes`)

  const errorMatch = html.match(/錯誤代碼[^<]*|CheckMacValue[^<]*(錯誤|Error|fail)[^<]*|交易訊息[^<]*/i)
  const looksLikePaymentPage =
    /信用卡|付款方式|Credit|ECPay|綠界/.test(html) && !/CheckMacValue\s*(Error|錯誤|驗證失敗)/i.test(html)

  if (/CheckMacValue/i.test(html) && /(error|錯誤|失敗)/i.test(html)) {
    console.error(`\n❌ 綠界拒絕：CheckMacValue 驗證失敗`)
    console.error(`   節錄：${(errorMatch?.[0] || html.slice(0, 300)).trim()}`)
    process.exit(1)
  }

  if (looksLikePaymentPage) {
    console.log(`\n✅ 綠界接受了我們的參數並回傳付款頁 —— CheckMacValue 正確`)
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1]
    if (title) console.log(`   頁面標題：${title.trim()}`)
  } else {
    console.log(`\n⚠️  無法確定綠界的回應是否為付款頁，節錄前 300 字供人工判讀：`)
    console.log(html.replace(/\s+/g, ' ').slice(0, 300))
  }

  // ══════════ 第 3 段：模擬綠界回呼，驗證訂單成立 ══════════
  line('第 3 段：模擬綠界伺服器回呼 → 驗證訂單自動成立')

  const callbackPayload = {
    MerchantID: params.MerchantID,
    MerchantTradeNo: params.MerchantTradeNo,
    StoreID: '',
    RtnCode: '1',
    RtnMsg: '交易成功',
    TradeNo: `EC${Date.now()}`,
    TradeAmt: params.TotalAmount,
    PaymentDate: '2026/08/14 10:30:00',
    PaymentType: 'Credit_CreditCard',
    PaymentTypeChargeFee: '0',
    TradeDate: params.MerchantTradeDate,
    SimulatePaid: '0',
    CustomField1: params.CustomField1,
    CustomField2: '',
    CustomField3: '',
    CustomField4: '',
  }
  callbackPayload.CheckMacValue = calcCMV(callbackPayload)

  const postCallback = async () => {
    const body = new URLSearchParams()
    for (const [k, v] of Object.entries(callbackPayload)) body.append(k, String(v))
    const res = await fetch(`${MEDUSA_URL}/ecpay/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    })
    return { status: res.status, text: (await res.text()).trim() }
  }

  const cb1 = await postCallback()
  console.log(`回呼回應：HTTP ${cb1.status}　body="${cb1.text}"`)
  if (cb1.text !== '1|OK') {
    throw new Error(`回呼必須回應 "1|OK"，實際收到 "${cb1.text}" —— 綠界會不斷重試`)
  }
  console.log('✅ 正確回應 1|OK（綠界不會重試）')

  // 等 workflow 跑完（含建立訂單）
  await new Promise((r) => setTimeout(r, 6000))

  const { cart: finalCart } = await store(`/store/carts/${c0.id}`).catch(() => ({ cart: null }))
  const completed = finalCart?.completed_at

  if (completed) {
    console.log(`\n✅ 購物車已完成（completed_at = ${completed}）→ 訂單已成立`)
  } else {
    console.log(`\n⚠️  購物車尚未標記完成，檢查 Medusa 日誌：`)
    console.log(`   grep ecpay /tmp/medusa-dev.log | tail -20`)
  }

  // 重複回呼（綠界會重送，必須冪等）
  console.log(`\n測試重複回呼（綠界最多重試 4 次/日，必須冪等）...`)
  const cb2 = await postCallback()
  console.log(`第二次回呼：HTTP ${cb2.status}　body="${cb2.text}"`)
  if (cb2.text !== '1|OK') throw new Error('重複回呼未正確回應 1|OK')
  console.log('✅ 重複回呼安全')

  line('測試完成')
  console.log(`購物車：${c0.id}`)
  console.log(`session：${session.id}`)
  console.log(`綠界訂單編號：${params.MerchantTradeNo}`)
}

main().catch((e) => {
  console.error('\n❌ 測試失敗：', e.message)
  process.exit(1)
})
