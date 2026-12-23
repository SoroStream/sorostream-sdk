export { VERSION, SDK_VERSION } from './version.js';
export { SoroStreamClient, createClient } from './SoroStreamClient.js';
export { loadSorostreamConfig, mergeSorostreamConfig } from './sorostream-config.js';
export type { SorostreamConfig } from './sorostream-config.js';
export type {
  SoroStreamClientOptions,
  SimulateOnlyResult,
  SoroStreamConfigUpdate,
  ConfigUpdatedEvent,
  CreateStreamsParams,
  CreateClientOptions,
} from './SoroStreamClient.js';
export type {
  StorageAdapter,
  WebSocketFactory,
  FetchAdapter,
  SoroStreamAdapters,
} from './adapters.js';

export {
  createDefaultRpcTransport,
  createRetryingRpcTransport,
  createPooledRpcTransport,
} from './transport.js';
export type {
  RpcTransportAdapter,
  RpcTransportInitContext,
  RpcTransportGetEventsRequest,
} from './transport.js';
export { WebSocketTransportAdapter } from './wsTransport.js';
export type {
  WebSocketTransportOptions,
  WebSocketTransportReconnectOptions,
} from './wsTransport.js';

export { MockSoroStreamClient, SoroStreamSandbox } from './mock.js';

export { StreamSimulator } from './simulator.js';
export type {
  StreamExpiryCallback,
  SimulatedWithdrawResult,
  SimulatedWithdrawFailureReason,
} from './simulator.js';

