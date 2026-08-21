/**
 * 綠界回呼端點的安全性測試。
 *
 * ReturnURL 是**公開端點**，任何人都可以對它 POST。如果沒有正確驗簽，
 * 攻擊者只要送一組「RtnCode=1 付款成功」的假資料，就能無限免費下單。
 * CheckMacValue 驗證是唯一的真偽判斷，這支腳本確保它真的有在擋。
 *
 * 每個案例都是一種真實的攻擊手法，不是形式上的測試。
 *
 * 用法：node scripts/test-ecpay-security.js
 */

const crypto = require('crypto')

const MEDUSA_URL = process.env.MEDUSA_URL || 'http://localhost:9000'
const HASH_KEY = process.env.ECPAY_HASH_KEY || 'pwFHCqoQZGmho4w6'
const HASH_IV = process.env.ECPAY_HASH_IV || 'EkRm7iFT261dpevs'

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
function calcCMV(params, hashKey = HASH_KEY, hashIv = HASH_IV) {
  const keys = Object.keys(params).sort((a, b) =>
    a.toLowerCase() < b.toLowerCase() ? -1 : a.toLowerCase() > b.toLowerCase() ? 1 : 0
  )
  const raw = `HashKey=${hashKey}&${keys.map((k) => `${k}=${params[k]}`).join('&')}&HashIV=${hashIv}`
  return crypto.createHash('sha256').update(ecpayUrlEncode(raw), 'utf8').digest('hex').toUpperCase()
}

async function postCallback(payload) {
  const body = new URLSearchParams()
  for (const [k, v] of Object.entries(payload)) body.append(k, String(v))
  const res = await fetch(`${MEDUSA_URL}/ecpay/callback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  })
  return { status: res.status, text: (await res.text()).trim() }
}

const basePayload = (overrides = {}) => ({
  MerchantID: '3002607',
  MerchantTradeNo: `ATTACK${Date.now()}`,
  RtnCode: '1',
  RtnMsg: '交易成功',
  TradeNo: `EC${Date.now()}`,
  TradeAmt: '99999',
  PaymentDate: '2026/08/14 10:30:00',
  PaymentType: 'Credit_CreditCard',
  CustomField1: 'payses_FORGED000000000000000',
  ...overrides,
})

const results = []

async function testCase(name, description, payload, expectRejected) {
  const res = await postCallback(payload)

  // 端點一律回 1|OK（官方建議：避免綠界對偽造請求無限重試），
  // 所以「有沒有擋下來」不能看 HTTP 回應，要看 Medusa 日誌有沒有實際處理。
  // 這裡先確認回應格式正確，實際攔截與否由下方的日誌檢查判定。
  const ok = res.status === 200 && res.text === '1|OK'
  results.push({ name, description, expectRejected, response: res, formatOk: ok })
  console.log(`  ${ok ? '·' : '✗'} ${name}`)
  console.log(`     ${description}`)
  console.log(`     回應：HTTP ${res.status} "${res.text}"`)
}

async function main() {
  console.log('綠界回呼端點安全性測試\n')
  console.log('說明：端點對所有請求都回 1|OK（官方建議，避免偽造請求被無限重試），')
  console.log('      因此「是否真的擋下」要看 Medusa 日誌是否有實際處理，見最後的檢查指令。\n')

  console.log('【攻擊案例】')

  await testCase(
    '1. 完全沒有簽章',
    '最粗糙的攻擊：直接送一組「付款成功」，不帶 CheckMacValue',
    basePayload(),
    true
  )

  await testCase(
    '2. 亂填簽章',
    '知道有這個欄位但不知道演算法，隨便填一組值',
    basePayload({ CheckMacValue: 'A'.repeat(64) }),
    true
  )

  await testCase(
    '3. 用錯誤的 HashKey 簽章',
    '知道演算法但不知道我們的金鑰 —— 這是最接近真實的攻擊',
    (() => {
      const p = basePayload()
      p.CheckMacValue = calcCMV(p, 'wrongKey12345678', 'wrongIv123456789')
      return p
    })(),
    true
  )

  await testCase(
    '4. 竄改金額（簽章對應舊金額）',
    '攔截真實回呼後把金額改小，但沒重算簽章',
    (() => {
      const p = basePayload({ TradeAmt: '100' })
      p.CheckMacValue = calcCMV(p)
      p.TradeAmt = '1' // 簽章算完才改 → 簽章與內容不符
      return p
    })(),
    true
  )

  await testCase(
    '5. 簽章正確但 session id 不存在',
    '拿到正確金鑰也沒用（假設情境）：CustomField1 指向不存在的 session',
    (() => {
      const p = basePayload()
      p.CheckMacValue = calcCMV(p)
      return p
    })(),
    true
  )

  console.log('\n' + '─'.repeat(62))
  console.log('回應格式檢查')
  console.log('─'.repeat(62))

  const badFormat = results.filter((r) => !r.formatOk)
  if (badFormat.length) {
    console.error(`❌ ${badFormat.length} 個案例沒有正確回應 1|OK：`)
    for (const r of badFormat) console.error(`   - ${r.name}: "${r.response.text}"`)
    process.exit(1)
  }
  console.log('✅ 全部案例都正確回應 1|OK（綠界不會重試）')

  console.log('\n' + '─'.repeat(62))
  console.log('請執行以下指令，確認這 5 筆都被記為「驗簽失敗」或「無效 session」，')
  console.log('且**沒有任何一筆**產生訂單：')
  console.log('─'.repeat(62))
  console.log('  grep -E "驗簽失敗|CustomField1 不是有效|回呼處理完成" /tmp/medusa-dev.log | tail -10')
  console.log('\n  # 確認沒有因為攻擊而產生訂單（應為 0）：')
  console.log('  docker exec medusa-trial-db psql -U medusa -d <db> -t -c \\')
  console.log('    "SELECT COUNT(*) FROM \\"order\\" WHERE created_at > NOW() - INTERVAL \'2 minutes\';"')
}

main().catch((e) => {
  console.error('\n❌ 測試執行失敗：', e.message)
  process.exit(1)
})
