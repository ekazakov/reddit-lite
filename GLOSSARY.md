# Glossary

Terms that the load tests use. Each term has one meaning.

## Replica

One more copy of the app container. The Node scaling test runs 1 to 4 replicas behind a load balancer.

## CPU burn

Extra CPU work that the load simulation adds to each request. It is one synchronous PBKDF2 hash. Its size comes from `CPU_WORK_ITERATIONS`.

## Load simulation

A test setup that adds CPU burn to the app, so that Node becomes the bottleneck. Its code lives in `loadtest/cpu/`, not in `src/`.

## Calibration

The step that finds the `CPU_WORK_ITERATIONS` value for about 20 ms of CPU per request. It runs with `pnpm loadtest:calibrate`.
