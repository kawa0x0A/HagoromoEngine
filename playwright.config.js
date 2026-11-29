// @ts-check
const { defineConfig } = require("@playwright/test");
module.exports = defineConfig({
  testDir: "tests",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: "http://localhost:4173", trace: "off", viewport: { width: 1360, height: 860 }, acceptDownloads: true },
  webServer: { command: "node tests/server.js 4173", url: "http://localhost:4173/index.html", reuseExistingServer: !process.env.CI },
  projects: [{ name: "chromium", use: { browserName: "chromium", launchOptions: { args: ["--autoplay-policy=no-user-gesture-required"] } } }],
});
