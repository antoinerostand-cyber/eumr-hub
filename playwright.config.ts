import { defineConfig, devices } from "@playwright/test";
import { configureTestEnv } from "./tests/setup/testdb";

const env = configureTestEnv(); // the e2e server talks to eumr_test only
const PORT = 3100;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/setup/global.ts",
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "off" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { executablePath: process.env.PW_CHROMIUM ?? undefined } } }],
  webServer: {
    command: `npx next start -p ${PORT}`,
    port: PORT,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: env.app, DATABASE_OWNER_URL: env.owner, DATABASE_PUBLIC_URL: env.pub, PUBLIC_SITE_ENABLED: "false", COOKIE_SECURE: "false" },
  },
});
