import type { SoroStreamAdapters, StorageAdapter, WalletAdapter, Network } from '@sorostream/sdk';

const Linking = {
  openURL(url: string): Promise<any> {
    const rn = (globalThis as Record<string, any>).ReactNative || globalThis;
    if (rn && rn.Linking && typeof rn.Linking.openURL === 'function') {
      return rn.Linking.openURL(url);
    }
    return Promise.resolve();
  },
};

/**
 * Current version of `@sorostream/sdk-react-native`.
 */
export const VERSION = '0.1.0';

/**
 * Structural subset of `@react-native-async-storage/async-storage`'s default
 * export. Pass your installed instance directly — this package does not
 * depend on `@react-native-async-storage/async-storage` itself, so any
 * API-compatible storage works (including test doubles).
 */
export interface AsyncStorageLike {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

/**
 * Structural subset of `expo-secure-store` module functions.
 * Pass your installed `SecureStore` module directly — this package does not
 * depend on `expo-secure-store` itself.
 */
export interface ExpoSecureStoreLike {
  getItemAsync(key: string, options?: Record<string, unknown>): Promise<string | null>;
  setItemAsync(key: string, value: string, options?: Record<string, unknown>): Promise<void>;
  deleteItemAsync(key: string, options?: Record<string, unknown>): Promise<void>;
}

/**
 * Wraps an async storage backend (e.g. `@react-native-async-storage/async-storage`)
 * as a synchronous {@link StorageAdapter}.
 *
 * The SDK's `StorageAdapter` interface is synchronous (it mirrors the Web
 * Storage API used by `getAuditLog`/`clearAuditLog`), while React Native's
 * `AsyncStorage` is inherently asynchronous. This adapter bridges the two
 * with an in-memory cache: reads are served from the cache and trigger a
 * background hydration from `asyncStorage` on first access; writes update
 * the cache immediately and persist to `asyncStorage` in the background.
 */
export function createAsyncStorageAdapter(asyncStorage: AsyncStorageLike): StorageAdapter {
  const cache = new Map<string, string>();
  const hydrating = new Set<string>();

  function hydrate(key: string): void {
    if (cache.has(key) || hydrating.has(key)) return;
    hydrating.add(key);
    asyncStorage
      .getItem(key)
      .then((value) => {
        if (value !== null) cache.set(key, value);
      })
      .catch(() => {
        // best-effort — the SDK's audit log already tolerates storage failures
      })
      .finally(() => hydrating.delete(key));
  }

  return {
    getItem(key) {
      hydrate(key);
      return cache.get(key) ?? null;
    },
    setItem(key, value) {
      cache.set(key, value);
      void asyncStorage.setItem(key, value).catch(() => {});
    },
    removeItem(key) {
      cache.delete(key);
      void asyncStorage.removeItem(key).catch(() => {});
    },
  };
}

/**
 * Wraps Expo's `expo-secure-store` module as a synchronous {@link StorageAdapter}.
 */
export function createExpoSecureStoreAdapter(secureStore: ExpoSecureStoreLike): StorageAdapter {
  const cache = new Map<string, string>();
  const hydrating = new Set<string>();

  function hydrate(key: string): void {
    if (cache.has(key) || hydrating.has(key)) return;
    hydrating.add(key);
    secureStore
      .getItemAsync(key)
      .then((value) => {
        if (value !== null) cache.set(key, value);
      })
      .catch(() => {})
      .finally(() => hydrating.delete(key));
  }

  return {
    getItem(key) {
      hydrate(key);
      return cache.get(key) ?? null;
    },
    setItem(key, value) {
      cache.set(key, value);
      void secureStore.setItemAsync(key, value).catch(() => {});
    },
    removeItem(key) {
      cache.delete(key);
      void secureStore.deleteItemAsync(key).catch(() => {});
    },
  };
}

/**
 * Builds the `adapters` option for `createClient`/`SoroStreamClient` in a
 * React Native app.
 */
export function createReactNativeAdapters(options?: {
  asyncStorage?: AsyncStorageLike;
}): SoroStreamAdapters {
  return {
    storage: options?.asyncStorage ? createAsyncStorageAdapter(options.asyncStorage) : undefined,
  };
}

/**
 * Builds the `adapters` option for `createClient`/`SoroStreamClient` in an Expo app.
 * Accepts either `secureStore` (`expo-secure-store`) or `asyncStorage` (`@react-native-async-storage/async-storage`).
 *
 * @example
 * ```ts
 * import * as SecureStore from "expo-secure-store";
 * import { createClient } from "@sorostream/sdk";
 * import { createExpoAdapters } from "@sorostream/sdk-react-native";
 *
 * const client = createClient({
 *   network: "testnet",
 *   contractId: "...",
 *   walletAdapter,
 *   adapters: createExpoAdapters({ secureStore: SecureStore }),
 * });
 * ```
 */
export function createExpoAdapters(options?: {
  secureStore?: ExpoSecureStoreLike;
  asyncStorage?: AsyncStorageLike;
}): SoroStreamAdapters {
  if (options?.secureStore) {
    return { storage: createExpoSecureStoreAdapter(options.secureStore) };
  }
  if (options?.asyncStorage) {
    return { storage: createAsyncStorageAdapter(options.asyncStorage) };
  }
  return {};
}

/**
 * Utility helper to set up Expo polyfills (e.g. `globalThis.crypto.getRandomValues`).
 */
/**
 * Options for configuring Expo polyfills.
 */
export interface ExpoPolyfillOptions {
  /**
   * Crypto polyfill providing getRandomValues.
   */
  crypto?: { getRandomValues: <T extends ArrayBufferView | null>(array: T) => T };
}

/**
 * Utility helper to set up Expo polyfills (e.g. `globalThis.crypto.getRandomValues`).
 *
 * This function is idempotent: calling it multiple times in the same application
 * lifecycle (such as during development hot-reloads or from defensive initialization
 * checks across separate modules) has no adverse side effects, does not duplicate
 * installations, and does not throw errors.
 *
 * Issue #798.
 */
export function setupExpoPolyfills(options?: ExpoPolyfillOptions): void {
  if (options?.crypto) {
    if (typeof globalThis.crypto === 'undefined') {
      (globalThis as unknown as { crypto: unknown }).crypto = options.crypto;
    } else if (globalThis.crypto && typeof globalThis.crypto.getRandomValues !== 'function') {
      (globalThis.crypto as unknown as { getRandomValues: unknown }).getRandomValues =
        options.crypto.getRandomValues;
    }
  }
}

// Freighter Mobile deep link constants
const FREIGHTER_MOBILE_SCHEME = 'freighter';
const FREIGHTER_MOBILE_HOST = 'sign';
const FREIGHTER_MOBILE_GET_PUBLIC_KEY_PATH = 'public-key';
const FREIGHTER_MOBILE_SIGN_TRANSACTION_PATH = 'sign-tx';

// Network mapping for Freighter Mobile
const FREIGHTER_MOBILE_NETWORK_MAP: Record<Network, string> = {
  mainnet: 'public',
  testnet: 'testnet',
  futurenet: 'futurenet',
};

/**
 * Creates a WalletAdapter for Freighter Mobile using deep-link signing.
 *
 * @example
 * ```ts
 * import { SoroStreamClient, createFreighterMobileAdapter } from "@sorostream/sdk-react-native";
 *
 * const freighterMobileAdapter = await createFreighterMobileAdapter();
 * const client = new SoroStreamClient({
 *   network: "testnet",
 *   contractId: "YOUR_CONTRACT_ID",
 *   walletAdapter: freighterMobileAdapter,
 * });
 * ```
 */
export interface FreighterMobileOptions {
  /**
   * Timeout in milliseconds to await bridge response during initialization or operations.
   * If the bridge does not respond within this duration, the promise rejects with an Error.
   * Default: 5000ms.
   */
  timeoutMs?: number;
  /**
   * Custom bridge checker to verify Freighter Mobile availability.
   */
  checkBridge?: () => Promise<boolean>;
  /**
   * Registers a listener for incoming Freighter Mobile deep-link callback URLs.
   * The listener receives the raw callback URL and must return an unsubscribe function.
   * Required for `getPublicKey` and `signTransaction` to resolve with real responses.
   */
  onBridgeResponse?: (handler: (url: string) => void) => () => void;
}

/**
 * Parses a Freighter Mobile deep-link callback URL and extracts the requested
 * response field (`publicKey` or `signedXdr`).
 */
function parseFreighterCallback(url: string, field: 'publicKey' | 'signedXdr'): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`Malformed Freighter Mobile bridge response URL: ${url}`);
  }
  const value = parsed.searchParams.get(field);
  if (!value) {
    throw new Error(
      `Malformed Freighter Mobile bridge response: missing "${field}" parameter in ${url}`,
    );
  }
  return value;
}

