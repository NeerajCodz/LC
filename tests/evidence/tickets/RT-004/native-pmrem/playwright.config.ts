import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "**/studio-context-ownership.spec.ts",
  workers: 1,
  retries: 0,
  expect: { timeout: 15_000 },
  use: {
    baseURL: "http://127.0.0.1:1607",
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        channel: "chromium",
        launchOptions: {
          args: ["--ignore-gpu-blocklist", "--enable-gpu", "--use-angle=d3d11"],
        },
      },
    },
    { name: "mobile", use: { ...devices["iPhone 13"] } },
    { name: "bundled-shell", use: { ...devices["Desktop Chrome"] } },
  ],
});
