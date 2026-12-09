import { acceptTransferRequest } from "@lib/data/orders"
import { Heading, Text } from "@modules/common/components/ui"
import TransferImage from "@modules/order/components/transfer-image"

export default async function TransferPage({
  params,
}: {
  params: Promise<{ id: string; token: string }>
}) {
  const { id, token } = await params

  const { success, error } = await acceptTransferRequest(id, token)

  return (
    <div className="flex flex-col gap-y-4 items-start w-2/5 mx-auto mt-10 mb-20">
      <TransferImage />
      <div className="flex flex-col gap-y-6">
        {success && (
          <>
            <Heading level="h1" className="text-xl text-zinc-900">
              訂單已移轉
            </Heading>
            <Text className="text-zinc-600">
              訂單已經成功移轉到會員帳號，登入後即可在「訂單記錄」看到這筆訂單。
            </Text>
          </>
        )}
        {!success && (
          <>
            <Text className="text-zinc-600">
              這個連結已經失效或已經被使用過，請重新提出認領要求。
            </Text>
            {error && (
              <Text className="text-red-500">錯誤訊息：{error}</Text>
            )}
          </>
        )}
      </div>
    </div>
  )
}
