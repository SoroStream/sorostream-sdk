# Changelog acuted

All notable changes to this project will be documented in this file.

The format is based on Keep a Changelog and uses the contributor guidance in CONTRIBUTING.md.

## [Unreleased]

### Added
- Add `RateLimiter.cancelPending(reason?)` and `RateLimiterCancelledError`, which reject tasks still queued in a `RateLimiter` instead of leaving their promises unsettled (#947)
- Add streaming deserialization entry point `deserializeStreamRecords(payload)`, a generator that walks a top-level stream-history JSON array and yields records incrementally without buffering the parsed payload, for callers that only need the first N records; the existing whole-payload helpers are unchanged (#708)
- Add token-type-conditional template parameters via `ConditionalParam`/`resolveConditionalParam` and the new `templates.minAmountStream`, resolving decimals-aware parameters at instantiation time so one template can produce different values for different token types (#710)

### Fixed
- Fix `ScValCache`, `cachedScVal` and `cachedBool` returning the same mutable `xdr.ScVal` instance to every caller, so an in-place mutation by one caller corrupted the shared cache; each call now returns an independent instance built from the cached serialized XDR (#985)
- Fix `serializeStream`/`deserializeStream` and `deserializeStreamFromJSON` silently dropping a stream's optional `tag` and `namespace` fields across a round-trip (#987)
- Document why the `@sorostream/sdk/batch` entry point re-exports `ConnectionPool` (backward compatibility only; new code should import it from `core`) (#984)
- Fix `toStroopsForToken` truncating to the token's native precision instead of rounding excess fractional digits up (#717)
- Fix `nativeToStream` referencing an undefined `stream` variable in dead code left over from a merge, which made every stream read throw `ReferenceError` (#611)
- Fix `createStream` validating the token contract (an RPC round-trip) before cheap offline checks like `durationSeconds`, so malformed input unnecessarily waited on a network call before failing (#542)
- Fix `createStream`'s token-contract validation running before the recipient/sender account-existence checks, so a failed account lookup during that validation could surface as a raw, unwrapped error instead of `AccountNotFoundError` (#542)
- Fix the default `fetch` adapter (`getDefaultFetchAdapter`, `SoroStreamClient`'s fallback) binding to the global `fetch` reference at construction time instead of looking it up per call, so a `fetch` polyfill or test stub installed afterward was silently ignored (#216)
- Fix `Cache`'s monotonic-clock selection being resolved once at module load instead of per call, so an environment change to `performance.now`/`process.hrtime` availability after that point had no effect (#203)
- Fix the Lobstr wallet adapter's `signTransaction` throwing a generic "failed to sign" error when no provider is configured at all, instead of the same "provider is not available" error `getPublicKey` already throws for that case (#431)
- Fix the `no-magic-flow-rate` ESLint rule checking for a `flowRate` property name on `updateFlowRate()` calls when the SDK's actual parameter is named `newFlowRate`, and missing negative numeric literals (`-500`), which parse as a `UnaryExpression` rather than a `Literal` (#633)
- Fix the `require-claimable-before-withdraw` ESLint rule's auto-fixer not re-indenting the statement following its inserted `getClaimable` call (#634)
- Fix `WriteRateLimiter`'s burst-allowance change bypassing queue-capacity backpressure entirely for any call using a bucket that hasn't been used yet, defeating the `queueSize` cap (#542)
- Fix `SoroStreamObservable.withBackpressure` ignoring asynchronous consumers, allowing bounded drop strategies to control slow-subscriber queues (#711)
- Fix `BatchBuilder` not validating the combined operation count against the Soroban per-transaction operation limit before submission; an oversized batch now throws typed `BatchOperationLimitExceededError` ahead of any network call instead of failing with an opaque submission error (#700)
- Fix the FeeBump wrapper not checking the original transaction's time bounds before wrapping, so bumping an already-expired transaction failed opaquely at submission; lapsed bounds now throw typed `FeeBumpExpiredError` with the renewal path (`renewTimeBounds`, or the wrapper's `renew` option) documented for rebuild-and-resign (#705)

## [1.0.0] - 2026-09-28

### Added
- Add migration guide for upgrading from v0.0.x / v0.1.0 to v1.0.0 (`docs/MIGRATION_V1.md`) (#649)
- Add CDN browser bundle (`dist/sorostream.global.js`) in IIFE format exposing the `SoroStream` global variable for script tag and unpkg / jsDelivr usage (#651)
- Add `build:browser` npm script that produces the minified IIFE bundle via `tsup` (#651)

### Changed
- Update `build` script to include IIFE browser bundle generation alongside existing ESM and CJS outputs (#651)
- Include `docs/MIGRATION_V1.md` and `SECURITY.md` in the published npm package `files` list (#649) (#650)

### Security
- Add `SECURITY.md` with comprehensive best practices for secret key management, wallet adapter security, TLS enforcement, rate limiting, nonce / idempotency keys, input validation, and vulnerability disclosure policy (#650)

### Added
- Add changelog entry format guide for contributors (#153)
- **#445** Add `getMultipleStreamBalances(streamIds)` to `SoroStreamClient` for fetching current accrued claimable balances for many streams in a single batched RPC call (one `get_claimable` operation per stream ID in one `simulateTransaction`). Results share the existing claimable TTL cache and in-flight request pool with `getClaimable`; duplicate IDs are de-duplicated and missing streams resolve to `0n`. When the RPC server rejects the batched simulation (e.g. it only accepts a single `invokeHostFunction` operation per transaction) the method gracefully falls back to per-stream `getClaimable` calls. Also implemented on `MockSoroStreamClient` and both `SoroStreamSandbox` variants, and exported as the new `StreamBalance` type.
- **#224** Add `benchmarks/` directory with a vitest bench suite measuring P50/P95/P99 latency for `getStream`, `getClaimable`, `createStream`, `withdraw`, `batchWithdraw`, and `getStreamsBySender` over 100 iterations per operation. Includes a JSON report generator (`benchmarks/report.ts`) with 20 % regression detection against a stored baseline, and a weekly scheduled CI workflow (`.github/workflows/benchmarks.yml`).
- **#231** Add `nonce` field to `CreateStreamParams` for caller-supplied idempotency keys. The SDK now calls `get_version` on the contract during `createStream` and emits a `console.warn` if the nonce is provided but the contract does not support it. Pass `strict: true` in `WriteOptions` to throw a `NonceNotSupportedError` instead. The `supportsNonce()` method is exposed for pre-flight capability checks.
- **#206** Add `"sideEffects": false` to `package.json` and two new sub-path entry points: `@sorostream/sdk/core` (client + utilities, no wallet adapters) and `@sorostream/sdk/batch` (bulk/batch types and helpers). `@sorostream/sdk/wallet` is added as an alias for the existing `@sorostream/sdk/wallets` entry. A `check:bundle-size` script enforces a gzipped size ceiling per entry point in CI, and `core.mjs` is verified (via an esbuild-based test) to exclude `wallet.ts` and the Freighter/Ledger dependencies entirely.
- **#207** Publish external `.map` files alongside every `dist/` output (`npm run build` now passes `--sourcemap`) so error trackers (Sentry, LogRocket, etc.) can resolve minified stack traces back to the original TypeScript source. Added `npm run build:dev` for inline source maps during local development, and `npm run analyze:sourcemaps` (using `source-map-explorer`) to verify map validity in CI.
- **#211** Add `encodeStreamId(id: bigint): string` and `decodeStreamId(encoded: string): bigint` for round-trip-safe, URL-safe base58 encoding of u64 stream IDs, with tests covering the full range including `2^64 - 1`. Existing `bigintReplacer`/`bigintReviver` JSON helpers already restore `bigint` losslessly for values above `Number.MAX_SAFE_INTEGER`.
- **#212** Add a framework-agnostic `IEventBus` interface (`emit`/`on` returning an `Unsubscribe` function) and a default `InMemoryEventBus` implementation. Pass `eventBus` in the client config to receive `stream.created`, `stream.withdrawn`, `stream.cancelled`, and `rpc.error` lifecycle events through your own event system (Redux, Zustand, a custom `EventEmitter`, etc.) instead of polling.
- **#464** Add opt-in client-side rate limiting for write operations. Configure `writeRateLimit: { maxPerSecond, burst?, shared? }` on `SoroStreamClientOptions` to throttle how many write calls (`createStream`, `withdraw`, `cancelStream`, `createStreams`, etc.) can be submitted per second from a single `SoroStreamClient` instance, guarding against accidental RPC flooding from runaway loops or retry storms. Excess calls are queued and delayed rather than rejected. Disabled by default.
- **#461** Add a `Security` GitHub Actions workflow (`.github/workflows/security.yml`) that runs `npm audit --audit-level=high --omit=dev` on every PR and push to `main`, blocking merges that introduce a high or critical severity vulnerability into a production dependency.
- Add a CI smoke-test step (`npm run test:cjs`) that verifies `require("@sorostream/sdk")` resolves correctly in a plain Node.js CommonJS script, guarding the existing dual ESM/CJS build output against regressions (#198)
- Add JSON Schema generation for SDK config and stream parameter types (#267). Non-TypeScript tooling can now validate `SoroStreamClientConfig`, `CreateStreamParams`, and `StreamFilter` payloads against machine-readable JSON Schema files published at `@sorostream/sdk/schemas/*` (usable directly with `ajv` or any Draft-07 validator). Schemas are generated from the TypeScript source via `npm run generate-schemas` / the `sorostream-generate-schemas` CLI, and a `check:schemas` script (wired into CI) fails the build if the committed schemas drift out of sync with the types.
- Add `encodeMemo`, `encodeMemoHash`, and `decodeMemo` helpers for correctly encoding and decoding Soroban transaction memos (#217). `encodeMemo` validates text memos against the 28-byte limit and throws `SoroStreamMemoError` when exceeded; `encodeMemoHash` pads short inputs and truncates long inputs (with a warning) to the required 32 bytes; `decodeMemo` reads any memo type off a transaction record and returns `null` for no-memo transactions.
- feat(#515): Add MultiNetworkClient that wraps multiple SoroStreamClient instances and fans read operations across all configured networks. Exports MultiNetworkClient, MultiNetworkConfigError, and MultiNetworkNotFoundError from the main entry point.

### Fixed
- Fix the WalletConnect v2 adapter attempting to sign with an expired or deleted session: it now tracks the session's expiry and `session_delete`/`session_expire` events, reports `isConnected() === false` for stale sessions, re-runs `signClient.connect()` on the next sign to prompt the user to reconnect, and throws the new `WalletConnectSessionExpiredError` when the relay rejects a stale topic (#453)
- Fix `SoroStreamClient` keeping the Node.js event loop alive after being dereferenced without calling `destroy()`: all internally-owned `setInterval`/`setTimeout` handles (event polling, connection-pool idle sweep, fee-bump monitors, offline-queue health checks, `watchClaimable`/`watchTotalClaimable` polling) are now `unref()`'d, and a `FinalizationRegistry` stops them if the instance is garbage-collected without an explicit `destroy()` call (#412)
- Fix `StreamMonitor` emitting repeated low-balance alerts within the configured debounce window (#712)
- Fix `createStream` silently accepting a `startTime` earlier than the current ledger timestamp: it now throws a new `StartTimeInPastError` with a `console.warn` explaining the mismatch, instead of submitting a transaction the contract will reject (#411)
- Fix the wallet adapter not detecting a Freighter lock/unlock mid-session: wallet adapters can now expose an optional `onConnectionChange(callback)` method, which `createFreighterAdapter` implements via `WatchWalletChanges` address tracking, and `getPublicKey`/`signTransaction` now re-run the Freighter connection handshake automatically after a lock/unlock cycle instead of failing with a stale wallet-not-connected error (#410)
- Fix `toStroops` truncating (instead of rounding) amounts with more than `decimals` fractional digits, which caused small but consistent precision loss; it now rounds half-up (#409)
- **#229** `batchWithdraw` no longer throws on the first failure. It now returns `BatchWithdrawPartialResult` — `{ successes: string[], failures: { id: string, error: Error }[] }` — so callers can safely retry only the failed stream IDs without double-withdrawing the successful ones. **Breaking change:** the return type changed from `BatchWithdrawResult[]` to `BatchWithdrawPartialResult`. Update call sites that caught thrown errors to inspect `result.failures` instead.
- **#230** `getStreamsBySender` and `getStreamsByRecipient` now cache results using a `${network}:${address}` key, preventing stale testnet data from being served after a `setNetwork("mainnet")` call. The sender/recipient caches are flushed alongside the stream cache in `setNetwork`. A mid-flight guard (matching the one on `getStream`) prevents a network switch that occurs between RPC dispatch and cache write from poisoning the new network's slot.
- Fix syntax errors in `errors.ts` and `SoroStreamClient.ts` left over from a prior merge (an unterminated class body ahead of a JSDoc block in each file) that made the package fail to type-check and, in `SoroStreamClient.ts`, fail to parse at all.
- Fix `getClaimable`: the TTL cache and in-flight request map were declared and read but never populated, and the RPC result was referenced before being assigned, so every call threw `ReferenceError: result is not defined`. The cache/dedup path now behaves as documented.
- Fix `FederationPlugin` serving stale account IDs after a fresh federation lookup detects an address rotation (#706)
- Deduplicate `types.ts` (fully duplicated top-level declarations) and `utils.ts` (tripled top-level declarations) left over from prior merges. These caused `tsc --noEmit` to fail and made 20 of 24 test files fail to even load under esbuild (`"X" has already been declared`).

### Changed
- `NonceNotSupportedError` is now exported from `@sorostream/sdk` for use in typed `catch` blocks.
- `BatchWithdrawPartialResult` is now exported from `@sorostream/sdk`.

### Security
- **#463** `SoroStreamClient` now rejects non-TLS (`http://`) RPC endpoint URLs at construction, `setNetwork`, and `updateConfig` time, throwing a new `InsecureRpcUrlError` instead of silently routing transaction data over an unencrypted connection. Loopback hosts (`localhost`, `127.0.0.1`, `::1`) remain allowed for local Soroban quickstart development.
