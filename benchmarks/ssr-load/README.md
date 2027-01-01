# SSR load benchmark

Finds the maximum number of requests per second that one TanStack Start server
process can answer over HTTP. It builds a small app for production, starts it
as a Node server and loads it with
[autocannon](https://github.com/mcollina/autocannon).

It only runs locally, never in CI. Shared CI machines are too noisy for a
throughput limit. Use another tool for these questions:

- CPU cost of a request, checked in CI: [`ssr`](../ssr/README.md)
- Where the server spends its time: `e2e/react-start/flamegraph-bench`, which
  records a flame graph under load. Its profiler slows the server down, so it
  can't show the maximum.

## Run it

Use the Node version from `.nvmrc`, close other programs and plug in laptops.

```sh
pnpm benchmark:ssr-load --smoke   # check that it works, no measurements
pnpm benchmark:ssr-load           # build this checkout and measure it
```

A default run takes about 8 minutes per server, plus the build. It holds the
[machine reservation](../README.md#coordinating-local-work) throughout, and
stops if other work keeps the CPUs busy. `--help` lists the options.

## Compare servers

Save a build of each version, then measure them in one run:

```sh
pnpm benchmark:ssr-load build before
# change the code or check out another commit
pnpm benchmark:ssr-load build after
pnpm benchmark:ssr-load before after
```

Every server is compared with the first one. To see how much two identical
servers differ on your machine, list one build twice under different names:
`a=<path> b=<path>`.

To compare with another framework, pass `name=path`. The path is a Nitro output
directory or a JavaScript file that starts a server on `PORT`:

```sh
pnpm benchmark:ssr-load current other=/path/to/server.mjs
```

That server must render `/records/<slug>` on every request, with
`data-record="<slug>"`, a new UUID in `data-serial`, 12 plain `<li>` elements
and `</html>`. Give it the same page and similar features, or the comparison
says little.

## How it measures

Each round starts a fresh process for every server, in rotating order. The
server is warmed up, then loaded at 1, 8, 32, 64, 128 and 256 connections. Each
connection sends its next request as soon as the last response has arrived.

The run fails unless every response has status 200 and is a complete, newly
rendered page for the requested record. A cached or broken page can't count as a
fast one.

## Read the result

- **Max req/s** is the median over the rounds of each round's fastest
  connection count.
- **vs …** is the average change of that maximum, with a 95% interval. If the
  interval includes 0%, the run found no clear difference.
- **Server busy** and **Client busy** show how much of the time each main thread
  was working. At the maximum, the server should be near 100% and the client
  clearly below.
- **CPU ms/req** covers all threads of the server process, but no child
  processes.

Heed the warnings below the tables. If the client was saturated, the result is
the client's limit and the server may be faster.

The full data is in `artifacts/benchmarks/ssr-load-<time>.json`.

## Limits

- Client and server share one machine and the loopback interface. The numbers
  don't predict production capacity and only compare within one run.
- Latencies are measured at full load, where requests queue. They don't show how
  fast the server is under normal traffic.
- There is one small React page with one server function. Nothing suspends and
  responses aren't compressed.
