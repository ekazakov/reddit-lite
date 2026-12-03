# 0001. CPU-bound Node load simulation

Status: Accepted

Date: 2026-12-03

## Context

We want to know how the system scales when the Node app is the bottleneck. The test adds app replicas from 1 to 4 and measures the result. A replica is one more copy of the app container. For Node to be the bottleneck, each request must use CPU in the app. Otherwise the database or the event loop limits the result first.

## Decision

Each request runs one synchronous PBKDF2 hash (`crypto.pbkdf2Sync`, SHA-256). The hash runs once per request in `loadtest/cpu/server-cpu.ts`. This file is a separate entry point that wraps the unchanged app. `CPU_WORK_ITERATIONS` sets the size of the hash. The default is `0`, which turns the work off. `pnpm loadtest:calibrate` finds a value that gives about 20 ms of CPU per request.

The layout pins each replica to one core. The replicas `app1` to `app4` use cores 2 to 5. The database uses cores 0 and 1. The load balancer `lb` uses core 6, with round robin and keepalive 64 to the upstream. The tools use cores 7 to 13. Each replica keeps `DB_POOL_MAX=10`.

Each core will serve about 50 requests per second, because one request takes about 20 ms of CPU. So four replicas will reach about 200 requests per second.

The calibration passes when one replica at the saturation step shows these results. The `app1` CPU is near 100% of its core. The `db` CPU is below 30% of its two cores. The p95 latency rises with the queue, and requests per second level off near 50. If the `db` CPU is above 30%, `CPU_WORK_ITERATIONS` must go up.

## Consequences

- The results show how Node scales under CPU-bound load. They do not show how real pages spend CPU.
- The load simulation code lives in `loadtest/`. The production code in `src/` does not change.
- Each replica adds up to 10 database connections. Four replicas use up to 40 of the 100 connections that Postgres allows.
- The layout needs a Docker VM with 14 CPUs.
- The calibration must run again when the hardware or the Node version changes.

## Rejected options

- Sleep or delay: does not use CPU. The event loop serves other requests, so Node is never the bottleneck.
- Busy wait loop: uses CPU, but it is less realistic than a hash.
- Async PBKDF2: runs on the libuv thread pool (Node's background threads). One instance would use several cores, which breaks the rule of one instance per core.
- Put the CPU burn in `src/` behind a flag: load simulation code must not live in production code.
