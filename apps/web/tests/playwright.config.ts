import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.LC_WEB_TEST_BASE_URL;
if (
  baseURL !== "http://localhost:1607" &&
  baseURL !== "http://localhost:1607/"
) {
  throw new Error(
    "Start the private @lc/web candidate and set LC_WEB_TEST_BASE_URL=http://localhost:1607 before running this fixture.",
  );
}

export default defineConfig({
  testDir: ".",
  testMatch: [
    "**/rose-sdk-route.spec.ts",
    "**/rose-startup-faults.spec.ts",
    "**/rose-draw-faults.spec.ts",
    "**/rose-viewport-retention.spec.ts",
    "**/rose-viewport-faults.spec.ts",
    "**/rose-organ-inspection.spec.ts",
    "**/rose-shared-preview.spec.ts",
    "**/authored-collection.spec.ts",
    "**/theme-shell.spec.ts",
  ],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  workers: 1,
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    {
      name: "desktop",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: { args: ["--enable-unsafe-swiftshader"] },
      },
    },
    { name: "mobile", use: { ...devices["iPhone 13"] } },
  ],
});
