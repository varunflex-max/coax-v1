/**
 * Unwraps a Supabase embedded relation that PostgREST may return as either a
 * single object or a one-element array.
 */
export function unwrapRelation<T>(
  value: T | T[] | null | undefined,
): T | undefined {
  if (Array.isArray(value)) return value[0];
  return value ?? undefined;
}