export { WebhookForwarder, WebhookEmitter } from './webhook.js';
export type { WebhookEmitterConfig, WebhookEmitterPayload } from './webhook.js';
export {
  toStroops,
  formatUSDC,
  formatToken,
  toFiatDisplay,
  isValidStellarAddress,
  isStellarAddress,
  assertStellarAddress,
  asPositiveFlowRate,
  assertExhaustiveStreamStatus,
  isFederationAddress,
  resolveFederationAddress,
  calculateFlowRate,
  toRatePerSecond,
  fromRatePerSecond,
  rateCalculator,
  toRatePerMonth,
  timeUntilStreamEnd,
  claimableNow,
  safeClaimable,
  safeBigInt,
  safeIdString,
  calculateVestingSchedule,
  watchClaimable,
  watchClaimableWs,
  watchTotalClaimable,
  aggregateStreamsByToken,
  totalValueStreamed,
  aggregateStreamsByStatus,
  averageStreamDuration,
  streamHealthSummary,
  aggregateStreamsByRecipient,
  parseCsvStreamRows,
  detectStreamDrift,
  watchStreamDrift,
  isStreamExpiring,
  isStreamStalled,
  isStreamUnderfunded,
  isExpired,
  streamToJSON,
  jsonStringifyStream,
  jsonStringify,
  serializeStreamToJSON,
  deserializeStreamFromJSON,
  bigintReplacer,
  bigintReviver,
  validateStringLength,
  STRING_FIELD_LIMITS,
  filterStreams,
  sortStreams,
  detectNetworkFromRpcUrl,
  assertSecureRpcUrl,
  parseMemo,
  encodeStreamId,
  decodeStreamId,
  getStreamHealth,
  simulateStream,
  subscribeToActivityFeed,
  projectCost,
  calculateStreamDelta,
  batchGetStreamHealth,
  buildMetadataUri,
  parseMetadataUri,
  withFeeBump,
  deserializeStreamRecords,
} from './utils.js';
export type {
  StreamMetadataFields,
  SimulateStreamParams,
  StreamSimulationResult,
  StreamSimulationSnapshot,
  RateUnit,
} from './utils.js';
export { templates, resolveConditionalParam, conditionalByTokenType } from './templates.js';
export type {
  ConditionalParam,
  ConditionalBranchMap,
  TemplateTokenContext,
  TemplateTokenType,
} from './templates.js';
export { serializeStream, deserializeStream, buildUnsignedXdr } from './serialization.js';
export type { SerializedStream } from './serialization.js';
export { ScValCache, cachedScVal, cachedBool, cachedScValBase64 } from './scValCache.js';
export type { BuildUnsignedXdrParams } from './types.js';
export { getTransactionHistory, getAddressActivity, resolveHorizonUrl } from './horizon.js';
export type {
  StreamTransaction,
  TransactionHistoryPage,
  TransactionHistoryOptions,
  HorizonUrlOverrides,
} from './horizon.js';
export { CircuitBreaker } from './circuitBreaker.js';
export { withRetry, RetryBackoff, isTransientRpcError, computeBackoffDelay } from './retry.js';
export type { RetryOptions, BackoffStrategy } from './retry.js';
export type { CircuitState, CircuitBreakerOptions } from './circuitBreaker.js';
export { WriteRateLimiter } from './writeRateLimiter.js';
export type { WriteRateLimitOptions } from './writeRateLimiter.js';
export { ConnectionPool } from './connectionPool.js';
export type {
  ConnectionPoolOptions,
  ConnectionPriority,
  PoolEvent,
  PoolEventType,
} from './connectionPool.js';
export { InMemoryEventBus } from './eventBus.js';
export type { IEventBus, Unsubscribe } from './eventBus.js';
export { PriorityRequestQueue, createRequestQueue } from './request-queue.js';
export type {
  RequestQueueConfig,
  RequestPriority,
  LaneStats,
  QueueStats,
  RateLimitDelayedPayload,
} from './request-queue.js';
export { RequestDeduplicator, dedupKey } from './requestDeduplicator.js';
export type { RequestDedupStats, RequestDeduplicatorOptions } from './requestDeduplicator.js';
export {
  SoroStreamObservable,
  shareLatest,
  observableSymbol,
  withBackpressure,
} from './observable.js';
export type {
  Observer,
  Subscription as ObservableSubscription,
  Unsubscribable,
  SubscriberSink,
  SubscribeFn,
  Teardown,
  ShareLatestOptions,
  BackpressureStrategy,
  BackpressureDropEvent,
  BackpressureOptions,
} from './observable.js';
export type { StreamRetryPolicy, EventPollerOptions } from './events.js';
export type { BatchingOptions, BatchMetrics, CompressionOptions } from './types.js';
export {
  createContractEncoder,
  encodeAddress,
  encodeI128,
  encodeBytes,
  encodeString,
  decodeAddress,
  decodeI128,
  decodeBytes,
  decodeString,
  requireAddressWithExistenceCheck,
} from './contractEncoders.js';
export type { ContractCallEncoder, AddressExistenceCheckOptions } from './contractEncoders.js';
export { createSimplePriceFeed } from './priceFeed.js';
export type { SimplePriceFeedOptions } from './priceFeed.js';
export { encodeMemo, encodeMemoHash, decodeMemo } from './memo.js';
export {
  SoroStreamError,
  InsufficientAmountError,
  StreamNotFoundError,
  StreamNotActiveError,
  StreamAlreadyLockedError,
  TransactionFailedError,
  InvalidAddressError,
  InvalidI128Error,
  AccountNotFoundError,
  InsufficientBalanceError,
  ZeroDurationError,
  BulkCreatePartialError,
  InsufficientAllowanceError,
  FederationResolutionError,
  SoroStreamValidationError,
  StartTimeInPastError,
  NonceNotSupportedError,
  SoroStreamRetryExhaustedError,
  SoroStreamMemoError,
  SelfStreamError,
  SoroStreamTransportError,
  InsecureRpcUrlError,
  SdkNetworkError,
  XdrValidationError,
  FeeTooHighError,
  MalformedWalletResponseError,
  MetadataTooLargeError,
  BatchOperationLimitExceededError,
  FeeBumpExpiredError,
  RateLimitExceededError,
} from './errors.js';
export type { XdrValidationErrorCode } from './errors.js';
export { assertEnvelopeUnmutated } from './xdrValidation.js';
export { checkPeerDependencies } from './peerDependencies.js';
export {
  isSoroStreamError,
  isNetworkError,
  isContractError,
  isValidationError,
  isAuthError,
  matchError,
} from './error-guards.js';
export type {
  NetworkError,
  ContractError,
  ValidationError,
  AuthError,
  ErrorMatchHandlers,
} from './error-guards.js';
export type { BulkCreateFailedSlot, RetryAttempt } from './errors.js';
export { parseContractEvent } from './contractEvents.js';
export type {
  ContractEventPayload,
  StreamCreatedPayload,
  WithdrawalPayload,
  CancelledStreamPayload,
  StreamCompletedPayload,
  StreamToppedUpPayload,
  StreamPausedPayload,
  StreamResumedPayload,
  StreamTransferredPayload,
  UnknownEventPayload,
} from './contractEvents.js';
export type {
  Stream,
  StreamBalance,
  StreamStatus,
  StellarAddress,
  PositiveFlowRate,
  CreateStreamParams,
  CreateStreamDryRunResult,
  CloneStreamOverrides,
  EventHandler,
  WithdrawParams,
  CancelStreamParams,
  DrainFlowParams,
  DrainFlowResult,
  ProjectCostResult,
  ProjectStreamCost,
  TopUpParams,
  TransferStreamParams,
  PauseStreamParams,
  ResumeStreamParams,
  UpdateFlowRateParams,
  SetOperatorParams,
  OperatorTopUpParams,
  AddDelegateParams,
  RevokeDelegateParams,
  Network,
  WalletAdapter,
  WalletAdapterSignResult,
  FeeEstimate,
  StreamCostBreakdown,
  SimulateStreamResult,
  VestingSchedulePoint,
  VestingScheduleResult,
  WatchClaimableOptions,
  WatchTotalClaimableOptions,
  BulkStreamRow,
  BulkCreateOptions,
  BulkCreateBatchResult,
  BulkCreateResult,
  BatchCancelResult,
  BatchWithdrawResult,
  BatchWithdrawPartialResult,
  BatchProgress,
  TokenAggregate,
  MultisigSigner,
  StreamEvent,
  StreamEventType,
  StreamEventFilter,
  StreamSubscription,
  PaginationParams,
  PaginatedStreams,
  WebhookConfig,
  WebhookDeliveryFailure,
  WriteOptions,
  FormatUSDCOptions,
  StreamDrift,
  ReconcileStreamOptions,
  PasskeyAdapterConfig,
  PriceFeedAdapter,
  FeeBumpOptions,
  ContractVersion,
  CompatibilityResult,
  SplitStreamParams,
  SplitStreamResult,
  StreamTotals,
  StatusBreakdown,
  DurationStats,
  StreamHealthReport,
  RecipientAggregate,
  StreamSnapshot,
  StreamHistoryEntry,
  SnapshotVestingPoint,
  SoroStreamPlugin,
  MiddlewareContext,
  RecipientChangedEvent,
  OnRecipientChangedOptions,
  StreamActivityEntry,
  StreamActivityType,
  GetActivityLogOptions,
  StreamActivityFeedEntry,
  StreamFilterCriteria,
  StreamFilter,
  StreamSortField,
  SortOrder,
  TokenMetadata,
  MemoHash,
  HorizonTransactionRecord,
  ParsedMemo,
  StreamCreatedEventPayload,
  StreamWithdrawnEventPayload,
  StreamCancelledEventPayload,
  RpcErrorEventPayload,
  CacheInvalidatedEventPayload,
  SoroStreamEventMap,
  KmsWalletAdapterConfig,
  HealthCheckResult,
  ExportStreamHistoryOptions,
  OperationExplanation,
  BalanceDelta,
  SoroStreamClientConfig,
  CacheConfigOptions,
  RecipientTrustScore,
  RecipientTrustScoreProvider,
  StreamHealthStatus,
  StreamHealthResult,
  SoroStreamEmitter,
} from './types.js';

