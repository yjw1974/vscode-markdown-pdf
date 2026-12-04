import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import puppeteer from 'puppeteer-core';
import { convertMarkdown } from './markdown-converter';
import { rewriteLocalFileLinksToRelative } from './pdf-links';
import { fixDuplicatedOutlineTitles, readHeadingTexts } from './pdf-outline';
import { applyTableAutoWidth } from './table-auto-width';
import * as utils from './utils';

async function main(): Promise<void> {
  const [sourceArg, configArg] = process.argv.slice(2);
  if (!sourceArg || !configArg) throw new Error('Usage: node dist/cli.js <markdown-file> <config.json>');
  const filename = path.resolve(sourceArg);
  const configPath = path.resolve(configArg);
  const options = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  const workspaceRoot = path.resolve(path.dirname(configPath), options.workspaceRoot || '.');
  const root = path.join(__dirname, '..');
  const config = options.markdownPdf;
  if (!config || !config.executablePath) throw new Error('markdownPdf.executablePath is required');
  const expand = (value: string) => value.replace(/\$\{workspaceFolder\}/g, workspaceRoot);
  if (config.plantumlJarPath) config.plantumlJarPath = expand(config.plantumlJarPath);
  config['markdown-it-include'] ||= { enable: false };
  config.margin ||= {};
  const converted = await convertMarkdown({ filename, type: 'pdf', text: fs.readFileSync(filename, 'utf8'),
    extensionRoot: root, workspaceRoot, config, onWarning: console.warn });
  let body = utils.filterHeadingLevels(converted.html, config.outlineDepthFrom || 1, config.outlineDepthTo || 6, config.outlineStartMarker || '');
  let style = utils.buildStyleTags({ includeDefaultStyles: config.includeDefaultStyles, highlight: config.highlight,
    highlightStyle: config.highlightStyle || '', markdownStyles: [], markdownPdfStyles: config.styles || [], baseDir: root,
    resolveHrefFn: href => utils.resolveHref(href, filename, config.stylesRelativePathFile, workspaceRoot) || '',
    onMissingHighlightStyle: (requested, resolved) => console.warn(`Highlight style ${requested} unavailable; using ${resolved}`),
  });
  if (/<div class="h[1-6]"/.test(body)) style += `<style>
div.h1,div.h2,div.h3,div.h4,div.h5,div.h6{display:block;font-weight:bold}
div.h1{font-size:2em;margin:.67em 0}div.h2{font-size:1.5em;margin:.83em 0}
div.h3{font-size:1.17em;margin:1em 0}div.h4{font-size:1em;margin:1.33em 0}
div.h5{font-size:.83em;margin:1.67em 0}div.h6{font-size:.67em;margin:2.33em 0}
</style>`;
  if (body.includes('class="katex')) style += utils.buildKatexStyleTag(root);
  const template = fs.readFileSync(path.join(root, 'template/template.html'), 'utf8');
  const html = utils.renderTemplate(template, utils.buildHtmlViewData({ title: path.basename(filename), style,
    content: body, mermaidServer: config.mermaidServer || '' }));
  const outputDir = path.resolve(workspaceRoot, options.outputDirectory || 'output');
  fs.mkdirSync(outputDir, { recursive: true });
  const output = path.join(outputDir, path.basename(filename, path.extname(filename)) + '.pdf');
  const tmp = utils.generateTmpHtmlFilename(filename);
  let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
  try {
    fs.writeFileSync(tmp, html);
    browser = await puppeteer.launch({ executablePath: expand(config.executablePath), args: ['--lang=ja', '--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();
    page.on('dialog', dialog => { void dialog.dismiss(); });
    page.setDefaultTimeout(0);
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'networkidle0' });
    const outline = config.outline !== false;
    const headingTexts = outline ? await readHeadingTexts(page) : [];
    const pdfOptions = utils.buildPdfOptions({ path: output, width: config.width || '', height: config.height || '',
      format: config.format || 'A4', orientation: config.orientation || '', scale: config.scale,
      displayHeaderFooter: config.displayHeaderFooter, headerTemplate: config.headerTemplate || '',
      footerTemplate: config.footerTemplate || '', printBackground: config.printBackground,
      pageRanges: config.pageRanges || '', margin: config.margin, outline });
    if (config.tableAutoWidth?.enable === true) {
      await applyTableAutoWidth(page, pdfOptions, { exclude: config.tableAutoWidth.exclude || '' });
    }
    await page.pdf(pdfOptions);
    if (outline) await fixDuplicatedOutlineTitles(output, headingTexts);
    if (config.relativeFileLinks === true) await rewriteLocalFileLinksToRelative(output);
    console.log(output);
  } finally {
    if (browser) await browser.close();
    if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
