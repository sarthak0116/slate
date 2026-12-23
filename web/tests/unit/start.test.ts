import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/start/route";

const auth = vi.hoisted(() => ({ getUser: vi.fn(), signInAnonymously: vi.fn() }));

vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => ({ auth }) }));

const start = async () => (await GET(new NextRequest("http://localhost:3000/start"))).headers.get("location");

describe("/start", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.getUser.mockResolvedValue({ data: { user: null }, error: { status: 400 } });
    auth.signInAnonymously.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("starts a guest right away without a CAPTCHA", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "");
    expect(await start()).toBe("http://localhost:3000/app/resume");
    expect(auth.signInAnonymously).toHaveBeenCalledOnce();
  });

  it("asks for the CAPTCHA before any guest exists", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "key");
    expect(await start()).toBe("http://localhost:3000/signin?guest=1");
    expect(auth.signInAnonymously).not.toHaveBeenCalled();
  });

  it("asks nothing of someone who already has a session", async () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "key");
    auth.getUser.mockResolvedValue({ data: { user: { id: "u1" } }, error: null });
    expect(await start()).toBe("http://localhost:3000/app/resume");
  });
});
