import { clx } from "@modules/common/components/ui"

type SearchFormProps = {
  countryCode: string
  defaultValue?: string
  className?: string
}

/** Plain GET form so search works without JavaScript and for browser agents. */
const SearchForm = ({ countryCode, defaultValue, className }: SearchFormProps) => (
  <form
    role="search"
    method="get"
    action={`/${countryCode}/search`}
    className={clx("flex gap-2", className)}
    {...{
      toolname: "search_products",
      tooldescription: "Search the store's products by keyword",
    }}
  >
    <label htmlFor="search-q" className="sr-only">
      搜尋商品
    </label>
    <input
      id="search-q"
      type="search"
      name="q"
      defaultValue={defaultValue}
      placeholder="搜尋商品…"
      className="flex-1 h-10 px-4 border border-[#e6e6e6] bg-white text-[14px]"
    />
    <button
      type="submit"
      className="h-10 rounded-rounded px-5 bg-[#53565a] text-white text-[12px] font-semibold hover:bg-[#333]"
    >
      搜尋
    </button>
  </form>
)

export default SearchForm
