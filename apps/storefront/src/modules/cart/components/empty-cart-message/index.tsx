import { Heading, Text } from "@modules/common/components/ui"

import InteractiveLink from "@modules/common/components/interactive-link"

const EmptyCartMessage = () => {
  return (
    <div className="py-48 px-2 flex flex-col justify-center items-start" data-testid="empty-cart-message">
      <Heading
        level="h1"
        className="flex flex-row text-3xl-regular gap-x-2 items-baseline text-ink"
      >
        購物車
      </Heading>
      <Text className="text-base-regular mt-4 mb-6 max-w-[32rem]">
        購物車目前是空的，透過下方連結開始選購商品吧。
      </Text>
      <div>
        <InteractiveLink href="/store">前往購物</InteractiveLink>
      </div>
    </div>
  )
}

export default EmptyCartMessage
