/**
 * Global Playwright setup.
 *
 * Test mode is conveyed through the `PLAYWRIGHT_TEST=true` environment variable
 * in `playwright.config.ts`; no sentinel file is written to the repo root so
 * runtime checks cannot leak across processes.
 */
export default async function globalSetup() {
  // No-op.
}
