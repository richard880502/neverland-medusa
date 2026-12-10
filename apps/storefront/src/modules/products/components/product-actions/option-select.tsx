import { HttpTypes } from "@medusajs/types"
import React from "react"

type OptionSelectProps = {
  option: HttpTypes.StoreProductOption
  current: string | undefined
  updateOption: (title: string, value: string) => void
  title: string
  name: string
  disabled: boolean
  "data-testid"?: string
}

const OptionSelect: React.FC<OptionSelectProps> = ({
  option,
  current,
  updateOption,
  title,
  name,
  "data-testid": dataTestId,
  disabled,
}) => {
  const values = (option.values ?? []).map((v) => v.value)
  const selectId = `${name}-${title}`.replace(/[^A-Za-z0-9_-]/g, "-")

  // 一列：左側標題、右側下拉選取
  return (
    <div
      className="flex items-center border-b border-[#e6e6e6] py-[14px] first:border-t first:border-[#e6e6e6]"
      data-testid={dataTestId}
    >
      <label
        htmlFor={selectId}
        className="w-[56px] shrink-0 font-[Arial,sans-serif] text-[13px] font-semibold text-[#333]"
      >
        {title}
      </label>
      <div className="relative flex-1">
        <select
          id={selectId}
          name={name}
          value={current ?? ""}
          disabled={disabled}
          onChange={(event) => updateOption(option.id, event.target.value)}
          className="h-[40px] w-full appearance-none rounded-none border border-[#e6e6e6] bg-white px-3 text-[13px] text-[#333]"
        >
          <option value="">請選取一個選項</option>
          {values.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <svg
          aria-hidden="true"
          width="10"
          height="6"
          viewBox="0 0 10 6"
          fill="none"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
        >
          <path d="M1 1L5 5L9 1" stroke="#333" strokeWidth="1.5" />
        </svg>
      </div>
    </div>
  )
}

export default OptionSelect
