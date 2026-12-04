# Performance Results

Last updated: 2026-12-03

This document records how the public menu endpoint was optimized with a compound index, a smaller response payload, and a Redis cache, and what each change measurably did. Every number below comes from raw `bench.js`, autocannon, `mongosh`, or `/metrics` output. Tables report the **median of 3 runs** unless a row says otherwise.

The main results are from 2026-12-03, with the API in **production mode** in Docker, the way it ships. Earlier runs from 2026-11-22 (development mode, older code, and a remote Atlas database) are kept further down, clearly labeled. The two sets should not be mixed.

## Summary

1. **The index fixed the real problem.** For the benchmark query, MongoDB went from examining 100,000 documents (a full collection scan plus an in-memory sort) to examining 21 (an index scan, no sort). Throughput went from about 99 to about 1,203 req/s (about 12x), and median latency from 190 ms to 15 ms.
2. **The Redis cache roughly doubled throughput on top of the index.** About 1,203 to about 2,714 req/s (about 2.3x), with median latency from 15 ms to 6 ms. The measured hit ratio during a cold run was 98.9% to 99.0%.
3. **Cache stampede, measured.** Each cold run had about 420 misses instead of the 21 you would expect for 21 distinct keys: 20 concurrent connections x 21 keys = 420. Every connection that asks for a key before it is cached goes to MongoDB.
4. **Production mode is slower than the earlier development-mode runs, and the cause is not yet known.** The fast paths (index, cache) are about 30% to 50% slower than on 2026-11-22, while the no-index path is about the same. Per-request JSON logging was tested and accounts for at most about 6%.
5. **On a remote Atlas free-tier database (2026-11-22), the database was the bottleneck** at about 110 req/s, and the cache gave about 50x. The size of a cache's benefit depends on how slow the path underneath it is.

## Test setup (2026-12-03)

**Data:** 100,000 synthetic menu items generated with `@faker-js/faker` (`scripts/seed.js`), in a database named `coffee_perf`. The seed script refuses to run on a database whose name does not contain `perf`. Roughly 12,857 items match `category: "Hot"` and `available: true`. The real menu has a few dozen items.

**Endpoint under test:** `GET /api/menu/browse?category=<c>&page=<p>&limit=20`, which runs a query with filter `{ available: true, category }`, sort `{ price: 1 }`, and `limit + 1` for pagination.

**Load:** `scripts/bench.js` (autocannon): 20 connections, 15 seconds, cycling through 21 URLs (7 categories x pages 1 to 3, limit 20), so the cache is not flattered by a single key.

**Environment:** API, MongoDB 7, Redis 7, Prometheus, and Grafana in Docker Compose on one Windows laptop (Intel Core i7-11800H, 8 cores / 16 threads, 16 GB RAM). Docker Desktop reported 16 CPUs and about 7.6 GiB of memory. The load generator ran on the same machine. Plugged in, Windows power mode "Best Performance". Code at commit `dca2e60`.

**Method:**

- API in production mode (`NODE_ENV=production`, forced by the compose file). Request logging on (one JSON line per request), as shipped.
- The rate limiter cannot be turned off in production mode, so its limit was raised for the runs (`RATE_LIMIT_MAX=1000000`). Confirmed with the `X-RateLimit-Limit` header.
- One warm-up run before each scenario, discarded. Then 3 measured runs, 5 seconds apart. `errors` and `non2xx` were 0 on every run.
- **Cache off:** a separate API container started with `CACHE_ENABLED=false`. Confirmed with `X-Cache: BYPASS`.
- **No index:** the compound index was dropped after the API had started (Mongoose only creates missing indexes at startup), then re-created afterwards.
- **Cache cold:** `redis-cli flushall` before each run. **Cache warm:** no flush. Cache entries expire after 60 seconds, so "warm" is a steady state in which a few keys expire and are refilled during a run.
- **Hit ratio:** the difference in the app's own `menu_cache_requests_total` counter (from `/metrics`) before and after each cold run.
- A test MongoDB container (used by the unit tests, otherwise idle) was running for the first runs and stopped from the second set of cold runs onward. A repeat of the cold runs after stopping it landed within about 3% (median 2,626 vs 2,704 req/s), inside normal run-to-run variation.

## What was changed

**1. Compound index**

```js
menuItemSchema.index({ available: 1, category: 1, price: 1 });
```

Equality-filtered fields come first (`available`, `category`), then the sort field (`price`), so MongoDB can jump to the matching range and read documents already in price order.

**2. Response trimming:** `.select('-__v -createdAt -updatedAt')` on the browse query, so list responses omit fields the UI does not use.

**3. Redis cache-aside with a version key**

