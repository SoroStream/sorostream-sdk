/**
 * In-memory mock of the SoroStream contract for consumer unit tests.
 *
 * Drop-in replacement for {@link SoroStreamClient} that requires no network
 * access. Mirrors the real contract's flow-rate math and status transitions.
 *
 * @example
 * ```ts
 * import { MockSoroStreamClient } from "@sorostream/sdk/mock";
 *
 * const mock = new MockSoroStreamClient();
 * const { streamId } = await mock.createStream({
 *   recipient: "GRECIPIENT...",
 *   token: "GUSDC...",
 *   amount: 1_000_000_000n,
 *   durationSeconds: 3600,
 *   autoRenew: false,
 * });
 * const claimable = await mock.getClaimable(streamId);
 * ```
 */
import type { PaginatedEvents } from './indexer.js';
import type { BatchCancelResult, CancelStreamParams, CloneStreamOverrides, CreateStreamParams, PaginatedStreams, PaginationParams, SetOperatorParams, SplitStreamParams, SplitStreamResult, Stream, StreamBalance, StreamEvent, StreamEventFilter, StreamFilterCriteria, StreamSnapshot, StreamSubscription, SoroStreamPlugin, TopUpParams, TransferStreamParams, PauseStreamParams, ResumeStreamParams, UpdateFlowRateParams, OperatorTopUpParams, WithdrawParams, WriteOptions, GetStreamsOptions, BatchStreamsResult, SimulateStreamResult, StellarAddress } from './types.js';
import { SoroStreamObservable } from './observable.js';
export declare class MockSoroStreamClient {
    private streams;
    private listeners;
    private senderKey;
    constructor(senderKey?: StellarAddress);
    /** Override the mock's current "sender" address (simulates wallet.getPublicKey). */
    setSender(address: StellarAddress): void;
    /** Directly inject a pre-built stream — useful for testing edge cases. */
    seedStream(stream: Stream): void;
    /** Simulate `seconds` of time passing on a stream by shifting its timestamps backward. */
    advanceTime(streamId: string, seconds: number): void;
    private readonly history;
    /**
     * Events recorded for a stream, oldest first: the same order the
     * indexer-backed client returns them in (ascending ledger) (#1077).
     */
    getStreamHistory(streamId: string): Promise<Omit<PaginatedEvents, 'events'> & {
        events: StreamEvent[];
    }>;
    private emit;
    createStream(params: CreateStreamParams, _signal?: AbortSignal, options?: WriteOptions): Promise<{
        streamId: string;
        txHash: string;
    }>;
    simulateStream(params: CreateStreamParams): Promise<SimulateStreamResult>;
    lockUntil(streamId: string, timestamp: Date): Promise<{
        txHash: string;
    }>;
    withdraw(params: WithdrawParams, _signal?: AbortSignal, options?: WriteOptions): Promise<{
        txHash: string;
        amount: string;
    }>;
    cancelStream(params: CancelStreamParams, _signal?: AbortSignal, options?: WriteOptions): Promise<{
        txHash: string;
    }>;
    topUp(params: TopUpParams, _signal?: AbortSignal, options?: WriteOptions): Promise<{
        txHash: string;
        newEndTime: Date;
    }>;
    /**
     * Tops up a stream to extend its duration, given a positional `streamId` and
     * `amount`.
     *
     * Convenience wrapper around {@link topUp} so the mock mirrors the
     * `SoroStreamClient.topUpStream` API.
     *
     * @param streamId - ID of the stream to top up.
     * @param amount - Additional amount to deposit in stroops (must be > 0).
     * @returns `{ txHash, newEndTime }` — confirming transaction hash and updated end time.
     */
    topUpStream(streamId: string, amount: bigint): Promise<{
        txHash: string;
        newEndTime: Date;
    }>;
    /**
     * Mock implementation of batch cancellation.
     *
     * Behavior is all-or-nothing and differs from a per-item result model:
     * streams are processed in order, and the first missing or non-Active stream
     * throws immediately. Streams processed before that point stay cancelled,
     * and the remaining IDs are not processed. On success, a single result is
     * returned whose `streamIds` contains every ID in the batch.
     *
     * Callers that need per-stream success/failure should cancel streams
     * individually instead of relying on this mock.
     */
    batchCancel(streamIds: string[], _batchSize?: number): Promise<BatchCancelResult[]>;
    updateFlowRate(params: UpdateFlowRateParams): Promise<{
        txHash: string;
    }>;
    private operators;
    private delegates;
    addDelegate(delegate: string): Promise<{
        txHash: string;
    }>;
    getDelegates(delegator?: StellarAddress): Promise<string[]>;
    revokeDelegate(delegate: string): Promise<{
        txHash: string;
    }>;
    private streamDelegates;
    grantDelegate(streamId: string, delegate: string): Promise<{
        txHash: string;
    }>;
    revokeDelegateFromStream(streamId: string, delegate: string): Promise<{
        txHash: string;
    }>;
    getStreamDelegates(streamId: string): Promise<string[]>;
    setOperator(params: SetOperatorParams): Promise<{
        txHash: string;
    }>;
    operatorCancelStream(params: {
        streamId: string;
    }): Promise<{
        txHash: string;
    }>;
    operatorTopUp(params: OperatorTopUpParams): Promise<{
        txHash: string;
    }>;
    splitStream(params: SplitStreamParams): Promise<SplitStreamResult>;
    transferStream(params: TransferStreamParams): Promise<{
        txHash: string;
    }>;
    pause(params: PauseStreamParams): Promise<{
        txHash: string;
    }>;
    resume(params: ResumeStreamParams): Promise<{
        txHash: string;
    }>;
    getStream(streamId: string): Promise<Stream>;
    /**
     * Batch equivalent of {@link MockSoroStreamClient.getStream} (issue #427).
     *
     * Mirrors the real client: duplicate IDs are collapsed, the result follows the
     * requested order, and unknown IDs are omitted (or throw with `strict: true`).
     */
    getStreams(ids: string[], options?: GetStreamsOptions): Promise<Stream[]>;
    /** Batch read with metadata, mirroring `SoroStreamClient.getStreamsBatch` (issue #427). */
    getStreamsBatch(ids: string[], options?: GetStreamsOptions): Promise<BatchStreamsResult>;
    /**
     * RxJS-compatible observable of a stream's state (issue #423).
     *
     * Emits immediately on subscribe and then on every mock mutation that touches
     * the stream, so consumer tests can exercise reactive code paths without a
     * polling delay.
     */
    observeStream(streamId: string): SoroStreamObservable<Stream>;
    getClaimable(streamId: string): Promise<bigint>;
    /**
     * Returns current accrued claimable balances for multiple stream IDs.
     *
     * Mirrors {@link SoroStreamClient.getMultipleStreamBalances}: duplicate IDs
     * are de-duplicated while preserving first-seen order, and unknown streams
     * resolve to `0n`. No RPC calls are made — values are computed from the
     * in-memory stream state.
     *
     * @param streamIds - The stream IDs to look up.
     * @returns One `StreamBalance` entry per unique input ID, in first-seen order.
     */
    getMultipleStreamBalances(streamIds: string[]): Promise<StreamBalance[]>;
    getStreamsBySender(sender: string, pagination?: PaginationParams, filter?: StreamFilterCriteria): Promise<Stream[] | PaginatedStreams>;
    getStreamsByRecipient(recipient: string, pagination?: PaginationParams, filter?: StreamFilterCriteria): Promise<Stream[] | PaginatedStreams>;
    getStreamsByTag(tag: string, pagination?: PaginationParams, filter?: StreamFilterCriteria): Promise<Stream[] | PaginatedStreams>;
    private _paginate;
    cloneStream(streamId: string, overrides?: CloneStreamOverrides): Promise<{
        streamId: string;
        txHash: string;
    }>;
    subscribeEvents(filter: StreamEventFilter, callback: (event: StreamEvent) => void): StreamSubscription;
    /**
     * Mock implementation of stream snapshot export.
     *
     * `vestingProjection` and `history` are always empty placeholders in the mock.
     * They are not populated even though the mock tracks withdrawals and emits
     * lifecycle events. A real client may fill these fields, so consumer tests
     * should not assert on their contents against the mock.
     */
    exportStream(streamId: string, cliffSeconds?: number): Promise<StreamSnapshot>;
    importStream(snapshot: StreamSnapshot): Stream;
    use(_plugin: SoroStreamPlugin): this;
    onRecipientChanged(streamId: string, callback: (event: {
        streamId: string;
        oldRecipient: string;
        newRecipient: string;
        timestamp: number;
    }) => void, options?: {
        intervalMs?: number;
    }): () => void;
    getConnectionStats(): {
        maxConnections: number;
        active: number;
        idle: number;
        reused: number;
    };
    diagnostics(): import('./types.js').DiagnosticsResult;
}
export type SandboxUnexpectedCallPolicy = 'error' | 'allow' | 'warn';
export interface SandboxCallLog {
    method: string;
    args: unknown[];
    timestamp: number;
}
/**
 * Offline, in-memory testing environment and mock client (issue #348).
 * Serves as a drop-in replacement for {@link SoroStreamClient} in unit tests
 * without hitting Soroban RPC endpoints.
 */
