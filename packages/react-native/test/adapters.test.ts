/**
 * Smoke test for issue #199: exercises the React Native adapters in a
 * simulated "bare" React Native environment (no `localStorage` global,
 * matching RN's actual JS runtime) to confirm the SDK does not crash and the
 * audit log round-trips through the AsyncStorage-backed adapter.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
// Imported from the SDK's source (rather than the `@sorostream/sdk` package
// name) because npm workspaces does not self-link the monorepo root to
// satisfy sibling packages' dependency on their own root package name.
import { SoroStreamClient } from '../../../src/SoroStreamClient.js';
import type { WalletAdapter } from '../../../src/types.js';
import {
  createAsyncStorageAdapter,
  createReactNativeAdapters,
  createFreighterMobileAdapter,
} from '../src/index.js';
import type { AsyncStorageLike } from '../src/index.js';

const VALID_CONTRACT = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';

function makeWalletAdapter(): WalletAdapter {
  return {
    getPublicKey: vi
      .fn()
      .mockResolvedValue('GDDZFLD7ZQTSSDLWEMSD6UML2MTU4KKNCH765GZOVHAYKZNRJMWV4GMF'),
    signTransaction: vi.fn().mockResolvedValue('signed_xdr'),
    isConnected: vi.fn().mockResolvedValue(true),
  };
}

function makeFakeAsyncStorage(): AsyncStorageLike {
  const store = new Map<string, string>();
  return {
    getItem: async (key) => store.get(key) ?? null,
    setItem: async (key, value) => void store.set(key, value),
    removeItem: async (key) => void store.delete(key),
  };
}

// Mock Linking
const mockLinking = {
  openURL: vi.fn(),
};

describe('createAsyncStorageAdapter', () => {
  it('writes are readable immediately (in-memory cache)', () => {
    const adapter = createAsyncStorageAdapter(makeFakeAsyncStorage());
    adapter.setItem('k', 'v');
    expect(adapter.getItem('k')).toBe('v');
    adapter.removeItem('k');
    expect(adapter.getItem('k')).toBeNull();
  });

  it('hydrates from the underlying async storage on first read', async () => {
    const backing = makeFakeAsyncStorage();
    await backing.setItem('preexisting', 'hello');

    const adapter = createAsyncStorageAdapter(backing);
    // Not yet hydrated — first read triggers background hydration.
    expect(adapter.getItem('preexisting')).toBeNull();

    // Allow the background hydration microtask to resolve.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(adapter.getItem('preexisting')).toBe('hello');
  });

  it('getItem returns the newly written value while a concurrent setItem is still in flight (#1061)', async () => {
    const backing = makeFakeAsyncStorage();
    await backing.setItem('k', 'stale');

    let resolveSet!: () => void;
    const setDeferred = new Promise<void>((resolve) => {
      resolveSet = resolve;
    });
    const setItemSpy = vi.fn((key: string, value: string) => {
      return setDeferred.then(() => backing.setItem(key, value));
    });

    const adapter = createAsyncStorageAdapter({
      getItem: backing.getItem,
      setItem: setItemSpy,
      removeItem: backing.removeItem,
    });

    // Hydrate the stale value from the backing store first.
    adapter.getItem('k');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(adapter.getItem('k')).toBe('stale');

    // Start a write whose background persistence has not resolved yet.
    adapter.setItem('k', 'new');
    expect(setItemSpy).toHaveBeenCalledWith('k', 'new');

    // The in-memory cache is updated synchronously, so the read must not be stale.
    expect(adapter.getItem('k')).toBe('new');

    // Once the background write resolves, the backing store is updated too.
    resolveSet();
    await setDeferred;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await backing.getItem('k')).toBe('new');
  });

  it('back-to-back getItem calls for the same uncached key only hydrate once (#1062)', async () => {
    const backing = makeFakeAsyncStorage();
    await backing.setItem('k', 'hydrated');

    let resolveGet!: (value: string | null) => void;
    const getDeferred = new Promise<string | null>((resolve) => {
      resolveGet = resolve;
    });
    const getItemSpy = vi.fn(() => getDeferred);

    const adapter = createAsyncStorageAdapter({
      getItem: getItemSpy,
      setItem: backing.setItem,
      removeItem: backing.removeItem,
    });

    // Two reads in quick succession before the first hydration completes.
    expect(adapter.getItem('k')).toBeNull();
    expect(adapter.getItem('k')).toBeNull();

    // The hydrating guard must prevent a second concurrent hydration.
    expect(getItemSpy).toHaveBeenCalledTimes(1);
    expect(getItemSpy).toHaveBeenCalledWith('k');

    // Resolve the pending hydration and confirm the value is now cached.
    resolveGet('hydrated');
    await getDeferred;
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(adapter.getItem('k')).toBe('hydrated');
    expect(getItemSpy).toHaveBeenCalledTimes(1);
  });
});

// Delivers the deep-link callback URL as soon as the adapter subscribes.
const respondWith = (field: 'publicKey' | 'signedXdr', value: string) =>
  vi.fn((handler: (url: string) => void) => {
    handler(`sorostream://callback?${field}=${value}`);
    return () => {};
  });

describe('createFreighterMobileAdapter', () => {
  const TEST_PUBLIC_KEY = 'GDDZFLD7ZQTSSDLWEMSD6UML2MTU4KKNCH765GZOVHAYKZNRJMWV4GMF';
  const TEST_SIGNED_XDR = 'signed_xdr_from_bridge';

  beforeEach(() => {
    vi.clearAllMocks();
    mockLinking.openURL.mockResolvedValue(undefined);
    vi.stubGlobal('Linking', mockLinking);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should return a valid WalletAdapter', async () => {
    const adapter = await createFreighterMobileAdapter({
      onBridgeResponse: respondWith('publicKey', TEST_PUBLIC_KEY),
    });
    expect(typeof adapter.isConnected).toBe('function');
    expect(typeof adapter.getPublicKey).toBe('function');
    expect(typeof adapter.signTransaction).toBe('function');
  });

  describe('success path', () => {
    it('getPublicKey opens the deep link and returns the bridge response', async () => {
      const onBridgeResponse = respondWith('publicKey', TEST_PUBLIC_KEY);
      const adapter = await createFreighterMobileAdapter({ onBridgeResponse });

      const publicKey = await adapter.getPublicKey();

      expect(mockLinking.openURL).toHaveBeenCalledWith(
        'freighter://sign/public-key?network=testnet',
      );
      expect(onBridgeResponse).toHaveBeenCalledTimes(1);
      expect(publicKey).toBe(TEST_PUBLIC_KEY);
    });

    it('signTransaction opens the deep link and returns the signed XDR from the bridge response', async () => {
      const onBridgeResponse = respondWith('signedXdr', TEST_SIGNED_XDR);
      const adapter = await createFreighterMobileAdapter({ onBridgeResponse });

      const signed = await adapter.signTransaction('test_xdr_string', 'testnet');

      expect(mockLinking.openURL).toHaveBeenCalledWith(
        'freighter://sign/sign-tx?network=testnet&xdr=test_xdr_string',
      );
      expect(onBridgeResponse).toHaveBeenCalledTimes(1);
      expect(signed).toBe(TEST_SIGNED_XDR);
    });

    it('encodes the XDR in the URL', async () => {
      const onBridgeResponse = respondWith('signedXdr', TEST_SIGNED_XDR);
      const adapter = await createFreighterMobileAdapter({ onBridgeResponse });

      await adapter.signTransaction('special chars ?&=', 'testnet');

      expect(mockLinking.openURL).toHaveBeenCalledWith(
        'freighter://sign/sign-tx?network=testnet&xdr=special%20chars%20%3F%26%3D',
      );
    });
  });

  describe('clear-failure path', () => {
    it('getPublicKey rejects with a clear error when no bridge-response mechanism is provided', async () => {
      const adapter = await createFreighterMobileAdapter();

      await expect(adapter.getPublicKey()).rejects.toThrow(/bridge/i);
    });

    it('signTransaction rejects with a clear error when no bridge-response mechanism is provided', async () => {
      const adapter = await createFreighterMobileAdapter();

      await expect(adapter.signTransaction('test_xdr_string', 'testnet')).rejects.toThrow(
        /bridge/i,
      );
    });

    it('never returns placeholder strings', async () => {
      const adapter = await createFreighterMobileAdapter();

      await expect(adapter.getPublicKey()).rejects.not.toBe(
        'PLACEHOLDER_PUBLIC_KEY_FROM_FREIGHTER_MOBILE',
      );
      await expect(adapter.signTransaction('test_xdr_string', 'testnet')).rejects.not.toBe(
        'PLACEHOLDER_SIGNED_XDR_FROM_FREIGHTER_MOBILE',
      );
    });
  });

  describe('timeout path', () => {
    it('getPublicKey rejects with a timeout error when the bridge never responds', async () => {
      const onBridgeResponse = vi.fn(() => () => {});
      const adapter = await createFreighterMobileAdapter({
        onBridgeResponse,
        timeoutMs: 10,
      });

      await expect(adapter.getPublicKey()).rejects.toThrow(/failed to respond within/i);
    });

    it('signTransaction rejects with a timeout error when the bridge never responds', async () => {
      const onBridgeResponse = vi.fn(() => () => {});
      const adapter = await createFreighterMobileAdapter({
        onBridgeResponse,
        timeoutMs: 10,
      });

      await expect(adapter.signTransaction('test_xdr_string', 'testnet')).rejects.toThrow(
        /failed to respond within/i,
      );
    });
  });
});

describe('bare React Native environment smoke test', () => {
  it('SoroStreamClient constructs and reads/clears the audit log via the React Native storage adapter when browser globals are absent', async () => {
    const originalLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
    // React Native's JS runtime has no `localStorage` global — simulate that.
    // @ts-expect-error — intentionally deleting a global for this test
    delete globalThis.localStorage;

    try {
      const backingStorage = makeFakeAsyncStorage();
      await backingStorage.setItem(
        'sorostream_audit_log',
        JSON.stringify([{ operation: 'createStream', result: 'success', durationMs: 5 }]),
      );

      const client = new SoroStreamClient({
        network: 'testnet',
        contractId: VALID_CONTRACT,
        walletAdapter: makeWalletAdapter(),
        auditLog: true,
        adapters: createReactNativeAdapters({ asyncStorage: backingStorage }),
      });

      // First read triggers background hydration from the async backing store.
      expect(client.getAuditLog()).toEqual([]);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(client.getAuditLog()).toHaveLength(1);
      expect(client.getAuditLog()[0]?.operation).toBe('createStream');

      expect(() => client.clearAuditLog()).not.toThrow();
      expect(client.getAuditLog()).toEqual([]);
    } finally {
      (globalThis as { localStorage?: unknown }).localStorage = originalLocalStorage;
    }
  });
});
