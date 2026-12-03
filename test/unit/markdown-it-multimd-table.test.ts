import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { convertMarkdown } from '../../src/markdown-converter';

async function render(text: string, enable?: boolean): Promise<string> {
  const config: Record<string, unknown> = {
    sanitize: 'gfm', 'markdown-it-include': { enable: false }, math: { enabled: false },
  };
  if (enable !== undefined) config['markdown-it-multimd-table'] = { enable };
  const result = await convertMarkdown({
    filename: path.join(process.cwd(), 'example.md'), type: 'pdf', text,
    extensionRoot: process.cwd(), workspaceRoot: process.cwd(), config,
  });
  return result.html.replace(/\s+/g, ' ');
}

const SPAN_TABLE = [
  '| Item | Standard | Custom |',
  '| --- | --- | --- |',
  '| Network | Ethernet | RS-232C |',
  '| ^^ | Shared || ',
].join('\n');

describe('markdown-it-multimd-table', () => {
  it('is disabled by default and keeps GFM behaviour', async () => {
    for (const enable of [undefined, false]) {
      const html = await render(SPAN_TABLE, enable);
      assert.doesNotMatch(html, /colspan|rowspan/);
      assert.match(html, /<td>\^\^<\/td>/);
    }
  });

  it('renders column and row spans when enabled', async () => {
    const html = await render(SPAN_TABLE, true);
    assert.match(html, /<td rowspan="2">Network<\/td>/);
    assert.match(html, /<td colspan="2">Shared<\/td>/);
    assert.doesNotMatch(html, /\^\^/);
  });

  it('renders multi-line cells and captions when enabled', async () => {
    const html = await render([
      '| Item | Note |',
      '| --- | --- |',
      '| A | first line \\',
      '|   | second line |',
      '[Specification]',
    ].join('\n'), true);
    assert.match(html, /<caption[^>]*>Specification<\/caption>/);
    assert.match(html, /first line[\s\S]*second line/);
    assert.equal((html.match(/<tr>/g) || []).length, 2);
  });

  it('renders ordinary GFM tables the same as without the plugin', async () => {
    const table = [
      '| Left | Center | Right |',
      '| :--- | :---: | ---: |',
      '| `code` | **bold** | [link](https://example.com) |',
      '| 1 |  | 3 |',
    ].join('\n');
    assert.equal(await render(table, true), await render(table, false));
  });

  it('does not merge adjacent tables separated by a blank line', async () => {
    const tables = '| A |\n| --- |\n| 1 |\n\n| B |\n| --- |\n| 2 |\n';
    const html = await render(tables, true);
    assert.equal((html.match(/<table/g) || []).length, 2);
  });
});
