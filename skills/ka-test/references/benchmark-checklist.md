# Benchmark checklist — before you trust a number

Apply before reporting a speedup, regression, throughput, latency, or eval score, and before acting on one. A number without a limiter and a baseline is a guess with decimals.

## Seven questions

1. **What limits it?** Name the bottleneck (CPU, I/O, network, lock, allocation, provider rate limit). If doubling the work does not roughly double the cost, the measurement is not measuring the work.
2. **Is the comparison fair?** Same release mode, same cache state, same data size, same machine, warm-up discarded.
3. **Does a physical or algorithmic limit make the claim impossible?** Amdahl, bandwidth, single-threaded section, quadratic complexity. A 100x claim on a 2% share of runtime is noise.
4. **Did it get faster by doing less?** Early return, skipped validation, dropped work, narrower input. Verify the output is identical, not just faster.
5. **Does it repeat?** Alternate A, B, A, B at least five times (interleaved, not all A then all B). Report median and spread, not the best run.
6. **How much of the user path does it cover?** A 30% faster query on 2% of an end-to-end request is a 0.6% win.
7. **Did the work actually run?** Promise not awaited, generator not consumed, cache hit hiding the call path, mock replacing the measured function.

## Reporting

Give the command, the environment, the sample count, median and spread, the limiter, and the end-to-end share. Mark anything you did not measure as `inferred` or `guess`.

## Related

- "Red is not enough": a failing exit code does not prove the test failed for the intended reason. Quote the assertion line, not just the color. See `tdd-loop.md`.
- Two fixes on the same premise failing the same gate: stop fixing, write the premise down, test it directly.
