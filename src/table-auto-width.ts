import type { Page } from 'puppeteer-core';

// Sizes the columns of body tables to their content before a PDF is printed.
//
// A table is first laid out without wrapping to read, per column, the width its
// content needs on one line (max) and the width of its longest unbreakable word
// (min). Columns are then given widths that fill the table:
//   - when every column fits on one line, the spare width is shared in
//     proportion to the content width;
//   - otherwise short columns keep their one-line width and the remaining width
//     goes to the long columns in proportion to their content, while no column
//     gets narrower than its longest word as long as the words fit.
// The widths are applied as a <colgroup> with percentages and a fixed table
// layout, so the stylesheet keeps deciding the width of the table itself.

export interface TableAutoWidthOptions {
  /** CSS selector of tables that keep their stylesheet layout. */
  exclude?: string;
}

/**
 * Returns column widths that add up to `available`, from each column's one-line
 * content width (`max`) and longest-word width (`min`).
 */
export function computeColumnWidths(max: number[], min: number[], available: number): number[] {
  const count = max.length;
  const widths: number[] = new Array(count).fill(0);
  if (count === 0 || !(available > 0)) {
    return widths;
  }
  const maxWidths = max.map(value => (value > 0 ? value : 0));
  let total = 0;
  for (let i = 0; i < count; i++) {
    total += maxWidths[i];
  }
  if (total <= 0) {
    return widths.fill(available / count);
  }
  if (total <= available) {
    for (let i = 0; i < count; i++) {
      widths[i] = (maxWidths[i] / total) * available;
    }
    return widths;
  }

  // Columns whose content fits in an even share of the remaining width keep it on one line.
  const fixed: boolean[] = new Array(count).fill(false);
  let remaining = available;
  for (;;) {
    let openCount = 0;
    for (let i = 0; i < count; i++) {
      if (!fixed[i]) openCount++;
    }
    if (openCount === 0) break;
    const share = remaining / openCount;
    let changed = false;
    for (let i = 0; i < count; i++) {
      if (!fixed[i] && maxWidths[i] <= share) {
        fixed[i] = true;
        widths[i] = maxWidths[i];
        remaining -= maxWidths[i];
        changed = true;
      }
    }
    if (!changed) break;
  }
  let openTotal = 0;
  for (let i = 0; i < count; i++) {
    if (!fixed[i]) openTotal += maxWidths[i];
  }
  for (let i = 0; i < count; i++) {
    if (!fixed[i]) widths[i] = (maxWidths[i] / openTotal) * remaining;
  }

  // Among the wrapping columns, keep the longest word of each column unbroken
  // while the words fit in their width. Words that do not fit (such as long
  // URLs) are left to break inside their cells, so they never squeeze the short
  // columns.
  const order: number[] = [];
  for (let i = 0; i < count; i++) {
    if (!fixed[i]) order.push(i);
  }
  const minWidths = min.map((value, i) => Math.min(value > 0 ? value : 0, maxWidths[i]));
  order.sort((a, b) => minWidths[a] - minWidths[b]);
  const guaranteed: number[] = new Array(count).fill(0);
  let minTotal = 0;
  for (const i of order) {
    if (minTotal + minWidths[i] > remaining) break;
    guaranteed[i] = minWidths[i];
    minTotal += minWidths[i];
  }
  let deficit = 0;
  let slack = 0;
  for (const i of order) {
    if (widths[i] < guaranteed[i]) {
      deficit += guaranteed[i] - widths[i];
    } else {
      slack += widths[i] - guaranteed[i];
    }
  }
  if (deficit > 0 && slack > 0) {
    const ratio = Math.min(1, deficit / slack);
    for (const i of order) {
      if (widths[i] < guaranteed[i]) {
        widths[i] = guaranteed[i];
      } else {
        widths[i] -= (widths[i] - guaranteed[i]) * ratio;
      }
    }
  }
  return widths;
}