- Keys look like `menu:v<N>:browse:<category>:<page>:<limit>`. (A `q` search segment existed until 2026-11-30; it was removed because it used `$text` without a text index and returned 500. The benchmarks never sent `q`.)
- Any admin create, update, or delete runs `INCR menu:version`, which makes every older key unreachable at once. Entries also expire on their own after 60 seconds, which bounds staleness if an invalidation is ever missed.
- Every Redis call is wrapped in try/catch, so if Redis is down or `CACHE_ENABLED=false`, the endpoint falls back to MongoDB and returns `X-Cache: BYPASS`.
- Hits return the stored JSON string without parsing it again. The `X-Cache` header (`HIT` / `MISS` / `BYPASS`) makes behavior visible.

## Results (2026-12-03, production mode)

### Query plan (`explain("executionStats")`, `coffee_perf`, 100k items)

|                     | No index               | With compound index                         |
| ------------------- | ---------------------- | ------------------------------------------- |
| Winning plan        | `SORT` over `COLLSCAN` | `LIMIT` over `FETCH` over `IXSCAN`, no sort |
| Documents examined  | 100,000                | 21                                          |
| Index keys examined | 0                      | 21                                          |
| Documents returned  | 21                     | 21                                          |
| Execution time      | 125 ms                 | 1 ms                                        |

The index bounds were `available: [true, true]`, `category: ["Hot", "Hot"]`, `price: [MinKey, MaxKey]`: MongoDB jumps to the matching range and reads it already sorted by price. Single explain timings vary from run to run; the documents examined are the reliable comparison.

### `bench.js` (21-URL mix), median of 3

| Scenario                  | Req/sec | p50    | p99    |
| ------------------------- | ------- | ------ | ------ |
| No index, cache off       | 99.3    | 190 ms | 310 ms |
| Compound index, cache off | 1,202.7 | 15 ms  | 29 ms  |
| Index + Redis, cold       | 2,704.4 | 6 ms   | 17 ms  |
| Index + Redis, warm       | 2,714.5 | 6 ms   | 15 ms  |

### Raw runs

| Scenario            | Run 1                    | Run 2                   | Run 3                   |
| ------------------- | ------------------------ | ----------------------- | ----------------------- |
| No index, cache off | 104.94, p50 181, p99 302 | 99.27, p50 190, p99 324 | 98.74, p50 192, p99 310 |
| Index, cache off    | 1202.67, p50 15, p99 29  | 1176.54, p50 16, p99 29 | 1224.14, p50 15, p99 27 |
| Index + Redis, cold | 2589.74, p50 6, p99 19   | 2706, p50 6, p99 16     | 2704.4, p50 6, p99 17   |
| Index + Redis, warm | 2607.4, p50 6, p99 17    | 2714.47, p50 6, p99 15  | 2777.54, p50 6, p99 13  |

Cold runs repeated after stopping the idle test MongoDB container: 2590.81 (p50 6, p99 19), 2626.27 (p50 6, p99 17), 2633.27 (p50 6, p99 15).

### Cache hit ratio and stampede (cold runs)

| Cold run | Requests | MISS | HIT    | Hit ratio |
| -------- | -------- | ---- | ------ | --------- |
| 1        | 38,855   | 411  | 38,444 | 98.94%    |
| 2        | 40,597   | 420  | 40,177 | 98.97%    |
| 3        | 40,582   | 420  | 40,162 | 98.97%    |

The repeat set had 413, 416, and 396 misses (98.94% to 99.00%). With 21 distinct keys, a cache without stampede would miss about 21 times per run. The measured ceiling of 420 is 20 connections x 21 keys.

### Experiment: is per-request logging the cause of the slowdown?

The only change was `LOG_LEVEL=warn`, which drops the per-request `info` log line (confirmed: no request lines in `docker logs`).

| Scenario                  | Normal logging        | `LOG_LEVEL=warn`      | Change    |
| ------------------------- | --------------------- | --------------------- | --------- |
| Index, cache off (median) | 1,202.7 req/s, p50 15 | 1,281.1 req/s, p50 15 | about +6% |
| Index + Redis, warm       | 2,714.5 req/s, p50 6  | 2,628.2 req/s, p50 6  | about -3% |

Raw: index with `LOG_LEVEL=warn` 1264.14 / 1286.94 / 1281.14 req/s; warm cache with `LOG_LEVEL=warn` 2762.6 / 2628.07 / 2628.2 req/s. Logging costs a few percent at most. It does not explain the gap to the earlier runs.

## Earlier runs, 2026-11-22 (development mode, older code)

These runs were measured before the production-mode setup existed. Known differences from the 2026-12-03 runs: the API ran in development mode, request logging was off, the Prometheus metrics middleware did not exist yet (added 2026-11-24), and the rate limiter was skipped. Single-URL runs locally were 5 seconds; Atlas single-URL runs were 15 seconds. Compare rows only within one environment and one date.

