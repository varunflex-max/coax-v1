import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/**
 * OpenNext adapter configuration for Cloudflare Workers.
 *
 * COAX V1 uses no ISR or on-demand Next.js cache revalidation, so the default
 * no-op incremental/tag caches are sufficient and no R2/D1/KV bindings are
 * required.
 */
export default defineCloudflareConfig({});
