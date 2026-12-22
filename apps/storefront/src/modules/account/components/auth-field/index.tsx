"use client"

/**
 * 登入、註冊、忘記密碼、重設密碼共用的欄位、標題和按鈕樣式，四頁長得一樣只要改這裡。
 */
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from "react"

type AuthFieldProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "className" | "id" | "value" | "onChange"
> & {
  id: string
  label: string
  /** 標籤右邊的小字或連結，例如「選填」「忘記密碼？」 */
  aside?: ReactNode
  /** 欄位下面的說明 */
  hint?: string
  "data-testid"?: string
}

const inputClass =
  "h-12 w-full rounded-rounded border border-sand-300 bg-white px-3.5 text-[16px] text-ink outline-none transition-colors focus:border-brand focus:ring-1 focus:ring-brand"

type FieldFrameProps = {
  id: string
  label: string
  aside?: ReactNode
  hint?: string
  children: ReactNode
}

function FieldFrame({ id, label, aside, hint, children }: FieldFrameProps) {
  return (
    <div className="mb-[18px]">
      <div className="mb-[7px] flex items-baseline justify-between text-[14px]">
        <label htmlFor={id} className="font-medium text-ink">
          {label}
        </label>
        {aside && <span className="text-sand-600">{aside}</span>}
      </div>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1.5 text-[13px] text-sand-600">
          {hint}
        </p>
      )}
    </div>
  )
}

/**
 * 值存在這裡，不交給瀏覽器：React 在表單送出後會清空沒有綁定值的欄位，
 * 密碼打錯一次就得連 Email 一起重打。
 *
 * 瀏覽器自動填入帳密常比 React 接手還早，那時不會觸發 onChange，
 * 所以接手時要先讀欄位裡已有的值，不然下一次重畫（例如按「顯示」）會把它清掉。
 */
const useFieldValue = () => {
  const ref = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState("")

  useEffect(() => {
    if (ref.current?.value) setValue(ref.current.value)
  }, [])

  return {
    ref,
    value,
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      setValue(event.target.value),
  }
}

export function AuthField({
  id,
  label,
  aside,
  hint,
  ...input
}: AuthFieldProps) {
  const field = useFieldValue()

  return (
    <FieldFrame id={id} label={label} aside={aside} hint={hint}>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={inputClass}
        {...input}
        {...field}
      />
    </FieldFrame>
  )
}

export function PasswordField({
  id,
  label,
  aside,
  hint,
  ...input
}: Omit<AuthFieldProps, "type">) {
  const [visible, setVisible] = useState(false)
  const field = useFieldValue()

  return (
    <FieldFrame id={id} label={label} aside={aside} hint={hint}>
      <div className="relative">
        <input
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          className={`${inputClass} pr-16`}
          type={visible ? "text" : "password"}
          {...input}
          {...field}
        />
        <button
          type="button"
          onClick={() => setVisible((current) => !current)}
          aria-pressed={visible}
          aria-label={visible ? "隱藏密碼" : "顯示密碼"}
          className="absolute inset-y-0 right-0 px-3.5 text-[13px] text-sand-600 hover:text-ink"
        >
          {visible ? "隱藏" : "顯示"}
        </button>
      </div>
    </FieldFrame>
  )
}

export function AuthHeading({
  title,
  children,
}: {
  title: string
  children?: ReactNode
}) {
  return (
    <div className="mb-7">
      <h1 className="text-[22px] font-semibold text-ink">{title}</h1>
      {children && (
        <p className="mt-2 text-[14px] leading-[1.8] text-sand-600">
          {children}
        </p>
      )}
    </div>
  )
}

export const authButtonClass =
  "mt-1.5 !h-[50px] w-full !rounded-rounded !bg-ink !text-[15px] !font-semibold !text-white hover:!bg-brand"
export const authLinkClass =
  "text-[14px] text-brand underline underline-offset-2 hover:text-ink"
export const authNoticeClass =
  "mb-5 rounded-rounded border border-sand-300 bg-white p-3.5 text-[14px] leading-[1.7] text-ink"
