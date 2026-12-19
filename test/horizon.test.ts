import { afterEach, describe, expect, it, vi } from 'vitest';
import { SoroStreamClient } from '../src/SoroStreamClient.js';
import { assertValidHorizonUrl, HORIZON_URLS } from '../src/horizon.js';

const CONTRACT_ID = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';
const ACCOUNT_ID = 'GAXXZ5XSL2VTQPGWB3LPU5273HSJXMK7VHLZTF2XKW65QFZVA3XKULQZ';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Horizon URL configuration', () => {
  it('uses the configured URL for the client network', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify({ _embedded: { records: [] } }), {
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new SoroStreamClient({
      contractId: CONTRACT_ID,
      network: 'testnet',
      horizonUrls: { testnet: 'https://regional.example/horizon/' },
      skipPeerCheck: true,
      telemetry: false,
    });

    try {
      await client.getAddressActivity(ACCOUNT_ID);

      // The client also pings the RPC health endpoint on construction
      // (unrelated to Horizon), so only inspect the Horizon-bound requests.
      const requestedUrls = fetchMock.mock.calls
        .map(([url]) => String(url))
        .filter((url) => url.includes('/accounts/'));
      expect(requestedUrls).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^https:\/\/regional\.example\/horizon\/accounts\//),
        ]),
      );
      for (const url of requestedUrls) {
        expect(url.startsWith('https://regional.example/horizon/')).toBe(true);
        expect(url.startsWith(HORIZON_URLS.testnet)).toBe(false);
      }
    } finally {
      client.destroy();
    }
  });

  it('rejects malformed Horizon URL overrides', () => {
    expect(
      () =>
        new SoroStreamClient({
          contractId: CONTRACT_ID,
          network: 'testnet',
          horizonUrls: { testnet: 'javascript:alert(1)' },
          skipPeerCheck: true,
          telemetry: false,
        }),
    ).toThrow(/Invalid Horizon URL/);
  });

  it('rejects non-http(s) Horizon URL overrides', () => {
    expect(
      () =>
        new SoroStreamClient({
          contractId: CONTRACT_ID,
          network: 'testnet',
          horizonUrls: { testnet: 'ftp://regional.example/horizon/' },
          skipPeerCheck: true,
          telemetry: false,
        }),
    ).toThrow(/Invalid Horizon URL/);
  });

  it('rejects non-loopback http:// Horizon URL overrides', () => {
    expect(
      () =>
        new SoroStreamClient({
          contractId: CONTRACT_ID,
          network: 'testnet',
          horizonUrls: { testnet: 'http://regional.example/horizon/' },
          skipPeerCheck: true,
          telemetry: false,
        }),
    ).toThrow(/Invalid Horizon URL/);
  });

  it('accepts loopback http:// Horizon URL overrides', () => {
    for (const url of ['http://localhost:8000', 'http://127.0.0.1:8000']) {
      const client = new SoroStreamClient({
        contractId: CONTRACT_ID,
        network: 'testnet',
        horizonUrls: { testnet: url },
        skipPeerCheck: true,
        telemetry: false,
      });
      client.destroy();
    }
  });

  it('accepts https:// Horizon URL overrides', () => {
    const client = new SoroStreamClient({
      contractId: CONTRACT_ID,
      network: 'testnet',
      horizonUrls: { testnet: 'https://regional.example/horizon/' },
      skipPeerCheck: true,
      telemetry: false,
    });
    client.destroy();
  });
});

describe('assertValidHorizonUrl', () => {
  // ── valid inputs ──────────────────────────────────────────────────────────

  it('accepts a plain root HTTPS URL', () => {
    expect(assertValidHorizonUrl('https://horizon.stellar.org')).toBe(
      'https://horizon.stellar.org',
    );
  });

  it('accepts a plain root HTTP URL', () => {
    expect(assertValidHorizonUrl('http://localhost:8000')).toBe('http://localhost:8000');
  });

  it('accepts a URL with a non-root path (reverse-proxy use case)', () => {
    // Path suffixes are intentionally supported so operators can mount Horizon
    // at a sub-path behind a reverse proxy without needing a separate domain.
    expect(assertValidHorizonUrl('https://proxy.example.com/horizon')).toBe(
      'https://proxy.example.com/horizon',
    );
  });

  it('accepts a URL with a multi-segment path', () => {
    expect(assertValidHorizonUrl('https://proxy.example.com/stellar/horizon/v2')).toBe(
      'https://proxy.example.com/stellar/horizon/v2',
    );
  });

  it('strips trailing slashes', () => {
    expect(assertValidHorizonUrl('https://horizon.stellar.org/')).toBe(
      'https://horizon.stellar.org',
    );
    expect(assertValidHorizonUrl('https://proxy.example.com/horizon/')).toBe(
      'https://proxy.example.com/horizon',
    );
    expect(assertValidHorizonUrl('https://proxy.example.com/horizon///')).toBe(
      'https://proxy.example.com/horizon',
    );
  });

  // ── invalid inputs — protocol ─────────────────────────────────────────────

  it('rejects a non-URL string', () => {
    expect(() => assertValidHorizonUrl('not a url')).toThrow(/Invalid Horizon URL/);
  });

  it('rejects javascript: scheme', () => {
    expect(() => assertValidHorizonUrl('javascript:alert(1)')).toThrow(/Invalid Horizon URL/);
  });

  it('rejects ftp:// scheme', () => {
    expect(() => assertValidHorizonUrl('ftp://horizon.example.com')).toThrow(/Invalid Horizon URL/);
  });

  it('rejects data: URI', () => {
    expect(() => assertValidHorizonUrl('data:text/plain,hello')).toThrow(/Invalid Horizon URL/);
  });

  // ── invalid inputs — credentials ──────────────────────────────────────────

  it('rejects a URL with a username', () => {
    expect(() => assertValidHorizonUrl('https://user@horizon.example.com')).toThrow(
      /Invalid Horizon URL/,
    );
  });

  it('rejects a URL with a username and password', () => {
    expect(() => assertValidHorizonUrl('https://user:pass@horizon.example.com')).toThrow(
      /Invalid Horizon URL/,
    );
  });

  // ── invalid inputs — query string ─────────────────────────────────────────

  it('rejects a URL with a query string', () => {
    expect(() => assertValidHorizonUrl('https://horizon.example.com?network=testnet')).toThrow(
      /Invalid Horizon URL/,
    );
  });

  // ── invalid inputs — hash fragment ───────────────────────────────────────

  it('rejects a URL with a hash fragment', () => {
    expect(() => assertValidHorizonUrl('https://horizon.example.com#section')).toThrow(
      /Invalid Horizon URL/,
    );
  });
});
