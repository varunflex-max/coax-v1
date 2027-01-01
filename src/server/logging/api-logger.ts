export type LogSeverity = "DEBUG" | "INFO" | "WARN" | "ERROR" | "FATAL";

export interface ApiLogEntry {
  severity?: LogSeverity;
  endpoint: string;
  method: string;
  status: number;
  durationMs: number;
  requestId?: string;
  clinicId?: string;
  eventId?: string;
  errorCategory?: string;
}

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|apikey|api_key|cookie|authorization|email|phone|soap|allerg|medical|patient|full_name|notes/i;

/**
 * Redacts any sensitive PII, clinical, or credential fields before logging.
 */
export function redactSensitiveFields(
  input: Record<string, unknown>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = "[REDACTED]";
    } else if (Array.isArray(value)) {
      sanitized[key] = value.map((item) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? redactSensitiveFields(item as Record<string, unknown>)
          : item,
      );
    } else if (value && typeof value === "object") {
      sanitized[key] = redactSensitiveFields(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

/**
 * Structured server-side API & integration logger.
 * Never logs passwords, tokens, API keys, webhook secrets, or clinical/patient data.
 */
export function logApiEvent(entry: ApiLogEntry): void {
  const severity: LogSeverity =
    entry.severity ??
    (entry.status >= 500 ? "ERROR" : entry.status >= 400 ? "WARN" : "INFO");

  const payload = redactSensitiveFields({
    ts: new Date().toISOString(),
    severity,
    env: process.env.APP_ENV ?? process.env.NODE_ENV ?? "development",
    version: process.env.APP_VERSION?.slice(0, 7) ?? "local",
    ...entry,
  });

  if (severity === "ERROR" || severity === "FATAL") {
    console.error(JSON.stringify(payload));
  } else if (severity === "WARN") {
    console.warn(JSON.stringify(payload));
  } else {
    console.info(JSON.stringify(payload));
  }
}

/**
 * Bounded retry helper for transient external provider calls.
 * Permanent errors (e.g., 4xx validation) should pass `isRetryable = () => false`.
 */
export async function withBoundedRetry<T>(
  operation: () => Promise<T>,
  options: {
    maxAttempts?: number;
    baseDelayMs?: number;
    isRetryable?: (err: unknown) => boolean;
  } = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 150;
  const isRetryable = options.isRetryable ?? (() => true);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (err) {
      lastError = err;
      if (attempt === maxAttempts || !isRetryable(err)) {
        throw err;
      }
      await new Promise((resolve) =>
        setTimeout(resolve, baseDelayMs * attempt),
      );
    }
  }

  throw lastError;
}
