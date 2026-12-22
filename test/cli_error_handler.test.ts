import { describe, it, expect, vi } from 'vitest';
import { InvalidAddressError } from '@sorostream/sdk';
import { handleCliError } from '../packages/cli/src/index.js';

describe('CLI top-level error handler (#1156)', () => {
  it('prints a clean single-line message without a stack trace for a typed SDK validation error (InvalidAddressError)', () => {
    const chunks: string[] = [];
    const exit = vi.fn();

    const err = new InvalidAddressError('NOT_A_VALID_ADDRESS');
    handleCliError(err, {
      writeStderr: (chunk) => chunks.push(chunk),
      exit,
    });

    const output = chunks.join('');
    expect(output).toContain('InvalidAddressError');
    expect(output).toContain('Invalid Stellar address: NOT_A_VALID_ADDRESS');
    expect(output).not.toContain('at ');
    expect(output).not.toContain('file a bug');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('prints stack trace and bug-report hint for an unexpected internal error', () => {
    const chunks: string[] = [];
    const exit = vi.fn();

    const err = new TypeError('Cannot read properties of undefined (reading "foo")');
    handleCliError(err, {
      writeStderr: (chunk) => chunks.push(chunk),
      exit,
    });

    const output = chunks.join('');
    expect(output).toContain('INTERNAL ERROR');
    expect(output).toContain('Cannot read properties of undefined');
    expect(output).toContain('TypeError:');
    expect(output).toContain('please file a bug report');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('handles non-Error thrown values cleanly with bug-report hint and non-zero exit code', () => {
    const chunks: string[] = [];
    const exit = vi.fn();

    handleCliError('raw string panic', {
      writeStderr: (chunk) => chunks.push(chunk),
      exit,
    });

    const output = chunks.join('');
    expect(output).toContain('INTERNAL ERROR: raw string panic');
    expect(output).toContain('please file a bug report');
    expect(exit).toHaveBeenCalledWith(1);
  });
});
