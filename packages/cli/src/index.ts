#!/usr/bin/env node
import { Command, Option } from 'commander';
import type { GlobalOptions } from './commands.js';
import {
  SoroStreamError,
  cmdGet,
  cmdList,
  cmdWithdraw,
  cmdCancel,
  cmdTopUp,
  cmdClaimable,
  cmdStreamCreate,
} from '@sorostream/sdk';
import { cmdAnalyze } from './analyze.js';
import { OUTPUT_FORMATS } from './output.js';

const program = new Command();

program
  .name('sorostream')
  .description('CLI tool for the SoroStream payment streaming protocol on Stellar Soroban')
  .version('0.1.0')
  .requiredOption('-c, --contract-id <address>', 'StreamContract address')
  .option('-n, --network <network>', 'Stellar network (mainnet/testnet/futurenet)', 'testnet')
  .option('-r, --rpc <urls...>', 'RPC URL(s) — specify multiple for failover')
  .addOption(
    new Option('-o, --output <format>', 'Output format for results')
      .choices([...OUTPUT_FORMATS])
      .default('json'),
  )
  .addOption(
    new Option(
      '-s, --secret <key>',
      'Stellar secret key — PREFER the SOROSTREAM_SECRET env var instead; ' +
        'passing a secret as a CLI argument exposes it in shell history and ' +
        'to other local users via /proc/<pid>/cmdline',
    ).default(process.env.SOROSTREAM_SECRET, 'SOROSTREAM_SECRET env var'),
  );

// --- stream create ---------------------------------------------------------
program
  .command('stream create')
  .description('Create a new payment stream')
  .option('--recipient <address>', 'Recipient Stellar address')
  .option('--token <address>', 'Token contract address (e.g. USDC)')
  .option('--amount <usdc>', 'Amount in USDC (e.g. 100.50)')
  .option('--duration <seconds>', 'Duration in seconds', parseInt)
  .option('--auto-renew', 'Enable auto-renewal', false)
  .option('--json', 'Read all params from flags non-interactively (for CI use)', false)
  .action(async (opts) => {
    const global = program.opts<GlobalOptions>();
    await cmdStreamCreate({ ...global, ...opts });
  });

// --- list ------------------------------------------------------------------
program
  .command('list')
  .description('List payment streams filtered by sender, recipient, or status')
  .option('--sender <address>', 'Filter by sender address')
  .option('--recipient <address>', 'Filter by recipient address')
  .option('--status <status>', 'Filter by status (active, cancelled, completed)')
  .option('--limit <number>', 'Maximum number of streams to return', parseInt)
  .option('--cursor <string>', 'Cursor for pagination')
  .action(async (opts) => {
    const global = program.opts<GlobalOptions>();
    await cmdList({ ...global, ...opts });
  });

// --- get -------------------------------------------------------------------
program
  .command('get')
  .description('Get stream details')
  .argument('<streamId>', 'Stream ID')
  .action(async (streamId) => {
    const opts = program.opts<GlobalOptions>();
    await cmdGet(opts, streamId);
  });

// --- withdraw --------------------------------------------------------------
program
  .command('withdraw')
  .description('Withdraw all claimable tokens from a stream')
  .argument('<streamId>', 'Stream ID')
  .action(async (streamId) => {
    const opts = program.opts<GlobalOptions>();
    await cmdWithdraw(opts, streamId);
  });

// --- cancel ----------------------------------------------------------------
program
  .command('cancel')
  .description('Cancel an active stream')
  .argument('<streamId>', 'Stream ID')
  .action(async (streamId) => {
    const opts = program.opts<GlobalOptions>();
    await cmdCancel(opts, streamId);
  });

// --- top-up ----------------------------------------------------------------
program
  .command('top-up')
  .description('Top up a stream with additional tokens')
  .argument('<streamId>', 'Stream ID')
  .requiredOption('--amount <usdc>', 'Amount in USDC to add')
  .action(async (streamId, opts) => {
    const global = program.opts<GlobalOptions>();
    await cmdTopUp({ ...global, ...opts }, streamId);
  });

// --- claimable -------------------------------------------------------------
program
  .command('claimable')
  .description('Get the claimable amount for a stream')
  .argument('<streamId>', 'Stream ID')
  .action(async (streamId) => {
    const opts = program.opts<GlobalOptions>();
    await cmdClaimable(opts, streamId);
  });

// --- analyze ---------------------------------------------------------------
program
  .command('analyze')
  .description('Analyze bundle size and tree-shaking coverage for an entrypoint')
  .argument('<entrypoint>', 'Path to the entrypoint file to analyze')
  .option('--html', 'Generate an interactive treemap HTML file', false)
  .option('--output-dir <dir>', 'Directory for output files (default: entrypoint directory)')
  .action(async (entrypoint, opts) => {
    await cmdAnalyze({
      entrypoint,
      html: opts.html as boolean,
      outputDir: opts.outputDir as string | undefined,
    });
  });

// Warn when the secret key was passed as a CLI argument rather than read
// from the SOROSTREAM_SECRET environment variable.  CLI arguments are
// visible in shell history (e.g. ~/.bash_history) and to any local user
// via /proc/<pid>/cmdline, making them a poor transport for secrets.
program.hook('preAction', () => {
  const opts = program.opts<{ secret?: string }>();
  if (opts.secret && opts.secret !== process.env.SOROSTREAM_SECRET) {
    process.stderr.write(
      '[sorostream] WARNING: --secret was supplied on the command line.\n' +
        '  This exposes your Stellar secret key in shell history and to\n' +
        '  other local users via /proc/<pid>/cmdline.\n' +
        '  Use the SOROSTREAM_SECRET environment variable instead:\n' +
        '    export SOROSTREAM_SECRET=S...\n',
    );
  }
  if (!opts.secret) {
    process.stderr.write(
      '[sorostream] ERROR: a Stellar secret key is required.\n' +
        '  Set the SOROSTREAM_SECRET environment variable or pass --secret.\n',
    );
    process.exit(1);
  }
});

// ── Top-level error handler (#1156) ─────────────────────────────────────────
// Command actions may reject; route every error through handleCliError so a
// well-typed SDK error prints just its message while an unexpected error adds
// a stack trace and a "file a bug" hint. Both paths exit nonzero.
// Exported for testability without triggering process exit.
export function handleCliError(err: unknown): never {
  if (err instanceof SoroStreamError) {
    process.stderr.write(`[sorostream] ERROR: ${err.message}\n`);
  } else {
    const message = err instanceof Error ? err.message : String(err);
    process.stderr.write(
      `[sorostream] ERROR: unexpected internal error: ${message}\n` +
        '  Please file a bug report with the stack trace above.\n',
    );
    if (err instanceof Error) {
      process.stderr.write(err.stack ?? '');
      process.stderr.write('\n');
    }
  }
  process.exit(1);
}

// Run the CLI; async command actions may reject, so use parseAsync and route
// any rejection through handleCliError.
;(async () => {
  try {
    await program.parseAsync();
  } catch (err) {
    handleCliError(err);
  }
})();
