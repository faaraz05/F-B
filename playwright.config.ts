import fs from "node:fs";
import { chromium, defineConfig, devices } from "@playwright/test";

function resolveBrowserUse() {
  if (process.env.CI) {
    return { ...devices["Desktop Chrome"] };
  }

  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) {
      return { ...devices["Desktop Chrome"] };
    }
  } catch {
    // Fall through to system channel detection on Windows/macOS/Linux.
  }

  if (process.platform === "win32") {
    const chromeCandidates = [
      "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
      "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    ];
    if (chromeCandidates.some((p) => fs.existsSync(p))) {
      return { ...devices["Desktop Chrome"], channel: "chrome" as const };
    }

    const edgeCandidates = [
      "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
      "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    ];
    if (edgeCandidates.some((p) => fs.existsSync(p))) {
      return { ...devices["Desktop Chrome"], channel: "msedge" as const };
    }
  }

  return { ...devices["Desktop Chrome"] };
}

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: resolveBrowserUse(),
    },
  ],
  webServer: {
    command: "npm run preview -- --port 4173 --host 127.0.0.1",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