// Runs in the page. Kept as plain JavaScript because the extension is compiled
// without DOM typings; `compute` is computeColumnWidths serialized into the page.
const LAYOUT_TABLES_SOURCE = `
async function (compute, exclude) {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const MEASURE_ATTR = 'data-markdown-pdf-table-measure';
  const style = document.createElement('style');
  style.textContent =
    'table[' + MEASURE_ATTR + '] { table-layout: auto !important; max-width: none !important; }' +
    'table[' + MEASURE_ATTR + '="max"] { width: max-content !important; }' +
    'table[' + MEASURE_ATTR + '="min"] { width: min-content !important; }' +
    'table[' + MEASURE_ATTR + '="min"] > * > tr > th, table[' + MEASURE_ATTR + '="min"] > * > tr > td' +
    ' { overflow-wrap: normal !important; word-break: normal !important; }';
  document.head.appendChild(style);

  function buildGrid(table) {
    const cells = [];
    const occupied = [];
    let columnCount = 0;
    const rows = table.rows;
    for (let r = 0; r < rows.length; r++) {
      occupied[r] = occupied[r] || [];
      let c = 0;
      const rowCells = rows[r].cells;
      for (let k = 0; k < rowCells.length; k++) {
        const cell = rowCells[k];
        while (occupied[r][c]) c++;
        const colSpan = Math.max(1, cell.colSpan || 1);
        const rowSpan = Math.max(1, cell.rowSpan || 1);
        for (let dr = 0; dr < rowSpan && r + dr < rows.length; dr++) {
          occupied[r + dr] = occupied[r + dr] || [];
          for (let dc = 0; dc < colSpan; dc++) occupied[r + dr][c + dc] = true;
        }
        cells.push({ cell: cell, column: c, span: colSpan });
        c += colSpan;
        if (c > columnCount) columnCount = c;
      }
    }
    return { cells: cells, columnCount: columnCount };
  }

  function measure(table, grid, mode) {
    table.setAttribute(MEASURE_ATTR, mode);
    const widths = new Array(grid.columnCount).fill(0);
    const spanned = [];
    for (const entry of grid.cells) {
      const width = entry.cell.getBoundingClientRect().width;
      if (entry.span === 1) {
        if (width > widths[entry.column]) widths[entry.column] = width;
      } else {
        spanned.push({ entry: entry, width: width });
      }
    }
    // A spanning cell wider than its columns widens them evenly.
    for (const item of spanned) {
      let sum = 0;
      for (let c = item.entry.column; c < item.entry.column + item.entry.span; c++) sum += widths[c];
      if (item.width > sum) {
        const extra = (item.width - sum) / item.entry.span;
        for (let c = item.entry.column; c < item.entry.column + item.entry.span; c++) widths[c] += extra;
      }
    }
    table.removeAttribute(MEASURE_ATTR);
    return widths;
  }

  function hasExplicitWidths(table, grid) {
    if (table.querySelector(':scope > colgroup, :scope > col')) return true;
    for (const entry of grid.cells) {
      if (entry.cell.hasAttribute('width') || entry.cell.style.width) return true;
    }
    return false;
  }

  let adjusted = 0;
  try {
    for (const table of Array.from(document.querySelectorAll('table'))) {
      if (exclude && table.matches(exclude)) continue;
      if (table.parentElement && table.parentElement.closest('table')) continue;
      const grid = buildGrid(table);
      if (grid.columnCount < 2 || hasExplicitWidths(table, grid)) continue;
      const available = table.getBoundingClientRect().width;
      if (!(available > 0)) continue;
      const parent = table.parentElement;
      let parentWidth = 0;
      if (parent) {
        const parentStyle = getComputedStyle(parent);
        parentWidth = parent.clientWidth - parseFloat(parentStyle.paddingLeft) - parseFloat(parentStyle.paddingRight);
      }
      const max = measure(table, grid, 'max');
      const min = measure(table, grid, 'min');
      const widths = compute(max, min, available);
      let total = 0;
      for (const width of widths) total += width;
      if (!(total > 0)) continue;

      const colgroup = document.createElement('colgroup');
      for (const width of widths) {
        const col = document.createElement('col');
        col.style.width = (width / total * 100).toFixed(3) + '%';
        colgroup.appendChild(col);
      }
      table.insertBefore(colgroup, table.firstChild);
      // A fixed layout only honours the column widths when the table width is not auto.
      if (parentWidth > 0) {
        table.style.width = Math.min(100, available / parentWidth * 100).toFixed(3) + '%';
      } else {
        table.style.width = available + 'px';
      }
      table.style.tableLayout = 'fixed';
      adjusted++;
    }
  } finally {
    style.remove();
  }
  return adjusted;
}`;

