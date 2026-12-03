// Import the Node crypto module, which provides pbkdf2Sync. Why: the burn must run on the event loop thread, so it uses the synchronous call.
import { pbkdf2Sync } from 'node:crypto';
// Import the Hono type for the middleware return value. Why: the type keeps the middleware compatible with the app's Hono version.
import type { MiddlewareHandler } from 'hono';

// Paths that skip the burn. Why: health and metrics probes run often, and a burn on them would add load and could make the app look unhealthy.
const SKIPPED_PATHS = new Set(['/health', '/healthz', '/metrics']);

// Largest value Node accepts for pbkdf2 iterations (a signed 32-bit integer). Why: a larger value would fail inside pbkdf2Sync with a less clear error.
export const MAX_CPU_WORK_ITERATIONS = 2_147_483_647;

// Read the CPU_WORK_ITERATIONS value. Why: a typo must fail at startup, not silently turn the burn off during a load test.
export function parseCpuWorkIterations(raw: string | undefined): number {
  // An unset or empty variable means no burn. Why: this is the default, so a plain run of the app is not changed.
  if (raw === undefined || raw === '') return 0;
  // Accept only plain digits. Why: this rejects "-1", "1.5", "1e3", "0x10" and spaces, which Number() would accept or misread.
  if (!/^\d+$/.test(raw)) {
    throw new Error(`CPU_WORK_ITERATIONS must be a non-negative integer, got "${raw}"`);
  }
  // Convert the checked digits to a number. Why: the burn needs a number, and the regex has already ruled out bad input.
  const value = Number(raw);
  // Reject values Node cannot use. Why: pbkdf2Sync would throw later with an unclear message.
  if (value > MAX_CPU_WORK_ITERATIONS) {
    throw new Error(`CPU_WORK_ITERATIONS must be at most ${MAX_CPU_WORK_ITERATIONS}, got "${raw}"`);
  }
  return value;
}

// Run one burn: a PBKDF2 hash with the given iteration count. Why: PBKDF2 is slow by design, so it uses CPU in a predictable way, and the synchronous call keeps the work on one thread.
export function burnCpu(iterations: number): void {
  // Run the hash and drop the result. Why: only the CPU time matters, not the output.
  pbkdf2Sync('reddit-lite', 'loadtest-salt', iterations, 32, 'sha256');
}

// Build the middleware that burns CPU once per request. Why: this lets the load test simulate a CPU-bound Node app without changing the production code in src/.
// The optional work parameter exists for tests. Why: a test can count calls without timing the real hash.
export function cpuBurn(iterations: number, work: (iterations: number) => void = burnCpu): MiddlewareHandler {
  return async (c, next) => {
    // Burn only when a count is set and the path is not a probe. Why: a count of 0 must add no work at all, and probes must stay cheap.
    if (iterations > 0 && !SKIPPED_PATHS.has(c.req.path)) {
      // Run the burn before the handler. Why: the work blocks the event loop the same way the real CPU cost of the app would.
      work(iterations);
    }
    // Pass the request on to the next handler. Why: the burn only adds delay, it does not change the response.
    await next();
  };
}
