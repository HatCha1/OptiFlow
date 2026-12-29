import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  workers: 1,
  timeout: 60000,
  expect: { timeout: 20000 },
  use: {
    baseURL: process.env.BASE_URL || "http://127.0.0.1:8080",
    channel: process.env.CI ? undefined : "chrome",
    viewport: { width: 1440, height: 1020 },
  },
});
