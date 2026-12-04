import { describe, it } from 'node:test';
import assert from 'assert';
import { applyTableAutoWidth, computeColumnWidths, getPrintableWidth, toPixels } from '../../src/table-auto-width';

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function assertClose(actual: number, expected: number, message?: string): void {
  assert.ok(Math.abs(actual - expected) < 1e-6, (message ? message + ': ' : '') + actual + ' != ' + expected);
}

describe('computeColumnWidths', () => {
  it('shares the width in proportion to the content when every column fits on one line', () => {
    const widths = computeColumnWidths([100, 300], [50, 80], 800);
    assertClose(widths[0], 200);
    assertClose(widths[1], 600);
  });

  it('keeps short columns on one line and gives the rest to the long columns', () => {
    // No. / name / description / note
    const widths = computeColumnWidths([40, 120, 1200, 60], [30, 20, 20, 20], 700);
    assertClose(widths[0], 40);
    assertClose(widths[1], 120);
    assertClose(widths[3], 60);
    assertClose(widths[2], 480);
    assertClose(sum(widths), 700);
  });

  it('splits the remaining width between long columns in proportion to their content', () => {
    const widths = computeColumnWidths([50, 900, 300, 600], [20, 20, 20, 20], 650);
    assertClose(widths[0], 50);
    assertClose(widths[1], 300);
    assertClose(widths[3], 200);
    assertClose(widths[2], 100);
    assertClose(sum(widths), 650);
  });

  it('keeps the longest word of a wrapping column unbroken when it fits', () => {
    const widths = computeColumnWidths([50, 1000, 400], [20, 20, 250], 500);
    assertClose(widths[0], 50);
    assert.ok(widths[2] >= 250 - 1e-6, 'word column ' + widths[2]);
    assertClose(sum(widths), 500);
  });

  it('does not take width from short columns for a word that cannot fit', () => {
    // A long URL in the last column is wider than all the remaining width.
    const widths = computeColumnWidths([60, 80, 900, 40], [60, 80, 900, 40], 600);
    assertClose(widths[0], 60);
    assertClose(widths[1], 80);
    assertClose(widths[3], 40);
    assertClose(widths[2], 420);
  });

  it('falls back to proportional widths when no column is short', () => {
    const widths = computeColumnWidths([400, 400, 800], [10, 10, 10], 400);
    assertClose(widths[0], 100);
    assertClose(widths[1], 100);
    assertClose(widths[2], 200);
  });

  it('shares the width evenly when the columns are empty', () => {
    assert.deepStrictEqual(computeColumnWidths([0, 0], [0, 0], 300), [150, 150]);
  });

  it('returns zero widths without columns or width', () => {
    assert.deepStrictEqual(computeColumnWidths([], [], 300), []);
    assert.deepStrictEqual(computeColumnWidths([10, 20], [5, 5], 0), [0, 0]);
  });
});

describe('toPixels', () => {
  it('converts Puppeteer lengths to CSS pixels', () => {
    assert.strictEqual(toPixels(12), 12);
    assert.strictEqual(toPixels('20px'), 20);
    assert.strictEqual(toPixels('1in'), 96);
    assertClose(toPixels('1cm'), 37.8);
    assertClose(toPixels('10mm'), 37.8);
    assert.strictEqual(toPixels('15'), 15);
  });

  it('treats empty and invalid values as zero', () => {
    assert.strictEqual(toPixels(''), 0);
    assert.strictEqual(toPixels(undefined), 0);
    assert.strictEqual(toPixels('abc'), 0);
  });
});

describe('getPrintableWidth', () => {
  it('subtracts the left and right margins from the paper width', () => {
    const width = getPrintableWidth({ format: 'A4', margin: { left: '1cm', right: '1cm' }, scale: 1 });
    assertClose(width, 8.2677 * 96 - 2 * 37.8);
  });

  it('uses the paper height in landscape orientation', () => {
    const width = getPrintableWidth({ format: 'A4', landscape: true, margin: {} });
    assertClose(width, 11.6929 * 96);
  });

  it('uses width when no format is given and divides by the scale', () => {
    const width = getPrintableWidth({ format: '', width: '200mm', margin: { left: '10mm', right: '10mm' }, scale: 0.5 });
    assertClose(width, (200 - 20) * 3.78 / 0.5);
  });
});

describe('applyTableAutoWidth', () => {
  it('lays tables out at the printed width and restores the page afterwards', async () => {
    const calls: unknown[][] = [];
    const page = {
      viewport: () => ({ width: 800, height: 600 }),
      emulateMediaType: async (type?: string) => { calls.push(['emulateMediaType', type]); },
      setViewport: async (viewport: unknown) => { calls.push(['setViewport', viewport]); },
      evaluate: async (script: string) => {
        calls.push(['evaluate']);
        // The script must be valid JavaScript on its own.
        assert.doesNotThrow(() => new Function('return ' + script));
        assert.ok(script.includes('".cover"'));
        return 2;
      },
    };
    const adjusted = await applyTableAutoWidth(page as any, { format: 'A4', margin: { left: '1cm', right: '1cm' } }, { exclude: '.cover' });
    assert.strictEqual(adjusted, 2);
    assert.deepStrictEqual(calls, [
      ['emulateMediaType', 'print'],
      ['setViewport', { width: 718, height: 600 }],
      ['evaluate'],
      ['setViewport', { width: 800, height: 600 }],
      ['emulateMediaType', undefined],
    ]);
  });
});
