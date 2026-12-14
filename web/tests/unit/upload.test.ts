import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { uploadError } from "@/lib/upload";

describe("uploadError", () => {
  it("reads the API's error shape", () => {
    const e = uploadError(403, '{"error":{"code":"guest_limit","message":"Create an account."}}');
    expect(e).toBeInstanceOf(ApiError);
    expect([e.status, e.code, e.message]).toEqual([403, "guest_limit", "Create an account."]);
  });

  it("says the server could not be reached when there is no status", () => {
    expect(uploadError(0, "").code).toBe("network");
  });

  it("falls back for a body that is not the error shape", () => {
    const e = uploadError(502, "<html>Bad gateway</html>");
    expect([e.code, e.message]).toEqual(["http_error", "The server answered 502."]);
  });
});
