import { defineConfig, devices } from "@playwright/test";

// Watch mode for demos and debugging (all off by default, so CI and the Ralph loop run headless and fast):
//   E2E_HEADED=1  show the browser   ·   E2E_SLOWMO=400  pause (ms) between actions   ·   E2E_VIDEO=1  record videos
const headed = process.env.E2E_HEADED === "1";
const slowMo = Number(process.env.E2E_SLOWMO ?? 0);

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.spec.ts",
  timeout: 30000 + slowMo * 200,
  workers: headed ? 1 : undefined,
  use: {
    baseURL: "http://127.0.0.1:8020",
    actionTimeout: 10000,
    headless: !headed,
    launchOptions: { slowMo },
    video: process.env.E2E_VIDEO === "1" ? "on" : "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  reporter: [["line"], ["html", { open: "never" }]],
});
