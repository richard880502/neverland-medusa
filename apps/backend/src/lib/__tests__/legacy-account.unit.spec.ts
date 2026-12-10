import { planLegacyMember } from "../legacy-account"

describe("planLegacyMember", () => {
  it("creates customer and identity for a brand-new member", () => {
    expect(planLegacyMember({})).toEqual({
      action: "ok",
      createCustomer: true,
      createIdentity: true,
      linkIdentity: true,
    })
  })

  it("reuses an existing unlinked identity", () => {
    expect(
      planLegacyMember({ identity: { id: "authid_1", linkedCustomerId: null } })
    ).toEqual({ action: "ok", createCustomer: true, createIdentity: false, linkIdentity: true })
  })

  it("is a no-op for a member who already registered on the new site", () => {
    expect(
      planLegacyMember({
        registeredCustomerId: "cus_1",
        identity: { id: "authid_1", linkedCustomerId: "cus_1" },
      })
    ).toEqual({ action: "ok", createCustomer: false, createIdentity: false, linkIdentity: false })
  })

  it("links a registered customer whose identity was never linked", () => {
    expect(
      planLegacyMember({
        registeredCustomerId: "cus_1",
        identity: { id: "authid_1", linkedCustomerId: null },
      })
    ).toEqual({ action: "ok", createCustomer: false, createIdentity: false, linkIdentity: true })
  })

  it("refuses when the identity points at a different customer", () => {
    expect(
      planLegacyMember({
        registeredCustomerId: "cus_1",
        identity: { id: "authid_1", linkedCustomerId: "cus_2" },
      }).action
    ).toBe("conflict")
  })

  it("refuses when the identity is linked but no registered customer exists", () => {
    expect(
      planLegacyMember({ identity: { id: "authid_1", linkedCustomerId: "cus_gone" } }).action
    ).toBe("conflict")
  })
})
