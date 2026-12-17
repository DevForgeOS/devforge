// The key is provisioned locally by the editor, never shipped in this plugin.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
try {
  // Codex plugin processes may not inherit CODEX_HOME. Installed plugins live
  // under <codex-home>/plugins/cache/<marketplace>/<plugin>/<version>/dist.
  const cache = path.resolve(__dirname, '..', '..', '..', '..');
  const installedHome = path.basename(cache).toLowerCase() === 'cache' && path.basename(path.dirname(cache)).toLowerCase() === 'plugins' ? path.dirname(path.dirname(cache)) : undefined;
  const codexHome = process.env.CODEX_HOME || installedHome || path.join(os.homedir(), '.codex');
  const directory = path.join(codexHome, 'devforge');
  const file = path.join(directory, 'connection.json');
  const directoryInfo = fs.lstatSync(directory);
  const fileInfo = fs.lstatSync(file);
  if (!directoryInfo.isDirectory() || directoryInfo.isSymbolicLink() || !fileInfo.isFile() || fileInfo.isSymbolicLink() || fileInfo.size > 8192) throw new Error('Invalid local connection.');
  if (process.platform !== 'win32' && (fileInfo.mode & 0o077) !== 0) throw new Error('Local connection permissions are too broad.');
  const connection = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (connection.version !== 1 || !/^[a-f0-9]{64}$/.test(connection.key) || !path.isAbsolute(connection.file) || !path.isAbsolute(connection.directory) || !path.isAbsolute(connection.workspace)) throw new Error('Invalid local connection.');
  // The user explicitly paired this project in the editor. Codex plugin MCP
  // processes start inside the plugin cache, not the chat's working directory.
  process.chdir(fs.realpathSync(connection.workspace));
  process.env.DEVFORGE_DISCOVERY_FILE = connection.file;
  process.env.DEVFORGE_DISCOVERY_DIR = connection.directory;
  process.env.DEVFORGE_PAIRING_KEY = connection.key;
  if (connection.editor !== undefined && (typeof connection.editor !== 'string' || !path.isAbsolute(connection.editor))) throw new Error('Invalid editor path.');
  if (connection.editor) process.env.DEVFORGE_EDITOR_EXECUTABLE = connection.editor; else delete process.env.DEVFORGE_EDITOR_EXECUTABLE;
  require('../../../apps/vscode-extension/src/stdio-proxy.cjs');
} catch {
  process.stderr.write('DevForge: local pairing is unavailable. Open a trusted project in DevForge and run DevForge: Pair Assistant Plugin.\n');
  process.exitCode = 1;
}
