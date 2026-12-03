import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { cpuBurn, parseCpuWorkIterations } from '../loadtest/cpu/cpu-burn.ts';

// Build a small app with the burn middleware and a handler on several paths. No database is used.
function buildApp(iterations: number, work?: (n: number) => void): Hono {
  const app = new Hono();
  app.use('*', cpuBurn(iterations, work));
  app.get('/', (c) => c.text('ok'));
  app.get('/healthz', (c) => c.text('ok'));
  app.get('/health', (c) => c.text('ok'));
  app.get('/metrics', (c) => c.text('ok'));
  return app;
}

test('zero iterations adds no work and passes the request through', async () => {
  let calls = 0;
  const app = buildApp(0, () => {
    calls++;
  });
  const res = await app.request('/');
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'ok');
  assert.equal(calls, 0);
});

test('N iterations burn once per request and take measurable time', async () => {
  let calls = 0;
  const counting = buildApp(100_000, () => {
    calls++;
  });
  await counting.request('/');
  assert.equal(calls, 1);

  const real = buildApp(100_000);
  const start = performance.now();
  const res = await real.request('/');
  const elapsed = performance.now() - start;
  assert.equal(res.status, 200);
  assert.ok(elapsed >= 5, `expected at least 5 ms of burn, got ${elapsed.toFixed(2)} ms`);
});

test('probe paths are not burned', async () => {
  let calls = 0;
  const app = buildApp(1000, () => {
    calls++;
  });
  for (const path of ['/health', '/healthz', '/metrics']) {
    const res = await app.request(path);
    assert.equal(res.status, 200, `status for ${path}`);
  }
  assert.equal(calls, 0);

  await app.request('/');
  assert.equal(calls, 1);
});

test('parseCpuWorkIterations accepts unset, empty and non-negative integers', () => {
  assert.equal(parseCpuWorkIterations(undefined), 0);
  assert.equal(parseCpuWorkIterations(''), 0);
  assert.equal(parseCpuWorkIterations('0'), 0);
  assert.equal(parseCpuWorkIterations('250'), 250);
});

test('parseCpuWorkIterations rejects invalid values with a clear error', () => {
  for (const raw of ['-1', '1.5', 'abc', '1e3', ' 10', '0x10', '2147483648']) {
    assert.throws(() => parseCpuWorkIterations(raw), /CPU_WORK_ITERATIONS/, `value "${raw}"`);
  }
});
