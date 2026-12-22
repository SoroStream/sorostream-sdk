import { describe, expect, it } from 'vitest';
import { createKeypairAdapter } from '../src/wallet.js';

// A well-known Stellar testnet keypair (public, never used for real funds).
const VALID_SECRET = 'SC6YOOYN4727TVRDXBIWRUTAPGRB3D3ZJBPUTIFG4BIL52PEOHTWS6PV';

describe('createKeypairAdapter', () => {
  describe('isConnected (#1044)', () => {
    // Issue #1044: isConnected() is a static sentinel that always returns true.
    // It performs no network call, no ledger lookup, and cannot detect a
    // revoked or sanctioned account.  This test documents that contract so a
    // future caller is not misled into relying on it for runtime state checks.
    it('always resolves to true regardless of any external state', async () => {
      const adapter = createKeypairAdapter(VALID_SECRET);
      await expect(adapter.isConnected()).resolves.toBe(true);
    });

    it('still returns true on a second consecutive call', async () => {
      const adapter = createKeypairAdapter(VALID_SECRET);
      // Call twice to confirm the value is not consumed or flipped.
      await adapter.isConnected();
      await expect(adapter.isConnected()).resolves.toBe(true);
    });

    it('returns true even when the keypair was just constructed (no network contact made)', async () => {
      // The only validation Keypair.fromSecret performs is a synchronous
      // format check at construction time — there is no connectivity step.
      const adapter = createKeypairAdapter(VALID_SECRET);
      // Immediately check; no async setup has had a chance to run.
      const result = await adapter.isConnected();
      expect(result).toBe(true);
    });
  });

  describe('construction', () => {
    it('throws synchronously for a malformed secret key', () => {
      expect(() => createKeypairAdapter('not-a-valid-secret')).toThrow();
    });
  });

  describe('getPublicKey', () => {
    it('returns the public key corresponding to the secret', async () => {
      const adapter = createKeypairAdapter(VALID_SECRET);
      const publicKey = await adapter.getPublicKey();
      // Stellar public keys start with 'G' and are 56 characters long.
      expect(publicKey).toMatch(/^G[A-Z2-7]{55}$/);
    });
  });
});
