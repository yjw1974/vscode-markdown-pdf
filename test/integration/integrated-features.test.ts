import assert from 'assert';
import fs from 'fs';
import path from 'path';
import * as vscode from 'vscode';
import { PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';

suite('Integrated diagram features', function () {
  test('exports both diagram engines with bookmarks and relative PDF links', async function () {
    this.timeout(90000);
    if (!process.env.PLANTUML_TEST_JAR || !process.env.DRAWIO_TEST_EXECUTABLE) {
      this.skip();
      return;
    }
    const directory = path.resolve(__dirname, '../../tmp/integrated-validation');
    fs.mkdirSync(directory, { recursive: true });
    const markdownPath = path.join(directory, 'integrated.md');
    const configuration = vscode.workspace.getConfiguration('markdown-pdf');
    const settings: Record<string, unknown> = {
      plantumlJarPath: process.env.PLANTUML_TEST_JAR,
      drawioExecutablePath: process.env.DRAWIO_TEST_EXECUTABLE,
      outputDirectory: directory,
      outline: true,
      outlineDepthTo: 1,
      relativeFileLinks: true,
    };
    const originals = new Map<string, unknown>();
    try {
      for (const [key, value] of Object.entries(settings)) {
        originals.set(key, configuration.inspect(key)?.globalValue);
        await configuration.update(key, value, vscode.ConfigurationTarget.Global);
      }
      const target = await PDFDocument.create();
      target.addPage();
      fs.writeFileSync(path.join(directory, 'reference.pdf'), await target.save());
      const xml = fs.readFileSync(path.resolve(__dirname, 'fixtures/drawio.drawio'), 'utf8');
      fs.writeFileSync(markdownPath,
        '# 統合機能の検証\n\n## PlantUML\n\n```plantuml\n@startuml\nAlice -> Bob: 日本語の要求\n@enduml\n```\n\n' +
        '## draw.io\n\n```drawio\n' + xml + '\n```\n\n## 関連資料\n\n[参照PDF](reference.pdf)\n');
      const document = await vscode.workspace.openTextDocument(markdownPath);
      await vscode.window.showTextDocument(document);
      for (const format of ['html', 'pdf', 'png']) {
        const filename = path.join(directory, 'integrated.' + format);
        if (fs.existsSync(filename)) fs.unlinkSync(filename);
        await vscode.commands.executeCommand('extension.markdown-pdf.' + format);
        const deadline = Date.now() + 30000;
        while (!fs.existsSync(filename) && Date.now() < deadline) {
          await new Promise<void>((resolve) => setTimeout(resolve, 250));
        }
        assert.ok(fs.existsSync(filename), 'Missing integrated ' + format + ' export');
      }
      const html = fs.readFileSync(path.join(directory, 'integrated.html'), 'utf8');
      assert.strictEqual((html.match(/data:image\/svg\+xml;base64,/g) || []).length, 2);
      const pdf = await PDFDocument.load(fs.readFileSync(path.join(directory, 'integrated.pdf')));
      const outlines = pdf.catalog.lookup(PDFName.of('Outlines'), PDFDict);
      assert.ok(outlines.lookup(PDFName.of('First'), PDFDict), 'Bookmarks must survive link rewriting');
      let foundRelativeLink = false;
      for (const page of pdf.getPages()) {
        const annotations = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray);
        if (!annotations) continue;
        for (let index = 0; index < annotations.size(); index++) {
          const annotation = annotations.lookup(index, PDFDict);
          const action = annotation.lookupMaybe(PDFName.of('A'), PDFDict);
          if (action?.lookupMaybe(PDFName.of('S'), PDFName)?.decodeText() === 'GoToR') {
            foundRelativeLink = true;
          }
        }
      }
      assert.ok(foundRelativeLink, 'The linked PDF must use a relative GoToR action');
    } finally {
      for (const [key, value] of originals) {
        await configuration.update(key, value, vscode.ConfigurationTarget.Global);
      }
    }
  });
});
