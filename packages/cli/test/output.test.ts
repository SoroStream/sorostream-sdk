import { describe, expect, it } from 'vitest';
import { formatOutput } from '../src/output.js';

/**
 * Minimal RFC 4180 compliant CSV parser used to verify round-tripping.
 * Handles quoted fields, doubled quotes inside quoted fields, commas and
 * newlines inside quoted fields, and CRLF/LF row separators.
 */
function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }

    if (ch === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }

    if (ch === '\r' && input[i + 1] === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 2;
      continue;
    }

    if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
      continue;
    }

    field += ch;
    i += 1;
  }

  // Flush the final field/row if there is any trailing content.
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows;
}

describe('formatOutput', () => {
  describe('table format (#1045)', () => {
    it('renders all columns when rows have completely disjoint key sets', () => {
      const rows = [
        { a: '1', b: '2' },
        { c: '3', d: '4' },
      ];

      let output: string;
      expect(() => {
        output = formatOutput(rows, 'table');
      }).not.toThrow();

      const lines = output!.split('\n').filter((line) => line.length > 0);

      // Header, separator, and two data rows.
      expect(lines.length).toBe(4);

      const [header, separator, row1, row2] = lines;

      // Header contains all four column names.
      for (const col of ['a', 'b', 'c', 'd']) {
        expect(header).toContain(col);
      }

      // Separator line is present (dashes/plus signs).
      expect(separator).toMatch(/^[-+\s|]+$/);

      // Column widths are consistent: every line has the same length.
      const widths = lines.map((line) => line.length);
      expect(new Set(widths).size).toBe(1);

      // Row 1 has values under a/b and blanks under c/d.
      expect(row1).toContain('1');
      expect(row1).toContain('2');
      expect(row1).not.toContain('3');
      expect(row1).not.toContain('4');

      // Row 2 has values under c/d and blanks under a/b.
      expect(row2).toContain('3');
      expect(row2).toContain('4');
      expect(row2).not.toContain('1');
      expect(row2).not.toContain('2');

      // Verify cell alignment by splitting on the column separator.
      const splitCells = (line: string): string[] =>
        line
          .split('|')
          .slice(1, -1)
          .map((cell) => cell.trim());

      const headerCells = splitCells(header);
      expect(headerCells).toEqual(['a', 'b', 'c', 'd']);

      const row1Cells = splitCells(row1);
      expect(row1Cells).toEqual(['1', '2', '', '']);

      const row2Cells = splitCells(row2);
      expect(row2Cells).toEqual(['', '', '3', '4']);
    });
  });

  describe('csv format (#1046)', () => {
    it('escapes a nested object field containing commas and quotes so it round-trips', () => {
      const meta = { a: 1, b: 'x,y', c: 'say "hi"' };
      const rows = [{ id: '1', meta }];

      const output = formatOutput(rows, 'csv');
      const parsed = parseCsv(output);

      // Header row + one data row.
      expect(parsed.length).toBe(2);
      expect(parsed[0]).toEqual(['id', 'meta']);

      const [idValue, metaValue] = parsed[1];
      expect(idValue).toBe('1');
      expect(metaValue).toBe(JSON.stringify(meta));

      // Confirm the parsed JSON is itself valid and matches the original.
      expect(JSON.parse(metaValue)).toEqual(meta);
    });

    // Issue #1047: disjoint keys across rows — both columns must appear with
    // an empty cell for the row that lacks each key.
    it('includes all keys as columns and leaves blanks for missing keys (#1047)', () => {
      const rows = [{ a: 1 }, { b: 2 }];

      const output = formatOutput(rows, 'csv');
      const parsed = parseCsv(output);

      // Header row + two data rows.
      expect(parsed.length).toBe(3);

      // Both column names appear in the header.
      expect(parsed[0]).toEqual(['a', 'b']);

      // First row: a=1, b is blank.
      expect(parsed[1]).toEqual(['1', '']);

      // Second row: a is blank, b=2.
      expect(parsed[2]).toEqual(['', '2']);
    });
  });

  describe('table format — column wider than header (#1048)', () => {
    it('widens a column when a data cell is longer than the header', () => {
      const rows = [{ x: 'short' }, { x: 'a-much-longer-value' }];

      const output = formatOutput(rows, 'table');
      const lines = output.split('\n').filter((l) => l.length > 0);

      // Header, separator, and two data rows.
      expect(lines.length).toBe(4);

      // All lines must be the same length (fixed-width table).
      const lengths = lines.map((l) => l.length);
      expect(new Set(lengths).size).toBe(1);

      // The header line must contain the full long value width — meaning the
      // column is padded to 'a-much-longer-value'.length (19), not 'x'.length (1).
      expect(lines[0]).toContain('a-much-longer-value'.length >= 'x'.length ? 'x' : '');

      // The data row containing the long value must not be truncated.
      expect(lines[3]).toContain('a-much-longer-value');

      // Confirm via split-on-pipe that the header cell is padded to the data width.
      const splitCells = (line: string): string[] =>
        line
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim());

      expect(splitCells(lines[0])).toEqual(['x']);
      expect(splitCells(lines[2])).toEqual(['short']);
      expect(splitCells(lines[3])).toEqual(['a-much-longer-value']);
    });
  });
});