The setup table from that time: Environment A used a MongoDB Atlas free-tier cluster (remote) with Redis in local Docker and the API on the dev machine; Environment B used MongoDB 7.0 in Docker with the API and Redis in Docker Compose on the same machine.

### Query plan (`explain("executionStats")`, local MongoDB, same 100k dataset)

|                     | No index               | With compound index                                |
| ------------------- | ---------------------- | -------------------------------------------------- |
| Winning plan        | `SORT` over `COLLSCAN` | `LIMIT` over `FETCH` over `IXSCAN` (no sort stage) |
| Documents examined  | 100,000                | 21                                                 |
| Index keys examined | 0                      | 21                                                 |
| Documents returned  | 21                     | 21                                                 |
| Execution time      | 53 ms                  | 4 ms                                               |

Without the index, MongoDB scanned all 100,000 documents, found 12,857 matches, sorted them in memory, and kept the first 21.

### Environment A: Atlas

Single URL (`category=Hot&limit=20`), 15 s, median of 3:

| Scenario         | Req/sec | p50     | p99     |
| ---------------- | ------- | ------- | ------- |
| No index         | 19.3    | 1000 ms | 1798 ms |
| + Compound index | 109.3   | 59 ms   | 808 ms  |
| + `.select()`    | 110.3   | 61 ms   | 819 ms  |

`bench.js` (21-URL mix), **one run each**:

| Scenario             | Req/sec | p50   | p99    |
| -------------------- | ------- | ----- | ------ |
| Cache off (index on) | 102.9   | 60 ms | 876 ms |
| Cache on, cold       | 3,988   | 3 ms  | 8 ms   |
| Cache on, warm       | 5,203   | 3 ms  | 6 ms   |

Notes: the "docs examined" figure for the Atlas no-index case was not captured separately. The 100,000 figure above comes from the local explain on an identical dataset. Bytes per second dropped from about 879 kB/s to about 680 kB/s with `.select()` (about 23% smaller responses) at the same request count.

### Environment B: local MongoDB in Docker

Single URL, **5 s**, median of 3:

| Scenario         | Req/sec | p50    | p99    |
| ---------------- | ------- | ------ | ------ |
| No index         | 84.8    | 219 ms | 385 ms |
| + Compound index | 1,780   | 10 ms  | 19 ms  |

`bench.js` (21-URL mix), 15 s, median of 3:

| Scenario         | Req/sec | p50    | p99    |
| ---------------- | ------- | ------ | ------ |
| No index         | 96.6    | 195 ms | 340 ms |
| + Compound index | 1,767   | 10 ms  | 20 ms  |
| + Redis, cold    | 5,070   | 3 ms   | 9 ms   |
| + Redis, warm    | 5,177   | 3 ms   | 8 ms   |

### Side by side (`bench.js` mix)

|                                         | Atlas       | Local Docker |
| --------------------------------------- | ----------- | ------------ |
| Index, no cache: req/sec                | about 103   | about 1,767  |
| Index, no cache: p99                    | 876 ms      | 20 ms        |
| Cache warm: req/sec                     | about 5,203 | about 5,177  |
| Cache warm: p99                         | 6 ms        | 8 ms         |
| Cache gain over index-only (throughput) | about 50x   | about 2.9x   |

### Raw `bench.js` runs, local MongoDB

| Scenario     | Run 1                          | Run 2                   | Run 3                  |
| ------------ | ------------------------------ | ----------------------- | ---------------------- |
| No index     | 100.14 req/s, p50 189, p99 321 | 96.6, p50 195, p99 340  | 93, p50 203, p99 344   |
| + Index      | 1774.94, p50 10, p99 20        | 1716.47, p50 11, p99 22 | 1766.8, p50 10, p99 19 |
| + Redis cold | 4973.27, p50 3, p99 10         | 5069.54, p50 3, p99 9   | 5169, p50 3, p99 9     |
| + Redis warm | 5177.27, p50 3, p99 8          | 5082.47, p50 3, p99 9   | 5305.74, p50 3, p99 7  |

## Analysis

