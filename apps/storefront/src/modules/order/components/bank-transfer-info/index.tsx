import { isBankTransfer } from "@lib/constants"
import { getBankTransferInfo } from "@lib/data/bank-transfer"
import { convertToLocale } from "@lib/util/money"
import { Heading, Text } from "@modules/common/components/ui"
import { HttpTypes } from "@medusajs/types"

const Row = ({ label, value }: { label: string; value?: string }) => (
  <Text className="mt-1">
    {label}
    <strong className="text-ink">{value || "-"}</strong>
  </Text>
)

/**
 * 銀行轉帳訂單的匯款資訊（戶名／銀行／帳號／應匯金額／說明）。
 * 帳號來自後端 bank_transfer 設定；不是銀行轉帳訂單就不渲染。
 */
const BankTransferInfo = async ({ order }: { order: HttpTypes.StoreOrder }) => {
  const payments = (order.payment_collections ?? []).flatMap(
    (c) => c.payments ?? []
  )
  if (!payments.some((p) => isBankTransfer(p.provider_id))) {
    return null
  }

  const info = await getBankTransferInfo()

  return (
    <div data-testid="bank-transfer-info">
      <Heading
        level="h2"
        className="flex flex-row text-3xl-regular my-6 text-ink"
      >
        匯款資訊
      </Heading>

      <div className="border border-ui-border-base p-4">
        {info?.configured ? (
          <>
            <Row label="戶名：" value={info.account_name} />
            <Row label="銀行：" value={info.bank_name} />
            <Row label="帳號：" value={info.account_number} />
          </>
        ) : (
          <Text role="status">
            匯款帳號請參考確認信，或與我們聯繫取得匯款資訊。
          </Text>
        )}
        <Row
          label="應匯金額："
          value={convertToLocale({
            amount: order.total,
            currency_code: order.currency_code,
          })}
        />
        {info?.instructions && (
          <Text className="mt-3 text-ui-fg-subtle whitespace-pre-line">
            {info.instructions}
          </Text>
        )}
      </div>
    </div>
  )
}

export default BankTransferInfo
