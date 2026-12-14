import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { config, proxy } from "@/proxy";

describe("proxy matcher", () => {
  it("covers only the guarded routes, so the landing page never reaches Supabase", () => {
    expect(config.matcher).toEqual(["/app/:path*", "/signin", "/start", "/auth/callback"]);
  });
});

const auth = vi.hoisted(() => ({
  getClaims: vi.fn(),
  getUser: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth }),
}));

describe("proxy session check", () => {
  const request = (path: string) => new NextRequest(new URL(path, "http://localhost:3000"));

  it("checks the session locally, without asking Supabase Auth for the user", async () => {
    auth.getClaims.mockResolvedValue({ data: { claims: { sub: "u1" } }, error: null });
    const res = await proxy(request("/app/roles"));
    expect(res.headers.get("location")).toBeNull();
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it("sends /app without a valid session to /signin", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: new Error("invalid JWT") });
    const res = await proxy(request("/app/roles"));
    expect(res.headers.get("location")).toBe("http://localhost:3000/signin");
  });
});
