/**
 * Issue #758: Verify that profiler exports are reachable via the public
 * package entry point (`@sorostream/sdk`).
 *
 * The profiler module was previously unreachable by any package consumer —
 * not re-exported from index.ts, no subpath export.  This test imports it
 * via the barrel export to confirm the public surface is wired up.
 */
import { describe, it, expect, vi } from 'vitest';

// Import from the barrel re-export, not the deep path
import { GasProfiler } from '../src/index.js';
import type { SimulationProfile, ProfileReport, ProfilerConfig } from '../src/index.js';

describe('Issue #758: profiler exports reachable via public entry point', () => {
  it('GasProfiler is exported and constructable', () => {
    // Use a valid 56-char Stellar contract ID (C + 55 base32 chars)
    const validContractId = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';
    const validPublicKey = 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H';
    const profiler = new GasProfiler({
      network: 'testnet',
      contractId: validContractId,
      publicKey: validPublicKey,
    });
    expect(profiler).toBeInstanceOf(GasProfiler);
  });

  it('SimulationProfile type is importable from the public entry point', () => {
    // Type-only import — if the export is missing, TypeScript compilation fails
    const sample: SimulationProfile = {
      operationType: 'create_stream',
      params: {},
      cpuInstructions: '0',
      minFee: '100',
      ledgerReads: 2,
      ledgerWrites: 1,
      contractEntryBytesRead: 0,
      contractEntryBytesWritten: 0,
      success: true,
    };
    expect(sample.operationType).toBe('create_stream');
  });

  it('ProfileReport type is importable from the public entry point', () => {
    const report: ProfileReport = {
      profiles: [],
      summary: {
        totalCpuInstructions: 0n,
        totalMinFee: 0n,
        totalLedgerReads: 0,
        totalLedgerWrites: 0,
        averageCpuInstructions: 0n,
        averageMinFee: 0n,
      },
    };
    expect(report.profiles).toHaveLength(0);
  });

  it('ProfilerConfig type is importable from the public entry point', () => {
    const config: ProfilerConfig = {
      network: 'testnet',
      contractId: 'C...',
      publicKey: 'G...',
    };
    expect(config.network).toBe('testnet');
  });

  it('Issue #1036: batchProfile([]) returns a well-formed empty report', async () => {
    const validContractId = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';
    const validPublicKey = 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H';
    const profiler = new GasProfiler({
      network: 'testnet',
      contractId: validContractId,
      publicKey: validPublicKey,
    });

    const report = await profiler.batchProfile([]);

    expect(report).toBeDefined();
    expect(report.profiles).toEqual([]);
    expect(report.summary).toEqual({
      totalCpuInstructions: 0n,
      totalMinFee: 0n,
      totalLedgerReads: 0,
      totalLedgerWrites: 0,
      averageCpuInstructions: 0n,
      averageMinFee: 0n,
    });
  });
});

describe('Issue #1035: GasProfiler nested profiling scopes', () => {
  const validContractId = 'CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD2KM';
  const validPublicKey = 'GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H';

  const makeProfile = (
    operationType: string,
    cpuInstructions: string,
    minFee: string,
    ledgerReads: number,
    ledgerWrites: number,
  ): SimulationProfile => ({
    operationType,
    params: {},
    cpuInstructions,
    minFee,
    ledgerReads,
    ledgerWrites,
    contractEntryBytesRead: 0,
    contractEntryBytesWritten: 0,
    success: true,
  });

  it('attributes gas costs correctly when an outer profiled call invokes an inner profiled call', async () => {
    const profiler = new GasProfiler({
      network: 'testnet',
      contractId: validContractId,
      publicKey: validPublicKey,
    });

    // Inner operation: 100 CPU, 10 fee, 1 read, 1 write
    const innerProfile = makeProfile('inner_op', '100', '10', 1, 1);
    // Outer operation: 200 CPU, 20 fee, 2 reads, 1 write (its own costs only)
    const outerProfile = makeProfile('outer_op', '200', '20', 2, 1);

    // Mock the RPC simulation so each profiled operation returns its own profile.
    // The outer operation internally triggers the inner profiled operation.
    const simulateSpy = vi
      .spyOn(profiler as unknown as { simulateOperation: (op: string) => Promise<SimulationProfile> }, 'simulateOperation')
      .mockImplementation(async (op: string) => {
        if (op === 'outer_op') {
          // Outer scope invokes the inner profiled operation
          await profiler.profile('inner_op', {});
          return outerProfile;
        }
        return innerProfile;
      });

    const outerResult = await profiler.profile('outer_op', {});

    // Inner scope reports only its own costs
    const innerResult = outerResult.children?.find((c) => c.operationType === 'inner_op');
    expect(innerResult).toBeDefined();
    expect(innerResult!.cpuInstructions).toBe('100');
    expect(innerResult!.minFee).toBe('10');
    expect(innerResult!.ledgerReads).toBe(1);
    expect(innerResult!.ledgerWrites).toBe(1);

    // Outer scope reports its own costs plus the inner scope's costs exactly once
    expect(outerResult.cpuInstructions).toBe('300');
    expect(outerResult.minFee).toBe('30');
    expect(outerResult.ledgerReads).toBe(3);
    expect(outerResult.ledgerWrites).toBe(2);

    // Totals reconcile across nested scopes without double counting
    const report: ProfileReport = profiler.getReport();
    expect(report.summary.totalCpuInstructions).toBe(300n);
    expect(report.summary.totalMinFee).toBe(30n);
    expect(report.summary.totalLedgerReads).toBe(3);
    expect(report.summary.totalLedgerWrites).toBe(2);

    simulateSpy.mockRestore();
  });
});
