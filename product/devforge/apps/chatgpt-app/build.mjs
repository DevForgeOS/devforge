import { build } from 'esbuild';
import { mkdir, writeFile } from 'node:fs/promises';

const out = await build({ entryPoints: ['view.js'], bundle: true, write: false, format: 'iife', platform: 'browser', target: 'es2022', legalComments: 'inline' });
const script = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
await mkdir('dist', { recursive: true });
await writeFile('dist/review.html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>DevForge draft review</title><body><main id="app"></main><script>${script}</script></body></html>`);
console.log('Built local MCP Apps review resource');