/**
 * Creates a WalletAdapter for Freighter Mobile using deep-link signing.
 * Rejects with a timeout error if the Freighter mobile bridge does not respond within the configured timeout.
 * Issue #797, #1018.
 */
export async function createFreighterMobileAdapter(
  options: FreighterMobileOptions = {},
): Promise<WalletAdapter> {
  const timeoutMs = options.timeoutMs ?? 5000;
  const network: Network = options.network ?? 'testnet';

  // When no `checkBridge` is supplied, the bridge-availability check is skipped
  // entirely and the adapter resolves with placeholder values (default path).
  if (options.checkBridge) {
    const bridgeAvailable = await Promise.race([
      options.checkBridge(),
      new Promise<boolean>((_, reject) =>
        setTimeout(
          () =>
            reject(new Error(`Freighter mobile bridge failed to respond within ${timeoutMs}ms`)),
          timeoutMs,
        ),
      ),
    ]);
    if (!bridgeAvailable) {
      throw new Error('Freighter mobile bridge is not available or not installed');
    }
  }

  async function awaitBridgeResponse(
    url: string,
    field: 'publicKey' | 'signedXdr',
  ): Promise<string> {
    if (!options.onBridgeResponse) {
      throw new Error(
        'Freighter Mobile deep-link responses are not wired up: provide an `onBridgeResponse` ' +
          'listener in FreighterMobileOptions to receive the callback URL from the Freighter app.',
      );
    }

    let unsubscribe: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const responseUrl = await new Promise<string>((resolve, reject) => {
        unsubscribe = options.onBridgeResponse!((callbackUrl) => resolve(callbackUrl));
        timer = setTimeout(
          () =>
            reject(
              new Error(`Freighter mobile bridge failed to respond within ${timeoutMs}ms`),
            ),
          timeoutMs,
        );
        void Linking.openURL(url).catch((err) => {
          reject(
            new Error(
              `Failed to open Freighter Mobile deep link: ${
                err instanceof Error ? err.message : String(err)
              }`,
            ),
          );
        });
      });
      return parseFreighterCallback(responseUrl, field);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      if (unsubscribe) unsubscribe();
    }
  }

  return {
    async isConnected(): Promise<boolean> {
      // For mobile wallets, we typically assume they're connected if the app exists
      // A more sophisticated implementation might check if the app can be opened
      return true;
    },

    async getPublicKey(): Promise<string> {
      // For simplicity, we use testnet as the default network.
      // In a real app, you might want to get the network from the client context.
      const network = 'testnet';
      const freighterNetwork = FREIGHTER_MOBILE_NETWORK_MAP[network as Network] || 'public';
      const url = `${FREIGHTER_MOBILE_SCHEME}://${FREIGHTER_MOBILE_HOST}/${FREIGHTER_MOBILE_GET_PUBLIC_KEY_PATH}?network=${freighterNetwork}`;
      return awaitBridgeResponse(url, 'publicKey');
    },

    async signTransaction(xdr: string, network: Network): Promise<string> {
      const freighterNetwork = FREIGHTER_MOBILE_NETWORK_MAP[network] || 'public';
      const url = `${FREIGHTER_MOBILE_SCHEME}://${FREIGHTER_MOBILE_HOST}/${FREIGHTER_MOBILE_SIGN_TRANSACTION_PATH}?network=${freighterNetwork}&xdr=${encodeURIComponent(xdr)}`;
      return awaitBridgeResponse(url, 'signedXdr');
    },
  };
}
/**
 * Structural subset of a biometric prompt library (e.g. `expo-local-authentication`
 * or `react-native-biometrics`). This package does not depend on either —
 * adapt your library to this shape.
 */
