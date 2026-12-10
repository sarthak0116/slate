import { describe, expect, it } from "vitest";
import { routeFor } from "@/lib/routes";

describe("routeFor", () => {
  it("sends /app without a session to /signin", () => {
    expect(routeFor("/app", false)).toEqual({ redirect: "/signin" });
  });

  it("sends anything under /app without a session to /signin", () => {
    expect(routeFor("/app/roles", false)).toEqual({ redirect: "/signin" });
  });

  it("sends /signin with a session to /app", () => {
    expect(routeFor("/signin", true)).toEqual({ redirect: "/app" });
  });

  it("leaves / alone", () => {
    expect(routeFor("/", false)).toBeNull();
    expect(routeFor("/", true)).toBeNull();
  });

  it("matches /app on a path segment only", () => {
    expect(routeFor("/application", false)).toBeNull();
  });
});
