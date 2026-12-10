import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:3000" },
  projects: [
    { name: "guest", testMatch: /guest\.setup\.ts/ },
    { name: "e2e", dependencies: ["guest"] },
  ],
  webServer: [
    { command: "pnpm dev", url: "http://localhost:3000", reuseExistingServer: true },
    {
      command: "uv run uvicorn slate.api.app:create_app --factory --port 8000",
      cwd: "../api",
      url: "http://localhost:8000/v1/health",
      reuseExistingServer: true,
    },
  ],
});
