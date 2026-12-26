import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // A page waits for this file before it paints. Someone who comes back uses the copy they have, and a newer one is fetched
  // behind it for the next page.
  headers: async () => [{ source: "/kit.css", headers: [{ key: "Cache-Control", value: "public, max-age=0, stale-while-revalidate=604800" }] }],
};

export default nextConfig;
