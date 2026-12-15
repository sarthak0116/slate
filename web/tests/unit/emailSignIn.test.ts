import { describe, expect, it } from "vitest";
import { emailSignInReducer, initialEmailSignIn } from "@/lib/emailSignIn";

const address = "student@example.com";

describe("email sign-in steps", () => {
  it("opens a blank code field for the address the code was sent to", () => {
    const email = emailSignInReducer(initialEmailSignIn, { type: "edit", value: address });
    expect(email).toEqual({ step: "email", address });
    expect(emailSignInReducer(email, { type: "sent", address })).toEqual({ step: "code", address, code: "" });
  });

  it("editing the code preserves the address and leading zeros", () => {
    const code = emailSignInReducer(initialEmailSignIn, { type: "sent", address });
    expect(emailSignInReducer(code, { type: "edit", value: "012345" })).toEqual({ step: "code", address, code: "012345" });
  });

  it("going back keeps the address editable but discards the old code", () => {
    const email = emailSignInReducer({ step: "code", address, code: "012345" }, { type: "changeEmail" });
    expect(email).toEqual({ step: "email", address });
    const other = "other@example.com";
    const edited = emailSignInReducer(email, { type: "edit", value: other });
    expect(emailSignInReducer(edited, { type: "sent", address: other })).toEqual({ step: "code", address: other, code: "" });
  });
});