export {
  ConnectionPoolExhaustedError,
  RecipientValidationError,
  InvalidTokenContractError,
} from './errors.js';
export {
  SanitizingLogger,
  NoopLogger,
  ConsoleLogger,
  NamespacedLogger,
  createLogger,
  withModule,
} from './logger.js';
export type { Logger, LogLevel, CreateLoggerOptions } from './logger.js';
export { StreamStateMachine, InvalidStateTransitionError } from './state-machine.js';
export type { StreamState, StreamAction } from './state-machine.js';
export {
  createFreighterAdapter,
  connectWallet,
  createMultisigAdapter,
  createClaimDelegateAdapter,
  KmsWalletAdapter,
  createKmsWalletAdapter,
  createKmsAdapter,
  createWalletConnectV2Adapter,
  createXDEFIAdapter,
  AlbedoWalletAdapter,
  createAlbedoWalletAdapter,
  createAlbedoAdapter,
  LobstrWalletAdapter,
  createLobstrWalletAdapter,
  createLobstrAdapter,
  LedgerWalletAdapter,
  createLedgerWalletAdapter,
  createLedgerAdapter,
  createHardwareWalletAdapter,
} from './wallet.js';
export type {
  ClaimDelegateConfig,
  WalletConnectV2AdapterConfig,
  HardwareWalletDevice,
  HardwareWalletAdapterConfig,
} from './wallet.js';
export type {
  AlbedoWalletAdapterConfig,
  LobstrWalletAdapterConfig,
  LedgerWalletAdapterConfig,
  RequestOptions,
} from './types.js';
export { PluginRegistry } from './pluginRegistry.js';
export { getPortfolioStats } from './portfolioAnalytics.js';
export { scheduleFeeBumpMonitor, renewTimeBounds, wrapForFeeBump } from './feeBump.js';
export type { FeeBumpWrapOptions, FeeBumpRenewalOptions } from './feeBump.js';
export { createFeeRetryMiddleware, FeeRetryError } from './feeRetryMiddleware.js';
export type { FeeRetryMiddlewareOptions } from './feeRetryMiddleware.js';
export { createFederationPlugin } from './federationPlugin.js';
export type {
  FederationPluginOptions,
  FederationPlugin,
  FederationCacheEntry,
} from './federationPlugin.js';
export type {
  PaginatedEvents,
  StreamEvent as IndexerStreamEvent,
  StreamEventType as IndexerStreamEventType,
} from './indexer.js';

