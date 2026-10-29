import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { convertMarkdown } from '../../src/markdown-converter';

describe('standalone Markdown converter', () => {
  it('renders Markdown without a VS Code host', async () => {
    const result = await convertMarkdown({
      filename: path.join(process.cwd(), 'example.md'), type: 'pdf', text: '# Example\n\n**Hello**',
      extensionRoot: process.cwd(), workspaceRoot: process.cwd(),
      config: { sanitize: 'gfm', 'markdown-it-include': { enable: false }, math: { enabled: false } },
    });
    assert.match(result.html, /Example/);
    assert.match(result.html, /<strong>Hello<\/strong>/);
  });
  it('propagates draw.io configuration errors to its caller', async () => {
    await assert.rejects(() => convertMarkdown({
      filename: path.join(process.cwd(), 'example.md'), type: 'pdf',
      text: '```drawio\n<mxfile></mxfile>\n```', extensionRoot: process.cwd(),
      config: { sanitize: 'gfm', 'markdown-it-include': { enable: false }, math: { enabled: false } },
    }), /drawioExecutablePath/);
  });
});
