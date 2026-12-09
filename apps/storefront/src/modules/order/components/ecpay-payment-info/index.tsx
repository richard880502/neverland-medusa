import type { EcpayOrderSummary } from "@lib/data/ecpay"
import { Heading, Text } from "@modules/common/components/ui"

type Props = {
  ecpay: EcpayOrderSummary
}

const Row = ({ label, value }: { label: string; value?: string }) => (
  <Text className="mt-1">
    {label}
    <strong className="text-ink">{value || "-"}</strong>
  </Text>
)

/**
 * Payment instructions for ATM / CVS code / barcode orders (ECPay assigns the
 * number after the order is created; the customer pays later). Mirrors the
 * production order confirmation.
 */
const EcpayPaymentInfo = ({ ecpay }: Props) => {
  const isAwaiting = ecpay.payment_status === "awaiting"

  if (!ecpay.is_async && !isAwaiting) {
    return null
  }

  const info = ecpay.payment_info
  const method = (info?.method ?? ecpay.payment_method ?? "").toUpperCase()

  return (
    <div data-testid="ecpay-payment-info">
      <Heading
        level="h2"
        className="flex flex-row text-3xl-regular my-6 text-ink"
      >
        繳費資訊
      </Heading>

      {isAwaiting && (
        <Text className="mb-3">
          訂單已成立，只差最後一步——請於期限內完成付款。
        </Text>
      )}

      {info ? (
        <div className="border border-ui-border-base p-4">
          {method === "ATM" && (
            <>
              <Row label="銀行代碼：" value={info.bank_code} />
              <Row label="轉帳帳號：" value={info.v_account} />
            </>
          )}
          {method === "CVS" && (
            <Row label="繳費代碼：" value={info.payment_no} />
          )}
          {method === "BARCODE" && (
            <>
              <Row label="條碼一：" value={info.barcode_1} />
              <Row label="條碼二：" value={info.barcode_2} />
              <Row label="條碼三：" value={info.barcode_3} />
            </>
          )}
          {info.expire_date && (
            <Row label="繳費期限：" value={info.expire_date} />
          )}
          <Text className="mt-3 text-ui-fg-subtle">
            這份繳費資訊也已寄到您的信箱，逾期未繳費訂單將自動取消。
          </Text>
        </div>
      ) : (
        <Text role="status">
          繳費資訊產生中，請稍候重新整理此頁面，或至您的信箱查收。
        </Text>
      )}
    </div>
  )
}

export default EcpayPaymentInfo
