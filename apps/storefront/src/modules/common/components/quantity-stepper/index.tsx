import { clx } from "@modules/common/components/ui"

type QuantityStepperProps = {
  value: number
  max: number
  onChange: (quantity: number) => void
  min?: number
  disabled?: boolean
  /** sm：購物車列；md：商品頁 */
  size?: "sm" | "md"
  "data-testid"?: string
}

const SIZES = {
  sm: { box: "h-[30px] w-[92px]", button: "w-[30px]" },
  md: { box: "h-10 w-[120px]", button: "w-10" },
}

const BUTTON_CLASS =
  "h-full text-[16px] leading-none text-[#606060] hover:text-[#333] disabled:text-[#aaaaaa]"

/** 數量的「− 數字 ＋」按鈕，購物車和商品頁共用。 */
const QuantityStepper = ({
  value,
  max,
  onChange,
  min = 1,
  disabled = false,
  size = "sm",
  "data-testid": dataTestId,
}: QuantityStepperProps) => {
  const { box, button } = SIZES[size]

  return (
    <div
      className={clx("flex items-center border border-[#e6e6e6]", box)}
      data-testid={dataTestId}
    >
      <button
        type="button"
        aria-label="減少數量"
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
        className={clx(BUTTON_CLASS, button)}
      >
        −
      </button>
      <span
        className="flex-1 text-center text-[13px] text-[#202020]"
        aria-live="polite"
        data-testid="quantity-value"
      >
        {value}
      </span>
      <button
        type="button"
        aria-label="增加數量"
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
        className={clx(BUTTON_CLASS, button)}
      >
        ＋
      </button>
    </div>
  )
}

export default QuantityStepper