// ── Issue #515: Multi-network client ────────────────────────────────────────
export {
  MultiNetworkClient,
  MultiNetworkConfigError,
  MultiNetworkNotFoundError,
} from './multiNetwork.js';
export type { NetworkConfig, NetworkedStream, MultiNetworkStreams } from './multiNetwork.js';

// ── Issue #526: Bundle integrity manifest ───────────────────────────────────
export {
  computeSha256,
  generateIntegrityManifest,
  verifyFileIntegrity,
  verifyManifest,
} from './bundleIntegrity.js';
export type {
  IntegrityEntry,
  IntegrityManifest,
  ManifestResourceResolver,
} from './bundleIntegrity.js';

// ── Issue #758: Gas/fee profiler ─────────────────────────────────────────────
export { GasProfiler } from './profiler.js';
export type { SimulationProfile, ProfileReport, ProfilerConfig } from './profiler.js';

// ── Issue #759: General-purpose concurrency limiter ─────────────────────────
// RateLimiter is a lightweight utility for throttling arbitrary async tasks.
// It is distinct from WriteRateLimiter (token-bucket for write operations)
// and PriorityRequestQueue (multi-lane priority queue for RPC calls).
// See docs/rate-limiting.md for the full comparison.
export { RateLimiter, RateLimiterCancelledError } from './rate-limiter.js';

// ── Issue #760: Replay transport for deterministic testing ──────────────────
export { ReplayTransport, ReplayFixtureError, ReplayFixtureParseError } from './replayTransport.js';
export type {
  FixtureEntry,
  FixtureFile,
  RecordTransportOptions,
  RecordingRpcTransport,
  ReplayingRpcTransport,
  ReplayOptions,
} from './replayTransport.js';

// ── Issue #755: Address book ─────────────────────────────────────────────────
export {
  InMemoryAddressBook,
  PersistedAddressBook,
  AddressBookValidationError,
  AddressBookNotFoundError,
} from './addressBook.js';
export type { AddressBook, AddressBookEntry, PersistedAddressBookOptions } from './addressBook.js';
