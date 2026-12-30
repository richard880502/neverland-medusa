import { resolveGuestNameFill } from "../lib/guest-customer-name"

const guest = { has_account: false, first_name: null, last_name: null }

describe("resolveGuestNameFill", () => {
  it("copies the recipient name to a guest customer with no name", () => {
    expect(
      resolveGuestNameFill(guest, { first_name: "小明", last_name: "王" })
    ).toEqual({ first_name: "小明", last_name: "王" })
  })

  it("trims whitespace and keeps a missing half as null", () => {
    expect(
      resolveGuestNameFill(guest, { first_name: "  王小明 ", last_name: "  " })
    ).toEqual({ first_name: "王小明", last_name: null })
  })

  it("leaves members alone even when their name is empty", () => {
    expect(
      resolveGuestNameFill(
        { has_account: true, first_name: null, last_name: null },
        { first_name: "小明", last_name: "王" }
      )
    ).toBeNull()
  })

  it("keeps a name the guest customer already has", () => {
    expect(
      resolveGuestNameFill(
        { has_account: false, first_name: "小華", last_name: "" },
        { first_name: "小明", last_name: "王" }
      )
    ).toBeNull()
  })

  it("does nothing when the address has no usable name", () => {
    expect(
      resolveGuestNameFill(guest, { first_name: " ", last_name: null })
    ).toBeNull()
    expect(resolveGuestNameFill(guest, null)).toBeNull()
  })

  it("does nothing when the order has no customer", () => {
    expect(
      resolveGuestNameFill(null, { first_name: "小明", last_name: "王" })
    ).toBeNull()
  })
})
