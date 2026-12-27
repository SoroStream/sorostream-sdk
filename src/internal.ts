// Dependency-free helpers shared across modules. Keeping these in a leaf
// module avoids runtime import cycles (e.g. utils <-> errors).

/**
 * Redacts Stellar secret keys (S...), mnemonics, and private keys from strings and error messages (issue #525).
 *
 * @param input - The string to redact secret materials from.
 * @returns The redacted string with placeholders.
 */
export function redactSecretKey(input: string): string {
  if (!input) return input;
  let result = input.replace(/\bS[A-Z2-7]{55}\b/g, '[REDACTED_SECRET_KEY]');
  result = result.replace(
    /\b(secretKey|secretSeed|privateKey|mnemonic|secret|seed)\s*[:=]\s*["']?[^"'\s,{}[\]]+["']?/gi,
    '$1=[REDACTED_SECRET]',
  );
  return result;
}

/**
 * Applies a ±25% jitter to a raw exponential backoff delay.
 *
 * Spreads retry load across a window so that clients recovering from a
 * transient outage do not all retry simultaneously (the "thundering herd"
 * problem). The jittered value is bounded to the raw delay:
 *   jittered ∈ [rawDelay × 0.75, rawDelay × 1.25]
 *
 * By default the jitter is drawn from `Math.random()`, which is inherently
 * non-deterministic and therefore unsuitable for tests that assert exact
 * timings. Callers (and tests) may inject a deterministic random source via
 * the `random` parameter; it must return a number in the range [0, 1).
 *
 * @param rawDelayMs - The capped exponential delay in ms.
 * @param random - Optional random source returning a value in [0, 1).
 *   Defaults to `Math.random` (non-deterministic).
 * @returns The jittered delay in ms, rounded down to an integer.
 */
export function jitterDelay(rawDelayMs: number, random: () => number = Math.random): number {
  if (rawDelayMs <= 0) return 0;
  const jitter = rawDelayMs * 0.25;
  const min = rawDelayMs - jitter;
  const max = rawDelayMs + jitter;
  return Math.floor(min + random() * (max - min));
}
