import {
  SoroStreamClient,
  toStroops,
  formatUSDC,
  assertStellarAddress,
  type RpcTransportAdapter,
} from '@sorostream/sdk';
import { createKeypairAdapter } from './wallet.js';
import * as readline from 'node:readline';
import { printOutput, type OutputFormat } from './output.js';

export interface GlobalOptions {
  network: 'mainnet' | 'testnet' | 'futurenet';
  contractId: string;
  rpc: string[];
  secret: string;
  transport?: any;
  /** Output format for command results (default: json). */
  output?: OutputFormat;
}

const REQUIRED_TRANSPORT_METHODS = [
  'getAccount',
  'getHealth',
  'getLatestLedger',
  'getTransaction',
  'simulateTransaction',
  'prepareTransaction',
  'sendTransaction',
  'getEvents',
] as const;

/**
 * Validates that a user-supplied `transport` option implements the required
 * `RpcTransportAdapter` surface, so a malformed object fails early with a
 * clear message instead of deep inside the client's first RPC call.
 */
export function assertValidTransport(
  transport: unknown,
): asserts transport is RpcTransportAdapter {
  if (transport === null || typeof transport !== 'object') {
    throw new Error(
      `Invalid transport option: expected an object implementing RpcTransportAdapter, got ${
        transport === null ? 'null' : typeof transport
      }`,
    );
  }

  const missing = REQUIRED_TRANSPORT_METHODS.filter(
    (method) => typeof (transport as Record<string, unknown>)[method] !== 'function',
  );

  if (missing.length > 0) {
    throw new Error(
      `Invalid transport option: missing required RpcTransportAdapter method(s): ${missing.join(', ')}`,
    );
  }
}

/**
 * Client construction for CLI commands (#1155).
 *
 * Each CLI command handler (`cmdList`, `cmdCreate`, `cmdStreamCreate`,
 * `cmdGet`, `cmdWithdraw`, `cmdCancel`, `cmdTopUp`, `cmdClaimable`, …)
 * constructs a **fresh** `SoroStreamClient` via `createClient()` /
 * `createClientWithAdapter()` for every invocation. There is **no** single
 * long-lived client instance shared across sequential command calls within one
 * process.
 *
 * This is intentional: the `sorostream` CLI is normally one-shot-per-process
 * (the binary is spawned, runs one subcommand, and exits), so a per-command
 * client is simple, stateless, and avoids stale connections or cached RPC
 * state leaking between commands. It also means embedders that call the
 * exported `cmd*` functions programmatically (e.g. from a test harness or a
 * custom wrapper CLI) get an isolated client per call and should not rely on
 * any client being reused between calls. If an embedder wants a shared client,
 * they should construct one `SoroStreamClient` themselves and call the SDK
 * methods directly rather than going through these command handlers.
 */
function createClientWithAdapter(options: GlobalOptions): {
  client: SoroStreamClient;
  adapter: ReturnType<typeof createKeypairAdapter>;
} {
  if (options.transport !== undefined) {
    assertValidTransport(options.transport);
  }
  const adapter = createKeypairAdapter(options.secret);
  const client = new SoroStreamClient({
    network: options.network,
    contractId: options.contractId,
    walletAdapter: adapter,
    rpcUrl: options.rpc.length > 0 ? options.rpc[0] : undefined,
    transport: options.transport,
  });
  return { client, adapter };
}

function createClient(options: GlobalOptions): SoroStreamClient {
  return createClientWithAdapter(options).client;
}

export interface StreamCreateOptions extends GlobalOptions {
  recipient?: string;
  token?: string;
  amount?: string;
  duration?: number;
  autoRenew?: boolean;
  /** When true, all params must come from flags (CI use); no interactive prompts. */
  json?: boolean;
}

/**
 * Resolved, validated stream-creation parameters ready for the SDK.
 */
interface ResolvedCreateParams {
  recipient: string;
  token: string;
  amount: string;
  duration: number;
  autoRenew: boolean;
}

/**
 * Prompts the user for the fields required to create a stream, using
 * Node's built-in `readline` so no extra dependency is needed.
 *
 * When `opts.json` is true, every field must already be supplied via flags —
 * missing values throw an error instead of prompting, so the command is
 * safe to run non-interactively in CI.
 */
