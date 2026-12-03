import { describe, it } from 'node:test';
import assert from 'assert';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFRef } from 'pdf-lib';
import { fixDuplicatedOutlineTitles, getDeduplicatedOutlineTitle, readHeadingTexts } from '../../src/pdf-outline';

interface OutlineNode {
  title: string;
  children?: OutlineNode[];
}

// Builds a PDF whose outline mirrors `nodes`, using the same dictionary layout as Chromium.
async function createPdfWithOutline(pdfPath: string, nodes: OutlineNode[]): Promise<void> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage();
  const outlinesRef = pdfDoc.context.nextRef();

  function addItems(items: OutlineNode[], parentRef: PDFRef): { first: PDFRef; last: PDFRef } {
    const refs = items.map(() => pdfDoc.context.nextRef());
    items.forEach((item, index) => {
      const dict = pdfDoc.context.obj({
        Title: PDFHexString.fromText(item.title),
        Parent: parentRef,
        Dest: pdfDoc.context.obj([page.ref, PDFName.of('XYZ'), 0, 0, 0]),
      });
      if (index > 0) dict.set(PDFName.of('Prev'), refs[index - 1]);
      if (index < refs.length - 1) dict.set(PDFName.of('Next'), refs[index + 1]);
      if (item.children && item.children.length > 0) {
        const children = addItems(item.children, refs[index]);
        dict.set(PDFName.of('First'), children.first);
        dict.set(PDFName.of('Last'), children.last);
      }
      pdfDoc.context.assign(refs[index], dict);
    });
    return { first: refs[0], last: refs[refs.length - 1] };
  }

  const top = addItems(nodes, outlinesRef);
  pdfDoc.context.assign(outlinesRef, pdfDoc.context.obj({ Type: 'Outlines', First: top.first, Last: top.last }));
  pdfDoc.catalog.set(PDFName.of('Outlines'), outlinesRef);
  fs.writeFileSync(pdfPath, await pdfDoc.save());
}

async function readOutlineTitles(pdfPath: string): Promise<string[]> {
  const pdfDoc = await PDFDocument.load(fs.readFileSync(pdfPath));
  const titles: string[] = [];
  function walk(item: PDFDict | undefined): void {
    while (item) {
      titles.push((item.lookup(PDFName.of('Title')) as PDFHexString).decodeText());
      walk(item.lookupMaybe(PDFName.of('First'), PDFDict));
      item = item.lookupMaybe(PDFName.of('Next'), PDFDict);
    }
  }
  walk(pdfDoc.catalog.lookup(PDFName.of('Outlines'), PDFDict).lookupMaybe(PDFName.of('First'), PDFDict));
  return titles;
}

describe('pdf-outline', function () {
  describe('getDeduplicatedOutlineTitle', function () {
    const headings = new Set(['1. 概要', '1.2. PDF 出力の流れ', 'トントン']);

    it('collapses a title repeated twice or more', function () {
      assert.strictEqual(getDeduplicatedOutlineTitle('1. 概要1. 概要', headings), '1. 概要');
      assert.strictEqual(getDeduplicatedOutlineTitle('1. 概要1. 概要1. 概要', headings), '1. 概要');
      assert.strictEqual(getDeduplicatedOutlineTitle('1.2. PDF 出力の流れ1.2. PDF 出力の流れ', headings), '1.2. PDF 出力の流れ');
    });

    it('keeps titles that match a heading as they are', function () {
      assert.strictEqual(getDeduplicatedOutlineTitle('1. 概要', headings), undefined);
      assert.strictEqual(getDeduplicatedOutlineTitle('トントン', headings), undefined);
    });

    it('keeps repeated titles that do not correspond to a heading', function () {
      assert.strictEqual(getDeduplicatedOutlineTitle('ABAB', headings), undefined);
      assert.strictEqual(getDeduplicatedOutlineTitle('', headings), undefined);
    });
  });

  describe('fixDuplicatedOutlineTitles', function () {
    it('fixes duplicated titles at every level and leaves the rest untouched', async function () {
      const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-outline-'));
      try {
        const pdfPath = path.join(tempDirectory, 'outline.pdf');
        await createPdfWithOutline(pdfPath, [
          { title: '1. 概要', children: [{ title: '1.1. 目的1.1. 目的' }, { title: '1.2. 範囲' }] },
          { title: '2. 手順2. 手順', children: [{ title: 'トントン' }] },
        ]);

        const fixedCount = await fixDuplicatedOutlineTitles(pdfPath,
          ['1. 概要', ' 1.1. 目的 ', '1.2. 範囲', '2. 手順', 'トントン']);

        assert.strictEqual(fixedCount, 2);
        assert.deepStrictEqual(await readOutlineTitles(pdfPath),
          ['1. 概要', '1.1. 目的', '1.2. 範囲', '2. 手順', 'トントン']);
      } finally {
        fs.rmSync(tempDirectory, { recursive: true, force: true });
      }
    });

    it('does not rewrite the file when nothing needs fixing', async function () {
      const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-outline-'));
      try {
        const pdfPath = path.join(tempDirectory, 'outline.pdf');
        await createPdfWithOutline(pdfPath, [{ title: '1. 概要' }]);
        const before = fs.readFileSync(pdfPath);

        assert.strictEqual(await fixDuplicatedOutlineTitles(pdfPath, ['1. 概要']), 0);
        assert.strictEqual(await fixDuplicatedOutlineTitles(pdfPath, []), 0);
        assert.ok(before.equals(fs.readFileSync(pdfPath)));
      } finally {
        fs.rmSync(tempDirectory, { recursive: true, force: true });
      }
    });

    it('ignores PDFs without an outline', async function () {
      const tempDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'markdown-pdf-outline-'));
      try {
        const pdfPath = path.join(tempDirectory, 'plain.pdf');
        const pdfDoc = await PDFDocument.create();
        pdfDoc.addPage();
        fs.writeFileSync(pdfPath, await pdfDoc.save());

        assert.strictEqual(await fixDuplicatedOutlineTitles(pdfPath, ['1. 概要']), 0);
      } finally {
        fs.rmSync(tempDirectory, { recursive: true, force: true });
      }
    });
  });

  describe('readHeadingTexts', function () {
    it('returns only string results from the page', async function () {
      const page = { evaluate: async () => ['1. 概要', 2, null, '2. 手順'] as unknown };
      assert.deepStrictEqual(await readHeadingTexts(page), ['1. 概要', '2. 手順']);
    });

    it('returns an empty list for unexpected results', async function () {
      const page = { evaluate: async () => undefined as unknown };
      assert.deepStrictEqual(await readHeadingTexts(page), []);
    });
  });
});
