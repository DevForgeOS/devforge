// Stable entry point. Release contents are selected by an atomic local pointer.
const fs = require('node:fs');
const path = require('node:path');
try {
  const selection = JSON.parse(fs.readFileSync(path.join(__dirname, 'current.json'), 'utf8'));
  if (selection.version !== 1 || !/^[a-f0-9]{64}$/.test(selection.release)) throw new Error('Invalid relay selection.');
  require(path.join(__dirname, 'releases', selection.release, 'stdio-proxy.cjs'));
} catch {
  process.stderr.write('DevForge: paired relay is unavailable. Start the bridge in VS Code.\n');
  process.exitCode = 1;
}