export async function resolveCreateParams(
  opts: StreamCreateOptions,
): Promise<ResolvedCreateParams> {
  const recipient = opts.recipient ?? (opts.json ? undefined : await prompt('Recipient address: '));
  const token = opts.token ?? (opts.json ? undefined : await prompt('Token contract address: '));
  const amount = opts.amount ?? (opts.json ? undefined : await prompt('Amount in USDC: '));
  const durationStr =
    opts.duration !== undefined
      ? String(opts.duration)
      : opts.json
        ? undefined
        : await prompt('Duration in seconds: ');
  const autoRenew = opts.autoRenew ?? false;

  if (!recipient || !token || !amount || durationStr === undefined) {
    throw new Error(
      'stream create: --json requires --recipient, --token, --amount, and --duration',
    );
  }

  const duration = Number(durationStr);
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error(
      `stream create: invalid duration "${durationStr}" (must be a positive number of seconds)`,
    );
  }

  return { recipient, token, amount, duration, autoRenew };
}

function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise<string>((resolve, reject) => {
    rl.question(question, (answer: string) => {
      rl.close();
      resolve(answer.trim());
    });
    rl.on('error', reject);
  });
}

export async function cmdStreamCreate(opts: StreamCreateOptions): Promise<void> {
  const client = createClient(opts);

  const params = await resolveCreateParams(opts);

  const result = await client.createStream({
    recipient: assertStellarAddress(params.recipient),
    token: assertStellarAddress(params.token),
    amount: toStroops(params.amount),
    durationSeconds: params.duration,
    autoRenew: params.autoRenew,
  });

  // createStream can return a dry-run description when dryRun is opted into;
  // the CLI never opts in, so narrow to the { streamId, txHash } shape.
  if (!result || !('streamId' in result) || typeof result.streamId !== 'string') {
    throw new Error('stream create: unexpected createStream result shape');
  }

  // Surface the new stream ID and transaction hash prominently.
  printOutput({ streamId: result.streamId, txHash: result.txHash }, opts.output);
}

export async function cmdCreate(
  opts: GlobalOptions & {
    recipient: string;
    token: string;
    amount: string;
    duration: number;
    autoRenew: boolean;
  },
): Promise<void> {
  const client = createClient(opts);

  const result = await client.createStream({
    recipient: assertStellarAddress(opts.recipient),
    token: assertStellarAddress(opts.token),
    amount: toStroops(opts.amount),
    durationSeconds: opts.duration,
    autoRenew: opts.autoRenew,
  });

  printOutput(result, opts.output);
}

export async function cmdGet(opts: GlobalOptions, streamId: string): Promise<void> {
  const client = createClient(opts);
  const stream = await client.getStream(streamId);
  printOutput(stream, opts.output);
}

export async function cmdWithdraw(opts: GlobalOptions, streamId: string): Promise<void> {
  const client = createClient(opts);
  const result = await client.withdraw({ streamId });
  printOutput(result, opts.output);
}

export async function cmdCancel(opts: GlobalOptions, streamId: string): Promise<void> {
  const client = createClient(opts);
  const result = await client.cancelStream({ streamId });
  printOutput(result, opts.output);
}

export async function cmdTopUp(
  opts: GlobalOptions & { amount: string },
  streamId: string,
): Promise<void> {
  const client = createClient(opts);
  const result = await client.topUp({
    streamId,
    amount: toStroops(opts.amount),
  });
  printOutput({ ...result, newEndTime: toIsoString(result.newEndTime) }, opts.output);
}

/**
 * Normalizes a timestamp to an ISO-8601 string. The SDK's `topUp()` documents
 * `newEndTime` as a `Date`, but a value that has been serialized (e.g. by a
 * custom transport or a JSON round-trip) arrives as a string; both must print
 * the same way instead of crashing on a missing `toISOString()`.
 */
function toIsoString(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid newEndTime returned by topUp: ${String(value)}`);
  }
  return date.toISOString();
}

export async function cmdClaimable(opts: GlobalOptions, streamId: string): Promise<void> {
  const client = createClient(opts);
  const claimable = await client.getClaimable(streamId);
  printOutput({ claimable: claimable.toString(), usdc: formatUSDC(claimable) }, opts.output);
}

export async function cmdList(
  opts: GlobalOptions & {
    sender?: string;
    recipient?: string;
    status?: 'active' | 'cancelled' | 'completed';
    limit?: number;
    cursor?: string;
  },
): Promise<void> {
  const { client, adapter } = createClientWithAdapter(opts);
  let result: any = [];

  if (opts.sender) {
    result = await client.getStreamsBySender(
      opts.sender,
      { limit: opts.limit, cursor: opts.cursor },
      { activeOnly: opts.status === 'active' },
    );
  } else if (opts.recipient) {
    result = await client.getStreamsByRecipient(
      opts.recipient,
      { limit: opts.limit, cursor: opts.cursor },
      { activeOnly: opts.status === 'active' },
    );
  } else {
    const publicKey = await adapter.getPublicKey();
    result = await client.getStreamsBySender(
      publicKey,
      { limit: opts.limit, cursor: opts.cursor },
      { activeOnly: opts.status === 'active' },
    );
  }

  printOutput(result, opts.output);
}
