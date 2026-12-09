import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch } from "@/lib/api";

describe("apiFetch", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends the token as a Bearer Authorization header to the API's URL", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ id: "u1" }));
    vi.stubGlobal("fetch", fetch);

    await expect(apiFetch("/v1/me", "tok-123")).resolves.toEqual({ id: "u1" });

    const [url, init] = fetch.mock.calls[0];
    expect(url).toBe("http://api.test/v1/me");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer tok-123");
  });

  it("calls the local API when NEXT_PUBLIC_API_URL is not set", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", undefined);
    const fetch = vi.fn().mockResolvedValue(Response.json({ id: "u1" }));
    vi.stubGlobal("fetch", fetch);

    await apiFetch("/v1/me", "tok");

    expect(fetch.mock.calls[0][0]).toBe("http://localhost:8000/v1/me");
  });

  it("throws ApiError with the API's error code and message", async () => {
    const body = { error: { code: "account_required", message: "Create an account to use this." } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(body, { status: 403 })));

    const error = await apiFetch("/v1/me", "tok").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: "account_required", message: "Create an account to use this." });
  });

  it("throws ApiError with status 0 and code network when the request never reaches the API", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    const error = await apiFetch("/v1/me", "tok").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: "network" });
  });
});
