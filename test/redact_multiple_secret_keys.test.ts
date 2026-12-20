import { describe, it, expect } from 'vitest';
import { redactSecretKey } from '../src/internal.js';

describe('redactSecretKey with multiple distinct secret keys (issue #1039)', () => {
  // Valid 56-character Stellar secret key format: "S" followed by 55 base32 chars ([A-Z2-7]).
  const firstSecret = 'SBGWSG6BTNCKCOB3DIFBGCVMUPQFYPA2G4O34RMTB343OYPXU5DJDVMN';
  const secondSecret = 'SAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB2';
  const thirdSecret = 'SCZANGBA5YHTNYVVV4C3U252E2B6P6F5T3U6MM63WBSBZATAQI3EBTQ4';

  it('redacts every distinct Stellar secret key in a single string, not just the first match', () => {
    const input = `Transfer failed for sender=${firstSecret} and fallback=${secondSecret} (backup ${thirdSecret})`;
    const redacted = redactSecretKey(input);

    expect(redacted).not.toContain(firstSecret);
    expect(redacted).not.toContain(secondSecret);
    expect(redacted).not.toContain(thirdSecret);
    expect(redacted.match(/\[REDACTED_SECRET_KEY\]/g)).toHaveLength(3);
    expect(redacted).toBe(
      'Transfer failed for sender=[REDACTED_SECRET_KEY] and fallback=[REDACTED_SECRET_KEY] (backup [REDACTED_SECRET_KEY])',
    );
  });

  it('redacts multiple distinct labeled secret fields in the same log line', () => {
    const input = 'config: secretKey="alpha123" privateKey="beta456" mnemonic="gamma789"';
    const redacted = redactSecretKey(input);

    expect(redacted).not.toContain('alpha123');
    expect(redacted).not.toContain('beta456');
    expect(redacted).not.toContain('gamma789');
    expect(redacted.match(/\[REDACTED_SECRET\]/g)).toHaveLength(3);
  });
});
