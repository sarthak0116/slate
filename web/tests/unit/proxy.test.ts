import { describe, expect, it } from "vitest";
import { config } from "@/proxy";

describe("proxy matcher", () => {
  it("covers only the guarded routes, so the landing page never reaches Supabase", () => {
    expect(config.matcher).toEqual(["/app/:path*", "/signin", "/start", "/auth/callback"]);
  });
});
