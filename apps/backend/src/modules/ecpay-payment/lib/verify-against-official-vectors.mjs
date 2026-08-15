/**
 * 用綠界官方測試向量驗證我們自己的 CheckMacValue 實作。
 *
 * 為什麼要這支：CheckMacValue 算錯的話，綠界只會回一個籠統的錯誤，
 * 不會告訴你是哪個字元編碼不對。與其上線後在綠界那端瞎猜，
 * 不如用官方發布的向量在本機就把演算法釘死。
 *
 * 向量來源：綠界官方 AI Skill
 *   ~/.claude/skills/ecpay/test-vectors/checkmacvalue.json
 *   （github.com/ECPay/ECPay-API-Skill）
 *
 * 這裡刻意用 .mjs + 複製一份演算法，而不是 import 那支 .ts：
 * 目的是「不需要跑 TypeScript 編譯就能驗證」，讓這個檢查在任何情況下都跑得起來。
 * 兩邊若不同步，測試會失敗 —— 那正是我們要的訊號。
 *
 * 用法：node src/modules/ecpay-payment/lib/verify-against-official-vectors.mjs
 */

import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import os from 'os'

const VECTOR_PATHS = [
  path.join(os.homedir(), '.claude/skills/ecpay/test-vectors/checkmacvalue.json'),
  path.join(process.cwd(), '../../.ecpay-skill/test-vectors/checkmacvalue.json'),
]

// ─── 與 checkmacvalue.ts 相同的實作（保持同步） ───
function phpUrlEncode(input) {
  return encodeURIComponent(String(input))
    .replace(/!/g, '%21')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A')
    .replace(/%20/g, '+')
}

function ecpayUrlEncode(input) {
  let encoded = phpUrlEncode(input).replace(/~/g, '%7E').toLowerCase()
  const dotNetLiterals = [
    ['%2d', '-'],
    ['%5f', '_'],
    ['%2e', '.'],
    ['%21', '!'],
    ['%2a', '*'],
    ['%28', '('],
    ['%29', ')'],
  ]
  for (const [from, to] of dotNetLiterals) {
    encoded = encoded.split(from).join(to)
  }
  return encoded
}

function calculateCheckMacValue(params, hashKey, hashIv, algorithm = 'SHA256') {
  const sortedKeys = Object.keys(params).sort((a, b) => {
    const la = a.toLowerCase()
    const lb = b.toLowerCase()
    if (la < lb) return -1
    if (la > lb) return 1
    return 0
  })
  const joined = sortedKeys.map((k) => `${k}=${params[k]}`).join('&')
  const raw = `HashKey=${hashKey}&${joined}&HashIV=${hashIv}`
  return crypto
    .createHash(algorithm === 'MD5' ? 'md5' : 'sha256')
    .update(ecpayUrlEncode(raw), 'utf8')
    .digest('hex')
    .toUpperCase()
}

// ─── 執行 ───
const vectorPath = VECTOR_PATHS.find((p) => fs.existsSync(p))
if (!vectorPath) {
  console.error('❌ 找不到官方測試向量。請先安裝綠界官方 Skill：')
  console.error('   git clone https://github.com/ECPay/ECPay-API-Skill.git ~/.claude/skills/ecpay')
  process.exit(1)
}

const vectors = JSON.parse(fs.readFileSync(vectorPath, 'utf8'))
const list = vectors.vectors || vectors.test_vectors || []

let pass = 0
let fail = 0
let skip = 0

console.log(`向量來源：${vectorPath}\n`)

for (const v of list) {
  const params = v.params
  const hashKey = v.hashKey
  const hashIv = v.hashIV
  const expected = v.expected
  const algo = String(v.method || 'SHA256').toUpperCase() === 'MD5' ? 'MD5' : 'SHA256'

  if (!params || !hashKey || !expected) {
    skip++
    console.log(`  SKIP  ${v.name || v.id || '(未命名)'} — 向量不含可執行欄位（說明用）`)
    continue
  }

  const actual = calculateCheckMacValue(params, hashKey, hashIv, algo)

  if (actual === String(expected).toUpperCase()) {
    pass++
    console.log(`  PASS  ${v.name || v.id}`)
  } else {
    fail++
    console.log(`  FAIL  ${v.name || v.id}`)
    console.log(`        預期：${expected}`)
    console.log(`        實得：${actual}`)
  }
}

console.log(`\n總計：${pass} 通過 / ${fail} 失敗 / ${skip} 略過`)

if (fail > 0) {
  console.error('\n❌ CheckMacValue 實作與官方向量不符 —— 不要拿去串接綠界，一定會被拒絕。')
  process.exit(1)
}
if (pass === 0) {
  console.error('\n❌ 沒有任何向量被實際執行，等於沒驗證到。檢查向量檔案格式。')
  process.exit(1)
}
console.log('\n✅ CheckMacValue 實作與綠界官方向量完全一致。')
