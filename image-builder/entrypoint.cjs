const fs = require('fs');
const { spawnSync } = require('child_process');
const input = process.argv[2];
if (!input) { console.error('Usage: <image> docs/file.md'); process.exit(2); }
const config = {
  workspaceRoot: '/work', outputDirectory: 'output', markdownPdf: {
    executablePath: '/usr/bin/chromium', plantumlJarPath: '/opt/markdown-pdf/plantuml.jar',
    drawioExecutablePath: '/usr/local/bin/drawio-headless',
    plantumlOpenMarker: '```plantuml', plantumlCloseMarker: '```',
    'markdown-it-include': { enable: true }, 'markdown-it-multimd-table': { enable: true }, sanitize: 'gfm',
    tableAutoWidth: { enable: true, exclude: '.cover-ref-info-table, .cover-ref-stamp-table, .table-summary-marker + table, .no-auto-width table' },
    styles: ['/opt/markdown-pdf/css/github-markdown-custom.css', '/opt/markdown-pdf/css/report-table.css'],
    stylesRelativePathFile: false, includeDefaultStyles: false, highlight: true, highlightStyle: 'github.css',
    outline: true, outlineDepthFrom: 2, outlineDepthTo: 5, outlineStartMarker: '<!-- /TOC -->',
    relativeFileLinks: true, format: 'A4', orientation: 'portrait', scale: 1,
    displayHeaderFooter: true, headerTemplate: '<div></div>',
    footerTemplate: "<div style=\"font-family: 'メイリオ', 'Meiryo', 'Noto Sans CJK JP', sans-serif; position: relative; border-top: 1px solid black; margin: 0.5cm; font-size: 9px; width: 100%;\"><div style=\"position: absolute; width: 100%; top: 0.2cm; text-align: center;\"><span class='pageNumber'></span> / <span class='totalPages'></span></div><div style=\"position: absolute; right: 0; top: 0.2cm;\">&copy; 2026 株式会社マーストーケンソリューション</div></div>",
    printBackground: true, margin: { top: '1cm', bottom: '2cm', left: '1cm', right: '1cm' },
    mermaidServer: 'file:///opt/markdown-pdf/mermaid.min.js',
  },
};
const file = '/tmp/markdown-pdf-config.json';
fs.writeFileSync(file, JSON.stringify(config));
const result = spawnSync(process.execPath, ['/opt/markdown-pdf/dist/cli.js', input, file], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
