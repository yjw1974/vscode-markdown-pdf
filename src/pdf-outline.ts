import fs from 'fs';
import { PDFDict, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib';

// Chromium builds the PDF outline from tagged headings and appends the text of
// every paint of a heading to its outline title. A heading that sits next to an
// automatic page break is painted for both pages (clipped on one of them), so
// its outline title ends up repeated, e.g. "1. Intro1. Intro".

function normalizeTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim();
}

/**
 * Returns the single occurrence of `title` when it is an exact repetition of
 * one of `headingTitles`, otherwise undefined.
 */
export function getDeduplicatedOutlineTitle(title: string, headingTitles: ReadonlySet<string>): string | undefined {
  if (headingTitles.has(normalizeTitle(title))) {
    return undefined;
  }
  for (let count = 2; count <= title.length; count++) {
    if (title.length % count !== 0) {
      continue;
    }
    const unit = title.slice(0, title.length / count);
    if (unit.repeat(count) === title && headingTitles.has(normalizeTitle(unit))) {
      return unit;
    }
  }
  return undefined;
}

function decodeTitle(value: unknown): string | undefined {
  if (value instanceof PDFString || value instanceof PDFHexString) {
    return value.decodeText();
  }
  return undefined;
}

/**
 * Collapses outline titles that Chromium duplicated, using the heading texts of
 * the rendered page as the reference. Returns the number of fixed titles; the
 * file is rewritten only when at least one title changed.
 */
export async function fixDuplicatedOutlineTitles(pdfPath: string, headingTexts: readonly string[]): Promise<number> {
  const headingTitles = new Set(headingTexts.map(normalizeTitle).filter(title => title.length > 0));
  if (headingTitles.size === 0) {
    return 0;
  }

  const pdfDoc = await PDFDocument.load(fs.readFileSync(pdfPath));
  const outlines = pdfDoc.catalog.lookupMaybe(PDFName.of('Outlines'), PDFDict);
  if (!outlines) {
    return 0;
  }

  let fixedCount = 0;
  const visited = new Set<PDFDict>();
  const pending: PDFDict[] = [];
  const first = outlines.lookupMaybe(PDFName.of('First'), PDFDict);
  if (first) {
    pending.push(first);
  }

  while (pending.length > 0) {
    const item = pending.pop() as PDFDict;
    if (visited.has(item)) {
      continue;
    }
    visited.add(item);

    const title = decodeTitle(item.lookup(PDFName.of('Title')));
    const fixedTitle = title === undefined ? undefined : getDeduplicatedOutlineTitle(title, headingTitles);
    if (fixedTitle !== undefined) {
      item.set(PDFName.of('Title'), PDFHexString.fromText(fixedTitle));
      fixedCount += 1;
    }

    const next = item.lookupMaybe(PDFName.of('Next'), PDFDict);
    if (next) {
      pending.push(next);
    }
    const child = item.lookupMaybe(PDFName.of('First'), PDFDict);
    if (child) {
      pending.push(child);
    }
  }

  if (fixedCount > 0) {
    fs.writeFileSync(pdfPath, await pdfDoc.save());
  }
  return fixedCount;
}

interface EvaluablePage {
  evaluate(script: string): Promise<unknown>;
}

/** Reads the text of the heading elements that Chromium turns into outline items. */
export async function readHeadingTexts(page: EvaluablePage): Promise<string[]> {
  const texts = await page.evaluate(
    "Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6')).map(h => h.textContent || '')");
  return Array.isArray(texts) ? texts.filter((text): text is string => typeof text === 'string') : [];
}
