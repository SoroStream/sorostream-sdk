/**
 * Issue #887: guard against re-export drift between wallet.ts and the
 * browser-only `wallets.ts` entry point.
 */
import { describe, it, expect } from 'vitest';
import * as wallets from '../src/wallets.js';
import * as root from '../src/index.js';

const EXPECTED_EXPORTS = [
  'createFreighterAdapter',
  'connectWallet',
  'createMultisigAdapter',
  'createClaimDelegateAdapter',
  'KmsWalletAdapter',
  'createKmsWalletAdapter',
  'createKmsAdapter',
  'createWalletConnectV2Adapter',
  'createXDEFIAdapter',
  'AlbedoWalletAdapter',
  'createAlbedoWalletAdapter',
  'createAlbedoAdapter',
  'LobstrWalletAdapter',
  'createLobstrWalletAdapter',
  'createLobstrAdapter',
  'LedgerWalletAdapter',
  'createLedgerWalletAdapter',
  'createLedgerAdapter',
  'createHardwareWalletAdapter',
] as const;

describe('src/wallets.ts entry point', () => {
  it.each(EXPECTED_EXPORTS)('re-exports %s as a callable', (name) => {
    expect(typeof (wallets as Record<string, unknown>)[name]).toBe('function');
  });

  it('exposes exactly the documented runtime surface', () => {
    expect(Object.keys(wallets).sort()).toEqual([...EXPECTED_EXPORTS].sort());
  });
});

/**
 * Issue #1071: the main entry point must re-export the exact same wallet
 * adapter surface as the `/wallets` subpath so the two cannot drift apart.
 */
describe('src/index.ts wallet adapter re-exports (#1071)', () => {
  const WALLET_ADAPTER_NAME = /^(connectWallet|create[A-Za-z0-9]*Adapter|.*WalletAdapter)$/;

  it.each(EXPECTED_EXPORTS)('re-exports %s as a callable', (name) => {
    expect(typeof (root as Record<string, unknown>)[name]).toBe('function');
  });

  it('matches the wallets.ts runtime surface exactly (no more, no fewer)', () => {
    const rootWalletExports = Object.keys(root)
      .filter((name) => WALLET_ADAPTER_NAME.test(name))
      .sort();
    const subpathWalletExports = Object.keys(wallets).sort();

    expect(rootWalletExports).toEqual(subpathWalletExports);
  });
});
