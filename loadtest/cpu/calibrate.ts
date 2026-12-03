// Import the burn function used by the middleware. Why: the calibration must time exactly the same work the server does.
import { burnCpu, MAX_CPU_WORK_ITERATIONS } from './cpu-burn.ts';
// Import cpus() to report the host CPU model. Why: the output should say which machine was measured.
import { cpus } from 'node:os';
// Import performance.now() for timing. Why: it has sub-millisecond resolution, which the short burns need.
import { performance } from 'node:perf_hooks';

// Read the target time per request in milliseconds, default 20. Why: 20 ms is a typical CPU cost for one request in this simulation.
const rawTarget = process.argv[2] ?? '20';
// Convert the argument to a number. Why: the comparison below needs a number.
const targetMs = Number(rawTarget);
// Reject a target that is not a positive finite number. Why: a zero or negative target would give a meaningless iteration count.
if (!Number.isFinite(targetMs) || targetMs <= 0) {
  // Explain the bad argument. Why: the user needs to know what to type instead.
  console.error(`targetMs must be a positive number, got "${rawTarget}"`);
  // Stop with an error code. Why: scripts that call this must see the failure.
  process.exit(1);
}

// Number of timed runs per measurement. Why: the median of several runs ignores one slow run caused by other host work.
const RUNS = 5;
// Number of untimed runs before measuring. Why: the first runs are slower because of JIT compilation and cold caches.
const WARMUP_RUNS = 3;

// Time one burn of n iterations in milliseconds. Why: this is the unit the output reports.
function timeBurn(n: number): number {
  // Record the start time. Why: the difference to the end time is the burn duration.
  const start = performance.now();
  // Run the burn. Why: this is the work being measured.
  burnCpu(n);
  // Return the elapsed time. Why: the caller needs the duration.
  return performance.now() - start;
}

// Return the median time of RUNS measurements for n iterations. Why: the median is stable against outliers.
function medianMs(n: number): number {
  // Run the warm-up without recording. Why: the first runs would bias the result.
  for (let i = 0; i < WARMUP_RUNS; i++) timeBurn(n);
  // Take the timed samples and sort them. Why: the median is the middle value of the sorted list.
  const samples = Array.from({ length: RUNS }, () => timeBurn(n)).sort((a, b) => a - b);
  // Return the middle sample. Why: this is the median for an odd number of runs.
  return samples[Math.floor(RUNS / 2)];
}

// Start with a probe near the expected size. Why: a probe is cheap, and the time scales with iterations, so one step gets close.
let n = 10_000;
// Scale the count toward the target a few times. Why: the cost is roughly linear in iterations, so each step moves closer to the target.
for (let step = 0; step < 4; step++) {
  // Measure the current count. Why: the next count is computed from this measurement.
  const ms = medianMs(n);
  // Compute the count that should take the target time. Why: the cost is linear in iterations, so the ratio gives the new count.
  const next = Math.min(MAX_CPU_WORK_ITERATIONS, Math.max(1, Math.round((n * targetMs) / ms)));
  // Stop when the change is under 2 percent. Why: further steps would not change the integer result in a useful way.
  const converged = Math.abs(next - n) / n < 0.02;
  // Use the new count. Why: it is the best estimate so far.
  n = next;
  // Leave the loop once it has converged. Why: more measurements would take time without changing the answer.
  if (converged) break;
}

// Measure the final count once more. Why: the report should show the time for the exact value printed.
const finalMs = medianMs(n);
// Read the host CPU list. Why: the model name and core count go into the report.
const hostCpus = cpus();

// Print the host so the result can be matched to a machine. Why: the value is only valid on the machine that measured it.
console.log(`Host CPU: ${hostCpus[0]?.model ?? 'unknown'} (${hostCpus.length} logical cores)`);
// Print the Node version. Why: the PBKDF2 speed depends on the Node and OpenSSL build.
console.log(`Node ${process.version}`);
// Print the requested target. Why: the user should see what the value was chosen for.
console.log(`Target: ${targetMs} ms per request`);
// Print the measured time for the chosen value. Why: this shows how close the value comes to the target.
console.log(`Measured: ${finalMs.toFixed(2)} ms for ${n} iterations (median of ${RUNS} runs)`);
// Print a blank line to separate the notes from the result. Why: the ready line is easier to copy when it stands alone.
console.log('');
// Warn that the Docker VM can run at a different speed. Why: the value measured on the host may not match the containers, so the load test must be checked in Grafana.
console.log('Note: the Docker VM CPU can be slower or faster than this host. Re-check CPU use in Grafana during a load test before you trust this value.');
// Print the ready line for the environment. Why: this is the value to copy into the compose or env file.
console.log(`CPU_WORK_ITERATIONS=${n}`);
