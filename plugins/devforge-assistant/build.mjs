import { build } from 'esbuild';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = dirname(fileURLToPath(import.meta.url));
await build({ entryPoints: [join(root, 'src/relay.cjs')], outfile: join(root, 'dist/relay.cjs'), bundle: true, platform: 'node', format: 'cjs', target: 'node20', legalComments: 'inline' });