- **Index.** The explain output and the load tests agree: examining 21 documents instead of 100,000, with no in-memory sort, gives about 12x the throughput and about 13x lower median latency. Index order matters: equality fields first, then the sort field.
- **Cache.** A hit skips MongoDB entirely, so the cache roughly doubled throughput even on a fast local database. Cold and warm runs are almost the same because "cold" only lasts for the first few hundred requests of a 15-second run.
- **Stampede.** The misses per cold run (about 420) match 20 connections x 21 keys almost exactly. On a slow database, those duplicate queries would all land at the same moment.
- **Why production mode is slower than the 2026-11-22 runs (open).** The no-index path is about the same in both (99 vs 97 req/s), while the index and cache paths dropped by about 30% to 50%. That pattern suggests a fixed cost per request outside the database: it barely matters at 100 req/s and matters a lot at 2,700. This is an inference from the numbers, not a measured result. Logging was tested and ruled out as the main cause. Not yet tested: the metrics middleware, the active rate limiter, development vs production mode on its own, and changes to the machine or Docker since 2026-11-22. A direct test would run the 2026-11-22 commit under today's conditions.
- **Atlas (2026-11-22).** Index-only, `.select()`, and cache-off runs all sat at about 103 to 110 req/s with a p99 near 800 to 900 ms, and no application-side change moved them. The same code against local MongoDB was far faster. The cluster is on the Atlas free tier, which is documented as limited to 100 operations per second ([Atlas free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)), which matches the pattern, but network latency is also part of the gap and was not isolated.
- **`.select()` (2026-11-22).** It shrank payloads by about 23% but did not change throughput on Atlas, because the database throttle was the limit.

## Limitations

- **One machine.** The load generator, API, MongoDB, and Redis share one laptop CPU, inside Docker Desktop's VM. Absolute numbers are not production capacity. Run-to-run variation was about 3% to 6%.
- **Synthetic data, few keys.** 100k generated items and only 21 distinct URLs, so the hit ratio is a best case. Real traffic with more variety would hit less often.
- **Single runs for the Atlas `bench.js` rows** (2026-11-22).
- **No write load.** Cache invalidation under concurrent admin edits was not load tested.
- **The production-mode slowdown is not explained yet** (see Analysis).

## Trade-offs

- **Staleness:** a missed invalidation can serve outdated data for up to 60 seconds. The version-key scheme invalidates on every admin write, and the TTL is the backstop.
- **Cache stampede:** if many requests arrive for the same cold key at once, each one queries MongoDB. Measured on 2026-12-03: about 420 misses per cold run instead of 21 (see Results). Not mitigated yet. A lock or request coalescing would fix it.
- **Extra infrastructure and failure mode:** Redis is another service to run and monitor. The app degrades to direct database reads (`BYPASS`) if Redis is unavailable.
- **Index cost:** the compound index uses extra storage and slightly slows writes. For a menu that is read far more often than it is edited, that is a good trade.
- **Mongo text search was not benchmarked.** A text index only matches whole stemmed words, not substrings, and a collection can have only one.

## What has and has not been verified

Verified: the query plans with and without the index; all `bench.js` scenarios above with zero errors; a measured hit ratio from the app's own counters; the stampede miss count; that request logging costs at most a few percent; Redis connectivity, `MISS` then `HIT` on repeated requests, cache invalidation after an admin edit, and the Redis-down fallback (`X-Cache: BYPASS`).

Not verified: the cause of the production-mode slowdown, cache behavior under concurrent writes, and behavior with many distinct keys.

## Reproducing (Git Bash, repo root, stack running)

```bash
# Point the API at the perf database and raise the rate limit (production mode cannot skip it)
MONGO_DB=coffee_perf RATE_LIMIT_MAX=1000000 docker compose up -d --force-recreate --no-deps coffee-api

# 21-URL mix (use node.exe in Git Bash when piping output)
node.exe backend/src/scripts/bench.js

# Cache cold: flush before each run; hit ratio from the app's counters before and after
docker compose exec -T redis redis-cli flushall
curl -s localhost:5000/metrics | grep '^menu_cache_requests_total'

# Cache off: a one-off API container (stop the normal one first)
docker compose stop coffee-api
MONGO_DB=coffee_perf RATE_LIMIT_MAX=1000000 docker compose run -d --rm --no-deps --service-ports -e CACHE_ENABLED=false --name coffee-api-nocache coffee-api

# Query plan (credentials are read inside the Mongo container)
docker compose exec -T mongo sh -c 'mongosh --quiet -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin coffee_perf --eval "db.menuitems.find({ available: true, category: \"Hot\" }).sort({ price: 1 }).limit(21).explain(\"executionStats\").executionStats"'

# Back to normal afterwards
docker compose up -d --force-recreate --no-deps coffee-api
```

Seeding the perf database requires the dev dependencies, so run `scripts/seed.js` from the host with a `MONGO_URI` that points at `coffee_perf`.

## Next steps

- Find the cause of the production-mode slowdown: run the 2026-11-22 commit under today's conditions, then test the metrics middleware and the rate limiter one at a time.
- Mitigate the cache stampede (a short lock or request coalescing) and re-measure the misses per cold run.
- Add a benchmark with several hundred distinct URLs, and a mixed read/write test.