const PAPER_FORMATS_IN: Record<string, [number, number]> = {
  letter: [8.5, 11],
  legal: [8.5, 14],
  tabloid: [11, 17],
  ledger: [17, 11],
  a0: [33.1102, 46.811],
  a1: [23.3858, 33.1102],
  a2: [16.5354, 23.3858],
  a3: [11.6929, 16.5354],
  a4: [8.2677, 11.6929],
  a5: [5.8268, 8.2677],
  a6: [4.1339, 5.8268],
};

const PX_PER_UNIT: Record<string, number> = { px: 1, in: 96, cm: 37.8, mm: 3.78 };

/** Converts a Puppeteer length (number or "10mm", "1in", ...) to CSS pixels. */
export function toPixels(value: unknown): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string' || value.trim() === '') return 0;
  const text = value.trim().toLowerCase();
  const unit = text.slice(-2);
  if (unit in PX_PER_UNIT) {
    const amount = Number(text.slice(0, -2));
    return Number.isFinite(amount) ? amount * PX_PER_UNIT[unit] : 0;
  }
  const amount = Number(text);
  return Number.isFinite(amount) ? amount : 0;
}

/**
 * Returns the width in CSS pixels that Chromium lays the document out in when it
 * prints with `pdfOptions` (the object built by utils.buildPdfOptions()).
 */
export function getPrintableWidth(pdfOptions: Record<string, unknown>): number {
  let paperWidth: number;
  let paperHeight: number;
  const format = typeof pdfOptions.format === 'string' ? pdfOptions.format.toLowerCase() : '';
  if (format && PAPER_FORMATS_IN[format]) {
    paperWidth = PAPER_FORMATS_IN[format][0] * 96;
    paperHeight = PAPER_FORMATS_IN[format][1] * 96;
  } else {
    paperWidth = toPixels(pdfOptions.width) || PAPER_FORMATS_IN.letter[0] * 96;
    paperHeight = toPixels(pdfOptions.height) || PAPER_FORMATS_IN.letter[1] * 96;
  }
  const pageWidth = pdfOptions.landscape === true ? paperHeight : paperWidth;
  const margin = (pdfOptions.margin || {}) as Record<string, unknown>;
  const scale = typeof pdfOptions.scale === 'number' && pdfOptions.scale > 0 ? pdfOptions.scale : 1;
  const width = (pageWidth - toPixels(margin.left) - toPixels(margin.right)) / scale;
  return width > 0 ? width : pageWidth;
}

/**
 * Sizes the columns of the page's tables to their content for printing with
 * `pdfOptions`. Returns the number of tables that were adjusted.
 */
export async function applyTableAutoWidth(page: Page, pdfOptions: Record<string, unknown>, options: TableAutoWidthOptions = {}): Promise<number> {
  // Measure in the print stylesheet and at the printed width, so the decision of
  // which columns fit on one line matches the PDF.
  const viewport = page.viewport();
  await page.emulateMediaType('print');
  await page.setViewport({ ...(viewport || { width: 800, height: 600 }), width: Math.max(1, Math.floor(getPrintableWidth(pdfOptions))) });
  try {
    // keepNames builds (esbuild, tsx) wrap named functions in __name(); define it for the page.
    const script = '(() => { const __name = (target) => target;' +
      ' return (' + LAYOUT_TABLES_SOURCE + ')(' + computeColumnWidths.toString() + ', ' + JSON.stringify(options.exclude || '') + '); })()';
    return await page.evaluate(script) as number;
  } finally {
    if (viewport) await page.setViewport(viewport);
    await page.emulateMediaType();
  }
}