export declare class SoroStreamSandbox extends MockSoroStreamClient {
    private callLog;
    private scenarios;
    private unexpectedCallPolicy;
    constructor(senderKey?: StellarAddress);
    /** Configures the unexpected call handling policy. */
    setUnexpectedCallPolicy(policy: SandboxUnexpectedCallPolicy): void;
    /** Configures a custom mock handler or scenario for an SDK operation. */
    configureScenario(method: string, handler: (...args: any[]) => any): void;
    /** Clears all registered custom scenarios. */
    clearScenarios(): void;
    /** Returns all recorded calls made to this sandbox instance. */
    getCalls(method?: string): SandboxCallLog[];
    /** Clears the recorded call log history. */
    clearCallHistory(): void;
    /** Asserts that a method was called at least `times` count (default 1). */
    assertCalled(method: string, times?: number): void;
    /** Asserts that a method was called with arguments matching the predicate. */
    assertCalledWith(method: string, matcher: (args: unknown[]) => boolean): void;
    private recordAndExecute;
    private isDefaultOperation;
    createStream(params: CreateStreamParams, signal?: AbortSignal, options?: WriteOptions): Promise<any>;
    withdraw(params: WithdrawParams, signal?: AbortSignal, options?: WriteOptions): Promise<any>;
    cancelStream(params: CancelStreamParams, signal?: AbortSignal, options?: WriteOptions): Promise<any>;
    topUp(params: TopUpParams, signal?: AbortSignal, options?: WriteOptions): Promise<any>;
    getStream(streamId: string): Promise<Stream>;
    getStreams(ids: string[], options?: GetStreamsOptions): Promise<Stream[]>;
    getClaimable(streamId: string): Promise<bigint>;
    getMultipleStreamBalances(streamIds: string[]): Promise<StreamBalance[]>;
    getStreamsBySender(sender: string, pagination?: PaginationParams, filter?: StreamFilterCriteria): Promise<Stream[] | PaginatedStreams>;
    getStreamsByRecipient(recipient: string, pagination?: PaginationParams, filter?: StreamFilterCriteria): Promise<Stream[] | PaginatedStreams>;
    lockUntil(streamId: string, timestamp: Date): Promise<{
        txHash: string;
    }>;
    simulateStream(params: CreateStreamParams): Promise<SimulateStreamResult>;
}
//# sourceMappingURL=mock.d.ts.map