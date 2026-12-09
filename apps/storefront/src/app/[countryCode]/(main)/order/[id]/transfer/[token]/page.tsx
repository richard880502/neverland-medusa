import { Heading, Text } from "@modules/common/components/ui"
import TransferActions from "@modules/order/components/transfer-actions"
import TransferImage from "@modules/order/components/transfer-image"

export default async function TransferPage({
  params,
}: {
  params: Promise<{ id: string; token: string }>
}) {
  const { id, token } = await params

  return (
    <div className="flex flex-col gap-y-4 items-start w-2/5 mx-auto mt-10 mb-20">
      <TransferImage />
      <div className="flex flex-col gap-y-6">
        <Heading level="h1" className="text-xl text-zinc-900">
          訂單 {id} 的移轉確認
        </Heading>
        <Text className="text-zinc-600">
          有會員要求將您的訂單（{id}）認領到他的會員帳號。若您同意，請按下方按鈕確認移轉。
        </Text>
        <div className="w-full h-px bg-zinc-200" />
        <Text className="text-zinc-600">
          同意後，新的擁有者將可在其會員中心查看這筆訂單。
        </Text>
        <Text className="text-zinc-600">
          若您不認得這項要求，或不想移轉，無需任何動作。
        </Text>
        <div className="w-full h-px bg-zinc-200" />
        <TransferActions id={id} token={token} />
      </div>
    </div>
  )
}
