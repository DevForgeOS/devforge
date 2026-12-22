import { build } from 'esbuild';
import { compile } from 'svelte/compiler';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const output = join(root, process.env.DEVFORGE_INTERNAL_BUILD === '1' ? 'dist-internal' : 'dist');
await mkdir(output, { recursive: true });
const styles = [];
await build({
  entryPoints: [join(root, 'webview', 'main.ts')], outfile: join(output, 'webview.js'),
  bundle: true, format: 'iife', platform: 'browser', target: 'es2022',
  minify: true, legalComments: 'none', metafile: false,
  plugins: [{ name: 'svelte', setup(builder) {
    builder.onLoad({ filter: /\.svelte$/ }, async ({ path }) => {
      const source = await readFile(path, 'utf8');
      const result = compile(source, { filename: path, generate: 'client', css: 'external' });
      if (result.css?.code) styles.push(result.css.code);
      for (const warning of result.warnings) console.warn(`${path}: ${warning.message}`);
      return { contents: result.js.code, loader: 'js', resolveDir: dirname(path) };
    });
  } }]
});
await writeFile(join(output, 'webview.css'), styles.join('\n'));
console.log('Built local Svelte webview assets.');
