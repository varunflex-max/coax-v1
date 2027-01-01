import { defineConfig, devices } from "@playwright/test";

const placeholderEnv = {
  NEXT_PUBLIC_APP_URL: "https://ci.coax.example",
  NEXT_PUBLIC_ROOT_DOMAIN: "coax.com",
  NEXT_PUBLIC_SUPABASE_URL: "https://ci-placeholder.supabase.co",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "ci-placeholder-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "ci-placeholder-service-role-key",
  // Required for production readiness guard
  RAZORPAY_KEY_ID: "rzp_test_placeholder",
  RAZORPAY_KEY_SECRET: "placeholder",
  RAZORPAY_WEBHOOK_SECRET: "placeholder",
  RESEND_API_KEY: "re_placeholder",
  RESEND_FROM_EMAIL: "no-reply@coax.com",
  RESEND_FROM_NAME: "COAX",
  CRON_SECRET: "placeholder-cron-secret",
  STEP_UP_SECRET: "placeholder-step-up-secret-at-least-32-chars-long",
  // Test environment flag for runtime detection
  PLAYWRIGHT_TEST: "true",
};

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "list",
  // Dev-server first-compile plus slow-failing external calls (e.g. Supabase
  // retries when credentials are placeholders) routinely exceed the 5s default.
  expect: { timeout: 20_000 },
  globalSetup: "./tests/e2e/global-setup.ts",
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "on-first-retry",
    extraHTTPHeaders: {
      "cf-connecting-ip": "127.0.0.1",
      "x-playwright-test": "true",
    },
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "npm run start -- --port 3000",
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
    env: placeholderEnv,
  },
});
