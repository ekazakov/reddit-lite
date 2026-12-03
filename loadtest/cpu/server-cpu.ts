// Import the Node HTTP server helper from the same package that src/server.ts uses. Why: the load test server must start the same way as the production server.
import { serve } from '@hono/node-server';
// Import Hono to build a root app around the existing app. Why: the burn middleware must run before every route of the existing app.
import { Hono } from 'hono';
// Import the HTML helper for the not-found page. Why: the same markup as src/app.ts must be rendered.
import { html } from 'hono/html';
// Import the existing app. Why: the load test must exercise the real routes, static files and middleware.
// The path goes up two levels to reach the repo root from loadtest/cpu/. Why: this folder is two levels below the root.
import { app } from '../../src/app.ts';
// Import the config for the port and the logged settings. Why: the same settings must be used as in src/server.ts.
import { config } from '../../src/config.ts';
// Import the database client so shutdown can close it. Why: an open pool would keep the process alive after SIGTERM.
import { sql } from '../../src/db.ts';
// Import the page layout used by the not-found page. Why: the 404 must look the same as in the real app.
import { layout } from '../../src/views/layout.ts';
// Import the request environment type. Why: the not-found handler reads the logged-in user from it.
import type { Env } from '../../src/types.ts';
// Import the burn middleware and its env parser. Why: these are the CPU load for this server.
import { cpuBurn, parseCpuWorkIterations } from './cpu-burn.ts';

// Read CPU_WORK_ITERATIONS now, before the server starts. Why: a bad value must stop the process at startup with a clear error.
const cpuWorkIterations = parseCpuWorkIterations(process.env.CPU_WORK_ITERATIONS);

// Create a new root app. Why: the burn must run before the existing app's middleware, and a root app is the simplest way to put it first.
const root = new Hono<Env>();
// Register the burn as the first middleware on every path. Why: the burn must run before static files, csrf and the user lookup, so the cost applies to each request.
root.use('*', cpuBurn(cpuWorkIterations));
// Mount the existing app at the root path. Why: this copies every route and middleware of the app, including its error handler.
root.route('/', app);
// Render the same not-found page as src/app.ts. Why: route() copies routes but not the app's notFound handler, so without this unknown paths would get a plain-text 404.
root.notFound((c) => c.html(layout('Not found', c.get('user') ?? null, html`<h1>Not found</h1>`), 404));

// Start the HTTP server on the configured port. Why: the same port as src/server.ts, so the compose and nginx setup does not change.
const server = serve({ fetch: root.fetch, port: config.port }, (info) => {
  // Log the same startup lines as src/server.ts. Why: the same log output is expected by the tooling.
  console.log('server started');
  console.log(`listening on :${info.port}`);
  console.log('database connection pool size', config.dbPoolMax);
  console.log('maxDepth', config.maxDepth);
  console.log('pageSize', config.pageSize);
  // Log the burn setting. Why: a load test report needs to show which CPU load was used.
  console.log(`CPU_WORK_ITERATIONS=${cpuWorkIterations}`);
});

// Stop the server and close the database pool. Why: a clean stop lets the container exit without a kill.
async function shutdown(): Promise<void> {
  // Stop accepting new connections. Why: no new request should start during shutdown.
  server.close();
  // Close the database pool, waiting up to 5 seconds for queries to finish. Why: the same wait as src/server.ts.
  await sql.end({ timeout: 5 });
  // Exit with success. Why: a normal stop is not an error.
  process.exit(0);
}
// Run shutdown on SIGTERM. Why: Docker sends SIGTERM when it stops the container.
process.on('SIGTERM', shutdown);
// Run shutdown on SIGINT. Why: Ctrl+C in a terminal should stop the server the same way.
process.on('SIGINT', shutdown);