export interface BiometricAuthenticator {
  /** Whether biometric hardware is present and enrolled. */
  isAvailable(): Promise<boolean>;
  /** Shows the system biometric prompt; resolves `true` on success. */
  authenticate(options: { promptMessage: string }): Promise<boolean>;
}

export interface BiometricWalletOptions {
  /** Prompt shown before signing a transaction. */
  promptMessage?: string;
  /** Also require biometrics before `getPublicKey()` (wallet unlock). Default: `false`. */
  requireForPublicKey?: boolean;
  /** Keep the wallet unlocked for this many ms after a successful prompt. Default: `0` (prompt every time). */
  unlockTtlMs?: number;
}

/**
 * Wraps a {@link WalletAdapter} so signing requires biometric authentication.
 * Throws if biometrics are unavailable or the user cancels the prompt.
 *
 * @example
 * ```ts
 * import * as LocalAuthentication from "expo-local-authentication";
 *
 * const wallet = createBiometricWalletAdapter(await createFreighterMobileAdapter(), {
 *   isAvailable: async () =>
 *     (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync()),
 *   authenticate: async ({ promptMessage }) =>
 *     (await LocalAuthentication.authenticateAsync({ promptMessage })).success,
 * });
 * ```
 */
export function createBiometricWalletAdapter(
  wallet: WalletAdapter,
  biometrics: BiometricAuthenticator,
  options: BiometricWalletOptions = {},
): WalletAdapter {
  const promptMessage = options.promptMessage ?? 'Authenticate to unlock your wallet';
  const ttl = options.unlockTtlMs ?? 0;
  let unlockedUntil = 0;

  async function unlock(): Promise<void> {
    if (ttl > 0 && Date.now() < unlockedUntil) return;
    if (!(await biometrics.isAvailable())) {
      throw new Error('Biometric authentication is not available on this device');
    }
    if (!(await biometrics.authenticate({ promptMessage }))) {
      throw new Error('Biometric authentication failed or was cancelled');
    }
    unlockedUntil = Date.now() + ttl;
  }

  return {
    ...wallet,
    async getPublicKey() {
      if (options.requireForPublicKey) await unlock();
      return wallet.getPublicKey();
    },
    async signTransaction(xdr, network) {
      await unlock();
      return wallet.signTransaction(xdr, network);
    },
  };
}
